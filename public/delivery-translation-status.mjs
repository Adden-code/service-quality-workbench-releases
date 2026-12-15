import {TRANSPORT_ERRORS} from './model-transport-locale.mjs';

const reasons=Object.freeze({
 invalid_input:'The saved input or field configuration is invalid.',
 invalid_output:'The model response was incomplete or failed validation.',
 timeout:'The model request timed out.',network:'Could not connect to the model.',
 rate_limit:'The model service is rate limiting requests.',
 provider_unavailable:'The model service is unavailable.',provider_error:'The model service could not generate the requested content.',
 authentication:'Model authentication failed. Check the API key.',
 permission:'The model service denied access.',
 request_rejected:'The model service rejected the request settings.',
 not_configured:'Configure and test a model before retrying.',
 output_truncated:'The model response was truncated.',
 input_too_large:'The input exceeded the model request limit.',
 interrupted:'Generation was interrupted. Saved results are available.'
});
export function deliveryErrorReason(code){
 const key=String(code||'').toLowerCase();
 return Object.hasOwn(reasons,key)?reasons[key]:TRANSPORT_ERRORS[key.toUpperCase()]?.[1];
}

// Render-only fallback. The original is never labelled or cached as a translation.
export function missingTranslation(original,language='zh'){
 if(!String(original??'').trim())return '';
 return (language==='en'?'[Translation needed · Original]':'[待补译 · 原文]')+'\n'+original;
}

export function originalTranslationCell(locale,original){
 if(!String(original??'').trim())return '';
 const item=locale.translation(original);
 return ['translated','same'].includes(item?.status)&&item.text?.trim()
  ?item.text:missingTranslation(original,'en');
}

export function localTranslationCell(translated,item,original){
 if(translated||!item||item.status==='empty')return translated;
 return missingTranslation(original);
}

function ranges(rows){
 const sorted=[...new Set(rows.filter(n=>Number.isSafeInteger(n)&&n>0))].sort((a,b)=>a-b);
 const parts=[];
 for(let i=0;i<sorted.length;i++){
  const first=sorted[i];
  while(sorted[i+1]===sorted[i]+1)i++;
  parts.push(first===sorted[i]?String(first):first+'–'+sorted[i]);
 }
 return parts.join(', ');
}

// Shared by both languages. Only the related source rows are disclosed here,
// never the original customer text or the provider's raw error.
export function deliveryImpact(result,english=false){
 const warnings=result?.enrichment?.warnings;
 if(!Array.isArray(warnings)||!warnings.length)return [];
 const rows=new Map((result.snapshot?.records||[]).map(r=>[r.id,r.sourceRows??[r.sourceRow]]));
 const labels={
  translation:['原文翻译','Source translation'],issueClusters:['改进方向','Improvement analysis'],
  consultationIssues:['改进方向','Improvement analysis'],voc:['用户声音','Voice of customer'],
  caseHighlights:['优秀案例','Excellent cases'],scenarioFields:['分析字段','Analysis fields'],
  consultationAnalysis:['会话分析','Conversation analysis']
 };
 const issues=new Map();
 for(const warning of warnings){
  if(!Object.hasOwn(labels,warning.kind))continue;
  const id=warning.kind+'|'+warning.code;
  if(!issues.has(id))issues.set(id,{kind:warning.kind,code:warning.code,message:warning.message,rows:[],ids:new Set()});
  const issue=issues.get(id);
  for(const record of warning.recordIds||[]){
   issue.ids.add(record);
   issue.rows.push(...(rows.get(record)||[]));
  }
  issue.rows.push(...(warning.sourceRows||[]));
 }
 return [...issues.values()].map(issue=>{
  const source=ranges(issue.rows);
  return {
   label:labels[issue.kind][english?1:0],code:issue.code,message:issue.message,
   scope:source?(english?'Source rows ':'原表行 ')+source:issue.ids.size?(english?issue.ids.size+' affected records':'涉及 '+issue.ids.size+' 条'):''};
 });
}
