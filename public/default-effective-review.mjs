import {RATING_LINKED_CLASSIFICATION_POLICY,classificationRating,projectRatingClassification,validRatingClassification} from './ecommerce-classification-policy.mjs';
import {hasCompletedAI} from './session-result-availability.mjs';
import {hasUnverifiedEvidence} from './evidence-status.mjs';
import {nativeLanguageIssue} from './native-language-validation.mjs';
import {classificationPairs} from './ec-comparison.mjs';
import {classificationReviewed,classificationChanged,classificationNeedsJudgment,requiresEcommerceClassification} from './ecommerce-classification-review.mjs';

// Version 3 is frozen only on new tasks. Historical version 1/2 snapshots retain
// their original confirmation/exemption contracts and are never normalized here.
export const DEFAULT_EFFECTIVE_REVIEW_POLICY=Object.freeze({version:3,mode:'default-effective',enabled:true,calibrationStatus:'not-required'});
export const isDefaultEffectivePolicy=policy=>policy?.version===3&&policy.mode==='default-effective'&&policy.enabled===true;
export function normalizeDefaultEffectivePolicy(value){
 if(!value||Object.keys(value).some(k=>!['version','mode','enabled','calibrationStatus'].includes(k))||value.version!==3||value.mode!=='default-effective'||typeof value.enabled!=='boolean'||value.calibrationStatus!=='not-required')throw new Error('默认生效审核策略格式无效。');
 return structuredClone(value);
}
const verdicts=['符合','不符合','无法判定','不适用'];
const explicitHuman=result=>Boolean(result&&result.source!=='AI接受'&&verdicts.includes(result.verdict));
const requiresReview=value=>Boolean(value?.requiresHumanReview===true||value?.coercion?.requiresHumanReview===true||value?.languageValidation?.requiresHumanReview===true||(value?.sceneDependencies||[]).some(requiresReview));
export function classificationBlocksDefault(session){
 if(classificationReviewed(session))return false;
 const classification=session.sceneCapabilities?.outputs?.ecommerceClassification;
 return Boolean(requiresEcommerceClassification(session)&&(!classification||classification.status!=='completed'||!classification.value||(session.classificationReviewPolicy===RATING_LINKED_CLASSIFICATION_POLICY&&!validRatingClassification(projectRatingClassification(classification.value,classificationRating(session)),classificationRating(session)))||requiresReview(classification)||hasUnverifiedEvidence(classification)||nativeLanguageIssue(classification)));
}
export function hasHumanChanges(session){
 // Current verdicts, not the existence of an edit/history entry, determine EC provenance.
 // Historical edits stay in the audit. Filling a missing AI result isn't reversing one.
 if(session.ecommerce){
  const drafts=session.review?.drafts||{};
  return (session.aiResults||[]).some(({ruleId,verdict})=>verdict&&explicitHuman(drafts[ruleId])&&drafts[ruleId].verdict!==verdict)
   || classificationPairs(session).some(field=>field.changed);
 }
 return Boolean(classificationChanged(session)||Object.values(session.review?.drafts||{}).some(explicitHuman)||session.review?.history?.some(h=>h.ruleId&&explicitHuman(h.after)));
}
/** Actual hard gates, independent of calibration, confidence or PASS/FAIL. */
export function defaultEffectiveBlockers(session,{initial=false}={}){
 const reasons=new Set(),expected=session.expectedRuleIds||[],results=session.aiResults||[],drafts=initial?{}:session.review?.drafts||{};
 const manualComplete=expected.length>0&&expected.every(id=>explicitHuman(drafts[id]));
 if(!hasCompletedAI(session)&&!manualComplete)reasons.add(session.aiExecution?.status==='failed'?'output_failure':'missing_checks');
 if(session.aiExecution?.status==='running'||!session.aiExecution)reasons.add('output_failure');
 if(classificationBlocksDefault(initial?{...session,review:{...session.review,classification:undefined}}:session))reasons.add('classification_review_required');
 if(!initial&&expected.some(id=>classificationNeedsJudgment(session,id)))reasons.add('classification_reselection_required');
 for(const result of results){
  if(explicitHuman(drafts[result.ruleId]))continue;
  if(hasUnverifiedEvidence(result))reasons.add('quote_unverified');
  if(requiresReview(result)||nativeLanguageIssue(result))reasons.add('coercion_review_required');
  if(['degraded','program-fallback'].includes(result.rawValidation?.status)||result.comparisonAssessment?.status==='incomplete')reasons.add('output_failure');
 }
 if(!initial&&session.review?.returned&&session.review.status!=='已确认')reasons.add('returned');
 if(!initial&&session.review?.resolution)reasons.add('processed_unknown');
 if(!initial&&session.review?.status==='待补充'&&(session.review.notes?.trim()||!Object.values(drafts).some(r=>explicitHuman(r)&&r.verdict==='无法判定')))reasons.add('manual_pending');
 return [...reasons];
}
export const defaultEffectiveFinal=session=>isDefaultEffectivePolicy(session.reviewPolicy)&&session.aiDecision?.version===3&&session.aiDecision.runId===session.aiExecution?.runId&&defaultEffectiveBlockers(session).length===0;
export const defaultEffectiveReasons={output_failure:'AI未形成完整有效输出，须由人工核对。',missing_checks:'检核结果未完整覆盖冻结规则。',classification_review_required:'评价归类失败或待人工复核。',classification_reselection_required:'归类已修改，操作步骤结构须重新人工点选。',quote_unverified:'本项依据未核验，可由人工确认，不能免审。',coercion_review_required:'AI输出修复或语种校验要求人工复核。',returned:'已标记可疑退回。',processed_unknown:'已处理，结论仍无法判定。',manual_pending:'人工标记为待补充。'};
