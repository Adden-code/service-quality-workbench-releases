import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneReportFixture} from './scene-report-fixtures.mjs';
import {buildSceneReportHtml,buildSceneDeliveryXlsx} from '../public/scene-delivery.mjs';
import {readXlsx} from '../public/io.mjs';
import {deliveryErrorReason} from '../public/delivery-translation-status.mjs';
import {deliveryImpactView} from '../public/report-export-view.mjs';
import {completeTranslationItems,verifiedTranslationItems} from '../server/translation-isolation.mjs';
import {validateReportTranslationResult} from '../server/report-enrichment.mjs';
import {planConsultationReport,mergeConsultationReport} from '../server/consultation-report-plan.mjs';

test('01140 partial consultation highlights identify only the missing record',()=>{
 const {snapshot}=sceneReportFixture('consultation',2);
 snapshot.basis.dimensions=[];
 for(const row of snapshot.records){
  row.turns=[];
  for(const judgment of row.final)judgment.verdict='Pass';
 }
 const plan=planConsultationReport(snapshot,'fake'),unit=plan.units.find(u=>u.kind==='caseHighlights');
 assert.deepEqual(unit.recordIds,['SYN-1','SYN-2']);
 const good={id:'SYN-1',score:4,commentary:'Good guidance',quote:'Synthetic'};
 const result=mergeConsultationReport(snapshot,{status:'completed_with_warnings',units:[{...unit,status:'failed',partialResult:true,errorCode:'invalid_output'}]},plan,new Map([[unit.id,{cases:[good],partial:{missingIds:['SYN-2']}}]]));
 assert.deepEqual(result.excellentCases,[good]);
 assert.deepEqual(result.warnings.find(w=>w.kind==='caseHighlights').recordIds,['SYN-2']);
});
for(const lang of ['zh','en'])for(const engine of ['ecommerce','consultation']){
 test('01140 '+lang+' '+engine+' missing text is labelled next to the original without suppressing adjacent translations',async()=>{
  const {snapshot,enrichment}=sceneReportFixture(engine,3),ec=engine==='ecommerce';
  const [first,second]=snapshot.records,original='Produk <sintetis> belum sampai & resi kosong.';
  snapshot.targetLang=lang;
  if(ec)first.raw22[8]=original;else first.conversation=original;
  const field=ec?'comment':'conversation';
  enrichment.translations[first.id][field]={status:'failed',text:'',errorCode:'invalid_output'};
  const good=enrichment.translations[second.id][field].text;
  const before=JSON.stringify({snapshot,enrichment});
  const html=buildSceneReportHtml(snapshot,enrichment,{language:lang});
  const sheets=await readXlsx(await buildSceneDeliveryXlsx(snapshot,enrichment,{language:lang}));
  const detail=Object.values(sheets)[0],label=lang==='en'?'Translation needed':'待补译';
  assert.match(html,/Produk &lt;sintetis&gt; belum sampai &amp; resi kosong\./);
  assert.ok(html.includes(label));
  assert.ok(html.includes(lang==='en'?'Quote 1 (':'引文 1 ('));
  if(ec)assert.ok(html.includes(lang==='en'?'Covered checks':'覆盖检核项'));assert.ok(!html.includes('<sintetis>'));
  const marked=detail.slice(2).flat().filter(value=>String(value).includes(label));
  assert.equal(marked.length,1,JSON.stringify(detail[2]));
  assert.ok(marked[0].includes(original));
  assert.ok(detail[3].includes(good));if(ec)assert.ok(detail[2].includes(good));
  assert.equal(JSON.stringify({snapshot,enrichment}),before);
 });
}
test('01140 partial delivery lists affected rows and causes by section in both languages',()=>{
 const warnings=['translation','issueClusters','voc'].map((kind,i)=>({kind,code:'invalid_output',message:'模型输出未通过完整性校验。',recordIds:['r'+i]}));
 const result={snapshot:{records:[{id:'r0',sourceRow:2},{id:'r1',sourceRows:[5,6,9]},{id:'r2',sourceRow:11}]},enrichment:{warnings}};
 const en=deliveryImpactView(result,true),zh=deliveryImpactView(result,false);
 assert.match(en,/Source translation.*Source rows 2/);assert.match(en,/incomplete or failed validation/);
 assert.match(deliveryErrorReason('network'),/connect/);assert.match(deliveryErrorReason('output_truncated'),/truncated/);
 assert.match(en,/Improvement analysis.*Source rows 5–6, 9/);
 assert.match(en,/Voice of customer.*Source rows 11/);assert.doesNotMatch(en,/\p{Script=Han}/u);
 assert.match(zh,/原表行 5–6, 9/);assert.match(zh,/模型输出未通过完整性校验/);
});
test('01140 partial results reject duplicate IDs and preserve accepted translations through a connection error',async()=>{
 const input={targetLang:'zh',items:['a','b','c'].map(id=>({id,text:'original '+id}))};
 const items=['a','b','b'].map(id=>({id,translation:'译文',detectedLanguage:'en',isTargetLanguage:false}));
 const accepted=verifiedTranslationItems({items},input,validateReportTranslationResult);
 assert.deepEqual([...accepted.keys()],['a']);
 let saved,calls=0;
 await assert.rejects(completeTranslationItems({input,accepted,previousCode:'invalid_output',
  request:async()=>{calls++;throw Object.assign(new Error('offline'),{code:'NETWORK'});},
  checkpoint:async data=>{saved=data;}
 }),/offline/);
 assert.equal(calls,1);assert.deepEqual(saved.items,[items[0]]);assert.equal(saved.partial,true);
});
