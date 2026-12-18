import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createReportJobs} from '../server/report-jobs.mjs';
import {applyAIDecisions,finalReviewSource,getReviewPresentation} from '../public/ai-triage.mjs';
import {saveReview,confirmReview} from '../public/domain.mjs';
import {createBusinessDeliverySnapshot,buildBusinessDeliveryXlsx} from '../public/business-delivery.mjs';
import {defaultScenePackage,resolveSceneRuntime} from '../public/scene-configuration.mjs';
import {readXlsx} from '../public/io.mjs';
import {publishedFixture,sourceRow} from './v21-runtime-fixtures.mjs';
import {reportFixture} from './business-report-fixtures.mjs';

const now='2026-12-15T04:00:00Z';
function fixture(rows,configured=false,calibrated=false){
 const {state}=publishedFixture(rows.map(row=>sourceRow({row}))),task=state.tasks[0];
 task.aiRun={id:'SYNTHETIC-RUN',modelConfigFingerprint:'synthetic-model'};
 if(configured){
  const pkg=defaultScenePackage({id:task.scene,name:task.scene,engine:'ecommerce'},task.basisSnapshot);
  pkg.configuration.executionMode='configured';pkg.template.renderMode='configured';
  task.executionSnapshot={configuration:pkg.configuration,template:pkg.template,runtime:resolveSceneRuntime(pkg.configuration)};
 }
 if(calibrated){
  const rules=task.basisSnapshot.rules.map(rule=>({ruleId:rule.id,ruleVersion:rule.version,calibrationId:'synthetic-'+rule.id,modelFingerprint:task.aiRun.modelConfigFingerprint,promptVersion:'synthetic-v1',pairCount:30,correctCount:28}));
  task.reviewPolicy={version:2,mode:'rule-calibrated',enabled:true,calibrationStatus:'per-rule',rules,sampling:{rate:.05,minimum:5,scope:'rule-batch',method:'seeded-rank-v1'}};
  state.ruleCalibrations={records:rules.map(rule=>({id:rule.calibrationId,enabled:true}))};
 }
 for(const session of state.sessions){
  const turn=session.turns[0];
  session.reviewPolicy=structuredClone(task.reviewPolicy);
  session.aiExecution={status:'completed',runId:task.aiRun.id,promptVersion:'synthetic-v1'};
  session.aiResults=task.basisSnapshot.rules.map(rule=>({ruleId:rule.id,verdict:'符合',reason:'Synthetic evidence checked',referenceIds:[...(rule.policyIds||[])],evidence:[turn.id],evidenceQuotes:[{turnId:turn.id,role:turn.role,quote:turn.text}],confidence:.99,conflictsWith:[]}));
 }
 return state;
}
const snapshotOf=state=>createBusinessDeliverySnapshot(state,{taskId:state.tasks[0].id,now});
const change=(state,id)=>saveReview(state,id,{ruleId:'EC-TEXT',verdict:'不符合',reason:'Synthetic correction',evidence:[1],referenceIds:[]},now);
const expected={
 zh:{ai_initial_effective:'AI初判生效（未确认）',ai:'AI 终局',human_confirmed:'人工确认',human_changed:'人工改判',pending:'待人工处理'},
 en:{ai_initial_effective:'AI initial effective (unconfirmed)',ai:'AI final',human_confirmed:'Human confirmed',human_changed:'Human modified',pending:'Pending human'}
};
async function verifyExport(snapshot,state,language){
 const before=JSON.stringify(snapshot),en=language==='en',configured=Boolean(snapshot.executionSnapshot);
 const sheets=await readXlsx(await buildBusinessDeliveryXlsx(snapshot,{}, {language}));
 const main=sheets[en?configured?'Inspection details':'Inspection Details':'检核明细'],audit=sheets[en?'Result provenance':'判定来源与分流'],guide=sheets[en?'Field Guide':'字段说明'];
 const header=main[configured?1:0],label=en?'Result source':'结果来源',column=header.indexOf(label);
 assert.ok(column>=0,header.join(' | '));assert.equal(header.filter(h=>h===label).length,1);
 const guideEntry=guide.find(row=>row[0]===String(column+1));
 assert.deepEqual(guideEntry.slice(1,3),['结果来源','Result source']);
 for(const value of Object.values(expected[language]))assert.ok(guideEntry[3].includes(value),guideEntry[3]);
 assert.equal(main.length,state.sessions.length+2);
 const taskIndex=header.indexOf(en?'Inspection task ID':'质检任务ID'),idIndex=header.indexOf(en?'Original conversation ID':'原会话ID');
 const byId=new Map();
 for(const row of main.slice(2)){
  const session=state.sessions.find(s=>s.taskId===row[taskIndex]&&s.externalId===row[idIndex]);
  assert.ok(session);const source=finalReviewSource(session)||'pending';
  assert.equal(row[column],expected[language][source]);
  assert.equal(row[column],audit.find(a=>a[0]===session.id&&a[1]===session.externalId)?.[2]);
  if(getReviewPresentation(session,state.tasks[0]).needsReview)assert.equal(row[column],expected[language].pending);
  byId.set(session.id,row[column]);
 }
 assert.equal(byId.size,state.sessions.length);assert.equal(JSON.stringify(snapshot),before);
 return byId;
}

for(const configured of [false,true])test('EC '+(configured?'configured':'legacy')+' mixed batch reflects human changes on regeneration, preserves frozen exports and blockers',async()=>{
 let state=fixture([21,3,17,9,7,35],configured);
 const [effective,confirmed,changed,risk,failed,changedThenConfirmed]=state.sessions;
 risk.aiResults.find(x=>x.ruleId==='EC-TARGET').evidenceValidation={status:'unverified'};
 failed.aiExecution.status='failed';failed.aiResults=[];
 applyAIDecisions(state,state.tasks[0],now);
 state=confirmReview(state,confirmed.id,now);
 state=change(state,changed.id);
 state=confirmReview(change(state,changedThenConfirmed.id),changedThenConfirmed.id,now);
 assert.deepEqual(state.sessions.map(finalReviewSource),['ai_initial_effective','human_confirmed','human_changed',null,null,'human_changed']);
 const original=snapshotOf(state),updated=change(state,effective.id),regenerated=snapshotOf(updated);
 for(const language of ['zh','en']){
  const first=await verifyExport(original,state,language),next=await verifyExport(regenerated,updated,language);
  assert.equal(first.get(effective.id),expected[language].ai_initial_effective);assert.equal(next.get(effective.id),expected[language].human_changed);
  assert.deepEqual(await verifyExport(original,state,language),first);
 }
});

test('EC calibrated batch reports only fully exempt conversations as AI final, including mandatory sampling in both languages',async()=>{
 const state=fixture(Array.from({length:30},(_,i)=>3+i),true,true);
 applyAIDecisions(state,state.tasks[0],now);
 assert.ok(state.sessions.some(s=>finalReviewSource(s)==='ai'));
 assert.ok(state.sessions.some(s=>s.calibrationAssignments.some(x=>x.sampled)&&finalReviewSource(s)===null));
 const before=JSON.stringify(state),snapshot=snapshotOf(state);
 for(const language of ['zh','en'])await verifyExport(snapshot,state,language);
 assert.equal(JSON.stringify(state),before);
});

test('01140 an uninspected conversation is neither effective nor a pending human decision',async()=>{
 const {state}=publishedFixture();
 const snapshot=createBusinessDeliverySnapshot(state,{taskId:state.tasks[0].id,conclusionMode:'combined'});
 assert.equal(snapshot.records[0].routing.status,'NOT_RUN');
 for(const language of ['en','zh']){
  const output=await readXlsx(await buildBusinessDeliveryXlsx(snapshot,{}, {language})),en=language==='en';
  const main=output[en?'Inspection Details':'检核明细'],audit=output[en?'Result provenance':'判定来源与分流'];
  const index=main[0].indexOf(en?'Result source':'结果来源');
  assert.equal(main[2][index],en?'No result yet':'尚无结果');
  assert.equal(audit[1][2],main[2][index]);
  assert.equal(snapshot.records[0].routing.needsReview,false);
 }
});

test('EC exports never promote historical references to a current human confirmation without routing metadata',async()=>{
 const {snapshot}=reportFixture(),before=JSON.stringify(snapshot);
 for(const language of ['zh','en']){
  const sheets=await readXlsx(await buildBusinessDeliveryXlsx(snapshot,{}, {language}));
  const main=sheets[language==='en'?'Inspection Details':'检核明细'];
  assert.equal(main[2].at(-1),expected[language].human_confirmed);
  assert.equal(main[3].at(-1),language==='en'?'Not recorded':'未记录');
  assert.equal(sheets[language==='en'?'Result provenance':'判定来源与分流'],undefined);
 }
 assert.equal(JSON.stringify(snapshot),before);
});

test('new EC job reflects the override after restart without changing any old job files',async t=>{
 const root=path.resolve('outputs','ec-source-tests');
 await fs.mkdir(root,{recursive:true});
 const dataDir=await fs.mkdtemp(path.join(root,'job-'));
 const initial=fixture([3]),task=initial.tasks[0],id=initial.sessions[0].id;
 applyAIDecisions(initial,task,now);
 let state=initial,service;
 t.after(async()=>{await service?.close();assert.equal(path.dirname(path.resolve(dataDir)),root);await fs.rm(dataDir,{recursive:true,force:true});});
 const store={read:async()=>({state:structuredClone(state),revision:state===initial?1:2,initialized:true})};
 const modelConfig={getPrivate:()=>({configured:true,connectionTested:true,baseUrl:'http://synthetic.invalid/v1',model:'fixture',authMode:'none'})};
 const client={async enrichBusinessReport({kind,input}){
  if(kind==='translation')return {items:input.items.map(item=>/\p{Script=Han}/u.test(item.text)
   ?{id:item.id,isTargetLanguage:true,detectedLanguage:'zh',translation:item.text}
   :{id:item.id,isTargetLanguage:false,detectedLanguage:'en',translation:'合成历史备注'})};
  if(kind==='caseHighlights')return {cases:input.candidates.slice(0,input.limit).map(item=>({id:item.id,score:4,commentary:'合成点评',quote:item.reply}))};
  if(kind==='issueClusters')return {clusters:[{label:'合成问题',summary:'合成摘要',action:'合成建议',memberIds:input.records.map(item=>item.id)}]};
  return {items:input.records.map(item=>({id:item.id,valid:true,scene:'合成场景',painPoint:'合成问题',reason:'合成依据',evidenceQuote:item.comment}))};
 }};
 const open=()=>createReportJobs({dataDir,store,modelConfig,client,retryDelayMs:1});
 async function create(jobId){
  const job=await service.create({taskId:task.id,jobId});assert.equal(job.id,jobId);
  await service.waitForIdle();return service.getResult(jobId);
 }
 const oldFolder=path.join(dataDir,'report-jobs','initial-export');
 async function oldBytes(){return Promise.all((await fs.readdir(oldFolder)).sort().map(async name=>[name,await fs.readFile(path.join(oldFolder,name))]));}
 service=await open();
 const first=await create('initial-export'),before=await oldBytes();
 await service.close();state=change(state,id);service=await open();
 const next=await create('changed-export'),saved=await service.getResult('initial-export');
 for(const result of [first,next])assert.equal(result.job.status,'completed',JSON.stringify(result.enrichment.warnings));
 assert.deepEqual(saved.snapshot,first.snapshot);
 assert.notEqual(next.job.snapshotFingerprint,first.job.snapshotFingerprint);
 for(const language of ['zh','en']){
  assert.equal((await verifyExport(saved.snapshot,initial,language)).get(id),expected[language].ai_initial_effective);
  assert.equal((await verifyExport(next.snapshot,state,language)).get(id),expected[language].human_changed);
 }
 assert.deepEqual(await oldBytes(),before);
});
