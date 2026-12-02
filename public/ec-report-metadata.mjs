import {operatorSite,systemValue} from './ecommerce-system-source.mjs';
// Batch labels describe the report only. Never feed them into row projections,
// operator-country detection, classification or timing calculations.
export function normalizeEcReportMetadata(value={}){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!['schemaVersion','samplingPeriod','reportRegion'].includes(key))||value.schemaVersion!==undefined&&value.schemaVersion!==1)throw new Error('电商批次报告信息结构无效。');
 const out={schemaVersion:1};
 for(const [key,label,max] of [['samplingPeriod','抽检周期',120],['reportRegion','报告地区',120]]){
  const text=value[key]??'';
  if(typeof text!=='string'||text.length>max||/[\u0000-\u001f\u007f]/.test(text))throw new Error(`${label}须为不超过${max}字符的单行文本。`);
  out[key]=text.trim();
 }
 return out;
}
export function validateEcReportMetadata(value){
 const normalized=normalizeEcReportMetadata(value);
 if(Object.keys(value).length!==3||Object.keys(normalized).some(key=>value[key]!==normalized[key]))throw new Error('电商批次报告信息须完整规范化保存。');
 return normalized;
}
const unique=values=>[...new Set(values.filter(value=>typeof value==='string'&&value.trim()).map(value=>value.trim()))];
const SHANGHAI='Asia/Shanghai';
const shanghaiDate=new Intl.DateTimeFormat('en-US',{timeZone:SHANGHAI,year:'numeric',month:'2-digit',day:'2-digit'});
function timestampMs(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?$/.test(value))return NaN;
 const date=Date.parse(`${value.slice(0,10)}T00:00:00Z`);if(!Number.isFinite(date)||new Date(date).toISOString().slice(0,10)!==value.slice(0,10))return NaN;
 // Older local timestamps have no offset; interpret them as Shanghai, never
 // the current browser/Node timezone. Source conversation dates are not inputs.
 return Date.parse(value.replace(' ','T')+(/(?:Z|[+-]\d{2}:\d{2})$/.test(value)?'':'+08:00'));
}
function inspectionPeriod(timestamp,source,runId){
 const ms=timestampMs(timestamp);if(!Number.isFinite(ms))return null;
 const parts=Object.fromEntries(shanghaiDate.formatToParts(ms).map(part=>[part.type,part.value]));
 const day=new Date(Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day)));
 day.setUTCDate(day.getUTCDate()+4-(day.getUTCDay()||7));
 const isoYear=day.getUTCFullYear(),week=Math.ceil(((day-Date.UTC(isoYear,0,1))/86400000+1)/7);
 return{schemaVersion:1,label:`W${String(week).padStart(2,'0')}`,isoYear,week,timezone:SHANGHAI,timestamp,source,...(runId?{runId}:{})};
}
/** Freeze the current inspection run, with task creation as an explicit fallback. */
export function createEcInspectionPeriod(task={},records=[]){
 const runs=[{run:task.aiRun,path:'task.aiRun'},...(task.aiRunHistory||[]).map((run,index)=>({run,path:`task.aiRunHistory[${index}]`})).sort((a,b)=>(timestampMs(b.run?.inspectionAt)||timestampMs(b.run?.startedAt)||0)-(timestampMs(a.run?.inspectionAt)||timestampMs(a.run?.startedAt)||0))];
 for(const {run,path} of runs)for(const key of ['inspectionAt','startedAt']){const period=inspectionPeriod(run?.[key],`${path}.${key}`,run?.id);if(period)return period;}
 const saved=records.flatMap((record,index)=>[{timestamp:record.inspectionAt,source:`records[${index}].inspectionAt`},{timestamp:record.timeFacts?.inspectionAt,source:`records[${index}].timeFacts.inspectionAt`},{timestamp:record.time?.inspectionAt,source:`records[${index}].time.inspectionAt`}]).filter(item=>Number.isFinite(timestampMs(item.timestamp))).sort((a,b)=>timestampMs(b.timestamp)-timestampMs(a.timestamp));
 if(saved.length)return inspectionPeriod(saved[0].timestamp,saved[0].source);
 return inspectionPeriod(task.createdAt,'task.createdAt');
}
/** Read-only compatibility for saved snapshots. Report generation time is excluded. */
export function ecReportInspectionPeriod(snapshot={}){
 const frozen=snapshot.inspectionPeriod;
 if(frozen){const period=inspectionPeriod(frozen.timestamp,frozen.source,frozen.runId);if(period)return period;}
 const saved=[createEcInspectionPeriod({},snapshot.records||[]),...(snapshot.basis?.inspectionAts||[]).map((timestamp,index)=>inspectionPeriod(timestamp,`basis.inspectionAts[${index}]`))].filter(Boolean).sort((a,b)=>timestampMs(b.timestamp)-timestampMs(a.timestamp));
 return saved[0]||inspectionPeriod(snapshot.taskCreatedAt,'task.createdAt');
}
export function ecReportSamplingPeriod(snapshot={}){
 const period=ecReportInspectionPeriod(snapshot);if(period)return period.label;
 return snapshot.ecReportMetadata?snapshot.ecReportMetadata.samplingPeriod||'':(snapshot.basis?.samplingPeriods||[]).filter(Boolean).join(' · ');
}
export function ecReportMetadataSummary(metadata,records){
 validateEcReportMetadata(metadata);
 const countries=unique(records.map(record=>record.raw22?.[3]??record.ecommerce?.raw?.[3]));
 const sources=records.map(record=>record.systemSource??record.ecommerce?.systemSource).filter(Boolean);
 const fallbackCountries=unique(sources.map(source=>operatorSite(systemValue(source,4),source.batchSite)).filter(site=>site.origin==='batch-manual').map(site=>site.value));
 return{samplingPeriods:metadata.samplingPeriod?[metadata.samplingPeriod]:[],reportRegions:metadata.reportRegion?[metadata.reportRegion]:countries,reportRegionSource:metadata.reportRegion?'batch-manual-override':countries.length?'source-country':'missing',ecReportMetadataAudit:{samplingPeriodSource:metadata.samplingPeriod?'batch-manual':'missing',reportRegionSource:metadata.reportRegion?'batch-manual-override':countries.length?'source-country':'missing',manualReportRegion:metadata.reportRegion,sourceCountries:countries,unrecognizedSiteFallbacks:fallbackCountries}};
}
export function ecReportMetadataAuditRows(snapshot,language='zh'){
 const metadata=snapshot.ecReportMetadata;if(!metadata)return[];
 const english=language==='en',L=(zh,en)=>english?en:zh,audit=snapshot.basis?.ecReportMetadataAudit??ecReportMetadataSummary(metadata,snapshot.records||[]).ecReportMetadataAudit;
 const period=ecReportInspectionPeriod(snapshot);
 return[
  ...(period?[[L('抽检周期','Sampling period'),`${period.isoYear}-${period.label}`],[L('抽检周期时间依据','Sampling period timestamp'),period.timestamp],[L('抽检周期来源','Sampling period source'),period.source==='task.createdAt'?L('尚无质检运行时间，使用任务创建时间','No inspection run timestamp; task creation time used'):period.source],[L('周次计算口径','Week calculation'),`ISO 8601 · ${period.timezone}`]]:[]),
  [period?L('历史手填抽检周期（仅留痕）','Historical manual sampling period (audit only)'):L('批次抽检周期','Batch sampling period'),metadata.samplingPeriod||L('未提供；不以生成时间替代','Not provided; generation time is not a substitute')],
  [L('报告地区','Report region'),(snapshot.basis?.reportRegions||[]).join(' · ')||L('未提供','Not provided')],
  [L('报告地区来源','Report region source'),audit.reportRegionSource==='batch-manual-override'?L('批次手工覆盖（仅报告地区）','Manual batch override (report region only)'):audit.reportRegionSource==='source-country'?L('来源国家去重汇总（运营商识别；未识别记录可用本批站点补充）','Distinct source countries (operator detection; batch site fallback for unrecognized rows)'):L('未提供','Not provided')],
  [L('原始识别国家汇总','Source country summary'),audit.sourceCountries.join(' · ')||L('未提供','Not provided')],
  [L('报告地区适用范围','Report region scope'),L('只用于报告顶部；不改变原始数据、逐条站点和时效依据。','Report banner only; source data, row sites and timing evidence are unchanged.')],
 ];
}
