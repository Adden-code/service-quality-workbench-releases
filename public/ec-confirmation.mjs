import {EC_RULE_IDS} from './ecommerce-schema.mjs';

export const fiveCheckConfirmation=input=>input?.action==='ecommerce'&&input.confirm===true;

// A reopened review can reuse an earlier, unchanged draft. Check the latest
// recorded judgment for every rule, not a fixed number of *new* history events.
export function matchesConfirmedReview(session,command){
 const review=session?.review;
 if(!session||session.id!==command.sessionId||review?.status!=='已确认'||review.completedAt!==command.at||!Array.isArray(review.history))return false;
 const recorded=new Map(review.history.filter(event=>event?.ruleId).map(event=>[event.ruleId,event.after]));
 return EC_RULE_IDS.every(id=>{
  const draft=review.drafts?.[id],last=recorded.get(id),edit=command.edits?.[id];
  return Boolean(draft?.verdict&&draft.verdict===last?.verdict&&(!edit?.verdict||draft.verdict===edit.verdict)
   &&(!edit?.reason?.trim()||draft.reason===edit.reason.trim()));
 });
}

// Receipts travel only in the write response. Old workspace files need no migration.
export function acknowledgedConfirmation(value,command){
 const receipt=value.reviewReceipt;
 const row=(value.patch?.sessions??value.state?.sessions)?.find(s=>s.id===command.sessionId);
 return Boolean(receipt&&receipt.sessionId===command.sessionId&&receipt.mutationId===command.mutationId&&
  Number.isSafeInteger(receipt.revision)&&receipt.revision>command.baseRevision&&receipt.revision<=value.revision&&
  matchesConfirmedReview(row,command)&&receipt.historyLength===row.review.history.length);
}
