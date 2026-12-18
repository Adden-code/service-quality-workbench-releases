import {evidenceStatusLabel} from './evidence-status.mjs';
import {aggregateRuleId} from './scene-aggregate.mjs';
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function freezeEvidenceAudit(state,task){
 const aggregate=aggregateRuleId(task.executionSnapshot);
 return state.sessions.filter(s=>s.taskId===task.id).flatMap(s=>(s.expectedRuleIds||(s.aiResults||[]).map(r=>r.ruleId)).filter(id=>id!==aggregate).map(id=>{
  const ai=s.aiResults?.find(r=>r.ruleId===id),human=s.review?.status==='已确认'?s.review.drafts?.[id]:null;
  return {sessionId:s.id,externalId:s.externalId||s.id,ruleId:id,aiStatus:evidenceStatusLabel(ai),finalStatus:evidenceStatusLabel(human||ai,{human:Boolean(human)}),diagnostic:structuredClone({raw:ai?.rawValidation||null,evidence:ai?.evidenceValidation||null,dependencies:ai?.sceneDependencies||null,human:human?{source:human.source,evidenceQuotes:human.evidenceQuotes||[]}:null})};
 }));
}
const label=(s,en)=>en?({'已核验':'Verified','未核验':'Unverified','人工提供':'Human provided'})[s]||'Unverified':s;
export function evidenceAuditSheet(snapshot,english=false){return {name:english?'Evidence verification':'证据核验明细',headers:english?['Conversation ID','Original ID','Rule ID','AI evidence verification','Evidence verification status','Verification audit']:['会话ID','原会话ID','规则标识','AI证据核验状态','证据核验状态','证据核验审计'],rows:(snapshot.evidenceAudit||[]).map(r=>[r.sessionId,r.externalId,r.ruleId,label(r.aiStatus,english),label(snapshot.conclusionMode==='ai'?r.aiStatus:r.finalStatus,english),JSON.stringify(r.diagnostic)])};}
export function appendEvidenceSheets(input,snapshot,english=false){
 if(!Array.isArray(snapshot.evidenceAudit))return input;
 // A program-derived check does not have a model quote. Do not collapse
 // unrelated verification states into a single business verdict.
 return [...input,evidenceAuditSheet(snapshot,english)];
}
export function evidenceAuditHtml(snapshot,english=false){if(!Array.isArray(snapshot.evidenceAudit))return'';const s=evidenceAuditSheet(snapshot,english);return `<details class="evidence-audit"><summary>${escape(s.name)}</summary><table><thead><tr>${s.headers.map(x=>`<th>${escape(x)}</th>`).join('')}</tr></thead><tbody>${s.rows.map(r=>`<tr>${r.map(x=>`<td>${escape(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`;}
