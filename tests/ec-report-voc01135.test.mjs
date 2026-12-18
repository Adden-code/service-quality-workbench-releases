import test from 'node:test';
import assert from 'node:assert/strict';
import {frozenEcReportVoice,ecReportVocSummary,ecReportVocAnalysisRecords,renderEcReportVoc} from '../public/ec-report-voc.mjs';
import {sceneReportLocale} from '../public/scene-delivery-locale.mjs';
import {sceneReportFixture} from './scene-report-fixtures.mjs';
import {reportFixture} from './business-report-fixtures.mjs';
import {buildBusinessReportHtml} from '../public/business-report.mjs';

function fixture(){
 const cases=[['good','服务很好','好评正向','positive','none'],['okay','还可以','中评','positive','none'],['average','一般','差评','positive','none'],['issue','接口松动，无法充电','好评负向','negative','substantive'],['angry','糟透了','差评','negative','strong-negative'],['emoji','😡😡','无效评价','invalid','none'],['unknown','等待分类的评论','好评正向',null,null]];
 const snapshot={schemaVersion:1,records:cases.map(([id,comment,evaluationType])=>({id,externalId:'source-'+id,evaluationType,raw22:[...Array(8).fill(''),comment,'Synthetic reply']})),sceneAudit:cases.map(([id,comment,evaluationType,polarity,vocKind])=>({id,execution:{runId:'run-current',status:'completed'},review:{},capabilities:{outputs:{ecommerceClassification:{status:polarity?'completed':'uncertain',value:polarity?{polarity,vocKind,evaluationType}:null,reason:'Synthetic classification',evidence:[{quote:comment}]}}}}))};
 const enrichment={vocItems:[{id:'issue',valid:true,scene:'兼容性与功能',painPoint:'无法充电',evidenceQuote:'接口松动'}],translations:Object.fromEntries(cases.map(([id])=>[id,{comment:{status:'translated',text:'Translated original '+id,detectedLanguage:'zh'}}]))};
 return{snapshot,enrichment};
}
const voiceSection=html=>html.split('id="voice-of-customer"')[1]?.split('</section>')[0];

test('01135 frozen VOC counts include good, okay and average; invalid and unknown stay out',()=>{
 const {snapshot,enrichment}=fixture(),before=structuredClone({snapshot,enrichment}),result=ecReportVocSummary(snapshot,enrichment);
 assert.deepEqual(result.counts,{positive:3,negative:2,invalid:1,unknown:1,valid:5,total:7});
 assert.deepEqual(result.positive.map(row=>row.id),['good','okay','average']);assert.equal(result.negative[0].analysis.painPoint,'无法充电');
 enrichment.vocItems=[{id:'emoji',valid:true,scene:'价格',painPoint:'Invented',evidenceQuote:'😡'},{id:'unknown-model-row',valid:true},{id:'good',valid:false}];
 assert.deepEqual(ecReportVocSummary(snapshot,enrichment).counts,result.counts);assert.equal(ecReportVocSummary(snapshot,enrichment).negative[0].analysis,null);
 assert.deepEqual(snapshot,before.snapshot);
});

test('01135 current saved human voice classification outranks AI and rating; stale/unsaved reviews do not',()=>{
 const {snapshot}=fixture(),row=snapshot.sceneAudit.find(r=>r.id==='issue');
 row.review.classification={runId:'run-current',at:'2026-12-02T09:00:00Z',evaluationType:'差评',vocKind:'none',reason:'人工确认没有负面问题'};
 assert.equal(frozenEcReportVoice(snapshot,'issue').group,'positive');assert.equal(frozenEcReportVoice(snapshot,'issue').source,'human');assert.deepEqual(ecReportVocAnalysisRecords(snapshot),[]);
 row.review.classification={...row.review.classification,evaluationType:'好评正向',vocKind:'substantive'};
 assert.equal(frozenEcReportVoice(snapshot,'issue').group,'negative');assert.deepEqual(ecReportVocAnalysisRecords(snapshot).map(r=>r.id),['issue']);
 row.review.classification.evaluationType='无效评价';assert.equal(frozenEcReportVoice(snapshot,'issue').group,'invalid');
 row.review.classification.runId='old-run';assert.equal(frozenEcReportVoice(snapshot,'issue').source,'ai');
 row.review.classification.runId='run-current';delete row.review.classification.at;assert.equal(frozenEcReportVoice(snapshot,'issue').source,'ai');
 row.capabilities.outputs.ecommerceClassification.status='uncertain';assert.equal(frozenEcReportVoice(snapshot,'issue').group,'unknown');
});

test('01135 explicit frozen record vocKind works for legacy records, while rating alone does not',()=>{
 const snapshot={records:[{id:'a',evaluationType:'差评',vocKind:'none'},{id:'b',evaluationType:'好评正向',vocKind:'substantive'},{id:'c',evaluationType:'无效评价',vocKind:'none'},{id:'d',evaluationType:'好评正向'}]};
 assert.deepEqual(ecReportVocSummary(snapshot).counts,{positive:1,negative:1,invalid:1,unknown:1,valid:2,total:4});
});

test('01135 all-positive batches show actual originals; negative/invalid batches do not fabricate positive content',()=>{
 const {snapshot,enrichment}=fixture();snapshot.records=snapshot.records.slice(0,3);
 const html=renderEcReportVoc({snapshot,enrichment,translation:(_raw,record)=>enrichment.translations[record.id].comment});
 for(const value of ['服务很好','还可以','一般','Translated original good','Translated original okay','Translated original average'])assert.ok(html.includes(value),value);
 assert.match(html,/用户正向声音 · 3/);assert.match(html,/本批没有已归类的负面声音/);
 const second=fixture();second.snapshot.records=second.snapshot.records.slice(3,6);
 const noPositive=renderEcReportVoc(second);assert.match(noPositive,/用户正向声音 · 0/);assert.match(noPositive,/本批没有已归类的正面声音/);assert.doesNotMatch(noPositive,/Translated original good|<td>服务很好<\/td>|class="voc-invalid"/);
});

test('01135 invalid, duplicate and foreign model memberships cannot replace grounded source or create an issue',()=>{
 const {snapshot,enrichment}=fixture();enrichment.vocItems=[{id:'issue',valid:true,scene:'产品质量',painPoint:'Invented analysis',evidenceQuote:'Not in source'},{id:'angry',valid:true,scene:'产品质量',painPoint:'Invented battery failure',evidenceQuote:'糟透了'},{id:'good',valid:true,scene:'价格',painPoint:'Invented negative',evidenceQuote:'服务很好'}];
 const html=renderEcReportVoc({snapshot,enrichment});assert.doesNotMatch(html,/Invented/);assert.match(html,/痛点分析尚未取得/);assert.match(html,/接口松动，无法充电/);assert.match(html,/明确负面态度，不归具体问题类型/);
 enrichment.vocItems=[{id:'issue',valid:true,scene:'产品质量',painPoint:'Duplicate analysis',evidenceQuote:'接口松动'},{id:'issue',valid:true,scene:'产品质量',painPoint:'Duplicate analysis',evidenceQuote:'接口松动'}];assert.equal(ecReportVocSummary(snapshot,enrichment).negative[0].analysis,null);
 snapshot.records[0].raw22[8]='<img src=x onerror="alert(1)">';assert.match(renderEcReportVoc({snapshot}),/&lt;img/);assert.doesNotMatch(renderEcReportVoc({snapshot}),/<img/);
});

for(const native of [false,true])for(const language of ['zh','en'])test(`01135 ${native?'native':'legacy'} ${language} VOC uses existing source translations and keeps original text`,()=>{
 const f=fixture(),{snapshot}=sceneReportFixture('ecommerce',f.snapshot.records.length);snapshot.records=snapshot.records.map((row,index)=>({...row,...f.snapshot.records[index]}));snapshot.sceneAudit=snapshot.sceneAudit.map((row,index)=>({...row,...f.snapshot.sceneAudit[index],review:{...row.review,...f.snapshot.sceneAudit[index].review}}));
 if(native){snapshot.executionSnapshot.languageExecution={mode:'native-v1',contentLanguage:language,selectedMaterialHash:'synthetic-hash'};snapshot.executionSnapshot.languageMaterialRef='synthetic-ref';snapshot.nativeDisplay={materialRef:'synthetic-ref',languageExecution:{selectedMaterialHash:'synthetic-hash'},terms:[],rules:[],template:snapshot.executionSnapshot.template};}
 const locale=sceneReportLocale(snapshot,f.enrichment,{language}),html=renderEcReportVoc({snapshot,enrichment:f.enrichment,T:locale.text,L:(zh,en)=>locale.english?en:zh,source:locale.source,translation:locale.translation});
 assert.ok(html.includes(language==='en'?'Positive customer feedback · 3':'用户正向声音 · 3'));assert.match(html,/服务很好/);assert.match(html,/Translated original good/);assert.match(html,/Strong negative sentiment|强烈负面情绪/);
 if(language==='en'){assert.doesNotMatch(html,/无效评价|痛点分析|无负面声音/);assert.match(html,/Customer review — Original/);assert.match(html,/Invalid feedback: 1; awaiting classification: 1/);}
});

for(const language of ['zh','en'])test(`01135 non-configured ${language} export uses the same VOC groups and preserves original comments`,()=>{
 const {snapshot,enrichment}=reportFixture();snapshot.records.forEach((row,index)=>{row.vocKind=index===1?'substantive':'none';if(index===2)row.evaluationType='无效评价';});
 const html=buildBusinessReportHtml(snapshot,enrichment,{language}),section=voiceSection(html);
 assert.ok(section);assert.ok(section.includes(language==='en'?'Positive customer feedback · 2':'用户正向声音 · 2'));assert.ok(section.includes(language==='en'?'Negative customer feedback · 1':'用户负向声音 · 1'));assert.match(section,/用户case-good评论/);assert.doesNotMatch(section,/不得直接使用同语种文本字段/);
});
