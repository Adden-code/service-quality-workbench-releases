import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewFixture01131,REVIEW_AT} from './review01131-fixture.mjs';
import {normalizedRating,ratingReviewType,projectRatingClassification,validRatingClassification} from '../public/ecommerce-classification-policy.mjs';
import {saveClassificationReview,classificationNeedsJudgment,classificationReviewForm} from '../public/ecommerce-classification-review.mjs';
import {saveInlineEcommerce} from '../public/ecommerce-inline-review.mjs';
import {validateWorkspace} from '../server/workspace-validation.mjs';
import {DEFAULT_EFFECTIVE_REVIEW_POLICY,classificationBlocksDefault} from '../public/default-effective-review.mjs';
import {setLocale} from '../public/i18n.mjs';
const choice=(evaluationType,vocKind='none',voiceValidity='valid')=>({evaluationType,vocKind,voiceValidity});

test('ratings use only whole 1–5 scores; missing/invalid scores never imply a review type',()=>{
 for(const x of [null,undefined,'',0,6,'high','1e0','0x1',4.5]){assert.equal(normalizedRating(x),null);assert.equal(ratingReviewType(x),'');}
 for(const [x,t] of [[1,'差评'],['2','中评'],[3,'中评'],['4.0','好评'],[5,'好评']])assert.equal(ratingReviewType(x),t);
 assert.doesNotThrow(()=>projectRatingClassification(null,5));
});
test('score contract permits exactly the allowed subtype and voice combinations',()=>{
 for(const n of [1,2,3])for(const v of [choice(n===1?'差评':'中评','substantive'),choice(n===1?'差评':'中评','strong-negative'),choice(n===1?'差评':'中评'),choice(n===1?'差评':'中评','none','invalid')])assert.equal(validRatingClassification(v,n),true);
 for(const n of [4,5])for(const v of [choice('好评正向'),choice('好评负向','substantive'),choice('好评负向','strong-negative'),choice('无效评价','none','invalid')])assert.equal(validRatingClassification(v,n),true);
 for(const [v,n] of [[choice('中评'),5],[choice('无效评价','none','invalid'),1],[choice('好评正向','substantive'),5],[choice('好评负向'),4],[choice('差评','substantive','invalid'),1]])assert.equal(validRatingClassification(v,n),false);
 assert.equal(validRatingClassification(choice('中评','none','invalid'),null),true);
});
test('low-star invalid AI output is projected without mutation or additional review; new policy is frozen',async()=>{
 const {state}=await reviewFixture01131({rating:1}),s=state.sessions[0];
 assert.equal(state.tasks[0].classificationReviewPolicy,'rating-linked-v1');assert.equal(s.classificationReviewPolicy,'rating-linked-v1');
 s.reviewPolicy=structuredClone(DEFAULT_EFFECTIVE_REVIEW_POLICY);const ai=s.sceneCapabilities.outputs.ecommerceClassification;ai.value={evaluationType:'无效评价',polarity:'invalid',vocKind:'none'};const before=structuredClone(ai);
 assert.deepEqual(projectRatingClassification(ai.value,1),{evaluationType:'差评',polarity:'invalid',vocKind:'none',voiceValidity:'invalid'});assert.equal(classificationBlocksDefault(s),false);
 const confirmed=saveInlineEcommerce(state,s.id,{},REVIEW_AT,{confirm:true});assert.equal(confirmed.sessions[0].review.classification,undefined);assert.deepEqual(ai,before);assert.match(classificationReviewForm(confirmed.sessions[0]),/data-rating-linked/);assert.match(classificationReviewForm(confirmed.sessions[0]),/value="差评" selected/);
});
test('none valid → none invalid is a real change and resets only EC-STEPS; server rejects a forged rating',async()=>{
 const {state,catalog}=await reviewFixture01131({rating:2}),s=state.sessions[0];s.review.drafts=Object.fromEntries(s.aiResults.map(r=>[r.ruleId,{...r,source:'AI接受'}]));const before=structuredClone(state);
 const next=saveClassificationReview(state,s.id,choice('中评','none','invalid'),REVIEW_AT),r=next.sessions[0];
 assert.equal(r.review.classification.changed,true);assert.equal(r.review.classification.schemaVersion,'rating-linked-v1');assert.equal(r.review.classification.voiceValidity,'invalid');assert.equal(r.review.classification.vocKind,'none');assert.equal(classificationNeedsJudgment(r,'EC-STEPS'),true);
 for(const id of ['EC-TIME','EC-TEXT','EC-TARGET','EC-PRIVACY'])assert.deepEqual(r.review.drafts[id],s.review.drafts[id]);assert.deepEqual(state,before);assert.doesNotThrow(()=>validateWorkspace(next,catalog,state));
 assert.throws(()=>saveClassificationReview(state,s.id,choice('好评正向'),REVIEW_AT),/评分/);
 const forged=structuredClone(next);forged.sessions[0].review.classification.evaluationType='差评';assert.throws(()=>validateWorkspace(forged,catalog,state),/复核记录无效/);
});
test('manual reselect even back to AI requires explicit STEPS; changing only reason does not',async()=>{
 const {state}=await reviewFixture01131(),s=state.sessions[0];
 const same=saveClassificationReview(state,s.id,{...choice('好评正向'),reason:'Synthetic note'},REVIEW_AT);assert.equal(classificationNeedsJudgment(same.sessions[0],'EC-STEPS'),false);
 const selected=saveClassificationReview(state,s.id,{...choice('好评正向'),reselected:true},REVIEW_AT);assert.equal(classificationNeedsJudgment(selected.sessions[0],'EC-STEPS'),true);
 assert.throws(()=>saveInlineEcommerce(selected,s.id,{},REVIEW_AT,{confirm:true}),/①.*②.*③/);
 const confirmed=saveInlineEcommerce(selected,s.id,{'EC-STEPS':{verdict:'符合'}},REVIEW_AT,{confirm:true});assert.equal(confirmed.sessions[0].review.status,'已确认');
});
test('missing AI requires all choices and a reason, including failed rows; existing AI reason is reusable',async()=>{
 const {state,catalog}=await reviewFixture01131({status:'failed'}),s=state.sessions[0];s.sceneCapabilities.outputs.ecommerceClassification={status:'uncertain',value:null,reason:'Synthetic uncertainty'};
 assert.throws(()=>saveClassificationReview(state,s.id,choice('好评正向'),REVIEW_AT),/填写复核依据/);
 const next=saveClassificationReview(state,s.id,{...choice('好评正向'),reason:'Synthetic manual evidence'},REVIEW_AT);assert.equal(next.sessions[0].review.classification.origin,'manual-row-failed');assert.doesNotThrow(()=>validateWorkspace(next,catalog,state));
 assert.doesNotThrow(()=>classificationReviewForm(s));
});
test('missing score allows manual type; bilingual form renders read-only score and conditional subtype',async()=>{
 const {state}=await reviewFixture01131(),s=state.sessions[0];try{for(const lang of ['zh','en']){setLocale(lang);const html=classificationReviewForm(s);assert.match(html,/id="ec-review-type" disabled/);assert.match(html,/id="ec-review-voc"[^>]* disabled/);assert.match(html,lang==='zh'?/好评细分/:/Positive-review subtype/);}}
 finally{setLocale('zh');}s.ecommerce.raw[10]='';const html=classificationReviewForm(s);assert.doesNotMatch(html,/id="ec-review-type" disabled/);const next=saveClassificationReview(state,s.id,{...choice('差评','none','invalid'),reason:'Synthetic missing-score manual selection'},REVIEW_AT);assert.equal(next.sessions[0].review.classification.evaluationType,'差评');
});

test('forged classification history cannot bypass STEPS or replace past audit values',async()=>{
 const {state,catalog}=await reviewFixture01131({rating:2}),s=state.sessions[0],next=saveClassificationReview(state,s.id,choice('中评','none','invalid'),REVIEW_AT);
 const forged=structuredClone(next),c=forged.sessions[0].review.classification;c.requiresStepsReselection=false;forged.sessions[0].review.classificationHistory=[{before:c,after:c}];assert.throws(()=>validateWorkspace(forged,catalog,state),/分类复核历史/);
 const falseFlag=structuredClone(next);falseFlag.sessions[0].review.classification.requiresStepsReselection=false;falseFlag.sessions[0].review.classificationHistory[0].after.requiresStepsReselection=false;assert.throws(()=>validateWorkspace(falseFlag,catalog,state),/重新核对操作步骤结构/);
 const erased=structuredClone(next);erased.sessions[0].review.classificationHistory=[];assert.throws(()=>validateWorkspace(erased,catalog,next),/历史不可改写/);
});
test('new imports cannot omit the policy while existing no-marker workspaces remain readable',async()=>{
 const {initial,catalog}=await reviewFixture01131(),old=structuredClone(initial);delete old.tasks[0].classificationReviewPolicy;delete old.sessions[0].classificationReviewPolicy;
 assert.doesNotThrow(()=>validateWorkspace(old,catalog));assert.throws(()=>validateWorkspace(old,catalog,null,{authenticateNewSnapshots:true}),/冻结口径/);
});
