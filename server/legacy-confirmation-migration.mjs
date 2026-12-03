import {createHash} from 'node:crypto';
import {classificationNeedsJudgment,classificationReviewed} from '../public/ecommerce-classification-review.mjs';
import {LEGACY_CONFIRMATION_MIGRATION,legacyConfirmationApplies,legacyConfirmationBody} from '../public/legacy-confirmation.mjs';
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const equal=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const digest=x=>createHash('sha256').update(JSON.stringify(canonical(x))).digest('hex');

export function migrateLegacyConfirmations({state,catalog},{at=new Date().toISOString()}={}){
 let next=state,changed=false;
 for(const s of state.sessions||[]){
  const r=s.review,c=r?.classification;
  if(r?.status!=='已确认'||r.legacyConfirmation||!classificationReviewed(s)||c?.schemaVersion!==undefined||!Number.isFinite(Date.parse(r.completedAt))||Date.parse(c.at)>Date.parse(r.completedAt))continue;
  const ruleIds=(s.expectedRuleIds||[]).filter(id=>classificationNeedsJudgment(s,id));if(!ruleIds.length)continue;
  // The old UI really recorded acceptance. Do not invent a reviewer, verdict or later timestamp.
  const confirmation=state.activity?.find(e=>e.sessionId===s.id&&e.action==='确认审核'&&e.at===r.completedAt&&e.reviewer===r.reviewer);
  if(!confirmation||!ruleIds.every(id=>r.drafts?.[id]&&r.history?.some(h=>h.ruleId===id&&h.reviewer===r.reviewer&&Date.parse(h.at)>=Date.parse(c.at)&&Date.parse(h.at)<=Date.parse(r.completedAt)&&equal(h.after,r.drafts[id]))))continue;
  if(!changed){next=structuredClone(state);changed=true;}
  const receipt={schemaVersion:1,migration:LEGACY_CONFIRMATION_MIGRATION,actor:'system-upgrade',at,reason:'Preserve an existing legacy human confirmation without rewriting drafts or human history.',completedAt:r.completedAt,runId:s.aiExecution.runId,classificationAt:c.at,historyLength:r.history.length,ruleIds,confirmationEventId:confirmation.id,originalReviewSha256:digest(r)};
  next.sessions.find(row=>row.id===s.id).review.legacyConfirmation=receipt;
  next.activity.unshift({id:`MIGRATION-LEGACY-${digest(s.id).slice(0,32)}`,sessionId:s.id,taskId:s.taskId,action:'旧版确认兼容迁移',at,reviewer:'system-upgrade',actor:'system-upgrade',details:structuredClone(receipt)});
 }
 return {state:next,catalog,changed};
}

export function validateLegacyConfirmations(state,previous){
 const prior=new Map((previous?.sessions||[]).map(s=>[s.id,s]));
 for(const s of state.sessions||[]){
  const m=s.review?.legacyConfirmation,old=prior.get(s.id)?.review?.legacyConfirmation;
  if(previous&&!equal(m,old))throw new Error('Legacy confirmation compatibility is server-owned and immutable.');
  if(!m)continue;
  const event=state.activity?.find(e=>e.sessionId===s.id&&e.action==='旧版确认兼容迁移'&&equal(e.details,m));
  if(m.schemaVersion!==1||m.migration!==LEGACY_CONFIRMATION_MIGRATION||m.actor!=='system-upgrade'||!Number.isFinite(Date.parse(m.at))||!Array.isArray(m.ruleIds)||!m.ruleIds.length||!event||!/^[a-f0-9]{64}$/.test(m.originalReviewSha256))throw new Error('Invalid legacy confirmation compatibility audit.');
  if(m.ruleIds.some(id=>legacyConfirmationApplies(s,id))&&digest(legacyConfirmationBody(s.review))!==m.originalReviewSha256)throw new Error('Legacy confirmation compatibility no longer matches the original review.');
 }
}
