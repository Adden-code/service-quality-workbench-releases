import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSceneReportHtml,sceneDeliverySheets} from '../public/scene-delivery.mjs';
import {sceneReportFixture} from './scene-report-fixtures.mjs';

const section=(html,id)=>html.match(new RegExp(`<section class="report-section" id="${id}">([\\s\\S]*?)</section>`))?.[1]||'';
for(const language of ['zh','en'])test(`EC report ${language}: six business sections without provenance or notes; audit retained in Excel`,()=>{
 const {snapshot,enrichment,translations}=sceneReportFixture('ecommerce',180,{largeFrozen:true});
 snapshot.inspectionPeriod={schemaVersion:1,label:'W47',isoYear:2026,week:47,timestamp:'2026-11-19T09:00:00Z',source:'task.aiRun.inspectionAt',timezone:'Asia/Shanghai'};
 const before=structuredClone(snapshot),html=buildSceneReportHtml(snapshot,enrichment,{language,translations});
 assert.equal((html.match(/<section class="report-section"/g)||[]).length,6);
 assert.doesNotMatch(html,/<footer|class="provenance-strip"|class="original-ai-audit"|判定来源与分流|Result provenance|AI \/ 人工来源|AI \/ Human provenance/);
 assert.doesNotMatch(html,/<dt>结论口径|<dt>Conclusion policy/);
 assert.doesNotMatch(section(html,'overview'),/仍需人工处理|Still requiring human|未形成确定|pending-review-warning|overview-grouping-note|synthetic-report-source.xlsx/);
 for(const id of ['overview','dimensions'])assert.doesNotMatch(section(html,id),/<th[^>]*>(?:NA|无法判定|未执行|待人工确认|Undetermined|Not executed|Awaiting confirmation|AI \/ 最终|AI \/ Final)<\/th>|class="rate-comparison"/);
 assert.match(section(html,'cases'),language==='en'?/Up to 10 failing cases and 5 excellent cases are shown\./:/错误案例最多展示10条,优秀案例最多展示5条,其余内容请在质检明细中查看。/);
 assert.ok(Buffer.byteLength(html)<2*1024*1024);
 const sheets=sceneDeliverySheets(snapshot,enrichment);assert.ok(sheets.find(s=>s.name==='完整审计附页').rows.length);assert.ok(sheets.find(s=>s.name==='冻结快照审计').rows.length);assert.ok(sheets.find(s=>s.name==='固定声明').rows.some(r=>r[0]==='交付快照指纹'));
 assert.deepEqual(snapshot,before);
});
for(const language of ['zh','en'])test(`EC excellent cases ${language}: both originals retained and same-language translation omitted`,()=>{
 const {snapshot,enrichment,translations}=sceneReportFixture('ecommerce',3);
 snapshot.targetLang=language;
 const row=snapshot.records[1];row.raw22[8]=language==='en'?'The blue watch is light and comfortable.':'蓝色手表轻巧舒适。';row.raw22[9]=language==='en'?'Thank you. Use the fitted strap for comfortable daily wear.':'感谢反馈，日常佩戴可以选用合适长度的表带。';
 enrichment.translations[row.id]={comment:{status:'same',text:row.raw22[8],detectedLanguage:language,confidence:1},reply:{status:'same',text:row.raw22[9],detectedLanguage:language,confidence:1}};
 enrichment.excellentCases=[{id:row.id,score:5,quote:row.raw22[9],commentary:'Synthetic helpful reply.'}];
 const html=buildSceneReportHtml(snapshot,enrichment,{language,translations}),card=html.match(new RegExp(`<article class="case good-case">[\\s\\S]*?<h3>${row.id}</h3>[\\s\\S]*?</article>`))?.[0];
 assert.ok(card);assert.ok(card.includes(row.raw22[8]));assert.ok(card.includes(row.raw22[9]));assert.match(card,language==='en'?/Comment：/:/评价：/);assert.match(card,language==='en'?/Reply：/:/回复：/);assert.doesNotMatch(card,/class="translation"|class="missing"|Comment translation|Reply translation|评价译文|回复译文/);
});
test('NP report keeps its existing provenance, notes and dimension presentation',()=>{
 const {snapshot,enrichment}=sceneReportFixture('conversation');const html=buildSceneReportHtml(snapshot,enrichment);
 assert.match(html,/class="provenance-strip"/);assert.match(html,/<footer/);assert.match(html,/class="rate-comparison"/);assert.equal((html.match(/<section class="report-section"/g)||[]).length,5);
});
