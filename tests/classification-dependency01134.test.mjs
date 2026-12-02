import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewFixture01131,REVIEW_AT} from './review01131-fixture.mjs';
import {classificationDependentRuleIds} from '../public/ecommerce-timing-policy.mjs';
import {classificationReviewForm,classificationNeedsJudgment,classificationChangePreview,classificationReselectionGuidance,classificationCoercionNotice,saveClassificationReview,syncClassificationChangePreview} from '../public/ecommerce-classification-review.mjs';
import {inlineDrafts,inlineEcommerceView,saveInlineEcommerce,inlineNeedsReselection,focusClassificationDependentCard} from '../public/ecommerce-inline-review.mjs';
import {setLocale,getLocale,translateError} from '../public/i18n.mjs';
import {DEFAULT_EFFECTIVE_REVIEW_POLICY} from '../public/default-effective-review.mjs';
import {applyAIDecisions,isFinalSession,finalReviewSource} from '../public/ai-triage.mjs';
import {validateWorkspace} from '../server/workspace-validation.mjs';

const packet={evaluationType:'无效评价',vocKind:'none',reason:'Synthetic classification correction'};
const later='2026-12-01T09:01:00+08:00';

test('every human classification policy depends only on STEPS, including legacy calendar and invalid boundaries',async()=>{
 const {state}=await reviewFixture01131(),s=state.sessions[0];
 for(const timing of [{mode:'calendar'},{mode:'elapsed',policyVersion:'ec-first-reply-fixed24-v1'},undefined]){
  const basis={executionProfile:'ec-business-v1',businessProfile:{timing}},before=structuredClone(state);
  s.review.drafts=Object.fromEntries(s.aiResults.map(d=>[d.ruleId,{...d,source:'AI接受'}]));
  const inputs=structuredClone(s),next=saveClassificationReview(state,s.id,packet,REVIEW_AT),row=next.sessions[0];
  assert.deepEqual(classificationDependentRuleIds(row,basis),['EC-STEPS']);
  for(const rule of ['EC-TIME','EC-TARGET']){assert.equal(classificationNeedsJudgment(row,rule),false);assert.deepEqual(row.review.drafts[rule],inputs.review.drafts[rule]);}
  assert.equal(row.review.drafts['EC-STEPS'],undefined);assert.equal(classificationNeedsJudgment(row,'EC-STEPS'),true);
  assert.deepEqual(row.aiResults,inputs.aiResults);assert.deepEqual(row.sceneCapabilities,inputs.sceneCapabilities);assert.deepEqual(row.ecommerce,inputs.ecommerce);assert.deepEqual(state.tasks,before.tasks);
 }
});

test('changed classification needs explicit verdict selection, not a note; saving once clears only STEPS',async()=>{
 const {state,ui,catalog}=await reviewFixture01131(),id=state.sessions[0].id;
 const changed=saveClassificationReview(state,id,packet,REVIEW_AT),s=changed.sessions[0];
 assert.equal(inlineNeedsReselection(s,'EC-STEPS',{'EC-STEPS':{reason:'Synthetic note only'}}),true);
 assert.throws(()=>saveInlineEcommerce(changed,id,{'EC-STEPS':{reason:'Synthetic note only'}},later),/操作步骤结构/);
 const html=inlineEcommerceView(changed,s,{...ui,resultFilter:'问题项'});
 assert.deepEqual([...html.matchAll(/data-inline-rule="([^"]+)"/g)].map(m=>m[1]),['EC-STEPS']);
 assert.equal((html.match(/data-classification-reselection/g)||[]).length,1);assert.match(html,/<details open><summary>依据与证据/);
 const edits={'EC-STEPS':{verdict:'符合',reason:'Synthetic explicit human choice'}};
 assert.doesNotMatch(inlineEcommerceView(changed,s,{...ui,ecInlineDrafts:{[id]:edits}}),/data-classification-reselection/);
 const next=saveInlineEcommerce(changed,id,edits,later);
 assert.equal(classificationNeedsJudgment(next.sessions[0],'EC-STEPS'),false);assert.doesNotThrow(()=>validateWorkspace(next,catalog,changed));
});

test('reason-only resave preserves selected steps, returning to AI classification requires a new selection',async()=>{
 const {state}=await reviewFixture01131(),id=state.sessions[0].id;
 const changed=saveClassificationReview(state,id,packet,REVIEW_AT);
 const selected=saveInlineEcommerce(changed,id,{'EC-STEPS':{verdict:'符合',reason:'Synthetic explicit selection'}},later);
 const resaved=saveClassificationReview(selected,id,{...packet,reason:'Synthetic clarified reason'},'2026-12-01T09:02:00+08:00');
 assert.deepEqual(resaved.sessions[0].review.drafts['EC-STEPS'],selected.sessions[0].review.drafts['EC-STEPS']);assert.equal(classificationNeedsJudgment(resaved.sessions[0],'EC-STEPS'),false);
 const returned=saveClassificationReview(resaved,id,{evaluationType:'好评正向',vocKind:'none',reason:'Synthetic return to AI'},'2026-12-01T09:03:00+08:00').sessions[0];
 assert.equal(returned.review.classification.changed,false);assert.equal(classificationNeedsJudgment(returned,'EC-STEPS'),true);assert.equal(returned.review.drafts['EC-STEPS'],undefined);
});

test('failed rows also require reselection after a genuine change; confirmed history renders without mutation',async()=>{
 const {state,ui,catalog}=await reviewFixture01131({status:'failed'}),id=state.sessions[0].id;
 const next=saveClassificationReview(state,id,packet,REVIEW_AT);assert.equal(classificationNeedsJudgment(next.sessions[0],'EC-STEPS'),true);
 const edits=Object.fromEntries(inlineDrafts(next,next.sessions[0]).map(d=>[d.ruleId,{verdict:'符合',reason:'Synthetic independent check'}]));
 const confirmed=saveInlineEcommerce(next,id,edits,later,{confirm:true}),before=structuredClone(confirmed);
 classificationReviewForm(confirmed.sessions[0]);inlineEcommerceView(confirmed,confirmed.sessions[0],ui);assert.deepEqual(confirmed,before);assert.equal(classificationNeedsJudgment(confirmed.sessions[0],'EC-STEPS'),false);assert.doesNotThrow(()=>validateWorkspace(confirmed,catalog,next));
});

test('live bilingual preview names the old and new type/voice, stays beside save and preserves draft reason',async()=>{
 const {state}=await reviewFixture01131(),s=state.sessions[0],before=structuredClone(state),locale=getLocale();
 try{for(const language of ['zh','en']){setLocale(language);
  const draft={evaluationType:'好评负向',vocKind:'substantive',reason:'Synthetic unsaved reason'};
  const message=classificationChangePreview(s,draft);assert.match(message,language==='zh'?/无负面声音.*负面声音-实质问题.*操作步骤结构/:/No negative feedback.*Negative feedback.*Reply structure/);assert.doesNotMatch(message,/EC-STEPS|EC-TIME|EC-TARGET/);
  const html=classificationReviewForm(s,draft);assert.match(html,/data-act="ec-classification-save"[^]*?<\/button><p id="ec-classification-impact"/);assert.match(html,/Synthetic unsaved reason/);assert.equal((html.match(/<optgroup /g)||[]).length,1);
  assert.doesNotMatch(html,/分类纠正后，时效|统一 24 小时时效保持原判|classification-target-impact|re-evaluate timing/);
  const node={textContent:'',hidden:true},scope={querySelector:()=>node};syncClassificationChangePreview(scope,s,draft);assert.equal(node.textContent,message);assert.equal(node.hidden,false);syncClassificationChangePreview(scope,s,s.sceneCapabilities.outputs.ecommerceClassification.value);assert.equal(node.hidden,true);
 }}finally{setLocale(locale);}assert.deepEqual(state,before);
});

test('fallback uses bilingual actionable names and card focus opens its details',()=>{
 const locale=getLocale();try{setLocale('zh');const zh=classificationReselectionGuidance();setLocale('en');assert.equal(translateError(zh),classificationReselectionGuidance());assert.match(classificationReselectionGuidance(),/①.*Save classification review.*②.*Reply structure.*Needs reselection.*③/);assert.doesNotMatch(classificationReselectionGuidance(),/EC-/);}finally{setLocale(locale);}
 const details=[{open:false},{open:false}],events=[],card={querySelectorAll:()=>details,scrollIntoView:()=>events.push('scroll'),focus:()=>events.push('focus')};assert.equal(focusClassificationDependentCard({querySelector:()=>card}),true);assert.ok(details.every(d=>d.open));assert.deepEqual(events,['scroll','focus']);
});

test('default-effective classification shows the effective source only when normal and unblocked',async()=>{
 const {state}=await reviewFixture01131(),s=state.sessions[0],locale=getLocale();s.reviewPolicy=structuredClone(DEFAULT_EFFECTIVE_REVIEW_POLICY);
 try{for(const language of ['zh','en']){setLocale(language);assert.match(classificationReviewForm(s),language==='zh'?/AI初判生效（未确认）/:/AI initial judgment effective \(unconfirmed\)/);
  for(const patch of [{status:'uncertain'},{status:'failed'},{coercion:{requiresHumanReview:true}},{evidenceValidation:{status:'unverified'}}]){const blocked=structuredClone(s);Object.assign(blocked.sceneCapabilities.outputs.ecommerceClassification,patch);assert.match(classificationReviewForm(blocked),language==='zh'?/待人工复核/:/Awaiting human review/);}
 }}finally{setLocale(locale);}
});

test('default-effective optional confirm does not invent classification review; edits refresh task progress',async()=>{
 const {state}=await reviewFixture01131(),s=state.sessions[0],task=state.tasks[0];
 s.reviewPolicy=structuredClone(DEFAULT_EFFECTIVE_REVIEW_POLICY);task.reviewPolicy=structuredClone(DEFAULT_EFFECTIVE_REVIEW_POLICY);applyAIDecisions(state,task,REVIEW_AT);
 assert.equal(isFinalSession(s),true);assert.equal(task.progress,100);
 const confirmed=saveInlineEcommerce(state,s.id,{},later,{confirm:true,classification:{...s.sceneCapabilities.outputs.ecommerceClassification.value,reason:''}});
 assert.equal(finalReviewSource(confirmed.sessions[0]),'human_confirmed');assert.equal(confirmed.sessions[0].review.classification,undefined);assert.equal(confirmed.sessions[0].review.classificationHistory,undefined);
 const changed=saveClassificationReview(state,s.id,packet,later);assert.equal(changed.tasks[0].progress,0);assert.equal(changed.tasks[0].status,'待审核');assert.equal(isFinalSession(changed.sessions[0]),false);
 const selected=saveInlineEcommerce(changed,s.id,{'EC-STEPS':{verdict:'符合',reason:'Synthetic explicit reselection'}},'2026-12-01T09:02:00+08:00');assert.equal(selected.tasks[0].progress,100);assert.equal(isFinalSession(selected.sessions[0]),true);assert.equal(finalReviewSource(selected.sessions[0]),'human_changed');
});

test('harmless gateway repair does not falsely claim a sentiment change or demand confirmation',()=>{
 const locale=getLocale();try{for(const language of ['zh','en']){setLocale(language);const html=classificationCoercionNotice({coercion:{requiresHumanReview:false,changes:[{reasonCode:'punctuation-only-extra-key'}]}});assert.match(html,language==='zh'?/模型输出格式.*审计/:/output format.*audit/);assert.doesNotMatch(html,/实质负面|请复核|positive sentiment|please review/i);}}finally{setLocale(locale);}
});
