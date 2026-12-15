// Local, read-only quality analysis. Keep inspection evidence, user actions and
// initial gates distinct. A released AI result is not evidence of human review.
import {workbook,excelSafeSheets} from './io.mjs';
import {classificationPairs,EC_FIELDS,displayValue,verdict} from './ec-comparison.mjs';
import {evidenceStatus,hasUnverifiedEvidence} from './evidence-status.mjs';
import {defaultEffectiveBlockers,isDefaultEffectivePolicy} from './default-effective-review.mjs';
import {nativeLanguageIssue} from './native-language-validation.mjs';
import {aggregateRuleId} from './scene-aggregate.mjs';
import {freezeReviewRouting,ecResultSourceLabel} from './triage-export.mjs';
import {getSessionResults} from './domain.mjs';
import {isVoidedTask} from './task-lifecycle.mjs';

const unique=values=>[...new Set(values.filter(Boolean))];
const day=value=>Number.isFinite(Date.parse(value))?new Date(Date.parse(value)+28800000).toISOString().slice(0,10):'';
const pct=(n,total)=>total?n/total:'—';
const count=(rows,test)=>rows.reduce((n,row)=>n+Number(Boolean(test(row))),0);
const reasons=[
 ['repair','修复需复核','Output repair'],['language','语种校验','Output language'],
 ['evidence','证据未核验','Unverified evidence'],['classification','归类失败或不确定','Classification failed or uncertain'],
 ['row','行失败或缺项','Row failed or incomplete'],['other','其他强制复核','Other mandatory review']
];
const components=v=>v?[v,...(v.sceneDependencies||[]).flatMap(components)]:[];
const repairReview=v=>v?.coercion?.requiresHumanReview===true;
const repaired=v=>Boolean(v?.repaired||v?.coercion||v?.locatorRepair||v?.evidence?.some?.(e=>e?.locatorRepair)||v?.evidenceQuotes?.some?.(e=>e?.locatorRepair));
function initialRisks(s,task){
 // Use the same gates as the frozen policy, before later human resolution.
 const policy=s.reviewPolicy||task.reviewPolicy;
 const blocked=new Set();
 const attempted=['completed','failed'].includes(s.aiExecution?.status)||s.aiResults?.length>0;
 const gates=attempted&&isDefaultEffectivePolicy(policy)?defaultEffectiveBlockers({...s,reviewPolicy:policy},{initial:true}):[];
 function explain(values,fallback){
  const parts=values.flatMap(components);
  const flags=[parts.some(repairReview)&&'repair',parts.some(nativeLanguageIssue)&&'language',parts.some(hasUnverifiedEvidence)&&'evidence'].filter(Boolean);
  for(const flag of flags)blocked.add(flag);
  if(!flags.length)blocked.add(fallback);
 }
 if(s.aiExecution?.status==='failed'||gates.includes('output_failure')||gates.includes('missing_checks'))blocked.add('row');
 if(gates.includes('classification_review_required')){
  const c=s.sceneCapabilities?.outputs?.ecommerceClassification;
  if(c?.status!=='completed'||!c.value)blocked.add('classification');
  explain([c],'classification');
 }
 if(gates.includes('quote_unverified'))blocked.add('evidence');
 if(gates.includes('coercion_review_required'))explain(s.aiResults||[],'other');
 return [...blocked];
}
export function qualityTasks(state,{taskIds=[],from='',to=''}={}){
 const ids=new Set(taskIds),present=new Set(state.sessions.map(s=>s.taskId));
 return state.tasks.filter(task=>{
  const date=day(task.createdAt);
  return !isVoidedTask(task)&&present.has(task.id)&&(!ids.size||ids.has(task.id))&&
   (!from||date>=from)&&(!to||date&&date<=to);
 });
}
function runInfo(s,task,runs,unknown){
 const execution=s.aiExecution,runId=execution?.runId;
 if(!runId)return [execution?.modelId||unknown,execution?.engine||unknown];
 const run=[task.aiRun,...(task.aiRunHistory||[])].find(r=>r?.id===runId);
 const matches=runs.filter(t=>t.taskId===task.id&&(t.id===runId||t.parentRunId===runId||t.id?.startsWith(runId+'.resume-')));
 const engines=unique(matches.map(t=>t.engine));
 return [execution.modelId||run?.modelId||unknown,execution.engine||run?.engine||(engines.length===1?engines[0]:unknown)];
}
function itemRows(s,task,routing){
 const confirmed=s.review?.status==='已确认',final=confirmed||routing?.aiFinal||routing?.resultSource==='human_changed';
 const aggregate=aggregateRuleId(task.executionSnapshot);
 const items=getSessionResults(s).filter(r=>r.ruleId!==aggregate).map(r=>{
  const ai=(s.aiResults||[]).find(a=>a.ruleId===r.ruleId);
  const active=final||r.ruleExempt,manual=s.review?.drafts?.[r.ruleId];
  const reviewed=active&&Boolean(manual&&(confirmed||manual.source!=='AI接受'));
  const current=active?r.final?.verdict:null;
  const changed=reviewed&&Boolean(ai?.verdict&&current)&&verdict(ai.verdict)!==verdict(current);
  return {id:r.ruleId,output:ai,initial:ai?.verdict,current:current||'待确认',reviewed,changed,
   source:reviewed?changed?'changed':'confirmed':r.ruleExempt?'exempt':active?'ai':'pending',applicable:true};
 });
 if(s.ecommerce){
  for(const pair of classificationPairs(s)){
   items.push({...pair,source:!pair.applicable?'na':pair.reviewed?pair.changed?'changed':'confirmed':
    pair.id==='TYPE'&&pair.initial?'rating':pair.output?.status==='completed'&&pair.current?'ai':'pending'});
  }
 }
 return items;
}
function project(s,task,runs,unknown,language){
 const routing=freezeReviewRouting(s,task),items=itemRows(s,task,routing);
 const outputs=[...(s.aiResults||[]),s.sceneCapabilities?.outputs?.ecommerceClassification].filter(Boolean);
 const parts=outputs.flatMap(components),validations=[s.languageValidation,...parts.map(c=>c.languageValidation)].filter(Boolean);
 const languages=unique(validations.map(c=>c.language)).sort(),checks=unique(validations.map(c=>c.status)).sort();
 const risks=initialRisks(s,task),[model,engine]=runInfo(s,task,runs,unknown);
 const source=ecResultSourceLabel({routing,confirmed:s.review?.status==='已确认'?[{source:'confirmed'}]:[]},language);
 const sourceLanguage=s.detectedLanguage||s.sourceLanguage||s.ecommerce?.detectedLanguage||s.sceneCapabilities?.outputs?.translation?.value?.detectedLanguage;
 return {id:s.id,external:s.externalId,taskId:task.id,name:task.name,date:day(task.createdAt),model,engine,items,
  sourceLanguage:typeof sourceLanguage==='string'?sourceLanguage:unknown,
  validation:languages.join(' / ')||unknown,status:checks.join(' / ')||unknown,source,
  risks,repaired:Boolean(s.repaired||s.aiExecution?.repaired||parts.some(repaired)),outputs:outputs.filter(o=>o?.verdict||o?.status==='completed'),
  // A past blocker may already have been resolved. No-result and closed
  // undetermined sessions cannot be counted just because they left the queue.
  effective:routing?Boolean(routing.resultSource&&!routing.needsReview&&!routing.processedUnknown):s.review?.status==='已确认',
  currentPending:routing?.needsReview??(s.review?.status!=='已确认')};
}
function groups(rows,key){
 const map=new Map();
 for(const row of rows){
  const id=key(row);
  if(!map.has(id))map.set(id,[]);
  map.get(id).push(row);
 }
 return [...map].sort(([a],[b])=>a.localeCompare(b));
}
const validConfidence=v=>Number.isFinite(v)&&v>=0&&v<=1;
// Only an explicit program decision waives quote verification. A missing
// or rejected quote on a model response stays in the denominator.
function programDecision(o,id=o?.ruleId){
 return id==='EC-TIME'||o?.source==='program-derived'||o?.rawValidation?.reasonCodes?.includes('source_time_unavailable');
}
function assess(o,id=o?.ruleId){
 if(programDecision(o,id))return 'na';
 if(!o)return '';
 // The auxiliary contract stores grounded quotes in evidence, not evidenceQuotes.
 if(o.status==='completed'&&!hasUnverifiedEvidence(o)&&o.evidence?.length&&o.evidence.every(v=>v.blockId&&v.quote))return 'verified';
 return evidenceStatus(o);
}
const bucket=v=>!validConfidence(v)?5:v<.5?0:v<.7?1:v<.9?2:v<1?3:4;
export async function buildQualityDataXlsx(state,options={}){
 const {language='zh',runs=[]}=options,en=language==='en';
 const l=(zh,eng)=>en?eng:zh,names=entries=>entries.map(([,zh,eng])=>l(zh,eng));
 const unknown=l('未知','Unknown'),yes=v=>v?l('是','Yes'):l('否','No'),value=v=>displayValue(v,language);
 const labels=new Map(EC_FIELDS.map(([id,zh,eng])=>[id,l(zh,eng)]));
 const codes={confirmed:l('人工确认','Human confirmed'),changed:l('人工改判','Human modified'),
  ai:l('AI','AI'),pending:l('待确认','Pending'),rating:l('评分派生','Rating-derived'),na:l('不适用','Not applicable'),exempt:l('AI免审','AI exempt')};
 const status={na:l('不适用','N/A'),verified:l('已核验','Verified'),unverified:l('未核验','Unverified'),manual:l('人工提供','Human provided')};
 const eligibleLabel=l('需核验引文数','Evidence eligible');
 function evidenceMetrics(outputs,id){
  let eligible=0,verified=0;
  for(const output of outputs){
   const assessment=assess(output,id);
   if(assessment==='na')continue;
   eligible++;
   if(assessment==='verified')verified++;
  }
  const notApplicable=eligible===0&&(outputs.length>0||programDecision(null,id));
  return {eligible,verified,rate:notApplicable?status.na:pct(verified,eligible)};
 }
 if(options.from&&options.to&&options.from>options.to)throw new Error(l('起始日期不能晚于截止日期。','Start date must be on or before end date.'));
 const selected=new Map(qualityTasks(state,options).map(t=>[t.id,t]));
 const rows=state.sessions.filter(s=>selected.has(s.taskId)).map(s=>project(s,selected.get(s.taskId),runs,unknown,language));
 if(!rows.length)throw new Error(l('所选日期和任务没有可导出的会话。','No conversations match the selected tasks and dates.'));
 const dimensions=l(['质检任务ID','批次','建批日期','原会话ID','会话ID','模型','引擎','原文语种','输出校验语种','语言校验状态','结果来源','会话有修复留痕','初始阻断','初始阻断原因','当前待人工'],
  ['Inspection task ID','Batch','Created date','Original conversation ID','Conversation ID','Model','Engine','Source language','Validation language','Language validation status','Result source','Session repair trace','AI blocked','Initial blockers','Pending now']);
 const base=r=>[r.taskId,r.name,r.date||unknown,r.external,r.id,r.model,r.engine,r.sourceLanguage,r.validation,r.status,r.source,
  yes(r.repaired),yes(r.risks.length),names(reasons.filter(([key])=>r.risks.includes(key))).join(' / '),yes(r.currentPending)];
 const items=rows.flatMap(r=>r.items);
 const detail={name:l('逐项明细','Item details'),headers:[...dimensions,...l(
  ['检查项ID','检查项','AI初判','现行结论','人工改判','复核状态','逐项来源','逐项修复留痕','AI证据核验状态','AI置信度','逐项语言校验状态','适用'],
  ['Item ID','Item','AI initial','Current','Human change','Review status','Item source','Item repair trace','AI evidence status','AI confidence','Item language status','Applicable'])],
  rows:rows.flatMap(r=>r.items.map(i=>[...base(r),i.id,labels.get(i.id)||i.id,value(i.initial),value(i.current),
   i.reviewed&&i.initial&&i.applicable?yes(i.changed):'',!i.applicable?codes.na:i.reviewed?l('已复核','reviewed'):l('未复核','untouched'),codes[i.source],
   yes(components(i.output).some(repaired)),status[assess(i.output,i.id)]||'',validConfidence(i.output?.confidence)?i.output.confidence:'',
   unique(components(i.output).map(o=>o.languageValidation?.status)).join(' / ')||unknown,yes(i.applicable)]))};
 const reviews={name:l('逐项改判率','Review changes'),headers:l(
  ['检查项ID','检查项','已复核','未复核','改判','改判率','无AI原判的人工记录','不适用','已核验证据','有AI结果','证据核验通过率',eligibleLabel],
  ['Item ID','Item','Reviewed','Untouched','Changed','Change rate','Reviewed without AI','Not applicable','Verified','AI results','Evidence pass rate',eligibleLabel]),
  rows:groups(items,i=>i.id).map(([id,all])=>{
   const applicable=all.filter(i=>i.applicable),reviewed=count(applicable,i=>i.reviewed),changed=count(applicable,i=>i.changed);
   const outputs=applicable.map(i=>i.output).filter(o=>o?.verdict||o?.status==='completed');
   const {verified,rate,eligible}=evidenceMetrics(outputs,id);
   return [id,labels.get(id)||id,reviewed,applicable.length-reviewed,changed,pct(changed,reviewed),count(applicable,i=>i.reviewed&&!i.initial),
    all.length-applicable.length,verified,outputs.length,rate,eligible];
  })};
 const measures=l(['会话数','已复核会话','未复核会话','初始阻断数','阻断率','生效会话数','生效率','AI结果','已核验证据','证据核验通过率'],
  ['Sessions','Reviewed','Untouched','Blocked','Block rate','Effective sessions','Effective rate','AI outputs','Verified','Evidence pass rate']);
 const extra=[eligibleLabel,l('有修复留痕的会话','Sessions with repair traces'),l('修复留痕率','Repair trace rate')];
 function totals(list){
  const reviewed=count(list,r=>r.items.some(i=>i.reviewed&&i.applicable)),blocked=count(list,r=>r.risks.length),fixed=count(list,r=>r.repaired);
   const effective=count(list,r=>r.effective),outputs=list.flatMap(r=>r.outputs);
   const {verified,rate,eligible}=evidenceMetrics(outputs);
  return [list.length,reviewed,list.length-reviewed,blocked,pct(blocked,list.length),effective,pct(effective,list.length),outputs.length,verified,rate,
   ...reasons.map(([key])=>count(list,r=>r.risks.includes(key))),eligible,fixed,pct(fixed,list.length)];
 }
 function trend(name,headers,keys){
  return {name,headers:[...headers,...measures,...names(reasons),...extra],rows:groups(rows,r=>JSON.stringify(keys(r))).map(([key,list])=>[...JSON.parse(key),...totals(list)])};
 }
 const sessions={name:l('会话明细','Sessions'),headers:[...dimensions,...l(['人工复核项数','未复核项数','AI结果','证据已核验','证据核验通过率','平均置信度'],['Reviewed items','Untouched items','AI outputs','Verified','Evidence pass rate','Mean confidence']),eligibleLabel,l('当前已生效','Effective now')],
  rows:rows.map(r=>{
   const valid=r.items.filter(i=>i.applicable),reviewed=count(valid,i=>i.reviewed);
   const {verified,rate,eligible}=evidenceMetrics(r.outputs);
   const confidence=r.outputs.map(o=>o.confidence).filter(validConfidence);
   return [...base(r),reviewed,valid.length-reviewed,r.outputs.length,verified,rate,confidence.length?Number((confidence.reduce((a,b)=>a+b,0)/confidence.length).toFixed(4)):'',eligible,yes(r.effective)];
  })};
 const confidence={name:l('置信度分布','Confidence'),headers:[l('模型','Model'),l('引擎','Engine'),l('AI结果','AI outputs'),'[0,0.5)','[0.5,0.7)','[0.7,0.9)','[0.9,1)','1',unknown],
  rows:groups(rows,r=>JSON.stringify([r.model,r.engine])).map(([key,list])=>{
   const out=list.flatMap(r=>r.outputs);
   return [...JSON.parse(key),out.length,...Array.from({length:6},(_,k)=>count(out,o=>bucket(o.confidence)===k))];
  })};
 const guide={name:l('统计说明','Read me'),headers:l(['指标','统计口径'],['Metric','Definition']),rows:[
  [l('范围','Scope'),(options.from||'…')+' – '+(options.to||'…')+l('，按任务创建日期（北京时间）筛选，含首尾两天。含所选重复批次，作废任务除外。',' by batch creation date (UTC+08), inclusive. Selected repeat imports count separately. Voided tasks are excluded.')],
  [l('选择偏差','Selection bias'),l('改判率为改判项数除以该项已复核数。复核多集中于阻断项和抽检项，不能推算全量准确率。分母为零显示 —。','Change rate = changed / reviewed for that item. Reviews concentrate on blocked or sampled items. Do not infer population accuracy. A dash indicates a zero denominator.')],
  [l('复核范围','Reviewed population'),l('仅已确认或已生效的人工判定及已保存的分类复核。会话有任一适用项已复核即计已复核。没有 AI 原判的人工项单列，不计改判。','Includes confirmed or effective human decisions and saved classification reviews. Any reviewed applicable item counts the conversation once. Manual-only items are shown separately and do not count as changes.')],
  [l('生效会话数与生效率','Effective sessions / Effective rate'),l('按导出时的生效结果计数，含人工处理后生效的会话。仍待处理、尚无结果或已处理仍无法判定的会话不计入。生效率为生效会话数除以会话总数。','Count sessions with an effective result at export, including results released after review. Exclude pending, unrun and unresolved sessions. Effective rate = effective sessions / all sessions.')],
  [l('初始阻断','Initial blocks'),l('按冻结策略和行失败统计，按会话去重。人工处理后仍保留，原因可重叠。初始阻断率与当前生效率之和可能不等于 100%。','Initial blockers reflect the frozen policy and row failures. They remain after review and can overlap. Block rate and current effective rate may not add up to 100%.')],
  [l('修复需复核与修复留痕率','Output repair / Repair trace rate'),l('修复需复核仅统计因输出修复而被阻断的会话。表尾修复留痕含输出修复、引文定位修复等，每个会话计一次，分母为会话总数。','Output repair counts sessions blocked for review by an output repair. Repair traces also include quote locator corrections. The trace rate counts each session with a trace once and divides by all sessions.')],
  [l('语种','Language'),l('原文语种仅使用记录中的检测值。输出校验语种指生成理由的目标语种。未记录的语种或引擎显示未知。','Source language uses recorded detections only. Validation language is the target for generated reasons. Missing language or engine information is Unknown.')],
  [l('核验与置信度','Evidence and confidence'),l('AI 结果包括检核项和已完成的评价归类，归类三字段共享一次输出。证据核验通过率为已核验证据数除以需核验引文的结果数。回复时效等程序判定无需引文，显示不适用并从分母排除。应有引文但未核验的结果仍计入分母。置信度缺失单列。','AI outputs include checks and completed classifications. The three classification fields share one output. Evidence pass rate = verified / evidence eligible. Program decisions such as EC-TIME require no quotes and show N/A. Missing or unverified required quotes still count in the denominator. Missing confidence is counted separately.')]
 ]};
 return workbook(excelSafeSheets([reviews,sessions,detail,
  trend(l('按输出校验语种','By validation language'),[dimensions[8]],r=>[r.validation]),
  trend(l('按原文语种','By source language'),[dimensions[7]],r=>[r.sourceLanguage]),
  trend(l('按批次','By batch'),dimensions.slice(0,3),r=>[r.taskId,r.name,r.date||unknown]),
  trend(l('按日期','By date'),[dimensions[2]],r=>[r.date||unknown]),
  trend(l('按模型','By model'),[dimensions[5],dimensions[6]],r=>[r.model,r.engine]),confidence,guide]).map(sheet=>({
  ...sheet,numeric:true,percentColumns:sheet.headers.map(header=>/率$| rate$/i.test(header)),
  widths:sheet.headers.map(header=>/Definition|统计口径/.test(header)?85:/ID|原因|blockers|status|source|Model|模型|批次名/i.test(header)?34:21)
 })));
}
