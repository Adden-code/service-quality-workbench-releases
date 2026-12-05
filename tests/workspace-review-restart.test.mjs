import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {workbook} from '../public/io.mjs';
import {EC_HEADERS,EC_RULE_IDS} from '../public/ecommerce-schema.mjs';
import {parseEcommerceFile} from '../public/ecommerce-input.mjs';
import {createBusinessCatalog,createCatalog} from '../public/catalog.mjs';
import {ensureEcommerceCatalog} from '../public/ecommerce-catalog.mjs';
import {createBasisSnapshot,referenceKey} from '../public/task-basis.mjs';
import {migrateCatalogScenes} from '../public/catalog-scenes.mjs';
import {migrateRuleKinds} from '../public/rule-kind.mjs';

// The installed-package smoke test can exercise exactly the shipped modules.
const runtime=path.resolve(process.env.REVIEW_RUNTIME_ROOT||fileURLToPath(new URL('..',import.meta.url)));
const moduleAt=name=>import(pathToFileURL(path.join(runtime,name)).href);
const {createWorkspaceStore}=await moduleAt('server/workspace-store.mjs');
const {validateWorkspace}=await moduleAt('server/workspace-validation.mjs');
const {createBusinessState,createImportedTask,confirmReview,refreshTask,saveReview,markPending}=await moduleAt('public/domain.mjs');
const {inlineDrafts,saveInlineEcommerce}=await moduleAt('public/ecommerce-inline-review.mjs');
const {DEFAULT_EFFECTIVE_REVIEW_POLICY,applyAIDecisions,deriveAIDecision,isAIFinal,returnToHumanReview}=await moduleAt('public/ai-triage.mjs');
const {workspaceMutationScope,historicalReadOnlyMetadata}=await moduleAt('server/workspace-mutation-validation.mjs');
const {SCENE_SCHEMA,SCENE_CONTRACT}=await moduleAt('public/scene-configuration.mjs');
const scratch=fileURLToPath(new URL('../outputs/service01139-20261205/review-restart-tests/',import.meta.url));
const at='2026-12-05T08:00:00Z';

async function workspace(t,{storageMode='single'}={}){
 await fs.mkdir(scratch,{recursive:true});const root=await fs.mkdtemp(path.join(scratch,'case-')),dataDir=path.join(root,'workspace');let store;
 const open=async()=>store=await createWorkspaceStore({dataDir,storageMode});await open();
 t.after(async()=>{await store?.close();assert.ok(path.resolve(root).startsWith(scratch));await fs.rm(root,{recursive:true,force:true});});
 return{root,dataDir,get store(){return store;},open,async restart(){await store.close();return open();}};
}
async function ecommerce(t,{policy=DEFAULT_EFFECTIVE_REVIEW_POLICY,count=1,storageMode='single'}={}){
 const f=await workspace(t,{storageMode}),raw=Array(22).fill('');
 Object.assign(raw,{8:'Synthetic product review',9:'Synthetic agent response',10:'5',11:'Synthetic agent',12:'2026-12-04 09:00:00',13:'2026-12-04 10:00:00'});
 const rows=Array.from({length:count},(_,i)=>{const row=[...raw];row[0]='SYNTHETIC-RESTART-'+i;return row;});
 const bytes=await workbook([{name:'Sheet4',headers:[...EC_HEADERS],rows:[Array(22).fill(''),...rows]}]);
 const name='synthetic-review-restart.xlsx',parsed=await parseEcommerceFile({name,size:bytes.length,arrayBuffer:async()=>bytes});assert.equal(parsed.valid,true);
 const source=await f.store.putSource(bytes,name),catalog=migrateRuleKinds(migrateCatalogScenes({state:createBusinessState(),catalog:ensureEcommerceCatalog(createBusinessCatalog())})).catalog;
 const initial=createImportedTask(createBusinessState(),{name:'Synthetic persisted review',sessions:parsed.sessions,source,reviewer:'Synthetic reviewer',basisSnapshot:createBasisSnapshot(catalog,{ruleIds:EC_RULE_IDS,effectiveDate:'2026-12-04'}),reviewPolicy:policy,now:at});
 await f.store.save({baseRevision:0,mutationId:'initial',state:initial,catalog});
 const completed=structuredClone(initial),task=completed.tasks[0];
 task.aiStatus='completed';task.aiRun={id:'SYNTHETIC-RESTART-RUN',modelId:'synthetic',status:'completed',total:count,done:count,failed:0,startedAt:at,completedAt:at};
 for(const row of completed.sessions){
  row.aiExecution={status:'completed',runId:task.aiRun.id,modelId:'synthetic',startedAt:at,completedAt:at};
  row.sceneCapabilities={outputs:{ecommerceClassification:{status:'completed',value:{evaluationType:'好评正向',vocKind:'none'},reason:'Synthetic classification',confidence:.95}}};
  row.aiResults=inlineDrafts(completed,row).map(d=>({...d,reason:'Synthetic AI check',confidence:.95,conflictsWith:[]}));
 }
 applyAIDecisions(completed,task,at);validateWorkspace(completed,catalog);
 await f.store.updateAI(()=>({state:completed,catalog}));return f;
}
async function save(f,state,id){const doc=await f.store.read();return f.store.save({baseRevision:doc.revision,mutationId:id,state,catalog:doc.catalog});}
async function command(f,id,action,extra={}){const doc=await f.store.read(),row=doc.state.sessions.find(s=>s.id===id);return f.store.reviewCommand({sessionId:id,expected:JSON.stringify(row.review),mutationId:action+'-'+doc.revision,action,at,...extra});}
async function assertRestarted(f,saved){await f.restart();const after=await f.store.read();assert.deepEqual(after.state,saved.state);assert.equal(after.revision,saved.revision);return after;}

for(const storageMode of ['single','sharded']){
 test(`${storageMode}: default-effective AI completion survives restart and inline human correction persists`,async t=>{
  const f=await ecommerce(t,{storageMode}),before=await f.store.read(),row=before.state.sessions[0];assert.equal(before.state.tasks[0].status,'已完成');assert.equal(row.review.status,'待审核');assert.equal(isAIFinal(row),true);
  await f.restart();const loaded=await f.store.read(),changed=saveInlineEcommerce(loaded.state,row.id,{'EC-TEXT':{verdict:'不符合',reason:'Synthetic manual correction'}},at);
  const saved=await save(f,changed,'inline-after-restart');assert.equal(saved.state.sessions[0].review.drafts['EC-TEXT'].verdict,'不符合');assert.deepEqual(saved.state.sessions[0].aiResults,row.aiResults);await assertRestarted(f,saved);
 });
 test(`${storageMode}: default-effective AI completion can return to human and confirm after restart`,async t=>{
  const f=await ecommerce(t,{storageMode});await f.restart();const before=await f.store.read(),id=before.state.sessions[0].id;
  const returned=returnToHumanReview(before.state,{sessionIds:[id],reason:'Synthetic doubt',reviewer:'Synthetic auditor',now:at});const saved=await save(f,returned,'return-after-restart');assert.equal(saved.state.tasks[0].status,'待审核');assert.equal(saved.state.sessions[0].review.returnHistory.length,1);
  await assertRestarted(f,saved);const confirmed=await command(f,id,'ecommerce',{confirm:true});assert.equal(confirmed.state.sessions[0].review.status,'已确认');await assertRestarted(f,confirmed);
 });
 test(`${storageMode}: default-effective AI completion supports direct optional confirmation after restart`,async t=>{
  const f=await ecommerce(t,{storageMode});await f.restart();const before=await f.store.read(),saved=await command(f,before.state.sessions[0].id,'confirm');assert.equal(saved.state.sessions[0].review.status,'已确认');await assertRestarted(f,saved);
 });
 for(const policy of [DEFAULT_EFFECTIVE_REVIEW_POLICY,{enabled:false}])test(`${storageMode}: compatible ${policy.mode||'manual'} confirmation remains reopenable after restart`,async t=>{
  const f=await ecommerce(t,{storageMode,policy}),before=await f.store.read(),id=before.state.sessions[0].id;
  const confirmed=await command(f,id,'ecommerce',{confirm:true});assert.equal(confirmed.state.sessions[0].review.status,'已确认');await assertRestarted(f,confirmed);
  const reopened=await command(f,id,'reopen');assert.notEqual(reopened.state.sessions[0].review.status,'已确认');
  const corrected=await command(f,id,'ecommerce',{edits:{'EC-TEXT':{verdict:'不符合',reason:'Synthetic correction after reopen'}},confirm:true});assert.equal(corrected.state.sessions[0].review.drafts['EC-TEXT'].verdict,'不符合');await assertRestarted(f,corrected);
 });
}

test('B6 rule-exempt unconfirmed row remains returnable and manually confirmable after restart',async t=>{
 const f=await workspace(t),catalog=createCatalog(),source=await f.store.putSource(Buffer.from('Synthetic B6 source'),'synthetic-b6.json'),basis=createBasisSnapshot(catalog,{effectiveDate:'2026-12-04',ruleIds:['R004']});
 const policy={version:2,mode:'rule-calibrated',enabled:true,calibrationStatus:'per-rule',rules:[{ruleId:'R004',ruleVersion:basis.rules[0].version,calibrationId:'SYNTHETIC-CALIBRATION',modelFingerprint:'synthetic-fingerprint',promptVersion:'synthetic-prompt',pairCount:30,correctCount:30}]};
 const state=createImportedTask(createBusinessState(),{name:'Synthetic frozen B6 exempt row',sessions:[{id:'B6',scene:'新品产品咨询',startedAt:at,topic:'Synthetic',product:'Synthetic',channel:'Chat',agent:'Agent',customer:'Customer',completeness:'完整',missingNote:'',turns:[{id:1,role:'客服',text:'Synthetic verified official answer.'}]}],source,basisSnapshot:basis,reviewer:'Synthetic reviewer',reviewPolicy:{enabled:false},now:at});
 const task=state.tasks[0],row=state.sessions[0];task.reviewPolicy=structuredClone(policy);row.reviewPolicy=structuredClone(policy);task.aiStatus='completed';task.aiRun={id:'B6-RUN',modelId:'synthetic',status:'completed',total:1,done:1,failed:0,startedAt:at,completedAt:at};row.aiExecution={status:'completed',runId:task.aiRun.id,modelId:'synthetic',startedAt:at,completedAt:at};
 row.aiResults=[{ruleId:'R004',verdict:'符合',reason:'Synthetic verified answer',confidence:.95,evidence:[1],evidenceQuotes:[{turnId:1,quote:row.turns[0].text,role:'客服'}],referenceIds:[referenceKey(basis.policies[0],basis.policies[0].sections[0])],conflictsWith:[]}];
 row.calibrationAssignments=[{ruleId:'R004',calibrationId:policy.rules[0].calibrationId,active:true,sampled:false,eligible:true,ordinal:2,runId:task.aiRun.id,sourceKey:'synthetic-source'}];row.aiDecision=deriveAIDecision(row,policy,{at,basis});refreshTask(state,task.id);assert.equal(isAIFinal(row),true);assert.equal(task.status,'已完成');validateWorkspace(state,catalog);
 // A synthetic existing snapshot exercises the frozen B6 policy without inventing a new calibration through the user save API.
 await f.store.close();await fs.writeFile(path.join(f.dataDir,'workspace.json'),JSON.stringify({schemaVersion:1,revision:1,state,catalog,mutations:[]}));await f.open();
 const loaded=await f.store.read(),returned=returnToHumanReview(loaded.state,{sessionIds:[row.id],reason:'Synthetic B6 sample doubt',reviewer:'Synthetic auditor',now:at});const saved=await save(f,returned,'b6-return');await assertRestarted(f,saved);
 const corrected=saveReview(saved.state,row.id,{...row.aiResults[0],verdict:'不符合',reason:'Synthetic manual B6 correction'},at),confirmed=await save(f,confirmReview(corrected,row.id,at),'b6-confirm');assert.equal(confirmed.state.sessions[0].review.status,'已确认');await assertRestarted(f,confirmed);await command(f,row.id,'reopen');
});

for(const taskPolicy of ['legacy','current'])test(`same-batch ${taskPolicy} task: legacy confirmation and untouched legacy output do not block a current row write`,async t=>{
 const f=await ecommerce(t,{policy:{enabled:false},count:3}),initial=await f.store.read(),[old,current,untouched]=initial.state.sessions;
 const confirmed=await command(f,old.id,'ecommerce',{confirm:true});await f.store.close();
 const document=JSON.parse(await fs.readFile(path.join(f.dataDir,'workspace.json'),'utf8')),oldRow=document.state.sessions.find(s=>s.id===old.id);
 if(taskPolicy==='legacy')delete document.state.tasks[0].classificationReviewPolicy;delete oldRow.classificationReviewPolicy;
 for(const c of [oldRow.review.classification,...oldRow.review.classificationHistory.flatMap(h=>[h.before,h.after]).filter(Boolean)]){delete c.schemaVersion;delete c.voiceValidity;delete c.requiresStepsReselection;}
 // This untouched older AI output is structurally intact but no longer passes current result assurance.
 document.state.sessions.find(s=>s.id===untouched.id).aiResults[0].confidence=2;
 await fs.writeFile(path.join(f.dataDir,'workspace.json'),JSON.stringify(document));await f.open();const loaded=await f.store.read();
 const next=saveInlineEcommerce(loaded.state,current.id,{},at,{confirm:true}),saved=await save(f,next,'mixed-current-confirm');assert.equal(saved.state.sessions.find(s=>s.id===current.id).review.status,'已确认');assert.deepEqual(saved.state.sessions.find(s=>s.id===old.id),oldRow);assert.deepEqual(saved.state.sessions.find(s=>s.id===untouched.id),document.state.sessions.find(s=>s.id===untouched.id));
 await assert.rejects(command(f,old.id,'reopen'),e=>e.code==='HISTORICAL_RECORD_READ_ONLY');await assertRestarted(f,saved);await command(f,current.id,'reopen');
 const invalid=structuredClone((await f.store.read()).state);invalid.sessions.find(s=>s.id===untouched.id).review.notes='Now explicitly touched';await assert.rejects(save(f,invalid,'touch-old-output'),/置信度/);
 assert.equal(confirmed.state.sessions.find(s=>s.id===old.id).review.status,'已确认');
});

test('mutation scope includes actual changed rows and tasks, never every untouched sibling or queued task',()=>{
 const before={tasks:[{id:'T',status:'待审核'},{id:'OTHER'}],sessions:[{id:'OLD',taskId:'T'},{id:'CURRENT',taskId:'T'},{id:'OTHER-ROW',taskId:'OTHER'}],aiTaskQueue:{entries:[{taskId:'T'},{taskId:'OTHER'}]}},after=structuredClone(before);after.sessions[1].review={notes:'changed'};after.aiTaskQueue.changed=true;
 const scope=workspaceMutationScope(after,before,historicalReadOnlyMetadata(null));assert.deepEqual([...scope.taskIds],[]);assert.deepEqual([...scope.sessionIds],['CURRENT']);assert.deepEqual([...scope.contextTaskIds],['T']);assert.equal(scope.scheduler,true);
});

for(const contract of ['review','scene'])test(`an explicit unsupported frozen ${contract} contract protects a confirmed non-ecommerce record`,async t=>{
 const f=await workspace(t),golden=fileURLToPath(new URL('./fixtures/historical-workspaces/0.11.38-unfinished/',import.meta.url));await f.store.close();await fs.cp(golden,f.dataDir,{recursive:true});await f.open();
 const before=await f.store.read(),id=before.state.sessions[0].id,confirmed=await command(f,id,'confirm');assert.equal(confirmed.state.sessions[0].review.status,'已确认');await f.store.close();
 const document=JSON.parse(await fs.readFile(path.join(f.dataDir,'workspace.json'),'utf8'));
 if(contract==='review'){const policy={version:0,mode:'synthetic-legacy-finalized'};document.state.tasks[0].reviewPolicy=policy;for(const row of document.state.sessions)row.reviewPolicy=structuredClone(policy);}
 else document.state.tasks[0].executionSnapshot={schemaVersion:0,contract:'synthetic-legacy-scene'};
 await fs.writeFile(path.join(f.dataDir,'workspace.json'),JSON.stringify(document));await f.open();const loaded=await f.store.read();assert.deepEqual(loaded.state,document.state);
 await assert.rejects(command(f,id,'reopen'),e=>e.code==='HISTORICAL_RECORD_READ_ONLY');
});

test('an older structured non-ecommerce confirmation with a still-supported contract remains editable',async t=>{
 const f=await workspace(t),golden=fileURLToPath(new URL('./fixtures/historical-workspaces/0.11.24-unfinished/',import.meta.url));await f.store.close();await fs.cp(golden,f.dataDir,{recursive:true});await f.open();
 const before=await f.store.read(),id=before.state.sessions[0].id;assert.equal(before.state.tasks[0].reviewPolicy,undefined);
 const confirmed=await command(f,id,'confirm');await assertRestarted(f,confirmed);const reopened=await command(f,id,'reopen');assert.notEqual(reopened.state.sessions[0].review.status,'已确认');await assertRestarted(f,reopened);
});

for(const mutation of ['save','review-command'])test(`a row-only ${mutation} validates its frozen parent review contract without validating untouched siblings`,async t=>{
 const f=await workspace(t),golden=fileURLToPath(new URL('./fixtures/historical-workspaces/0.11.38-unfinished/',import.meta.url));await f.store.close();await fs.cp(golden,f.dataDir,{recursive:true});
 const document=JSON.parse(await fs.readFile(path.join(f.dataDir,'workspace.json'),'utf8')),policy={version:0,mode:'synthetic-legacy-finalized'};document.state.tasks[0].reviewPolicy=policy;for(const row of document.state.sessions)row.reviewPolicy=structuredClone(policy);
 await fs.writeFile(path.join(f.dataDir,'workspace.json'),JSON.stringify(document));await f.open();const loaded=await f.store.read(),state=structuredClone(loaded.state);state.sessions[0].review.notes='Synthetic touched note';
 assert.throws(()=>validateWorkspace(state,loaded.catalog,loaded.state,{authenticateNewSnapshots:true}),/分级审核策略/);
 await assert.rejects(mutation==='save'?()=>save(f,state,'row-only-unsupported-policy'):()=>command(f,state.sessions[0].id,'pending',{notes:'Synthetic touched note'}),/分级审核策略/);assert.deepEqual(await f.store.read(),loaded);
});

const unsupportedContracts=[
 ['classification policy',(task,row)=>{task.classificationReviewPolicy='synthetic-legacy-classification';row.classificationReviewPolicy=task.classificationReviewPolicy;},/评价归类冻结口径/],
 ['classification association',(_task,row)=>{delete row.classificationReviewPolicy;},/评价归类冻结口径/],
 ['explicit row classification policy',(task,row)=>{delete task.classificationReviewPolicy;row.classificationReviewPolicy='synthetic-legacy-classification';},/评价归类冻结口径/],
 ['execution schema',task=>{task.executionSnapshot={schemaVersion:0,contract:SCENE_CONTRACT};},/任务执行快照/],
 ['execution contract',task=>{task.executionSnapshot={schemaVersion:SCENE_SCHEMA,contract:'synthetic-legacy-scene'};},/任务执行快照/],
];
for(const [contract,change,error]of unsupportedContracts)for(const mutation of ['save','review-command'])for(const action of ['pending','confirm'])test(`${mutation} ${action} rejects an unsupported ${contract} even without a scene registry`,async t=>{
 const f=await ecommerce(t);await f.store.close();const filename=path.join(f.dataDir,'workspace.json'),document=JSON.parse(await fs.readFile(filename,'utf8'));change(document.state.tasks[0],document.state.sessions[0]);
 await fs.writeFile(filename,JSON.stringify(document));await f.open();const loaded=await f.store.read(),row=loaded.state.sessions[0],originalBytes=await fs.readFile(filename);assert.deepEqual(loaded.state,document.state);assert.equal(loaded.state.sceneConfigurations,undefined);assert.equal(row.review.status,'待审核');
 const state=action==='pending'?markPending(loaded.state,row.id,'Synthetic pending review',at):saveInlineEcommerce(loaded.state,row.id,{},at,{confirm:true});
 const write=mutation==='save'?()=>save(f,state,'unsupported-contract-write'):()=>command(f,row.id,action==='confirm'?'ecommerce':'pending',action==='confirm'?{confirm:true}:{notes:'Synthetic pending review'});
 await assert.rejects(write,error);assert.deepEqual(await f.store.read(),loaded);assert.deepEqual(await fs.readFile(filename),originalBytes);
});

for(const mutation of ['save','review-command'])test(`${mutation} preserves supported missing classification markers through confirmation and restart`,async t=>{
 const f=await ecommerce(t,{policy:{enabled:false}});await f.store.close();const filename=path.join(f.dataDir,'workspace.json'),document=JSON.parse(await fs.readFile(filename,'utf8'));
 delete document.state.tasks[0].classificationReviewPolicy;delete document.state.sessions[0].classificationReviewPolicy;await fs.writeFile(filename,JSON.stringify(document));await f.open();const loaded=await f.store.read(),row=loaded.state.sessions[0];assert.deepEqual(loaded.state,document.state);assert.equal(loaded.state.tasks[0].executionSnapshot,undefined);
 const confirmed=mutation==='save'?await save(f,saveInlineEcommerce(loaded.state,row.id,{},at,{confirm:true}),'legacy-markers-confirm'):await command(f,row.id,'ecommerce',{confirm:true});
 assert.equal(confirmed.state.sessions[0].review.status,'已确认');assert.equal(confirmed.state.sessions[0].review.classification.schemaVersion,'rating-linked-v1');assert.equal(confirmed.state.tasks[0].classificationReviewPolicy,undefined);assert.equal(confirmed.state.sessions[0].classificationReviewPolicy,undefined);
 await assertRestarted(f,confirmed);const reopened=await command(f,row.id,'reopen');assert.notEqual(reopened.state.sessions[0].review.status,'已确认');await assertRestarted(f,reopened);
});

test('narrow row scope retains task deletion, membership and cross-row evidence guards',async t=>{
 const f=await ecommerce(t,{count:2}),before=await f.store.read(),[row,sibling]=before.state.sessions;
 for(const [name,change]of [
  ['delete-task',state=>{state.tasks=[];}],
  ['drop-membership',state=>{state.tasks[0].sessionIds=[row.id];}],
  ['reparent-row',state=>{state.sessions[0].taskId='MISSING';}],
  ['replace-review-policy',state=>{state.tasks[0].reviewPolicy.enabled=false;}],
  ['remove-classification-policy',state=>{delete state.tasks[0].classificationReviewPolicy;}],
 ]){const state=structuredClone(before.state);change(state);await assert.rejects(save(f,state,name),/关联|不存在|不可删除|缺少/);}
 const state=saveInlineEcommerce(before.state,row.id,{'EC-TARGET':{verdict:'不符合',reason:'Synthetic forged cross-row evidence'}},at);
 state.sessions.find(s=>s.id===row.id).review.drafts['EC-TARGET'].batchEvidence=[{sessionIds:[row.id,sibling.id],reason:'Synthetic unsupported group'}];
 await assert.rejects(save(f,state,'forged-batch-evidence'),/跨|组|比较|证据|归一|范围|比例/);assert.deepEqual((await f.store.read()).state,before.state);
});
