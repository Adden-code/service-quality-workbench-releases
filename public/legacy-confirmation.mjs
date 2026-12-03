// Compatibility is scoped to an already completed historical review, never a new confirmation.
export const LEGACY_CONFIRMATION_MIGRATION='legacy-confirmation-v1';
export function legacyConfirmationApplies(session,ruleId){
 const r=session?.review,c=r?.classification,m=r?.legacyConfirmation;
 return Boolean(m?.migration===LEGACY_CONFIRMATION_MIGRATION&&r.status==='已确认'&&c?.schemaVersion===undefined&&m.completedAt===r.completedAt&&m.runId===session.aiExecution?.runId&&m.classificationAt===c?.at&&m.historyLength===r.history?.length&&m.ruleIds?.includes(ruleId));
}
export function legacyConfirmationBody(review){const {legacyConfirmation,...original}=review;return original;}
