import {e} from './ui.mjs';
import {getLocale} from './i18n.mjs';
import {qualityTasks} from './ai-quality-export.mjs';

export function auditDownloadControl(ui,taskId,enabled,stale,en){
 const checked=ui.businessAuditTaskId===taskId;
 const button=(name,text)=>'<button type="button" class="btn" data-act="'+name+'"'+(enabled?'':' disabled')+'>'+text+'</button>';
 return '<div class="qe-audit">'+
  (stale?button('business-current-details',en?'Export current results instead':'按当前结果重新导出明细'):'')+
  '<label><input id="business-audit" type="checkbox"'+(checked?' checked':'')+'> '+
  (en?'Include a separate full audit file':'另行下载完整审计文件')+'</label>'+
  (checked?'<small>'+(en?'Contains original records and review history. For internal use only.':'含原始记录和复核历史，仅供内部核查。')+'</small>'+
  button('business-download-audit',en?'Download full audit (Excel)':'下载完整审计（Excel）'):'')+'</div>';
}
export function qualityControl(state,ui){
 const tasks=qualityTasks(state);
 if(!tasks.length)return '';
 const en=getLocale()==='en',l=(zh,eng)=>en?eng:zh;
 const q=ui.qualityExport||{},chosen=new Set(q.taskIds||[]);
 const options=tasks.map(task=>'<label><input type="checkbox" id="quality-task-'+e(task.id)+'"'+(chosen.has(task.id)?' checked':'')+'> <span>'+e(task.name||task.id)+
  (task.name?' <small>'+e(task.id)+'</small>':'')+'</span></label>').join('');
 const open=Boolean(ui.qualityExpanded);
 return '<section class="panel qe-export">'+
  '<button type="button" class="qe-toggle" aria-controls="qe-options" aria-expanded="'+open+'" data-act="quality-toggle">'+
  '<span><strong>'+l('AI 质量数据导出','AI quality data export')+'</strong> · '+l('仅供内部运营','Internal use only')+'</span>'+
  '<span aria-hidden="true">'+(open?'−':'+')+'</span></button><div id="qe-options"'+(open?'':' hidden')+'>'+
  '<p>'+l('可单选或多选任务。不勾选时包含日期范围内的全部可导出任务。按建批日期筛选，含首尾两天（北京时间）。',
   'Select one or more tasks, or leave all unchecked for all eligible tasks. Dates include both endpoints and use batch creation time (UTC+08).')+'</p>'+
  '<div class="qe-dates"><label>'+l('开始日期','From')+' <input type="date" id="quality-from" value="'+e(q.from||'')+'"></label>'+
  '<label>'+l('截止日期','To')+' <input type="date" id="quality-to" value="'+e(q.to||'')+'"></label></div>'+
  '<div class="qe-tasks">'+options+'</div><div class="qe-actions">'+
  '<button type="button" class="btn btn-primary" data-act="quality-download"'+(q.busy?' disabled':'')+'>'+
  (q.busy?l('导出中…','Exporting…'):l('下载 AI 质量数据（Excel）','Download AI quality data (Excel)'))+'</button>'+
  '<button type="button" class="btn" data-act="quality-reset">'+l('清空筛选','Clear filters')+'</button></div>'+
  '<small>'+l('仅使用本机记录。改判率只统计已复核项，受抽检和阻断影响，不能代表整体准确率。',
   'Local records only. The change rate covers reviewed items. Sampling and mandatory reviews can bias the result.')+'</small></div></section>';
}
