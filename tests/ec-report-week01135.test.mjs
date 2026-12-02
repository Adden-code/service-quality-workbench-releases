import test from 'node:test';
import assert from 'node:assert/strict';
import {createEcInspectionPeriod,ecReportInspectionPeriod,ecReportSamplingPeriod,ecReportMetadataAuditRows,normalizeEcReportMetadata} from '../public/ec-report-metadata.mjs';
import {createBusinessDeliverySnapshot} from '../public/business-delivery.mjs';
import {buildBusinessReportHtml} from '../public/business-report.mjs';
import {createEcommerceManager} from '../public/ecommerce-manager.mjs';
import {createEcommerceSample} from './system-ec-fixture.mjs';
import {parseEcommerceFile} from '../public/ecommerce-input.mjs';
import {publishedFixture,sourceRow} from './v21-runtime-fixtures.mjs';
import {setLocale,getLocale} from '../public/i18n.mjs';

const banner=html=>html.match(/<header[\s>][\s\S]*?<\/header>/)?.[0]||'';
test('EC sampling week uses the current inspection run and preserves its timestamp and provenance',()=>{
 const task={createdAt:'2026-11-03T09:00:00+08:00',aiRun:{id:'synthetic-current',inspectionAt:'2026-11-20T10:00:00+08:00',startedAt:'2026-11-19T09:00:00+08:00'},aiRunHistory:[{id:'synthetic-old',inspectionAt:'2026-11-10T10:00:00+08:00'}]},before=structuredClone(task);
 const period=createEcInspectionPeriod(task,[{inspectionAt:'2026-11-25T10:00:00+08:00'}]);
 assert.deepEqual(period,{schemaVersion:1,label:'W47',isoYear:2026,week:47,timezone:'Asia/Shanghai',timestamp:'2026-11-20T10:00:00+08:00',source:'task.aiRun.inspectionAt',runId:'synthetic-current'});
 assert.deepEqual(task,before);
});

test('ISO week uses Shanghai midnight and the ISO week year across calendar boundaries',()=>{
 for(const [timestamp,label,isoYear] of [['2026-11-22T15:59:59Z','W47',2026],['2026-11-22T16:00:00Z','W48',2026],['2026-11-23 00:00:00','W48',2026],['2021-01-01T12:00:00+08:00','W53',2020],['2018-12-31T00:00:00+08:00','W01',2019]]){
  const period=createEcInspectionPeriod({aiRun:{inspectionAt:timestamp}});assert.equal(period.label,label,timestamp);assert.equal(period.isoYear,isoYear,timestamp);
 }
});

test('older run timestamps, saved inspection facts and task creation are explicit ordered fallbacks',()=>{
 assert.equal(createEcInspectionPeriod({aiRun:{startedAt:'2026-11-20T10:00:00Z'}}).source,'task.aiRun.startedAt');
 assert.equal(createEcInspectionPeriod({aiRunHistory:[{inspectionAt:'2026-11-03T10:00:00Z'},{inspectionAt:'2026-11-20T10:00:00Z'}]}).label,'W47');
 assert.equal(createEcInspectionPeriod({createdAt:'2026-11-03T10:00:00Z'},[{timeFacts:{inspectionAt:'2026-11-20T10:00:00Z'}}]).source,'records[0].timeFacts.inspectionAt');
 assert.equal(createEcInspectionPeriod({createdAt:'2026-11-03T10:00:00Z',aiRun:{inspectionAt:'invalid'}}).source,'task.createdAt');
 assert.equal(createEcInspectionPeriod({createdAt:'2026-02-30T10:00:00Z'}),null);
 const old={createdAt:'2026-12-02T10:00:00Z',ecReportMetadata:normalizeEcReportMetadata({samplingPeriod:'Historical manual period'}),records:[{startedAt:'2026-11-20T10:00:00Z',raw22:['','Source sampling period']}]},before=structuredClone(old);
 assert.equal(ecReportSamplingPeriod(old),'Historical manual period');assert.equal(ecReportInspectionPeriod(old),null);assert.deepEqual(old,before);
 assert.equal(ecReportSamplingPeriod({...old,ecReportMetadata:undefined,basis:{samplingPeriods:['Legacy source period']}}),'Legacy source period');
 assert.equal(ecReportSamplingPeriod({...old,basis:{inspectionAts:['2026-11-20T10:00:00+08:00']}}),'W47');
});

test('new EC snapshots freeze the inspection week across later report dates and preserve old task/source metadata',()=>{
 const row=sourceRow();row.ecommerce.raw[1]='Original source period';const {state}=publishedFixture([row]),task=state.tasks[0];
 task.ecReportMetadata=normalizeEcReportMetadata({samplingPeriod:'Historical manual period',reportRegion:'Synthetic region'});
 task.aiRun={id:'synthetic-run',inspectionAt:'2026-11-20T10:00:00+08:00'};
 const before=structuredClone(state),first=createBusinessDeliverySnapshot(state,{taskId:task.id,now:'2026-11-21T10:00:00+08:00'}),later=createBusinessDeliverySnapshot(state,{taskId:task.id,now:'2026-12-02T10:00:00+08:00'});
 assert.deepEqual(first.inspectionPeriod,later.inspectionPeriod);assert.equal(first.taskCreatedAt,task.createdAt);assert.equal(ecReportSamplingPeriod(later),'W47');assert.deepEqual(state,before);
 assert.deepEqual(later.ecReportMetadata,task.ecReportMetadata);assert.equal(later.records[0].raw22[1],'Original source period');
 for(const language of ['zh','en']){const html=buildBusinessReportHtml(later,{}, {language});assert.match(banner(html),/W47/);assert.doesNotMatch(banner(html),/Historical manual period|Original source period/);assert.doesNotMatch(html,/<footer/);assert.ok(ecReportMetadataAuditRows(later).some(row=>row[1]==='Historical manual period'));}
 const audit=ecReportMetadataAuditRows(later);assert.ok(audit.some(row=>row[1]==='task.aiRun.inspectionAt'));assert.ok(audit.some(row=>row[1]==='2026-W47'));
 const stored=structuredClone(later);task.aiRun.inspectionAt='2026-12-01T10:00:00+08:00';assert.deepEqual(later,stored);assert.equal(ecReportSamplingPeriod(later),'W47');
});

test('new EC import has no manual sampling field and ignores the legacy field on restored drafts',async()=>{
 const language=getLocale();let dialog,payload;
 const manager=createEcommerceManager({getDialog:()=>dialog,openDialog:value=>{dialog=value;},renderDialog(){},toast(){},getRuleVersions:()=>[{version:'V1.0'}],createTask:async value=>{payload=value;}});
 await manager.action('ec-open');const file=new File([await createEcommerceSample()],'synthetic-week.xlsx');
 Object.assign(dialog,{file,fileName:file.name,parsed:await parseEcommerceFile(file),name:'Synthetic week',reviewer:'Synthetic reviewer',basisVersion:'V1.0',samplingPeriod:'Restored old manual value',reportRegion:'Synthetic region'});
 try{
  for(const locale of ['zh','en']){setLocale(locale);const html=manager.dialog(dialog);assert.doesNotMatch(html,/id="ec-sampling-period"/);assert.match(html,/W47/);if(locale==='en')assert.doesNotMatch(html,/抽检周期按系统/);}
  assert.equal(manager.input({target:{id:'ec-sampling-period',value:'New manual value'}}),false);
  await manager.action('ec-create');assert.ok(payload,dialog.error);assert.deepEqual(payload.ecReportMetadata,{schemaVersion:1,samplingPeriod:'',reportRegion:'Synthetic region'});assert.equal(dialog.samplingPeriod,'Restored old manual value');
 }finally{setLocale(language);}
});
