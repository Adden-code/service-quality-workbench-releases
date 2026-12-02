import test from 'node:test';
import assert from 'node:assert/strict';
import {readableTimeReason,readableTargetReason,readableDuplicateReason} from '../public/ecommerce-readable-reason.mjs';
import {builtinDisplayName} from '../public/builtin-display-en.mjs';
import {sceneReportFixture} from './scene-report-fixtures.mjs';
import {buildSceneReportHtml} from '../public/scene-delivery.mjs';
import {createBusinessDeliverySnapshot} from '../public/business-delivery.mjs';
import {deriveAIDecision,DEFAULT_EFFECTIVE_REVIEW_POLICY} from '../public/ai-triage.mjs';
import {reviewFixture01131,REVIEW_AT} from './review01131-fixture.mjs';
import {triageMetrics,resultProvenanceSheet} from '../public/triage-export.mjs';
import {saveInlineEcommerce} from '../public/ecommerce-inline-review.mjs';
import {englishResultSource} from '../public/report-english-delivery.mjs';
import {taskExecutionPage} from '../public/task-execution-page.mjs';
import {setLocale} from '../public/i18n.mjs';

test('native program reasons show concise bilingual facts without changing those facts',()=>{
 const facts={elapsedMs:12.41456789*3600000,thresholdHours:24,outcome:'pass',replyStatus:'replied'},copy=structuredClone(facts);
 for(const lang of ['zh','en']){
  const reason=readableTimeReason(facts,'符合',lang);assert.match(reason,/12\.41/);assert.match(reason,/24\.00/);assert.match(reason,lang==='en'?/Pass/:/判定符合/);assert.doesNotMatch(reason,/[{}]|elapsedMs|thresholdHours|12\.414/);
  const duplicate=readableDuplicateReason({sessionIds:['S1','S2','S3'],minimumSimilarity:.87456,threshold:.85},lang);assert.match(duplicate,/0\.87 ≥ 0\.85/);
  const target=readableTargetReason('Synthetic semantic rationale.',{duplicateReasons:[duplicate]},lang);assert.match(target,/Synthetic semantic rationale/);assert.doesNotMatch(target,/[{}]|comparisonStatus/);
  assert.match(readableTargetReason('Reason',{pendingBlocks:1},lang),lang==='en'?/incomplete/:/未完成/);
 }assert.deepEqual(facts,copy);
});
test('standard names resolve both current ruleCounts keys and frozen legacy names',()=>{
 for(const [id,name,en] of [['EC-TARGET','针对性及批次重复','Reply targeting'],['EC-STEPS','操作步骤结构','Reply structure'],['EC-PRIVACY','公开回复隐私','Reply compliance'],['EC-TARGET','模板化回复','Reply targeting']])assert.equal(builtinDisplayName({ruleId:id,name,count:5}),en);
 assert.equal(builtinDisplayName({id:'EC-TARGET',title:'Custom unrelated name'}),null);
});
test('report presentation removes pending cards while retaining frozen blocked and undetermined data',()=>{
 const {snapshot,enrichment}=sceneReportFixture('ecommerce',3);enrichment.vocItems=[];snapshot.records.forEach(r=>r.evaluationType='好评正向');
 snapshot.executionSnapshot.configuration.aggregatePolicy='legacy';
 snapshot.records[0].routing={needsReview:true};snapshot.records[0].final.forEach(r=>{r.source='pending_human';r.verdict='待判定';});
 snapshot.records[1].final.forEach(r=>{r.source='ai_final';r.verdict='无法判定';});
 for(const language of ['zh','en']){const html=buildSceneReportHtml(snapshot,enrichment,{language});assert.doesNotMatch(html,language==='en'?/Still requiring human review/:/仍需人工处理/);assert.doesNotMatch(html,/pending-review-warning/);assert.equal(snapshot.records[0].routing.needsReview,true);assert.equal(snapshot.records[1].final[0].verdict,'无法判定');assert.doesNotMatch(html,/Without a determined verdict|未形成确定结论/);}
});
test('effective AI, human override and hard blockers remain distinct in report snapshots',async()=>{
 const {state}=await reviewFixture01131();const task=state.tasks[0],s=state.sessions[0];task.reviewPolicy=structuredClone(DEFAULT_EFFECTIVE_REVIEW_POLICY);s.reviewPolicy=structuredClone(task.reviewPolicy);s.aiDecision=deriveAIDecision(s,s.reviewPolicy,{at:REVIEW_AT,basis:task.basisSnapshot});
 const before=structuredClone(state),ai=createBusinessDeliverySnapshot(state,{taskId:task.id,now:REVIEW_AT});assert.equal(ai.records[0].routing.resultSource,'ai_initial_effective');assert.equal(ai.metrics.determinate,1);assert.equal(ai.metrics.pendingHumanCount,0);assert.equal(triageMetrics(ai.records).aiInitialEffectiveCount,1);assert.match(JSON.stringify(resultProvenanceSheet(ai,'en')),/AI initial effective/);assert.deepEqual(state,before);
 const edited=saveInlineEcommerce(state,s.id,{'EC-TEXT':{verdict:'不符合',reason:'Synthetic meaningful error'}},REVIEW_AT);const human=createBusinessDeliverySnapshot(edited,{taskId:task.id,now:REVIEW_AT});assert.equal(human.records[0].routing.resultSource,'human_changed');assert.equal(human.records[0].finalOverall,'不通过');assert.equal(human.metrics.humanChangedCount,1);assert.match(human.records[0].summary,/人工改判/);assert.doesNotMatch(human.records[0].summary,/AI初判/);assert.equal(englishResultSource('human_changed'),'Human modified');
 s.aiResults[0].rawValidation={status:'unverified-quote'};const blocked=createBusinessDeliverySnapshot(state,{taskId:task.id,now:REVIEW_AT});assert.equal(blocked.metrics.pendingHumanCount,1);assert.equal(blocked.metrics.determinate,0);
 const initial=createBusinessDeliverySnapshot(state,{taskId:task.id,now:REVIEW_AT,conclusionMode:'ai'});assert.equal(initial.metrics.determinate,1);assert.equal(initial.records[0].finalOverall,'通过');
});
test('paged execution details expose all three effective sources without expanding workspace payload',()=>{
 const task={id:'T',aiQueue:{},reviewPolicy:DEFAULT_EFFECTIVE_REVIEW_POLICY},ui={executionPages:{T:{offset:0,total:3,rows:['ai_initial_effective','human_confirmed','human_changed'].map((resultSource,i)=>({sessionId:`S${i}`,sourceRow:i+2,status:'completed',resultSource}))}}};
 try{for(const lang of ['zh','en']){setLocale(lang);const html=taskExecutionPage(task,ui);assert.equal((html.match(/execution-result-source/g)||[]).length,3);assert.match(html,lang==='en'?/Human modified/:/人工改判/);assert.match(html,lang==='en'?/AI initial effective \(unconfirmed\)/:/AI初判生效（未确认）/);}}finally{setLocale('zh');}
});

