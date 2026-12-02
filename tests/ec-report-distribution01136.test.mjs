import test from 'node:test';
import assert from 'node:assert/strict';
import {RATING_LINKED_CLASSIFICATION_POLICY as policy} from '../public/ecommerce-classification-policy.mjs';
import {hasRatingLinkedEcClassification,frozenEcReportClassification,ecReportTypeDistribution,renderEcReportDistribution} from '../public/ec-report-distribution.mjs';
import {ecReportVocSummary,ecReportVocAnalysisRecords} from '../public/ec-report-voc.mjs';
import {buildSceneReportHtml} from '../public/scene-delivery.mjs';
import {buildBusinessReportHtml} from '../public/business-report.mjs';
import {sceneReportFixture} from './scene-report-fixtures.mjs';
import {classificationReportFixture} from './ec-report-distribution01136-fixtures.mjs';


const group=(summary,type)=>summary.groups.find(row=>row.type===type);
const counts=row=>Object.fromEntries(row.children.map(child=>[child.key,child.count]));
const currentHuman=(snapshot,id,values)=>{const audit=snapshot.sceneAudit.find(row=>row.id===id);audit.review.classification={schemaVersion:policy,runId:'run-current',at:'2026-12-02T10:00:00Z',...values};return audit.review.classification;};

test('01136 frozen ratings produce 3 positive subtypes and 4 distinct neutral/negative voice groups',()=>{
 const {snapshot}=classificationReportFixture(),before=structuredClone(snapshot),summary=ecReportTypeDistribution(snapshot);
 assert.equal(summary.hierarchical,true);assert.equal(summary.total,11);assert.deepEqual(summary.groups.map(row=>[row.type,row.count]),[['好评',3],['中评',4],['差评',4]]);
 assert.deepEqual(counts(group(summary,'好评')),{'好评正向':1,'好评负向':1,'无效评价':1});
 for(const type of ['中评','差评'])assert.deepEqual(counts(group(summary,type)),{'substantive':1,'strong-negative':1,'none':1,'invalid':1});
 for(const row of summary.groups){assert.equal(row.children.reduce((n,item)=>n+item.count,0),row.count);assert.equal(row.percentage,row.count/11*100);}
 assert.deepEqual(ecReportVocSummary(snapshot).counts,{positive:3,negative:5,invalid:3,unknown:0,valid:8,total:11});
 assert.deepEqual(ecReportVocAnalysisRecords(snapshot).map(row=>row.id),['good-negative','neutral-substantive','negative-substantive']);assert.deepEqual(snapshot,before);
});

test('01136 current human review takes priority, including none valid versus none invalid',()=>{
 const {snapshot}=classificationReportFixture();
 const review=currentHuman(snapshot,'neutral-substantive',{evaluationType:'中评',vocKind:'none',voiceValidity:'invalid',reason:'Human invalid feedback.'});
 let frozen=frozenEcReportClassification(snapshot,'neutral-substantive');assert.equal(frozen.source,'human');assert.equal(frozen.classification.voiceValidity,'invalid');
 assert.deepEqual(counts(group(ecReportTypeDistribution(snapshot),'中评')),{'substantive':0,'strong-negative':1,'none':1,'invalid':2});
 assert.equal(ecReportVocSummary(snapshot).counts.invalid,4);assert.equal(ecReportVocSummary(snapshot).counts.positive,3);
 review.voiceValidity='valid';assert.equal(ecReportVocSummary(snapshot).counts.positive,4);assert.equal(counts(group(ecReportTypeDistribution(snapshot),'中评')).none,2);
 review.runId='old-run';assert.equal(frozenEcReportClassification(snapshot,'neutral-substantive').source,'ai');
 review.runId='run-current';delete review.at;assert.equal(frozenEcReportClassification(snapshot,'neutral-substantive').source,'ai');
});

test('01136 missing or invalid rating uses saved manual type; valid rating controls top type',()=>{
 const {snapshot}=classificationReportFixture();
 snapshot.records[0].raw22[10]='';currentHuman(snapshot,'good-positive',{evaluationType:'差评',vocKind:'none',voiceValidity:'invalid'});
 snapshot.records[1].raw22[10]='3.5';currentHuman(snapshot,'good-negative',{evaluationType:'中评',vocKind:'none',voiceValidity:'valid'});
 currentHuman(snapshot,'negative-invalid',{evaluationType:'好评正向',vocKind:'none',voiceValidity:'invalid'});
 const summary=ecReportTypeDistribution(snapshot);assert.deepEqual(summary.groups.map(row=>[row.type,row.count]),[['好评',1],['中评',5],['差评',5]]);
 assert.equal(counts(group(summary,'中评')).none,2);assert.equal(counts(group(summary,'差评')).invalid,2);
});

test('01136 incomplete classification is pending, never inferred as positive from rating',()=>{
 const {snapshot}=classificationReportFixture();snapshot.sceneAudit[0].capabilities.outputs.ecommerceClassification.status='uncertain';snapshot.records[0].vocKind='none';
 snapshot.sceneAudit[1].capabilities.outputs.ecommerceClassification.status='failed';snapshot.records[1].raw22[10]='';
 const summary=ecReportTypeDistribution(snapshot);assert.equal(counts(group(summary,'好评')).unknown,1);assert.equal(group(summary,'unknown').count,1);
 assert.equal(frozenEcReportClassification(snapshot,'good-positive').classification,null);assert.equal(ecReportVocSummary(snapshot).counts.unknown,2);
});

test('01136 old frozen snapshots retain legacy type and VOC semantics even when ratings conflict',()=>{
 const {snapshot}=classificationReportFixture();delete snapshot.classificationReviewPolicy;snapshot.records[0].raw22[10]=1;
 assert.equal(hasRatingLinkedEcClassification(snapshot),false);const summary=ecReportTypeDistribution(snapshot);assert.equal(summary.hierarchical,false);
 assert.equal(group(summary,'好评').count,2);assert.equal(group(summary,'无效评价').count,3);assert.equal(group(summary,'差评').count,3);
 assert.equal(frozenEcReportClassification(snapshot,'good-positive').classification.evaluationType,'好评正向');
 const before=structuredClone(snapshot);ecReportVocSummary(snapshot);assert.deepEqual(snapshot,before);
});

test('01136 newly saved review activates projection on its row in an older task only',()=>{
 const {snapshot}=classificationReportFixture();delete snapshot.classificationReviewPolicy;
 snapshot.records[0].raw22[10]=1;currentHuman(snapshot,'good-positive',{evaluationType:'差评',vocKind:'none',voiceValidity:'invalid'});
 snapshot.records[1].raw22[10]=1;
 assert.equal(hasRatingLinkedEcClassification(snapshot),true);assert.equal(frozenEcReportClassification(snapshot,'good-positive').ratingLinked,true);assert.equal(frozenEcReportClassification(snapshot,'good-negative').ratingLinked,false);
 const summary=ecReportTypeDistribution(snapshot);assert.equal(group(summary,'好评').count,1);assert.equal(group(summary,'差评').count,4);assert.equal(group(summary,'无效评价').count,3);
 const human=snapshot.sceneAudit[0].review.classification;human.runId='stale';assert.equal(hasRatingLinkedEcClassification(snapshot),false);human.runId='run-current';delete human.at;assert.equal(hasRatingLinkedEcClassification(snapshot),false);
});

test('01136 distribution and VOC count each frozen record ID once and handle an empty batch',()=>{
 const {snapshot}=classificationReportFixture();snapshot.records.push(structuredClone(snapshot.records[0]));assert.equal(ecReportTypeDistribution(snapshot).total,11);assert.equal(ecReportVocSummary(snapshot).counts.total,11);
 const empty={classificationReviewPolicy:policy,records:[]};assert.equal(ecReportTypeDistribution(empty).total,0);assert.doesNotMatch(renderEcReportDistribution({snapshot:empty}),/NaN|Infinity/);
});

for(const configured of [false,true])for(const language of ['zh','en'])test(`01136 ${configured?'configured':'legacy'} ${language} report renders the same hierarchy with frozen counts`,()=>{
 const {snapshot,enrichment,translations}=classificationReportFixture(configured),before=structuredClone(snapshot),build=configured?buildSceneReportHtml:buildBusinessReportHtml;
 const html=build(snapshot,enrichment,{language,translations}),distribution=html.match(/<table class="ec-type-distribution">[\s\S]*?<\/table>/)?.[0];
 assert.ok(distribution);assert.equal((distribution.match(/scope="rowgroup"/g)||[]).length,3);assert.equal((distribution.match(/<td>1<\/td>/g)||[]).length,11);assert.match(distribution,/27\.3%/);assert.match(distribution,/36\.4%/);assert.doesNotMatch(distribution,/999/);
 if(language==='en'){assert.match(distribution,/Positive reviews|Neutral reviews|Negative reviews/);assert.match(distribution,/Meaningful non-negative feedback/);assert.match(distribution,/Invalid feedback/);assert.doesNotMatch(distribution,/[\u4e00-\u9fff]/);}else{assert.match(distribution,/有意义非负面/);assert.match(distribution,/强烈负面（无具体问题）/);assert.match(distribution,/无效声音/);}
 assert.deepEqual(snapshot,before);
 delete snapshot.classificationReviewPolicy;assert.doesNotMatch(build(snapshot,enrichment,{language,translations}),/class="ec-type-distribution"/);
});

for(const language of ['zh','en'])test(`01136 NP ${language} report remains unchanged even with a classification policy marker`,()=>{
 const sections=html=>html.match(/<section class="report-section"[\s\S]*?<\/section>/g),{snapshot,enrichment,translations}=sceneReportFixture('conversation'),before=sections(buildSceneReportHtml(snapshot,enrichment,{language,translations}));
 snapshot.classificationReviewPolicy=policy;assert.deepEqual(sections(buildSceneReportHtml(snapshot,enrichment,{language,translations})),before);
});
