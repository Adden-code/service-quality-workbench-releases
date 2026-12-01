import test from 'node:test';
import assert from 'node:assert/strict';
import {getDashboard,getDashboardScope} from '../public/domain.mjs';
import {getManagementReport,buildManagementHtml} from '../public/management-report.mjs';
import {overviewView} from '../public/views.mjs';
import {setLocale} from '../public/i18n.mjs';

const rule={id:'SYNTHETIC-R1',name:'Synthetic check',title:'Synthetic check',version:'V1',category:'Synthetic',policyIds:[]};
function fixture({createdAt='2026-11-30T10:00:00+08:00',sourceDates=['2026-09-03T09:00:00+08:00','2026-10-14T09:00:00+08:00']}={}) {
  const task={id:'SYNTHETIC-T1',name:'Synthetic batch',mode:'manual',createdAt,status:'待审核',progress:0,basisSnapshot:{rules:[rule],policies:[]},importLineage:{schemaVersion:1,firstTaskId:'SYNTHETIC-T1',ordinal:1}};
  const sessions=sourceDates.map((startedAt,index)=>({id:`SYNTHETIC-S${index+1}`,externalId:`SOURCE-${index+1}`,taskId:task.id,startedAt,expectedRuleIds:[rule.id],aiResults:[],turns:[],review:{status:'待审核',completedAt:null,drafts:{},notes:'',history:[]}}));
  task.sessionIds=sessions.map(session=>session.id);
  return {tasks:[task],sessions,activity:[]};
}
const ids=scope=>scope.sessions.map(session=>session.id);
function confirm(session,at,verdict='符合') {
  session.review.status='已确认';session.review.completedAt=at;
  session.review.drafts[rule.id]={ruleId:rule.id,verdict,reason:'Synthetic judgment',evidence:[],referenceIds:[],source:'人工独立审核'};
}

test('01130 September/October conversations imported in November belong to November and the operation week',()=>{
  const state=fixture(),before=structuredClone(state);
  for(const options of [{period:'month',referenceDate:'2026-11-30'},{period:'week',referenceDate:'2026-12-01'}]) {
    const stats=getDashboard(state,options);
    assert.equal(stats.totalSessions,2);assert.equal(stats.reviewedCount,0);assert.equal(stats.passCount,0);
    assert.equal(stats.unknownDateCount,0);
  }
  assert.equal(getDashboard(state,{period:'month',referenceDate:'2026-10-31'}).totalSessions,0);
  assert.equal(getDashboard(state,{period:'month',referenceDate:'2026-12-01'}).totalSessions,0);
  assert.deepEqual(state,before,'statistics must not rewrite source timestamps or stored records');
});

test('01130 December import counts every record despite September, October or missing source timestamps',()=>{
  const state=fixture({createdAt:'2026-12-01T10:00:00+08:00',sourceDates:['2026-09-03T09:00:00+08:00','2026-10-14T09:00:00+08:00','']});
  const stats=getDashboard(state,{period:'month',referenceDate:'2026-12-01'});
  assert.equal(stats.totalSessions,3);assert.equal(stats.unknownDateCount,0);
});

test('01130 per-record inspection or review includes only the operated record, once across many actions',()=>{
  const state=fixture(),row=state.sessions[0],at='2026-12-01T10:00:00+08:00';
  row.aiExecution={status:'completed',startedAt:at,completedAt:at};
  row.aiResults=[{ruleId:rule.id,verdict:'符合',reason:'Synthetic AI',evidence:[],referenceIds:[]}];
  row.review.history=[{at},{at}];row.review.timeSegments=[{at,elapsedMs:1000}];
  state.activity=[{sessionId:row.id,taskId:row.taskId,at,action:'完成审核'}];
  // A batch run date must not pull untouched rows into a new month.
  state.tasks[0].aiRun={startedAt:at,completedAt:at};
  confirm(row,at);
  const stats=getDashboard(state,{period:'month',referenceDate:'2026-12-01'});
  assert.equal(stats.totalSessions,1);assert.equal(stats.reviewedCount,1);assert.equal(stats.aiProcessed,1);assert.equal(stats.passCount,1);
  assert.deepEqual(ids(getDashboardScope(state,{period:'month',referenceDate:'2026-12-01'})),[row.id]);
  assert.equal(stats.trend.reduce((sum,point)=>sum+point.reviewed,0),1);
  assert.equal(getDashboard(state,{period:'all'}).totalSessions,2);
});

test('01130 persisted manual operations and per-row queue records recover activity without source-time fallback',()=>{
  const at='2026-12-01T10:00:00+08:00';
  const operations=[
    (state,row)=>{row.review.completedAt=at;},
    (state,row)=>{row.review.history=[{at}];},
    (state,row)=>{row.review.classification={at};},
    (state,row)=>{row.review.classificationHistory=[{at}];},
    (state,row)=>{row.review.returnHistory=[{at}];},
    (state,row)=>{row.review.resolutionHistory=[{at}];},
    (state,row)=>{row.review.timeSegments=[{at,elapsedMs:1000}];},
    (state,row)=>{state.activity=[{sessionId:row.id,taskId:row.taskId,at,action:'重新审核'}];},
    (state,row)=>{state.tasks[0].aiQueue={rows:[{sessionId:row.id,startedAt:at,completedAt:at}]};},
    (state,row)=>{row.aiExecution={status:'failed',startedAt:at,completedAt:at};},
    (state,row)=>{row.aiDecisionHistory=[{decidedAt:at}];},
    (state,row)=>{row.nativeLanguageRetryHistory=[{at}];},
  ];
  for(const operate of operations){
    const state=fixture(),row=state.sessions[0];operate(state,row);
    assert.deepEqual(ids(getDashboardScope(state,{period:'month',referenceDate:'2026-12-01'})),[row.id]);
  }
});

test('01130 recorded import activity recovers missing creation dates; lifecycle and inspection cutoff do not invent activity',()=>{
  const state=fixture({createdAt:''}),at='2026-12-01T10:00:00+08:00',options={period:'month',referenceDate:'2026-12-01'};
  state.tasks[0].aiRun={inspectionAt:at};
  state.tasks[0].lifecycle={archivedAt:at};
  state.activity=[{taskId:state.tasks[0].id,action:'归档任务',at}];
  assert.equal(getDashboard(state,options).totalSessions,0);
  state.activity.push({taskId:state.tasks[0].id,action:'导入业务任务',at});
  assert.equal(getDashboard(state,options).totalSessions,2);
  assert.equal(getDashboard(state,options).unknownDateCount,0);
});

test('01130 AI-final and awaiting-human outcomes retain their quality denominator and decision-date trend',()=>{
  const state=fixture(),at='2026-12-01T10:00:00+08:00';
  for(const [index,row] of state.sessions.entries()){
    row.reviewPolicy={version:1,enabled:true};
    row.aiExecution={status:'completed',runId:'SYNTHETIC-RUN',startedAt:at,completedAt:at};
    row.aiDecision={status:index===0?'PASS':'FAIL',runId:'SYNTHETIC-RUN',decidedAt:at};
    row.aiResults=[{ruleId:rule.id,verdict:index===0?'符合':'不符合',reason:'Synthetic AI',evidence:[],referenceIds:[]}];
  }
  const stats=getDashboard(state,{period:'month',referenceDate:'2026-12-01'});
  assert.equal(stats.totalSessions,2);assert.equal(stats.aiProcessed,2);assert.equal(stats.aiFinalCount,1);
  assert.equal(stats.humanConfirmedCount,0);assert.equal(stats.reviewedCount,1);assert.equal(stats.qualityReviewedCount,1);
  assert.equal(stats.passCount,1);assert.equal(stats.problemSessions,0);assert.equal(stats.pendingCount,1);
  assert.equal(stats.trend.find(point=>point.label==='2026-12-01').reviewed,1);
});

test('01130 unknown operation dates remain visible in All and batch, excluding neither by source date nor status',()=>{
  const state=fixture({createdAt:'invalid',sourceDates:['2026-12-01T09:00:00+08:00','']});
  for(const status of ['待质检','质检中','待审核','已完成']){
    state.tasks[0].status=status;
    const all=getDashboard(state,{period:'all',referenceDate:'2026-12-01'});
    assert.equal(all.totalSessions,2);assert.equal(all.reviewedCount,0);assert.equal(all.passCount,0);
    assert.equal(all.aiProcessed,0);assert.equal(all.unknownDateCount,2);
  }
  const month=getDashboardScope(state,{period:'month',referenceDate:'2026-12-01'});
  assert.equal(month.sessions.length,0);assert.equal(month.unknownDateCount,2);assert.deepEqual(month.unknownDateTaskIds,[state.tasks[0].id]);
  assert.equal(getDashboard(state,{period:'batch',taskId:state.tasks[0].id}).totalSessions,2);
});

test('01130 week and month use Beijing operation-day boundaries',()=>{
  const state=fixture({createdAt:''});
  state.sessions[0].aiExecution={startedAt:'2026-11-29T15:59:59Z'};
  state.sessions[1].aiExecution={startedAt:'2026-11-29T16:00:00Z'};
  assert.deepEqual(ids(getDashboardScope(state,{period:'week',referenceDate:'2026-12-01'})),[state.sessions[1].id]);
  state.sessions[0].aiExecution.startedAt='2026-11-30T15:59:59Z';
  state.sessions[1].aiExecution.startedAt='2026-11-30T16:00:00Z';
  assert.deepEqual(ids(getDashboardScope(state,{period:'month',referenceDate:'2026-12-01'})),[state.sessions[1].id]);
  state.sessions[1].aiExecution.startedAt='2026-12-02T00:00:00+08:00';
  assert.equal(getDashboard(state,{period:'month',referenceDate:'2026-12-01'}).totalSessions,0);
});

test('01130 All preserves archive/void and repeat-import policies with missing operation dates',()=>{
  const state=fixture({createdAt:'',sourceDates:['']});confirm(state.sessions[0],null);
  state.tasks[0].lifecycle={archivedAt:'2026-11-30T10:00:00+08:00'};
  for(const [id,ordinal,voided] of [['REPEAT',2,false],['VOID',1,true]]){
    const task=structuredClone(state.tasks[0]),row=structuredClone(state.sessions[0]);
    task.id=id;task.importLineage={schemaVersion:1,firstTaskId:ordinal===2?state.tasks[0].id:id,ordinal};
    task.lifecycle=voided?{voidedAt:'2026-11-30T10:00:00+08:00'}:{};
    row.id=id+'-ROW';row.taskId=id;task.sessionIds=[row.id];state.tasks.push(task);state.sessions.push(row);
  }
  for(const period of ['all','batch']){
    const options={period,...(period==='batch'?{taskId:state.tasks[0].id}:{})},stats=getDashboard(state,options);
    assert.equal(stats.totalSessions,1);assert.equal(stats.reviewedCount,1);assert.equal(stats.passCount,1);assert.equal(stats.pendingCount,0);
  }
  assert.equal(getDashboard(state,{period:'all',repeatImports:'include'}).totalSessions,2);
  assert.deepEqual(ids(getDashboardScope(state,{period:'all',repeatImports:'only'})),['REPEAT-ROW']);
  assert.equal(getDashboard(state,{period:'batch',taskId:'VOID'}).totalSessions,0);
  assert.equal(getDashboardScope(state,{period:'month',referenceDate:'2026-12-01'}).unknownDateCount,1,'repeat and void exclusions also apply to the missing-date notice');
});

test('01130 review trends use completion dates and final results, independent of import and repeated save dates',()=>{
  const state=fixture(),row=state.sessions[0];confirm(row,'2026-12-01T10:00:00+08:00','不符合');
  row.review.history=[{at:'2026-11-30T11:00:00+08:00'},{at:'2026-12-01T09:00:00+08:00'}];
  const stats=getDashboard(state,{period:'week',referenceDate:'2026-12-01'});
  assert.equal(stats.trend.find(point=>point.label==='2026-11-30').reviewed,0);
  assert.deepEqual(stats.trend.find(point=>point.label==='2026-12-01'),{label:'2026-12-01',reviewed:1,issues:1,problems:1});
  assert.equal(stats.problemSessions,1);assert.equal(stats.qualityReviewedCount,1);
  const report=getManagementReport(state,{period:'week',referenceDate:'2026-12-01'});
  assert.equal(report.stats.totalSessions,2);assert.deepEqual(report.stats.trend,stats.trend);
  assert.match(buildManagementHtml(state,{period:'all'}),/不按日期或质检状态过滤/);
  assert.doesNotMatch(buildManagementHtml(state,{period:'all'}),/筛选会话发生时间|排除尚待质检/);
});

test('01130 bilingual overview explains operation dates and missing-date recovery for legacy and triage records',()=>{
  const state=fixture({createdAt:'',sourceDates:['2026-10-01T00:00:00+08:00']});
  for(const triage of [false,true]){
    if(triage)state.sessions[0].reviewPolicy={version:1,enabled:true};
    const ui={dataMode:'manual',period:'all'};
    let html=overviewView(state,ui);
    assert.match(html,/按工作台导入、质检或审核的实际操作日期筛选/);assert.doesNotMatch(html,/按会话发生时间筛选/);
    html=overviewView(state,{...ui,period:'month'});
    assert.match(html,/缺少可用工作台操作日期/);assert.match(html,/data-id="SYNTHETIC-T1"/);
    setLocale('en',{storage:null});
    try{
      html=overviewView(state,{...ui,period:'month'});
      assert.match(html,/import, inspection or review operation/);assert.match(html,/no usable workbench operation date/);
      assert.doesNotMatch(html,/会话|操作日期|按工作台|文件工作区/);
    }finally{setLocale('zh',{storage:null});}
  }
});
