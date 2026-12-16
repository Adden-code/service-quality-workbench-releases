import test from 'node:test';
import assert from 'node:assert/strict';
import {reportLanguageControl} from '../public/report-export-view.mjs';
import {businessProse,withTranslationGuide} from '../public/report-business-copy.mjs';
import {caseLanguageWarnings} from '../public/excellent-case-library-ui.mjs';
import {reportVocSceneLabel,englishReportValue,createReportLocale,collectReportTranslationFields} from '../public/report-locale.mjs';
for(const language of ['zh','en']){
 const english=language==='en',other=english?'zh':'en';
 test('01144 output choices independent of task '+language,()=>{
  const html=reportLanguageControl(other,english,[language]);
  assert.doesNotMatch(html,/disabled|新建批次|new batch/i);assert.match(html,new RegExp('value="'+other+'" selected'));
 });
 test('01144 generated prose and missing content guide '+language,()=>{
  const source='EC-TARGET ec-target-calibration-v2, {"ruleId":"EC-TEXT","reason":"Needs attention"} https://example.org/help/a-x-v2 @service';
  const text=businessProse(source,english);
  assert.doesNotMatch(text,/EC-TARGET|EC-TEXT|calibration|ruleId|"reason"/i);
  assert.match(text,/Needs attention/);assert.ok(text.includes('https://example.org/help/a-x-v2 @service'));
  assert.match(businessProse('EC-TARGET',english),english?/target|relevance|specific|personal/i:/针对/);
  const good='<main><article>example</article></main>';assert.equal(withTranslationGuide(good,english),good);
  const html=withTranslationGuide('<main><td class="missing">!</td></main>',english);
  assert.match(html,english?/Retry missing items/:/重试缺失项/);
 });
 test('01144 cross-language delivery uses matching translated reasons and retains failed ones '+language,()=>{
  const original=english?'未明确回应缺失配件的诉求。':'The reply does not address the missing accessory.';
  const translated=english?'The reply ignores the missing accessory.':'回复没有回应配件缺失的问题。';
  const snapshot={records:[{id:'S1',raw22:[],ai:[{ruleId:'EC-TARGET',reason:original}]}]};
  const fields=collectReportTranslationFields(snapshot,{},language),field=fields.find(f=>f.text===original);assert.ok(field);
  const locale=targetLang=>createReportLocale(snapshot,{},{language,translations:[{id:field.id,sourceText:original,text:translated,status:'translated'}],translationJob:{targetLang}});
  assert.equal(locale(language).display(original),translated);
  const missing=locale(other).reason(original);assert.ok(missing.includes(original));assert.match(missing,english?/untranslated|translation needed/i:/待补译/);
 });
 test('01144 upload warnings distinguish content and report language '+language,()=>{
  const cases=[{comment:'Great service',reply:'Thank you for your review.'}];
  assert.equal(caseLanguageWarnings(cases,'en','en',language).length,0);
  assert.equal(caseLanguageWarnings(cases,'zh','zh',language).length,1);
  assert.equal(caseLanguageWarnings(cases,'en','zh',language).length,1);
  assert.equal(caseLanguageWarnings(cases,'zh','en',language).length,2);
 });
}

import {reviewFixture01131} from './review01131-fixture.mjs';
import {inlineEcommerceView} from '../public/ecommerce-inline-review.mjs';
import {taskHistoryView} from '../public/task-history-view.mjs';
import {setLocale,getLocale} from '../public/i18n.mjs';
import {sceneReportFixture} from './scene-report-fixtures.mjs';
import {buildSceneReportHtml} from '../public/scene-delivery.mjs';
import {createExcellentCaseLibrary,freezeExcellentCaseReferences} from '../server/excellent-case-library.mjs';
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

test('01144 preserves bytes and groups the selected language on a confirmed override',async t=>{
 await fs.mkdir('outputs',{recursive:true});
 const dir=await fs.mkdtemp(path.resolve('outputs/test-delivery01144-'));
 t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const store=await createExcellentCaseLibrary({dataDir:dir});
 const rows=[{title:'Delivery',category:'Support',comment:'Excellent advice.',reply:'Thanks for your kind words!',language:'en'}];
 const content=JSON.stringify(rows);
 const input={fileName:'sample.json',content,uploader:'Synthetic',language:'zh',languageConfirmed:true};
 const result=await store.upload(input);
 assert.equal(result.cases[0].language,'zh');
 assert.equal(result.cases[0].sourceSha256,createHash('sha256').update(content).digest('hex'));
 await store.close();
 const reopened=await createExcellentCaseLibrary({dataDir:dir});t.after(()=>reopened.close());
 const saved=await reopened.read();
 assert.equal(saved.revision,result.revision);
 assert.equal(freezeExcellentCaseReferences(saved,{language:'zh'}).eligibleCount,1);
 assert.equal(freezeExcellentCaseReferences(saved,{language:'en'}).eligibleCount,0);
});
for(const language of ['zh','en']){
 const en=language==='en';
 test('01144 review collapses matching reasons and keeps history order and filters '+language,async t=>{
  const previous=getLocale();setLocale(language);t.after(()=>setLocale(previous));
  const {state,ui}=await reviewFixture01131(),session=state.sessions[0];
  const time=session.aiResults.find(r=>r.ruleId==='EC-TIME'),target=session.aiResults.find(r=>r.ruleId==='EC-TARGET');
  time.timeFacts={elapsedMs:57456000,thresholdHours:24,replyStatus:'replied'};time.reason='Time from comment to first reply, original audit';
  target.reason=en?'The reply does not address the request.':'坐席没有回应用户诉求。';target.verdict='不符合';
  const arabic='لا توجد ملحقات في الصندوق '.repeat(25);target.evidenceQuotes=[{quote:arabic}];
  const before=JSON.stringify(state),html=inlineEcommerceView(state,session,ui);
  assert.ok(html.includes(en?'Elapsed to the first reply: 15.96':'至首次回复实际耗时约 15.96'));
  assert.ok(html.includes(en?'Same as the AI explanation':'与 AI 解释一致'));
  assert.equal(html.split(target.reason).length-1,1);
  assert.ok(!html.includes(time.reason));
  const history=taskHistoryView(state,state.tasks[0],ui);
  assert.ok(history.includes(arabic.trim()));assert.equal((history.match(/<select /g)||[]).length,3);
  const items=h=>[...h.matchAll(/<article [^>]*>.*?<h3>(.*?)<\/h3>/gs)].map(m=>m[1].match(/EC-[A-Z]+/)?.[0]);
  assert.equal(items(history)[0],'EC-TARGET');
  const filtered=taskHistoryView(state,state.tasks[0],{...ui,historyRuleFilter:'EC-TARGET',historyVerdictFilter:'不符合'});
  assert.deepEqual(items(filtered),['EC-TARGET']);assert.equal(JSON.stringify(state),before);
 });
 test('01144 failing cases keep both originals, links and evidence while hiding internal terms '+language,()=>{
  const {snapshot,enrichment}=sceneReportFixture('ecommerce',1);
  const record=snapshot.records[0],audit=snapshot.sceneAudit[0],raw='WhatsApp @Support https://example.org/app-test-v2',reply='Hello, this is the original reply.';
  record.raw22[8]=raw;record.raw22[9]=reply;
  record.final[1].verdict='不符合';audit.ai[1].evidenceQuotes=[{turnId:2,quote:'this is the original'}];
  for(const item of [record.final[1],audit.ai[1]])item.reason='不符合 ec-target-calibration-v2 标准';
  enrichment.translations={[record.id]:{comment:{status:'failed'},reply:{status:'same',text:reply}}};
  const before=JSON.stringify(snapshot),render=()=>buildSceneReportHtml(snapshot,enrichment,{language});
  const html=render(),card=html.match(/<article class="case error-case">([\s\S]*?)<\/article>/)?.[0];
  assert.ok(card.includes(raw));assert.ok(card.includes(reply));assert.ok(card.includes('this is the original'));
  assert.match(card,en?/Quotes and covered rules/:/引文与对应规则/);
  assert.doesNotMatch(html,/ec-target-calibration|cluster-audit|curated_same_rule_synonym|Original labels and merge audit|原始标签与合并依据/i);
  assert.match(html,en?/Retry missing items/:/重试缺失项/);
  assert.equal(JSON.stringify(snapshot),before);record.raw22[8]='';assert.match(render(),en?/Comment：N\/A/:/评价：N\/A/);
 });
}

test('01144 reverse labels and single-word English feedback are included in Chinese delivery',()=>{
 const snapshot={records:[{id:'row1',raw22:[]}]};
 const data={vocItems:[{id:'row1',scene:'Shipping',painPoint:'Slow'}]};
 const fields=collectReportTranslationFields(snapshot,data,'zh');
 assert.ok(fields.find(item=>item.text==='Shipping'));
 assert.equal(reportVocSceneLabel('Shipping','zh',word=>word==='Shipping'?'配送':'?'),'配送');
 assert.equal(reportVocSceneLabel(englishReportValue('赠品与配件缺失'),'zh'),'赠品与配件缺失');
});
test('01144 do not expose serialized fields, internal flags or merge bookkeeping in generated prose',()=>{
 for(const en of [true,false]){
  const output=businessProse('Review: {"ruleId":"EC-STEPS","reason":"Check the instructions","vocKind":"strong-negative"}. curated_same_rule_synonym',en);
  assert.doesNotMatch(output,/[{}]|["']\s*:|EC-STEPS|ruleId|vocKind|strong-negative|curated_same_rule_synonym/);
  assert.match(output,/Check the instructions/);
 }
});
