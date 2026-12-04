import {createHash} from 'node:crypto';
import {WorkspaceError,object,canonical} from './workspace-validation.mjs';
import {validateLegacyConfirmations} from './legacy-confirmation-migration.mjs';

const hash=/^[a-f0-9]{64}$/;
const fail=message=>{throw new WorkspaceError(`工作区存储完整性校验失败：${message}`);};
const text=(value,label)=>{if(typeof value!=='string'||!value.trim())fail(`${label}无效。`);};
function objects(value,label){if(!Array.isArray(value)||value.some(item=>!object(item)))fail(`${label}须为对象记录数组。`);return value;}
function strings(record,keys,label){for(const key of keys)if(record[key]!==undefined&&typeof record[key]!=='string')fail(`${label}.${key}须为文本。`);}
const auditText=['at','actor','reviewer','action','reason','type','status','runId','ruleId','decidedAt','resolutionId','segmentId'];
function auditRecords(value,label){return objects(value,label).map(item=>{strings(item,auditText,label);return item;});}
function lifecycle(value){
 if(!object(value))fail('任务生命周期结构无效。');strings(value,['archivedAt','voidedAt','voidReason','previousStatus'],'任务生命周期');
 for(const event of auditRecords(value.events,'生命周期历史'))strings(event,['cancelledRunId'],'生命周期历史');
 for(const item of objects(value.deliverables,'任务交付记录')){text(item.id,'交付标识');strings(item,['kind','at'],'任务交付记录');}
}
function decision(value){
 if(!object(value))fail('AI决策记录结构无效。');strings(value,['runId','decidedAt','status'],'AI决策');
 if(value.ruleDecisions!==undefined)for(const item of objects(value.ruleDecisions,'规则决策')){strings(item,['ruleId','status'],'规则决策');if(item.calibrationId!=null&&typeof item.calibrationId!=='string')fail('规则决策标定引用无效。');}
}
function records(value,label,{versioned=false}={}){
 if(!Array.isArray(value))fail(`${label}须为数组。`);
 const seen=new Set();for(const item of value){if(!object(item))fail(`${label}记录无效。`);text(item.id,`${label}标识`);const key=versioned?JSON.stringify([item.id,item.version]):item.id;if(seen.has(key))fail(`${label}标识重复。`);seen.add(key);}return value;
}
function ids(value,label){if(!Array.isArray(value)||value.some(id=>typeof id!=='string'||!id)||new Set(value).size!==value.length)fail(`${label}关联无效。`);return value;}
function source(ref){if(!object(ref)||!hash.test(ref.sha256)||!Number.isSafeInteger(ref.size)||ref.size<1||ref.size>8*1024*1024||typeof ref.name!=='string'||!ref.name.trim()||ref.name.length>200||/[\\/\u0000-\u001f\u007f]/.test(ref.name))fail('原文件引用无效。');return ref;}
export function workspaceSourceReferences(state,catalog){
 for(const task of state.tasks||[])if(task.executionSnapshot?.configuration?.sourceRefs!==undefined)objects(task.executionSnapshot.configuration.sourceRefs,'执行配置原文件');
 for(const item of objects(state.sceneConfigurations||[],'场景配置'))if(item.sourceRefs!==undefined)objects(item.sourceRefs,'场景配置原文件');
 for(const item of objects(state.scenePackageDrafts||[],'场景包草稿'))if(item.package?.configuration?.sourceRefs!==undefined)objects(item.package.configuration.sourceRefs,'场景包原文件');
 objects(catalog.deletedRules||[],'已删除规则');
 return [
  ...(state.tasks||[]).flatMap(t=>[...(t.source?[t.source]:[]),...(t.executionSnapshot?.configuration?.sourceRefs||[])]),
  ...(state.sceneConfigurations||[]).flatMap(c=>c.sourceRefs||[]),
  ...(state.scenePackageDrafts||[]).flatMap(d=>d.package?.configuration?.sourceRefs||[]),
  ...(catalog.rules||[]).flatMap(r=>r.provenance?.source?[r.provenance.source]:[]),
  ...(catalog.deletedRules||[]).flatMap(r=>r.snapshot?.provenance?.source?[r.snapshot.provenance.source]:[]),
 ].map(source);
}
function validateBasis(basis){
 if(!object(basis))fail('任务冻结依据无效。');const rules=records(basis.rules,'冻结规则'),policies=records(basis.policies,'冻结资料'),policyIds=new Set(policies.map(p=>p.id));
 for(const p of policies)records(p.sections,'冻结条款');
 for(const r of rules)if(ids(r.policyIds,'冻结规则资料').some(id=>!policyIds.has(id)))fail('冻结规则关联的资料不存在。');
 return new Set(rules.map(r=>r.id));
}
function storedReferences(basis,ruleId){
 const rule=basis.rules.find(r=>r.id===ruleId),allowed=new Set();
 for(const policy of basis.policies.filter(p=>rule?.policyIds.includes(p.id))){
  const prefix=`${encodeURIComponent(policy.id)}@${policy.version}#`;
  allowed.add(policy.id);allowed.add(prefix);for(const section of policy.sections){allowed.add(section.id);allowed.add(prefix+encodeURIComponent(section.id));}
 }
 return allowed;
}
function resultShape(result,{task,session,turns,sessions,ruleIds},partial=false){
 if(!object(result))fail('判定记录结构无效。');strings(result,['ruleId','reason','verdict','source'],'判定记录');
 if((!partial||result.ruleId!==undefined)&&(!result.ruleId||ruleIds&&!ruleIds.has(result.ruleId)))fail('判定引用的规则不存在。');
 if(!partial||result.evidence!==undefined)if(!Array.isArray(result.evidence)||result.evidence.some(id=>!turns.has(id)))fail('判定引用的原文轮次不存在。');
 if(result.referenceIds!==undefined&&task.basisSnapshot&&ids(result.referenceIds,'判定依据').some(id=>!storedReferences(task.basisSnapshot,result.ruleId).has(id)))fail('判定引用的资料或条款不属于冻结依据。');
 if(result.fieldEvidence!==undefined&&ids(result.fieldEvidence,'字段证据').some(id=>!session.contextFields?.some(f=>f.key===id)))fail('判定字段证据引用不存在。');
 if(result.batchEvidence!==undefined)for(const group of objects(result.batchEvidence,'跨会话证据')){strings(group,['reason'],'跨会话证据');if(ids(group.sessionIds,'跨会话证据').some(id=>sessions.get(id)?.taskId!==task.id))fail('跨会话证据关联不存在。');}
 if(result.evidenceQuotes!==undefined)for(const quote of objects(result.evidenceQuotes,'原文引文')){if(typeof quote.quote!=='string')fail('原文引文文本无效。');if(quote.turnId!==undefined&&!turns.has(quote.turnId))fail('原文引文轮次不存在。');}
 if(result.turnRefs!==undefined&&(!Array.isArray(result.turnRefs)||result.turnRefs.some(value=>typeof value!=='string')))fail('原文定位提示结构无效。');
 if(result.languageValidation!==undefined){if(!object(result.languageValidation))fail('语言验证记录无效。');if(result.languageValidation.fields!==undefined)for(const field of objects(result.languageValidation.fields,'语言验证字段'))strings(field,['path','status'],'语言验证字段');}
}
function reviewHistory(review,context){
 for(const key of ['history','classificationHistory','returnHistory','resolutionHistory','timeSegments'])if(review[key]!==undefined)for(const event of auditRecords(review[key],`审核${key}`)){
  if(event.ruleId!==undefined&&!context.ruleIds?.has(event.ruleId))fail('审核历史引用的规则不存在。');
  if(event.unknownRuleIds!==undefined&&ids(event.unknownRuleIds,'待处理规则').some(id=>!context.ruleIds?.has(id)))fail('待处理历史引用的规则不存在。');
  for(const side of ['before','after'])if(event[side]!=null){if(!object(event[side]))fail('审核历史快照结构无效。');strings(event[side],auditText,'审核历史快照');if(key==='history')resultShape(event[side],context,true);}
 }
}
function queueShape(queue,task){
 if(!object(queue))fail('任务队列结构无效。');strings(queue,['status','phase'],'任务队列');
 const taskSessions=new Set(task.sessionIds),rows=objects(queue.rows,'任务队列行'),rowIds=new Set(),batches=new Map(records(queue.batches,'任务队列批次').map(batch=>[batch.id,batch])),membership=new Map();
 const sessionRefs=(value,label)=>{const refs=ids(value,label);if(refs.some(id=>!taskSessions.has(id)))fail(`${label}会话关联不存在。`);return refs;};
 for(const batch of batches.values()){
  strings(batch,['status'],'任务队列批次');
  for(const id of sessionRefs(batch.sessionIds,'批次')){if(membership.has(id))fail('会话重复关联队列批次。');membership.set(id,batch.id);}
 }
 for(const row of rows){
  text(row.sessionId,'队列会话标识');if(rowIds.has(row.sessionId))fail('任务队列会话标识重复。');rowIds.add(row.sessionId);
  if(!taskSessions.has(row.sessionId)||!batches.has(row.batchId)||membership.get(row.sessionId)!==row.batchId)fail('任务队列行与批次会话关联不一致。');
  strings(row,['status'],'任务队列行');if(row.capabilityRecovery!==undefined)objects(row.capabilityRecovery,'能力恢复历史');
 }
 if(rowIds.size!==taskSessions.size||membership.size!==rowIds.size)fail('任务队列批次与会话覆盖不一致。');
 if(queue.comparison==null)return;
 const comparison=queue.comparison;if(!object(comparison))fail('比较队列结构无效。');strings(comparison,['status'],'比较队列');
 const representatives=new Map(records(comparison.representatives===undefined?[]:comparison.representatives,'比较代表').map(rep=>[rep.id,rep]));
 for(const rep of representatives.values()){sessionRefs(rep.sessionIds,'比较代表');strings(rep,['agent','reply'],'比较代表');}
 for(const key of ['groups','exactGroups'])if(key==='groups'||comparison[key]!==undefined)for(const group of objects(comparison[key],'比较分组')){sessionRefs(group.sessionIds,'比较分组');strings(group,['kind','reason'],'比较分组');}
 for(const block of records(comparison.blocks,'比较块')){
  strings(block,['status','kind'],'比较块');const refs=new Set(ids(block.representativeIds,'比较块代表'));if([...refs].some(id=>!representatives.has(id)))fail('比较块引用的代表不存在。');
  for(const key of ['leftIds','rightIds'])if(ids(block[key],'比较块分侧').some(id=>!refs.has(id)))fail('比较块分侧引用不属于本块。');
  for(const key of ['result','partialResult'])if(block[key]!=null){
   const output=block[key];if(!object(output))fail('比较块结果结构无效。');
   if(output.checkedIds!==undefined&&ids(output.checkedIds,'比较结果代表').some(id=>!refs.has(id)))fail('比较结果引用不属于本块。');
   for(const pair of objects(output.similarPairs,'比较结果配对')){if(!refs.has(pair.leftId)||!refs.has(pair.rightId))fail('比较配对引用不属于本块。');strings(pair,['reason'],'比较结果配对');}
  }
 }
}
/** Read contract: shape, identity, references and stored hashes only. No current
 * rating/classification/timing algorithms or verdict derivation belongs here. */
export function validateStoredWorkspace(state,catalog){
 if(!object(state)||state.schemaVersion!==1||!object(catalog)||catalog.schemaVersion!==1)fail('工作区或资料目录版本无效。');
 const rules=records(catalog.rules,'目录规则',{versioned:true}),policies=records(catalog.policies,'目录资料',{versioned:true});
 auditRecords(catalog.events,'目录审计');
 const policyIds=new Set(policies.map(p=>p.id));for(const r of rules)if(ids(r.policyIds,'目录规则资料').some(id=>!policyIds.has(id)))fail('目录规则关联的资料不存在。');
 for(const p of policies)records(p.sections,'目录条款');
 const tasks=new Map(records(state.tasks,'任务').map(t=>[t.id,t])),sessions=new Map(records(state.sessions,'会话').map(s=>[s.id,s]));
 const events=records(state.activity,'活动'),basisRules=new Map();
 for(const entry of auditRecords(state.taskDeletionAudit||[],'任务删除审计')){if(!object(entry.task))fail('删除审计任务结构无效。');text(entry.task.id,'删除任务标识');strings(entry.task,['name','mode','scene','createdAt'],'删除任务');strings(entry,['backupPath','snapshotSha256'],'删除审计');if(entry.lifecycle!==undefined)lifecycle(entry.lifecycle);}
 for(const task of tasks.values()){
  text(task.status,'任务状态');ids(task.sessionIds,'任务会话');
  for(const id of task.sessionIds)if(sessions.get(id)?.taskId!==task.id)fail('任务与会话关联不一致。');
  if(task.basisSnapshot!==undefined)basisRules.set(task.id,validateBasis(task.basisSnapshot));
  if(task.mode==='manual'&&!task.basisSnapshot)fail('业务任务缺少冻结依据。');
  if(task.mode==='manual')source(task.source);
  if(task.executionSnapshot?.basis&&canonical(task.executionSnapshot.basis)!==canonical(task.basisSnapshot))fail('任务冻结执行依据与规则快照不一致。');
  if(task.reinspectionOf!==undefined&&!tasks.has(task.reinspectionOf)&&!state.taskDeletionAudit?.some(a=>a.task?.id===task.reinspectionOf))fail('重检来源任务不存在。');
  for(const key of ['aiRunHistory'])if(task[key]!==undefined)records(task[key],'运行历史');
  if(task.lifecycle!==undefined)lifecycle(task.lifecycle);
  if(task.aiQueue!==undefined)queueShape(task.aiQueue,task);
 }
 for(const session of sessions.values()){
  const task=tasks.get(session.taskId);if(!task||!task.sessionIds.includes(session.id))fail('会话关联任务不存在。');
  text(session.externalId,'原会话标识');if(!Array.isArray(session.turns)||!Array.isArray(session.aiResults)||!object(session.review)||!object(session.review.drafts))fail('会话原文或审核记录结构无效。');
  text(session.review.status,'审核状态');if(typeof session.review.reviewer!=='string'||typeof session.review.notes!=='string')fail('审核记录文本结构无效。');
  const turns=new Set();for(const turn of session.turns){if(!object(turn)||!Number.isSafeInteger(turn.id)||turn.id<1||turns.has(turn.id))fail('原文轮次标识无效。');turns.add(turn.id);text(turn.role,'发言角色');text(turn.text,'原文');}
  if(session.contextFields!==undefined)for(const field of objects(session.contextFields,'上下文字段'))text(field.key,'上下文字段标识');
  const context={task,session,turns,sessions,ruleIds:basisRules.get(task.id)};reviewHistory(session.review,context);
  if(session.aiDecision!==undefined)decision(session.aiDecision);
  if(session.aiDecisionHistory!==undefined)for(const item of objects(session.aiDecisionHistory,'AI决策历史'))decision(item);
  for(const key of ['nativeLanguageRetryHistory','ruleCalibrationRevocations'])if(session[key]!==undefined)auditRecords(session[key],key);
  if(session.expectedRuleIds!==undefined&&ids(session.expectedRuleIds,'预期规则').some(id=>!basisRules.get(task.id)?.has(id)))fail('会话规则不属于任务冻结依据。');
  const resultIds=new Set();for(const result of session.aiResults){if(!object(result)||resultIds.has(result.ruleId))fail('AI结果标识无效或重复。');resultIds.add(result.ruleId);}
  for(const result of [...session.aiResults,...Object.values(session.review.drafts)])resultShape(result,context);
  if(session.aiExecution?.runId&&![task.aiRun,...(task.aiRunHistory||[])].some(run=>run?.id===session.aiExecution.runId))fail('会话运行引用不存在。');
  for(const row of [session.rawTranscript,session.ecommerce].filter(Boolean))if(row.fileSha256!==task.source?.sha256)fail('会话来源摘要与任务不一致。');
  if(session.rawTranscript){const r=session.rawTranscript;if(typeof r.text!=='string'||!hash.test(r.textSha256)||createHash('sha256').update(r.text).digest('hex')!==r.textSha256)fail('原文文本摘要不一致。');}
 }
 for(const e of events){strings(e,auditText,'活动');if(e.taskId!==undefined&&!tasks.has(e.taskId)||e.sessionId!==undefined&&!sessions.has(e.sessionId)||e.taskId&&e.sessionId&&sessions.get(e.sessionId)?.taskId!==e.taskId)fail('活动关联任务或会话不存在。');}
 if(state.aiTaskQueue!==undefined&&!object(state.aiTaskQueue))fail('调度队列结构无效。');
 for(const entry of objects(state.aiTaskQueue?.entries||[],'调度队列条目'))if(![tasks.get(entry.taskId)?.aiRun,...(tasks.get(entry.taskId)?.aiRunHistory||[])].some(r=>r?.id===entry.runId))fail('队列关联运行不存在。');
 workspaceSourceReferences(state,catalog);
 validateLegacyConfirmations(state,null);
 return true;
}
export function validateStoredDocument(document){
 if(!object(document)||document.schemaVersion!==1||!Number.isSafeInteger(document.revision)||document.revision<1||!Array.isArray(document.mutations)||new Set(document.mutations.map(m=>m?.id)).size!==document.mutations.length||document.mutations.some(m=>!object(m)||typeof m.id!=='string'||!m.id.trim()||!hash.test(m.digest)))fail('保存格式或版本无效。');
 validateStoredWorkspace(document.state,document.catalog);return document;
}
export function verifyWorkspaceSourceFiles(state,catalog,files){
 for(const ref of workspaceSourceReferences(state,catalog)){
  const bytes=files.get('sources/'+ref.sha256),raw=files.get('sources/'+ref.sha256+'.json');let metadata;try{metadata=JSON.parse(raw);}catch{fail('原文件元数据缺失或损坏。');}
  if(!bytes||bytes.length!==ref.size||createHash('sha256').update(bytes).digest('hex')!==ref.sha256||!object(metadata)||metadata.sha256!==ref.sha256||metadata.name!==ref.name||metadata.size!==ref.size)fail('原文件缺失或摘要、名称、大小不匹配。');
 }
}
