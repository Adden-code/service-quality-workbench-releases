import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewFixture01131} from './review01131-fixture.mjs';
import {reviewView} from '../public/review-view.mjs';
import {setLocale} from '../public/i18n.mjs';
import {createReasonTranslationController,clearReasonTranslations} from '../public/reason-translation.mjs';
import {freezeTranslationSource} from '../server/translation-source.mjs';

const arabic='أحتاج الدعم بخصوص طلبي';
for(const lang of ['zh','en']){
 const en=lang==='en';
 test('v81 '+lang+' read-only legacy opens the review layout, showing evidence and history without edit controls',async()=>{
  setLocale(lang);const {state,ui}=await reviewFixture01131(),s=state.sessions[0];
  s.review.status='已确认';s.review.history=[{ruleId:'EC-TARGET',at:s.startedAt,after:{reason:'Saved historical correction',verdict:'不符合'}}];
  s.legacyExtra='Original extension <script>';
  s.turns[0].text=arabic;s.aiResults[1].evidenceQuotes=[{quote:'Quote in original'}];
  ui.historicalReadOnly={sessionIds:[s.id],taskIds:[s.taskId]};
  const before=JSON.stringify(state),html=reviewView(state,ui);
  for(const id of ['data-history-read-only','review-shell','conversation-pane','results-pane','history-rule-filter','history-verdict-filter','dir="auto"',arabic,'Quote in original','Saved historical correction','Original extension &lt;script&gt;'])assert.ok(html.includes(id),id);
  assert.doesNotMatch(html,/<textarea|ec-inline-(?:verdict|edit|confirm|save)|reopen-review|save-classification|<script>/);
  assert.equal(JSON.stringify(state),before);
 });
 test('v81 '+lang+' only displayed source and saved notes translated, original values stay frozen',async()=>{
  setLocale(lang);clearReasonTranslations();const {state,ui}=await reviewFixture01131(),s=state.sessions[0];
  s.turns[0].text=arabic;
  const reason=en?'描述不清晰。':'The wording is misleading.',translated=en?'The description is unclear.':'表述有歧义。';
  s.review.drafts['EC-TEXT']={...s.aiResults[1],reason,source:'人工修改'};s.review.history=[{reason:'NEVER TRANSLATE THE AUDIT'}];
  const before=JSON.stringify(state),source={kind:'review-reading',taskId:s.taskId,sessionId:s.id};
  const {snapshot}=await freezeTranslationSource({source,store:{read:async()=>({state,revision:3,catalog:{}})},targetLang:lang});
  assert.ok(snapshot.fields.some(f=>f.text===arabic));assert.ok(snapshot.fields.some(f=>f.text===reason));
  assert.doesNotMatch(JSON.stringify(snapshot),/NEVER TRANSLATE|Synthetic AI classification/);
  let job,requests=0;
  const controller=createReasonTranslationController({autoPoll:false,client:{
   list:async()=>({jobs:[]}),create:async x=>{requests++;return {job:job={...x,id:x.jobId,status:'completed'}};},
   result:async()=>({job,sourceSnapshot:snapshot,translations:snapshot.fields.map(f=>({id:f.id,sourceText:f.text,status:'translated',text:f.text===reason?translated:en?'Please help me with my order.':'请帮忙处理订单。'}))})
  }});
  await controller.ensure(s,{reading:true});await controller.ensure(s,{reading:true});
  assert.equal(requests,1);assert.deepEqual(job.source,source);
  const html=reviewView(state,ui);
  assert.ok(html.includes(en?'Please help me with my order.':'请帮忙处理订单。'));
  assert.ok(html.includes(translated));assert.ok(html.includes(arabic));
  assert.ok(!html.includes(reason));assert.doesNotMatch(html,/Original AI explanation|AI理由原文/);
  assert.equal(JSON.stringify(state),before);controller.stop();
  clearReasonTranslations();
  const failed=createReasonTranslationController({autoPoll:false,client:{list:async()=>{throw Error('offline');}}});
  await failed.ensure(s,{reading:true});const fallback=reviewView(state,ui);
  assert.ok(fallback.includes(arabic));assert.match(fallback,en?/Translation needed/:/待补译/);failed.stop();
 });
}
