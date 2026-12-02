import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_EFFECTIVE_REVIEW_POLICY,deriveAIDecision,normalizeReviewPolicy,isAIFinal,isFinalSession,isHumanChangedFinal,finalReviewSource,requiresHumanReview,defaultEffectiveBlockers,applyAIDecisions,returnToHumanReview} from '../public/ai-triage.mjs';
import {getSessionResults,saveReview,confirmReview,getDashboard} from '../public/domain.mjs';
import {validateTriageSession,validateTriageTask,validateReturnTransition} from '../server/triage-validation.mjs';
import {validateWorkspace} from '../server/workspace-validation.mjs';
import {saveClassificationReview} from '../public/ecommerce-classification-review.mjs';
import {calibrationPreview} from '../server/rule-calibration.mjs';
import {triagePolicyFields,readTriagePolicy,reviewRoutingSummary} from '../public/review-routing-ui.mjs';
import {buildTriageDiagnostics} from '../public/triage-diagnostics.mjs';
import {reviewCompletion} from '../public/review-flow.mjs';
import {taskExecution} from '../public/task-workbench.mjs';
import {setLocale} from '../public/i18n.mjs';
import {publishedFixture,serviceFixture} from './v21-runtime-fixtures.mjs';
const at='2026-12-02T08:00:00Z',ids=['EC-TIME','EC-TARGET','EC-TEXT','EC-STEPS','EC-PRIVACY'];
function fixture(){
 const reviewPolicy=structuredClone(DEFAULT_EFFECTIVE_REVIEW_POLICY),task={id:'T',name:'Synthetic default review',scene:'电商评论回复',mode:'manual',createdAt:at,progress:0,status:'待审核',source:{sha256:'a'.repeat(64)},sessionIds:['S'],reviewPolicy,basisSnapshot:{rules:ids.map(id=>({id,title:id,version:'V1',category:'质量',policyIds:[]})),policies:[]},aiRun:{id:'RUN',modelConfigFingerprint:'f'.repeat(64)}};
 const session={id:'S',externalId:'S',taskId:'T',scene:task.scene,startedAt:at,expectedRuleIds:ids,reviewPolicy:structuredClone(reviewPolicy),ecommerce:{},turns:[{id:1,role:'客服',text:'Synthetic response'}],aiExecution:{status:'completed',runId:'RUN',promptVersion:'synthetic-v1'},aiResults:ids.map(ruleId=>({ruleId,verdict:'符合',reason:'Synthetic checked reason',evidence:[1],referenceIds:[],evidenceQuotes:[{turnId:1,quote:'Synthetic response',role:'客服'}],confidence:.2,conflictsWith:[]})),sceneCapabilities:{outputs:{ecommerceClassification:{status:'completed',value:{evaluationType:'差评',vocKind:'substantive'},reason:'Synthetic negative comment',evidence:[]}}},review:{status:'待审核',reviewer:'Synthetic reviewer',drafts:{},history:[],notes:'',completedAt:null}};
 const state={tasks:[task],sessions:[session],activity:[]};applyAIDecisions(state,task,at);return{state,task,session};
}
function decision(session){session.aiDecision=deriveAIDecision(session,session.reviewPolicy,{at});}
test('new EC import defaults to v3 without rewriting an existing frozen v1/v2 task',()=>{
 const {state,catalog}=publishedFixture();assert.deepEqual(state.tasks[0].reviewPolicy,DEFAULT_EFFECTIVE_REVIEW_POLICY);assert.deepEqual(state.sessions[0].reviewPolicy,state.tasks[0].reviewPolicy);assert.doesNotThrow(()=>validateWorkspace(state,catalog));
 for(const old of [{version:1,enabled:false,confidenceThreshold:.9,calibrationStatus:'unvalidated'},{version:2,mode:'rule-calibrated',enabled:true,calibrationStatus:'per-rule',rules:[]}])assert.deepEqual(normalizeReviewPolicy(old),old);
 assert.throws(()=>normalizeReviewPolicy({...DEFAULT_EFFECTIVE_REVIEW_POLICY,confidenceThreshold:0}));
 assert.throws(()=>normalizeReviewPolicy({...DEFAULT_EFFECTIVE_REVIEW_POLICY,calibrationStatus:'validated'}));
});
for(const [verdict,status] of [['符合','PASS'],['不符合','FAIL'],['无法判定','UNCERTAIN']])test(`v3 ${verdict} is effective at completion without confidence, calibration or human confirmation`,()=>{
 const {state,task,session}=fixture();session.aiResults[1].verdict=verdict;delete session.aiResults[1].confidence;delete session.aiDecision;applyAIDecisions(state,task,at);
 assert.equal(session.aiDecision.status,status);assert.equal(isAIFinal(session),true);assert.equal(isFinalSession(session),true);assert.equal(requiresHumanReview(session),false);assert.equal(finalReviewSource(session),'ai_initial_effective');assert.equal(session.review.status,'待审核');assert.deepEqual(session.review.drafts,{});assert.equal(task.progress,100);assert.equal(task.status,'已完成');assert.ok(getSessionResults(session).every(r=>r.final));assert.equal(buildTriageDiagnostics(state).notAiFinal,0);
 validateTriageTask(task);validateTriageSession(session,task);
});
for(const [name,change] of [
 ['classification failed',s=>s.sceneCapabilities.outputs.ecommerceClassification.status='failed'],
 ['classification uncertain',s=>s.sceneCapabilities.outputs.ecommerceClassification.status='uncertain'],
 ['classification coercion',s=>s.sceneCapabilities.outputs.ecommerceClassification.coercion={requiresHumanReview:true}],
 ['classification unverified',s=>s.sceneCapabilities.outputs.ecommerceClassification.evidenceValidation={status:'unverified'}],
 ['result coercion',s=>s.aiResults[1].coercion={requiresHumanReview:true}],
 ['dependency coercion',s=>s.aiResults[1].sceneDependencies=[{coercion:{requiresHumanReview:true}}]],
 ['unverified evidence',s=>s.aiResults[1].evidenceValidation={status:'unverified'}],
 ['row failed',s=>s.aiExecution.status='failed'],
 ['missing check',s=>s.aiResults.pop()],
 ['running',s=>s.aiExecution.status='running'],
])test(`hard gate remains blocking: ${name}`,()=>{const {session}=fixture();change(session);decision(session);assert.ok(defaultEffectiveBlockers(session).length);assert.equal(isFinalSession(session),false);assert.equal(requiresHumanReview(session),true);});
test('audited harmless coercions do not force human review',()=>{const {session}=fixture();session.sceneCapabilities.outputs.ecommerceClassification.coercion={requiresHumanReview:false,changes:[{reasonCode:'extra-key-removed'}]};session.aiResults[1].coercion={requiresHumanReview:false};decision(session);assert.equal(isAIFinal(session),true);});
test('one human changed check takes effect immediately and retains all unchanged AI conclusions',()=>{
 const {state,session}=fixture(),next=saveReview(state,session.id,{ruleId:'EC-TEXT',verdict:'不符合',reason:'Synthetic human correction',evidence:[1],referenceIds:[]},at),row=next.sessions[0];
 assert.equal(row.review.status,'已暂存');assert.equal(row.review.completedAt,null);assert.equal(isAIFinal(row),false);assert.equal(isHumanChangedFinal(row),true);assert.equal(finalReviewSource(row),'human_changed');assert.equal(requiresHumanReview(row),false);assert.equal(row.review.history.length,1);assert.equal(Object.keys(row.review.drafts).length,1);assert.equal(getSessionResults(row).filter(r=>r.final).length,5);assert.equal(next.tasks[0].progress,100);assert.equal(reviewCompletion(next,{reviewTaskId:'T'}).humanChanged,1);assert.equal(taskExecution(next,next.tasks[0]).humanChanged,1);validateTriageSession(row,next.tasks[0]);
});
test('optional confirmation has a separate source and never masks a changed verdict',()=>{
 const {state,session}=fixture(),confirmed=confirmReview(state,session.id,at);assert.equal(finalReviewSource(confirmed.sessions[0]),'human_confirmed');assert.equal(confirmed.sessions[0].review.status,'已确认');assert.equal(Object.keys(confirmed.sessions[0].review.drafts).length,5);validateTriageSession(confirmed.sessions[0],confirmed.tasks[0]);
 const changed=saveReview(state,session.id,{ruleId:'EC-TEXT',verdict:'不符合',reason:'Human correction',evidence:[1],referenceIds:[]},at),after=confirmReview(changed,session.id,at);assert.equal(finalReviewSource(after.sessions[0]),'human_changed');
});
test('classification change blocks only until the affected steps verdict is explicitly selected',()=>{
 const {state,session}=fixture(),changed=saveClassificationReview(state,session.id,{evaluationType:'好评正向',vocKind:'none',reason:'Synthetic classification correction'},at);
 assert.equal(isFinalSession(changed.sessions[0]),false);assert.ok(defaultEffectiveBlockers(changed.sessions[0]).includes('classification_reselection_required'));
 const selected=saveReview(changed,session.id,{ruleId:'EC-STEPS',verdict:'不适用',reason:'Synthetic explicit steps selection',evidence:[],referenceIds:[]},at);assert.equal(isHumanChangedFinal(selected.sessions[0]),true);assert.equal(Object.keys(selected.sessions[0].review.drafts).length,1);assert.equal(getSessionResults(selected.sessions[0]).length,5);
});
test('a hard-gated result requires its own human resolution; unrelated changes do not bypass the gate',()=>{
 const {state,session}=fixture();session.aiResults[1].evidenceValidation={version:1,status:'unverified',rejectedQuotes:[]};decision(session);
 const unrelated=saveReview(state,session.id,{ruleId:'EC-TEXT',verdict:'不符合',reason:'Another issue',evidence:[1],referenceIds:[]},at);assert.equal(isFinalSession(unrelated.sessions[0]),false);
 const resolved=saveReview(unrelated,session.id,{ruleId:'EC-TARGET',verdict:'不符合',reason:'Manually verified original',evidence:[1],referenceIds:[]},at);assert.equal(finalReviewSource(resolved.sessions[0]),'human_changed');validateTriageSession(resolved.sessions[0],resolved.tasks[0]);
});
test('return-to-review supports effective FAIL and prevents silent re-finalization',()=>{
 const {state,session}=fixture();session.aiResults[1].verdict='不符合';decision(session);const next=returnToHumanReview(state,{sessionIds:['S'],reason:'Synthetic doubt',reviewer:'Synthetic auditor',now:at});assert.equal(isFinalSession(next.sessions[0]),false);assert.equal(next.sessions[0].review.returnHistory.length,1);validateTriageSession(next.sessions[0],next.tasks[0]);validateReturnTransition(session,next.sessions[0]);
});
test('unconfirmed effective AI conclusions do not enter independent calibration gold pairs',()=>{
 const {state,task,session}=fixture();const otherTask={...structuredClone(task),id:'T2',source:{sha256:'b'.repeat(64)},sessionIds:['S2']},other={...structuredClone(session),id:'S2',externalId:'S2',taskId:'T2',turns:[{id:1,role:'客服',text:'Different synthetic response'}]};state.tasks.push(otherTask);state.sessions.push(other);
 assert.throws(()=>calibrationPreview(state,{trainingTaskIds:['T'],validationTaskIds:['T2']}),/本轮人工确认/);
});
test('policy UI offers reversible modes with bilingual source labels and no empty confidence threshold',()=>{
 const root={querySelector:s=>s==='#triage-mode'?{value:'default-effective'}:null};assert.deepEqual(readTriagePolicy(root),DEFAULT_EFFECTIVE_REVIEW_POLICY);
 for(const locale of ['zh','en']){setLocale(locale);const html=triagePolicyFields(DEFAULT_EFFECTIVE_REVIEW_POLICY,{allowDefaultEffective:true}),{session}=fixture();assert.match(html,/value="manual"/);assert.match(html,/value="rule-calibrated"/);assert.doesNotMatch(html,/NaN|triage-threshold/);assert.match(reviewRoutingSummary(session),locale==='en'?/AI initial effective \(unconfirmed\)/:/AI初判生效（未确认）/);if(locale==='en')assert.doesNotMatch(html,/[\u4e00-\u9fff]/);}setLocale('zh');
});
test('durable AI completion persists the v3 decision and survives read/validation with zero human operations',async t=>{
 const f=await serviceFixture(t,{inspect:async()=>({results:ids.filter(id=>id!=='EC-TIME').map(ruleId=>({ruleId,verdict:ruleId==='EC-TEXT'?'不符合':'符合',reason:'Synthetic durable review',evidence:[2],referenceIds:[]})),modelId:'fixture'})});
 await f.ai.start(f.taskId,'synthetic-default-policy');await f.ai.waitForIdle();const doc=await f.store.read(),s=doc.state.sessions[0];assert.equal(s.aiExecution.status,'completed',JSON.stringify(s.aiExecution));assert.equal(finalReviewSource(s),'ai_initial_effective');assert.equal(s.review.status,'待审核');assert.equal(doc.state.tasks[0].progress,100);assert.equal(getDashboard(doc.state,{period:'all'}).reviewedCount,1);assert.doesNotThrow(()=>validateWorkspace(doc.state,doc.catalog));
});
