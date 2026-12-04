import {createHash} from 'node:crypto';
import {WorkspaceError,object,canonical} from './workspace-validation.mjs';
import {validateLegacyConfirmations} from './legacy-confirmation-migration.mjs';

const hash=/^[a-f0-9]{64}$/;
const fail=message=>{throw new WorkspaceError(`工作区存储完整性校验失败：${message}`);};
const text=(value,label)=>{if(typeof value!=='string'||!value.trim())fail(`${label}无效。`);};
function records(value,label,{versioned=false}={}){
 if(!Array.isArray(value))fail(`${label}须为数组。`);
 const seen=new Set();for(const item of value){if(!object(item))fail(`${label}记录无效。`);text(item.id,`${label}标识`);const key=versioned?JSON.stringify([item.id,item.version]):item.id;if(seen.has(key))fail(`${label}标识重复。`);seen.add(key);}return value;
}
function ids(value,label){if(!Array.isArray(value)||value.some(id=>typeof id!=='string'||!id)||new Set(value).size!==value.length)fail(`${label}关联无效。`);return value;}
function source(ref){if(!object(ref)||!hash.test(ref.sha256)||!Number.isSafeInteger(ref.size)||ref.size<1||ref.size>8*1024*1024||typeof ref.name!=='string'||!ref.name.trim()||ref.name.length>200||/[\\/\u0000-\u001f\u007f]/.test(ref.name))fail('原文件引用无效。');return ref;}
export function workspaceSourceReferences(state,catalog){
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
/** Read contract: shape, identity, references and stored hashes only. No current
 * rating/classification/timing algorithms or verdict derivation belongs here. */
export function validateStoredWorkspace(state,catalog){
 if(!object(state)||state.schemaVersion!==1||!object(catalog)||catalog.schemaVersion!==1)fail('工作区或资料目录版本无效。');
 const rules=records(catalog.rules,'目录规则',{versioned:true}),policies=records(catalog.policies,'目录资料',{versioned:true});
 if(!Array.isArray(catalog.events))fail('目录审计须为数组。');
 const policyIds=new Set(policies.map(p=>p.id));for(const r of rules)if(ids(r.policyIds,'目录规则资料').some(id=>!policyIds.has(id)))fail('目录规则关联的资料不存在。');
 for(const p of policies)records(p.sections,'目录条款');
 const tasks=new Map(records(state.tasks,'任务').map(t=>[t.id,t])),sessions=new Map(records(state.sessions,'会话').map(s=>[s.id,s]));
 const events=records(state.activity,'活动'),basisRules=new Map();
 for(const task of tasks.values()){
  text(task.status,'任务状态');ids(task.sessionIds,'任务会话');
  for(const id of task.sessionIds)if(sessions.get(id)?.taskId!==task.id)fail('任务与会话关联不一致。');
  if(task.basisSnapshot!==undefined)basisRules.set(task.id,validateBasis(task.basisSnapshot));
  if(task.mode==='manual'&&!task.basisSnapshot)fail('业务任务缺少冻结依据。');
  if(task.mode==='manual')source(task.source);
  if(task.executionSnapshot?.basis&&canonical(task.executionSnapshot.basis)!==canonical(task.basisSnapshot))fail('任务冻结执行依据与规则快照不一致。');
  if(task.reinspectionOf!==undefined&&!tasks.has(task.reinspectionOf)&&!state.taskDeletionAudit?.some(a=>a.task?.id===task.reinspectionOf))fail('重检来源任务不存在。');
  for(const key of ['aiRunHistory'])if(task[key]!==undefined)records(task[key],'运行历史');
 }
 for(const session of sessions.values()){
  const task=tasks.get(session.taskId);if(!task||!task.sessionIds.includes(session.id))fail('会话关联任务不存在。');
  text(session.externalId,'原会话标识');if(!Array.isArray(session.turns)||!Array.isArray(session.aiResults)||!object(session.review)||!object(session.review.drafts))fail('会话原文或审核记录结构无效。');
  text(session.review.status,'审核状态');if(typeof session.review.reviewer!=='string'||typeof session.review.notes!=='string')fail('审核记录文本结构无效。');
  const turns=new Set();for(const turn of session.turns){if(!object(turn)||!Number.isSafeInteger(turn.id)||turn.id<1||turns.has(turn.id))fail('原文轮次标识无效。');turns.add(turn.id);text(turn.role,'发言角色');text(turn.text,'原文');}
  if(session.review.history!==undefined&&!Array.isArray(session.review.history))fail('人工审核历史无效。');
  if(session.expectedRuleIds!==undefined&&ids(session.expectedRuleIds,'预期规则').some(id=>!basisRules.get(task.id)?.has(id)))fail('会话规则不属于任务冻结依据。');
  const resultIds=new Set();for(const result of session.aiResults){if(!object(result)||resultIds.has(result.ruleId))fail('AI结果标识无效或重复。');resultIds.add(result.ruleId);}
  for(const result of [...session.aiResults,...Object.values(session.review.drafts)]){
   if(!object(result)||typeof result.ruleId!=='string'||basisRules.has(task.id)&&!basisRules.get(task.id).has(result.ruleId)||!Array.isArray(result.evidence)||result.evidence.some(id=>!turns.has(id)))fail('判定引用的规则或原文轮次不存在。');
   if(task.basisSnapshot&&ids(result.referenceIds||[],'判定依据').some(id=>!storedReferences(task.basisSnapshot,result.ruleId).has(id)))fail('判定引用的资料或条款不属于冻结依据。');
   if(result.fieldEvidence!==undefined&&ids(result.fieldEvidence,'字段证据').some(id=>!session.contextFields?.some(f=>f.key===id)))fail('判定字段证据引用不存在。');
   if(result.batchEvidence!==undefined&&(!Array.isArray(result.batchEvidence)||result.batchEvidence.some(group=>!Array.isArray(group.sessionIds)||group.sessionIds.some(id=>sessions.get(id)?.taskId!==task.id))))fail('跨会话证据关联不存在。');
  }
  if(session.aiExecution?.runId&&![task.aiRun,...(task.aiRunHistory||[])].some(run=>run?.id===session.aiExecution.runId))fail('会话运行引用不存在。');
  for(const row of [session.rawTranscript,session.ecommerce].filter(Boolean))if(row.fileSha256!==task.source?.sha256)fail('会话来源摘要与任务不一致。');
  if(session.rawTranscript){const r=session.rawTranscript;if(typeof r.text!=='string'||!hash.test(r.textSha256)||createHash('sha256').update(r.text).digest('hex')!==r.textSha256)fail('原文文本摘要不一致。');}
 }
 for(const e of events)if(e.taskId!==undefined&&!tasks.has(e.taskId)||e.sessionId!==undefined&&!sessions.has(e.sessionId)||e.taskId&&e.sessionId&&sessions.get(e.sessionId)?.taskId!==e.taskId)fail('活动关联任务或会话不存在。');
 for(const entry of state.aiTaskQueue?.entries||[])if(![tasks.get(entry.taskId)?.aiRun,...(tasks.get(entry.taskId)?.aiRunHistory||[])].some(r=>r?.id===entry.runId))fail('队列关联运行不存在。');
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
  if(!bytes||bytes.length!==ref.size||createHash('sha256').update(bytes).digest('hex')!==ref.sha256||metadata.sha256!==ref.sha256||metadata.name!==ref.name||metadata.size!==ref.size)fail('原文件缺失或摘要、名称、大小不匹配。');
 }
}
