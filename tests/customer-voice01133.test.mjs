import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewFixture01131,REVIEW_AT} from './review01131-fixture.mjs';
import {classificationVoiceValue,classificationVoiceDescription,classificationReviewForm,saveClassificationReview} from '../public/ecommerce-classification-review.mjs';
import {setLocale,getLocale} from '../public/i18n.mjs';
import {validateWorkspace} from '../server/workspace-validation.mjs';
import {saveInlineEcommerce,inlineDrafts} from '../public/ecommerce-inline-review.mjs';

test('customer voice display has four choices in two bilingual groups and persists only existing enums',async()=>{
 const {state}=await reviewFixture01131({rating:2}),s=state.sessions[0],before=structuredClone(state),locale=getLocale();
 try{for(const lang of ['zh','en']){setLocale(lang);const html=classificationReviewForm(s);
  assert.equal((html.match(/<optgroup /g)||[]).length,2);

  assert.match(html,lang==='zh'?/负面声音-实质问题/:/Negative feedback — substantive issue/);
  assert.match(html,lang==='zh'?/有意义的非负面反馈/:/Meaningful non-negative feedback/);
  assert.doesNotMatch(html,/无负面声音 \/ 无效内容|No negative voice \/ invalid content/);
  assert.match(html,/<option value="invalid"/);assert.match(html,/<option value="strong-negative"/);
 }}finally{setLocale(locale);}assert.deepEqual(state,before);
});

test('invalid review linkage is presentation-only; existing human history is readable and unchanged',async()=>{
 const {state,catalog}=await reviewFixture01131(),s=state.sessions[0];
 const edits=Object.fromEntries(inlineDrafts(state,s).map(d=>[d.ruleId,{verdict:'符合',reason:'Synthetic historical review'}]));
 const old=saveInlineEcommerce(state,s.id,edits,REVIEW_AT,{confirm:true,classification:{evaluationType:'无效评价',vocKind:'none',reason:'Synthetic preserved historical combination'}}),row=old.sessions[0];
 // Reconstruct a pre-036 saved record, not a new write under the tightened policy.
 delete old.tasks[0].classificationReviewPolicy;delete row.classificationReviewPolicy;const c=row.review.classification;c.vocKind='substantive';delete c.schemaVersion;delete c.voiceValidity;delete c.requiresStepsReselection;row.review.classificationHistory[0].after=structuredClone(c);
 const before=structuredClone(old);assert.equal(classificationVoiceValue('无效评价','substantive',{readonly:true}),'substantive');
 const html=classificationReviewForm(row);assert.match(html,/<option value="substantive" data-voice-group="valid" selected disabled>/);assert.match(html,/classification-voice-history/);assert.deepEqual(old,before);assert.doesNotThrow(()=>validateWorkspace(old,catalog));
 row.review.status='已暂存';const editableBefore=structuredClone(old),editable=classificationReviewForm(row);assert.match(editable,/<option value="invalid" selected/);assert.deepEqual(old,editableBefore);
 assert.equal(classificationVoiceValue('无效评价','strong-negative'),'none');for(const type of ['好评正向','好评负向','中评','差评'])for(const kind of ['substantive','strong-negative','none'])assert.equal(classificationVoiceValue(type,kind),kind);
});

test('selected-choice explanation distinguishes meaningful non-negative feedback from invalid content',()=>{
 const locale=getLocale();try{for(const language of ['zh','en']){setLocale(language);
  const valid=classificationVoiceDescription('好评正向','none'),invalid=classificationVoiceDescription('无效评价','none');assert.notEqual(valid,invalid);
  assert.match(valid,language==='zh'?/还行、一般/:/Okay.*Average/);assert.match(invalid,language==='zh'?/纯 Emoji 或无意义内容/:/emoji-only or meaningless/);
  assert.match(classificationVoiceDescription('差评','substantive'),language==='zh'?/物流慢、缺少赠品/:/slow delivery or a missing gift/);
  assert.match(classificationVoiceDescription('差评','strong-negative'),language==='zh'?/无具体问题/:/without a specific issue/);
 }}finally{setLocale(locale);}
});
