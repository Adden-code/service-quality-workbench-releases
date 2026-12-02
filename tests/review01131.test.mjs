import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewFixture01131,REVIEW_AT} from './review01131-fixture.mjs';
import {saveClassificationReview,validHumanClassificationFields,classificationReviewForm} from '../public/ecommerce-classification-review.mjs';
import {inlineDrafts,inlineEcommerceView,saveInlineEcommerce} from '../public/ecommerce-inline-review.mjs';
import {reviewView} from '../public/review-view.mjs';
import {validateWorkspace} from '../server/workspace-validation.mjs';
import {setLocale,getLocale} from '../public/i18n.mjs';

const rowIds=html=>[...html.matchAll(/data-inline-rule="([^"]+)"/g)].map(m=>m[1]);
const packet={evaluationType:'好评负向',vocKind:'substantive',reason:'Synthetic independent human classification'};
const allEdits=(state,s)=>Object.fromEntries(inlineDrafts(state,s).map(d=>[d.ruleId,{verdict:'符合',reason:'Synthetic reviewed check'}]));

for(const status of ['completed','failed'])for(const rating of [1,2,3,4,5])test(`human classification enforces rating-linked type/voice pairs at rating ${rating}, AI ${status}`,async()=>{
 const {state,catalog}=await reviewFixture01131({rating,status}),s=state.sessions[0],before=structuredClone(state);
 for(const evaluationType of ['好评正向','好评负向','中评','差评','无效评价'])for(const vocKind of ['substantive','strong-negative','none']){
  const classification={...packet,evaluationType,vocKind};
  const expected=rating>=4?['好评正向','好评负向','无效评价']:rating>=2?['中评']:['差评'];const allowed=expected.includes(evaluationType)&&(evaluationType==='好评正向'||evaluationType==='无效评价'?vocKind==='none':evaluationType==='好评负向'?vocKind!=='none':true);
  if(!allowed){assert.throws(()=>saveInlineEcommerce(state,s.id,allEdits(state,s),REVIEW_AT,{confirm:true,classification}),/评分或用户声音/);continue;}
  const next=saveInlineEcommerce(state,s.id,allEdits(state,s),REVIEW_AT,{confirm:true,classification}),saved=next.sessions[0];
  assert.equal(saved.review.status,'已确认');assert.equal(saved.review.classification.evaluationType,evaluationType);assert.equal(saved.review.classification.vocKind,vocKind);
  assert.equal(saved.review.classificationHistory.length,1);assert.equal(saved.review.classificationHistory[0].before,null);
  assert.deepEqual(saved.sceneCapabilities,s.sceneCapabilities);assert.deepEqual(saved.aiResults,s.aiResults);assert.deepEqual(saved.ecommerce,s.ecommerce);
  assert.doesNotThrow(()=>validateWorkspace(next,catalog,state));
 }
 assert.deepEqual(state,before);
});

test('classification edits preserve successive audit values and original AI output',async()=>{
 const {state,catalog}=await reviewFixture01131(),s=state.sessions[0];
 const first=saveClassificationReview(state,s.id,packet,REVIEW_AT);
 const next=saveClassificationReview(first,s.id,{...packet,evaluationType:'无效评价',vocKind:'none'},'2026-12-01T09:01:00+08:00'),saved=next.sessions[0];
 assert.equal(saved.review.classificationHistory.length,2);assert.deepEqual(saved.review.classificationHistory[1].before,first.sessions[0].review.classification);
 assert.deepEqual(saved.sceneCapabilities,s.sceneCapabilities);assert.doesNotThrow(()=>validateWorkspace(next,catalog,first));
});

test('human shared validation still rejects missing/invalid fields at save and persistence',async()=>{
 const {state,catalog}=await reviewFixture01131(),s=state.sessions[0],valid=saveClassificationReview(state,s.id,packet,REVIEW_AT);
 for(const patch of [{evaluationType:'unknown'},{vocKind:'unknown'},{reason:'x'.repeat(2001)},{reason:42},{reviewer:''},{at:'2026-12-01T09:00:00'},{at:'2026-02-30T09:00:00Z'},{at:'2026-12-01T24:00:00Z'},{at:'2026-12-01T09:00:00+15:00'},{at:'bad'}]){
  const value={...valid.sessions[0].review.classification,...patch};assert.equal(validHumanClassificationFields(value),false);
  const input=structuredClone(state);input.sessions[0].review.reviewer=value.reviewer;
  assert.throws(()=>saveClassificationReview(input,s.id,value,value.at),/请选择分类|评分或用户声音|trim/);
  const persisted=structuredClone(valid);persisted.sessions[0].review.classification=value;
  assert.throws(()=>validateWorkspace(persisted,catalog,state),/评价分类人工复核记录/);
 }
});

test('inline result tabs distinguish Fail, manual edits, AI acceptance and generated defaults',async()=>{
 const {state,ui}=await reviewFixture01131(),s=state.sessions[0];
 s.aiResults.find(d=>d.ruleId==='EC-TEXT').verdict='不符合';s.aiResults.find(d=>d.ruleId==='EC-TARGET').verdict='无法判定';
 s.review.drafts['EC-TIME']={...s.aiResults[0],source:'AI接受'};
 s.review.drafts['EC-PRIVACY']={...s.aiResults.find(d=>d.ruleId==='EC-PRIVACY'),source:'人工修改'};
 ui.ecInlineDrafts={[s.id]:{'EC-STEPS':{reason:'Synthetic unsaved note'}}};
 const before=structuredClone({state,ui});
 assert.equal(rowIds(reviewView(state,ui)).length,5);
 assert.deepEqual(rowIds(reviewView(state,{...ui,resultFilter:'问题项'})),['EC-TEXT']);
 assert.deepEqual(rowIds(reviewView(state,{...ui,resultFilter:'人工修改'})),['EC-STEPS','EC-PRIVACY']);
 assert.deepEqual(state,before.state);assert.deepEqual(ui.ecInlineDrafts,before.ui.ecInlineDrafts);
 const failed=await reviewFixture01131({status:'failed'});
 assert.deepEqual(rowIds(inlineEcommerceView(failed.state,failed.state.sessions[0],{resultFilter:'人工修改'})),[]);
});

test('result tab empty states and independent classification guidance are bilingual',async()=>{
 const {state,ui}=await reviewFixture01131(),s=state.sessions[0],prior=getLocale();
 try{for(const locale of ['zh','en']){
  setLocale(locale);
  const issues=inlineEcommerceView(state,s,{...ui,resultFilter:'问题项'}),manual=inlineEcommerceView(state,s,{...ui,resultFilter:'人工修改'});
  assert.match(issues,locale==='zh'?/当前没有不符合项/:/No failing checks/);
  assert.match(manual,locale==='zh'?/当前没有人工修改记录/:/No human changes yet/);
  assert.match(manual,locale==='zh'?/可切换“全部”查看所有检查项/:/Switch to All to view every check/);
  assert.match(classificationReviewForm(s),locale==='zh'?/评价类型按评分自动/:/Review type follows the rating/);
  assert.equal(rowIds(issues).length,0);assert.equal(rowIds(manual).length,0);
 }}finally{setLocale(prior);}
});

test('filtered save and confirm retain hidden edits, all five checks, source and audit',async()=>{
 const {state,catalog,ui}=await reviewFixture01131(),s=state.sessions[0];
 s.aiResults.find(d=>d.ruleId==='EC-TEXT').verdict='不符合';
 const edits={'EC-PRIVACY':{verdict:'不适用',reason:'Synthetic hidden applicability note'},'EC-TEXT':{verdict:'符合',reason:'Synthetic corrected fail'}};
 const view={...ui,resultFilter:'问题项',ecInlineDrafts:{[s.id]:edits}};
 assert.equal(rowIds(inlineEcommerceView(state,s,view)).length,0);
 const saved=saveInlineEcommerce(state,s.id,edits,REVIEW_AT),record=saved.sessions[0];
 assert.equal(Object.keys(record.review.drafts).length,5);assert.equal(record.review.drafts['EC-PRIVACY'].reason,edits['EC-PRIVACY'].reason);
 assert.equal(record.review.drafts['EC-TEXT'].verdict,'符合');assert.equal(record.review.drafts['EC-TIME'].source,'AI接受');
 assert.deepEqual(rowIds(inlineEcommerceView(saved,record,{...ui,resultFilter:'人工修改'})),['EC-TEXT','EC-PRIVACY']);
 const classification={...s.sceneCapabilities.outputs.ecommerceClassification.value,reason:'Synthetic checked classification'};
 const confirmed=saveInlineEcommerce(saved,s.id,{},'2026-12-01T09:01:00+08:00',{confirm:true,classification});
 assert.equal(confirmed.sessions[0].review.status,'已确认');assert.deepEqual(confirmed.sessions[0].review.drafts,record.review.drafts);
 assert.deepEqual(confirmed.sessions[0].aiResults,s.aiResults);assert.doesNotThrow(()=>validateWorkspace(confirmed,catalog,state));
});
