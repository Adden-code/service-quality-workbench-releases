import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {createWorkspaceStore} from '../server/workspace-store.mjs';
import {encodeWorkspaceArchive,decodeWorkspaceArchive} from '../server/workspace-archive.mjs';
import {createWorkspaceRestore} from '../server/workspace-restore.mjs';
import {upgradeBuiltinOnStartup} from '../server/startup-builtin-upgrade.mjs';
import {fixture as seedFixture} from './ec-target01121-fixtures.mjs';
import {reviewFixture01131} from './review01131-fixture.mjs';
import {saveInlineEcommerce} from '../public/ecommerce-inline-review.mjs';
import {createAiService} from '../server/ai-service.mjs';
import {prepareTaskDeletion} from '../server/task-deletion.mjs';
const golden=fileURLToPath(new URL('./fixtures/historical-workspaces/',import.meta.url));
const scratch=fileURLToPath(new URL('../outputs/service01139-20261204/storage-tests/',import.meta.url));
const manifest=JSON.parse(await fs.readFile(path.join(golden,'manifest.json'),'utf8'));
const sealedFixtures=manifest.fixtures.filter(f=>f.kind!=='unfinished');
const hash=x=>createHash('sha256').update(x).digest('hex');
async function fixture(t,version,options={}){
 await fs.mkdir(scratch,{recursive:true});const root=await fs.mkdtemp(path.join(scratch,'case-')),dataDir=path.join(root,'workspace');
 await fs.cp(path.join(golden,version),dataDir,{recursive:true});let store;
 t.after(async()=>{await store?.close();assert.ok(path.resolve(root).startsWith(scratch));await fs.rm(root,{recursive:true,force:true});});
 return{root,dataDir,original:JSON.parse(await fs.readFile(path.join(dataDir,'workspace.json'),'utf8')),open:async()=>store=await createWorkspaceStore({dataDir,...options})};
}
test('fixed cross-version fixtures match their hash manifest and historical source commits',async()=>{
 assert.deepEqual(sealedFixtures.map(f=>f.version),['0.11.24','0.11.30','0.11.33','0.11.38']);
 for(const f of manifest.fixtures){assert.match(f.commit,/^[a-f0-9]{40}$/);assert.equal(f.historicalValidatorPassed,true);for(const entry of f.files){const bytes=await fs.readFile(path.join(golden,entry.path));assert.equal(bytes.length,entry.size);assert.equal(hash(bytes),entry.sha256);}}
});
for(const {version}of sealedFixtures){
 for(const storageMode of ['single','sharded'])test(`${version} ${storageMode}: starts read-only without changing frozen content or generating receipts`,async t=>{
  const f=await fixture(t,version,{storageMode}),store=await f.open(),loaded=await store.read();
  assert.deepEqual(loaded.state.tasks,f.original.state.tasks);assert.deepEqual(loaded.state.sessions,f.original.state.sessions);assert.deepEqual(loaded.state.activity,f.original.state.activity);
  assert.deepEqual(loaded.historicalReadOnly.taskIds,f.original.state.tasks.map(r=>r.id));assert.deepEqual(loaded.historicalReadOnly.sessionIds,f.original.state.sessions.map(r=>r.id));
  const before=await fs.readFile(path.join(f.dataDir,'workspace.json'));await store.close();const restarted=await f.open();assert.equal((await restarted.read()).revision,loaded.revision);assert.deepEqual(await fs.readFile(path.join(f.dataDir,'workspace.json')),before);
 });
 test(`${version}: backup, real restore transaction and automatic seed upgrade preserve frozen records`,async t=>{
  const f=await fixture(t,version),store=await f.open(),before=await store.read();await store.validateIntegrity();
  const archive=await encodeWorkspaceArchive(f.dataDir),decoded=decodeWorkspaceArchive(archive.bytes);assert.deepEqual(decoded.document.state.sessions,f.original.state.sessions);
  const target=path.join(f.root,'restored');let restored=await createWorkspaceStore({dataDir:target});
  const seed=seedFixture();await restored.save({baseRevision:0,mutationId:'empty-target',state:{schemaVersion:1,businessMigrationVersion:1,tasks:[],sessions:[],activity:[]},catalog:seed.catalog});
  const manager=await createWorkspaceRestore({dataDir:target});t.after(async()=>{await restored?.close();await manager.close();});
  const staged=await manager.preflight(decoded);await manager.apply({staged,baseRevision:1,closeServices:async()=>restored.close(),openServices:async()=>{restored=await createWorkspaceStore({dataDir:target});}});
  const result=await restored.read();assert.deepEqual(result.state.tasks,before.state.tasks);assert.deepEqual(result.state.sessions,before.state.sessions);assert.deepEqual(result.historicalReadOnly,before.historicalReadOnly);
  const upgrade=await upgradeBuiltinOnStartup({store:restored,dataDir:target,catalogSeed:seed.catalog,sceneSeed:seed.newSeed,productVersion:'0.11.39'});assert.equal(upgrade.status,'upgraded',JSON.stringify(upgrade));
  const after=await restored.read();assert.deepEqual(after.state.tasks,before.state.tasks);assert.deepEqual(after.state.sessions,before.state.sessions);assert.deepEqual(after.state.activity,before.state.activity);assert.deepEqual(after.historicalReadOnly,before.historicalReadOnly);
  assert.equal((await upgradeBuiltinOnStartup({store:restored,dataDir:target,catalogSeed:seed.catalog,sceneSeed:seed.newSeed,productVersion:'0.11.39'})).status,'current');
 });
}
test('frozen historical writes and AI updates are blocked, while audited lifecycle operations remain available',async t=>{
 const f=await fixture(t,'0.11.38'),store=await f.open(),initial=await store.read(),id=initial.state.sessions[0].id,taskId=initial.state.tasks[0].id;
 for(const change of [s=>s.sessions[0].review.notes='changed',s=>s.sessions[0].review.status='待审核',s=>s.sessions[0].aiResults[0].reason='changed',s=>s.tasks[0].status='待审核']){
  const state=structuredClone(initial.state);change(state);await assert.rejects(store.save({baseRevision:initial.revision,mutationId:'blocked-'+hash(JSON.stringify(state)),state,catalog:initial.catalog}),e=>e.code==='HISTORICAL_RECORD_READ_ONLY');
 }
 await assert.rejects(store.reviewCommand({sessionId:id,mutationId:'reopen-history',expected:JSON.stringify(initial.state.sessions[0].review),action:'reopen',at:'2026-12-04T00:00:00Z'}),e=>e.code==='HISTORICAL_RECORD_READ_ONLY');
 await assert.rejects(store.updateAI(({state,catalog})=>{state.sessions[0].aiResults[0].reason='changed';return{state,catalog};}),e=>e.code==='HISTORICAL_RECORD_READ_ONLY');
 await store.updateTaskLifecycle([taskId],'archive',{actor:'Synthetic operator',now:'2026-12-04T00:00:00Z'});await store.updateTaskLifecycle([taskId],'restore',{actor:'Synthetic operator',now:'2026-12-04T00:01:00Z'});
 const result=await store.read();assert.deepEqual(result.state.sessions,initial.state.sessions);assert.equal(result.state.tasks[0].status,initial.state.tasks[0].status);assert.equal(result.state.tasks[0].lifecycle.events.length,2);assert.deepEqual(result.historicalReadOnly,initial.historicalReadOnly);
});
test('AI execution completed alone stays editable and current classification dependency gates still apply',async t=>{
 const f=await fixture(t,'0.11.33'),state=f.original.state,s=state.sessions[0];state.tasks[0].status='待审核';state.tasks[0].progress=0;s.review.status='待审核';s.review.completedAt=null;s.review.drafts={};s.review.history=[];delete s.review.classification;delete s.review.classificationHistory;
 await fs.writeFile(path.join(f.dataDir,'workspace.json'),JSON.stringify(f.original));const store=await f.open(),loaded=await store.read();assert.deepEqual(loaded.historicalReadOnly.sessionIds,[]);assert.deepEqual(loaded.historicalReadOnly.taskIds,[]);
 const invalid=structuredClone(loaded.state);invalid.sessions[0].review.status='已确认';invalid.sessions[0].review.completedAt='2026-12-04T00:00:00Z';invalid.sessions[0].review.drafts=Object.fromEntries(invalid.sessions[0].aiResults.map(r=>[r.ruleId,{...r,source:'AI接受'}]));
 await assert.rejects(store.save({baseRevision:loaded.revision,mutationId:'invalid-current-confirm',state:invalid,catalog:loaded.catalog}),/归类|分类/);
 loaded.state.sessions[0].review.notes='Synthetic editable note';const saved=await store.save({baseRevision:loaded.revision,mutationId:'edit-open',state:loaded.state,catalog:loaded.catalog});assert.equal(saved.state.sessions[0].review.notes,'Synthetic editable note');
 await assert.rejects(store.save({baseRevision:loaded.revision,mutationId:'stale-edit',state:loaded.state,catalog:loaded.catalog}),e=>e.status===409);
});
test('new current confirmation can complete beside incompatible frozen history',async t=>{
 const f=await fixture(t,'0.11.24'),store=await f.open(),old=await store.read(),modern=await reviewFixture01131();
 // Persist a modern unsealed record as an already received AI output, then reopen the store.
 modern.state.tasks[0].id='MODERN-TASK';modern.state.sessions[0].taskId='MODERN-TASK';modern.state.tasks[0].sessionIds=[modern.state.sessions[0].id];modern.state.tasks[0].importLineage.firstTaskId='MODERN-TASK';
 for(const event of modern.state.activity){event.taskId='MODERN-TASK';event.id='MODERN-'+event.id;}
 await store.putSource(modern.bytes,modern.state.tasks[0].source.name);await store.close();
 const document={...f.original,state:{...old.state,tasks:[...old.state.tasks,...modern.state.tasks],sessions:[...old.state.sessions,...modern.state.sessions],activity:[...old.state.activity,...modern.state.activity]}};
 await fs.writeFile(path.join(f.dataDir,'workspace.json'),JSON.stringify(document));const reopened=await f.open(),before=await reopened.read(),row=before.state.sessions.find(s=>s.taskId==='MODERN-TASK');
 const state=saveInlineEcommerce(before.state,row.id,{},'2026-12-04T00:00:00Z',{confirm:true,classification:{...row.sceneCapabilities.outputs.ecommerceClassification.value,reason:'Synthetic current review'}});
 const saved=await reopened.save({baseRevision:before.revision,mutationId:'modern-confirm',state,catalog:before.catalog});assert.equal(saved.state.sessions.find(s=>s.id===row.id).review.status,'已确认');assert.deepEqual(saved.state.sessions[0],old.state.sessions[0]);
});
for(const kind of ['orphan-session','missing-source','tampered-source'])test(`storage rejects ${kind} without altering source workspace`,async t=>{
 const f=await fixture(t,'0.11.24'),source=f.original.state.tasks[0].source;
 if(kind==='orphan-session'){f.original.state.sessions[0].taskId='missing';await fs.writeFile(path.join(f.dataDir,'workspace.json'),JSON.stringify(f.original));}
 if(kind==='missing-source')await fs.unlink(path.join(f.dataDir,'sources',source.sha256));
 if(kind==='tampered-source')await fs.writeFile(path.join(f.dataDir,'sources',source.sha256),'tampered');
 const bytes=await fs.readFile(path.join(f.dataDir,'workspace.json'));await assert.rejects(f.open(),/损坏|关联|原文件|来源/);assert.deepEqual(await fs.readFile(path.join(f.dataDir,'workspace.json')),bytes);
});
test('record shard hash and archive hash checks remain enforced',async t=>{
 const f=await fixture(t,'0.11.38',{storageMode:'sharded'}),store=await f.open();const archive=await encodeWorkspaceArchive(f.dataDir),bad=Buffer.from(archive.bytes);bad[bad.length-1]^=1;assert.throws(()=>decodeWorkspaceArchive(bad),/校验/);
 await store.close();const index=JSON.parse(await fs.readFile(path.join(f.dataDir,'workspace.json'),'utf8'));await fs.appendFile(path.join(f.dataDir,index.sessions[0].ref),' ');await assert.rejects(f.open(),/分片校验/);
});
test('frozen historical judgments must still reference existing frozen policy clauses',async t=>{
 const f=await fixture(t,'0.11.24');f.original.state.sessions[0].aiResults[0].referenceIds=['MISSING-POLICY'];await fs.writeFile(path.join(f.dataDir,'workspace.json'),JSON.stringify(f.original));await assert.rejects(f.open(),/依据|引用|关联/);
});
test('a confirmed row in an unfinished task retains its original AI run metadata',async t=>{
 const f=await fixture(t,'0.11.24');f.original.state.tasks[0].status='待审核';await fs.writeFile(path.join(f.dataDir,'workspace.json'),JSON.stringify(f.original));const store=await f.open(),before=await store.read();assert.deepEqual(before.historicalReadOnly.taskIds,[]);assert.equal(before.historicalReadOnly.sessionIds.length,1);
 await assert.rejects(store.updateAI(({state,catalog})=>{state.tasks[0].aiRun.modelId='rewritten-original-model';return{state,catalog};}),e=>e.code==='HISTORICAL_RECORD_READ_ONLY');
});
test('AI startup ignores frozen stale running state without invoking a provider or changing records',async t=>{
 const f=await fixture(t,'0.11.24'),task=f.original.state.tasks[0];task.aiStatus='running';task.aiRun.status='running';task.aiRun.completedAt=null;await fs.writeFile(path.join(f.dataDir,'workspace.json'),JSON.stringify(f.original));
 const store=await f.open(),before=await store.read(),ai=await createAiService({store,modelConfig:{getPrivate(){assert.fail('Historical startup must not access model settings');}},client:{}});try{assert.equal(ai.isBusy(),false);await ai.waitForIdle();assert.deepEqual(await store.read(),before);await assert.rejects(ai.start(task.id,'historical-restart'),e=>e.code==='HISTORICAL_RECORD_READ_ONLY');}finally{await ai.close();}
});
test('AI service does not reconstruct current native execution context for a frozen task',async t=>{
 const f=await fixture(t,'0.11.38'),store=await f.open();let reads=0;
 const facade={...store,read:async()=>{const doc=await store.read();doc.state.tasks[0].executionSnapshot={languageExecution:{mode:'synthetic-old-native-contract'}};return doc;},readNativeMaterial:async()=>{reads++;throw Error('Synthetic unavailable legacy interpreter');}};
 const ai=await createAiService({store:facade,modelConfig:{},client:{}});await ai.close();assert.equal(reads,0);
});
test('audited deletion does not revalidate another frozen task under newer business rules',async t=>{
 const f=await fixture(t,'0.11.24'),store=await f.open(),first=f.original.state.tasks[0].id;
 await store.updateTaskLifecycle([first],'void',{actor:'Synthetic admin',reason:'Synthetic lifecycle test',administratorConfirmed:true,now:'2026-12-04T00:00:00Z'});
 const loaded=await store.read(),task=structuredClone(loaded.state.tasks[0]),row=structuredClone(loaded.state.sessions[0]);task.id='RETAINED-HISTORY';task.status='已完成';delete task.lifecycle;task.sessionIds=['RETAINED-ROW'];task.importLineage.firstTaskId=task.id;row.id='RETAINED-ROW';row.taskId=task.id;
 const state={...loaded.state,tasks:[...loaded.state.tasks,task],sessions:[...loaded.state.sessions,row]},document={schemaVersion:1,revision:loaded.revision,state,catalog:loaded.catalog,mutations:[]};
 const next=prepareTaskDeletion(document,{taskId:first,confirmTaskId:first,actor:'Synthetic admin',reason:'Synthetic deletion',administratorConfirmed:true},{backupPath:'synthetic-before-delete.sqwb',at:'2026-12-04T00:01:00Z'});
 assert.deepEqual(next.state.sessions,[row]);assert.deepEqual(next.state.tasks,[task]);assert.equal(next.state.taskDeletionAudit[0].task.id,first);assert.match(next.state.taskDeletionAudit[0].snapshotSha256,/^[a-f0-9]{64}$/);
});
test('no-op business migration does not invoke current catalog semantics during storage reads',async t=>{
 const f=await fixture(t,'0.11.24');f.original.catalog.rules[0].ruleKind='synthetic-older-kind';await fs.writeFile(path.join(f.dataDir,'workspace.json'),JSON.stringify(f.original));const store=await f.open();assert.equal((await store.read()).catalog.rules[0].ruleKind,'synthetic-older-kind');
 const archive=decodeWorkspaceArchive((await encodeWorkspaceArchive(f.dataDir)).bytes);assert.equal(archive.document.catalog.rules[0].ruleKind,'synthetic-older-kind');
 const loaded=await store.read();await assert.rejects(store.save({baseRevision:loaded.revision,mutationId:'current-catalog-edit',state:loaded.state,catalog:loaded.catalog}),/规则.*类型|规则.*分类|目录|ruleKind/);
});
