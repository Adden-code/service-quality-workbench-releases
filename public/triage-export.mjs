import {samplingDescription} from './rule-calibration-policy.mjs';
import {ecOriginalConversationId} from './ec-delivery-identity.mjs';
import {ruleExemption} from './rule-calibration-policy.mjs';
import {normalizeReviewPolicy,getReviewRouting,deriveAIDecision} from './ai-triage.mjs';
import {escapeHTML as e} from './ui.mjs';
import {rawReportNotices} from './raw-report-evidence.mjs';
import {isProcessedUnknown} from './pending-resolution.mjs';

const clone=value=>structuredClone(value);
export const hasReviewPolicy=value=>value?.reviewPolicy!==undefined;
export const triageEnabled=value=>value?.reviewPolicy?.enabled===true;
export function freezeReviewRouting(session,task){
  const processedUnknown=isProcessedUnknown(session);
  if(!hasReviewPolicy(task)&&!hasReviewPolicy(session)&&!processedUnknown&&!session.review?.resolutionHistory?.length)return null;
  const policy=normalizeReviewPolicy(session.reviewPolicy??task.reviewPolicy??{enabled:false}),projected={...session,reviewPolicy:policy},routing=getReviewRouting(projected);
  if(!policy.enabled){
    const human=session.review?.status==='已确认';
    Object.assign(routing,{status:human?'HUMAN_CONFIRMED':'MANUAL_REVIEW',aiFinal:false,needsReview:!human&&!processedUnknown,resultSource:human?'human':null,reasons:human||processedUnknown?clone(routing.reasons):[...routing.reasons,'AI免审已关闭；须由本轮人工确认最终结果。']});
  }
  if(routing.aiFinal){
    const proof=deriveAIDecision(projected,policy,{at:session.aiDecision?.decidedAt,runId:session.aiExecution?.runId,basis:task.basisSnapshot});
    if(policy.version!==3&&proof.status!=='PASS')Object.assign(routing,{status:'UNCERTAIN',aiFinal:false,needsReview:true,resultSource:null,reasons:clone(proof.reasons)});
  }
  return{...routing,...(policy.version===2?{exemptRuleIds:(session.expectedRuleIds||[]).filter(id=>ruleExemption(session,id)),ruleCalibrationRevocations:clone(session.ruleCalibrationRevocations||[])}:{}),...(processedUnknown||session.review?.resolutionHistory?.length?{processedUnknown,resolutionAudit:{current:clone(session.review.resolution||null),history:clone(session.review.resolutionHistory||[])}}:{}),policy:clone(policy),decision:session.aiDecision?clone(session.aiDecision):null,decisionHistory:clone(session.aiDecisionHistory||[]),returnAudit:{current:session.review?.returned?clone(session.review.returned):null,history:clone(session.review?.returnHistory||[])}};
}
export function triageConclusionPolicy(mode,language='zh',policy){
  if(policy?.version===3&&mode!=='ai')return language==='en'?'AI initial judgments take effect when all five checks are complete and no mandatory blocker remains. Saved human changes override AI; confirmation is optional. This trial policy does not require B6 calibration.':'五项完成且无强制阻断时AI初判默认生效；已保存人工改选优先，确认可选。试用口径不要求B6标定资格。';
  if(policy?.version===2&&mode!=='ai')return language==='en'?'Final results combine explicitly calibrated rule-level AI exemptions and current human confirmations. Mandatory samples and non-exempt checks require human confirmation.':'最终结果逐项采用已标定规则的AI免审或本轮人工确认；强制抽检与非免审项仍须人工确认。';
  if(mode==='ai')return language==='en'?'AI initial judgments only; not final performance data':'仅采用AI初判；初判不作为最终绩效结论';
  if(policy?.enabled===false)return language==='en'?'AI final is disabled; manual review only. Only current confirmed human review forms final conclusions. Historical references do not confirm this run.':'AI免审已关闭；仅本轮人工确认形成最终结论，历史人工参考不充当本轮确认';
  return language==='en'?'Current confirmed human review > proved AI-final PASS; FAIL, UNCERTAIN and returned results await human review. Historical references do not confirm this run.':'本轮人工确认 > 证据校验通过的AI终判PASS；FAIL、UNCERTAIN及退回记录待人工，不采用历史人工参考充当本轮确认';
}
export function triageMetrics(records){
  return{aiFinalCount:records.filter(record=>record.routing?.aiFinal).length,aiInitialEffectiveCount:records.filter(record=>record.routing?.resultSource==='ai_initial_effective').length,humanChangedCount:records.filter(record=>record.routing?.resultSource==='human_changed').length,humanConfirmedCount:records.filter(record=>['human','human_confirmed'].includes(record.routing?.resultSource)).length,pendingHumanCount:records.filter(record=>record.routing?.needsReview).length,processedUnknownCount:records.filter(record=>record.routing?.processedUnknown).length,returnedCount:records.filter(record=>record.routing?.returned).length};
}
export function pendingHumanResult(item,routing){return{...clone(item),verdict:'待判定',reason:routing?.processedUnknown?'审核工作已处理，结论仍无法判定；原判断与处理原因独立保留，不进入最终质量分母。':'本轮AI初判尚待人工核对，未形成最终结论。',source:'pending_human',...(Array.isArray(item.evidence)?{evidence:[]}:{} )};}
export const resultSourceLabel=(source,language='zh')=>language==='en'?({ai_initial_effective:'AI initial effective (unconfirmed)',human_confirmed:'Human confirmed',human_changed:'Human modified',ai:'AI final',human:'Human confirmed',ai_final:'AI final',confirmed:'Human confirmed',pending_human:'Pending human',initial:'AI initial — not final performance data'})[source]||'Pending human':({ai_initial_effective:'AI初判生效（未确认）',human_confirmed:'人工确认',human_changed:'人工改判',ai:'AI终判',human:'人工确认',ai_final:'AI终判',confirmed:'人工确认',pending_human:'待人工',initial:'AI初判（非绩效最终）'})[source]||'待人工';
// Preserve the conversation-level routing already frozen by the review UI.
// In particular, one exempt rule does not make a sampled conversation final.
export function ecResultSourceLabel(record,language='zh'){
  const {routing}=record;
  if(!routing){
    // Legacy reports predate routing. Only an explicit current confirmation
    // is recoverable. Never treat historical references as a current review.
    if(record.confirmed?.some(item=>item.source==='confirmed'))return resultSourceLabel('confirmed',language);
    return language==='en'?'Not recorded':'未记录';
  }
  if(routing.processedUnknown)return language==='en'?'Processed; still undetermined':'已处理，结论仍无法判定';
  if(routing.status==='NOT_RUN'&&!routing.needsReview&&!routing.resultSource)return language==='en'?'No result yet':'尚无结果';
  const source=routing.needsReview?'pending_human':routing.resultSource;
  if(language==='zh'&&source==='pending_human')return '待人工处理';
  if(language==='zh'&&['ai','ai_final'].includes(source))return 'AI 终局';
  return resultSourceLabel(source,language);
}
export function resultProvenanceSheet(snapshot,language='zh'){
  if(!hasReviewPolicy(snapshot))return null;const english=language==='en';
  const ec=Array.isArray(snapshot.headers22)||snapshot.executionSnapshot?.configuration?.engine==='ecommerce';
  return{name:english?'Result provenance':'判定来源与分流',headers:english?['Conversation ID','Original ID','Final result source','Routing status','AI final','Pending human','Confidence','Confidence threshold','Calibration','Export scope','Return reason','Return time','Returned by','Return audit','Routing reasons','Frozen policy','AI decision','Processed; still undetermined','Processing reason','Processed by label','Processed at','Processing audit']:['会话ID','原会话ID','最终判定来源','分流状态','AI终判','待人工','置信度','置信度门槛','真实基准','导出口径','退回原因','退回时间','退回操作人','退回审计','分流原因','策略快照','AI分流记录','已处理仍无法判定','处理原因','处理操作人标签','处理时间','处理审计'],
    rows:snapshot.records.map(record=>{const routing=record.routing,returned=routing?.returnAudit?.current;return[record.id,ec?ecOriginalConversationId(snapshot,record):record.externalId||record.id,ec?ecResultSourceLabel(record,language):routing?.processedUnknown?(english?'Processed; still undetermined':'已处理，结论仍无法判定'):resultSourceLabel(routing?.resultSource,language),routing?.status||'NOT_RUN',Boolean(routing?.aiFinal),Boolean(routing?.needsReview),routing?.decision?.confidence??'',routing?.policy?.confidenceThreshold??snapshot.reviewPolicy.confidenceThreshold??'',snapshot.reviewPolicy.version===3?(english?'Trial: B6 qualification not required':'试用：不要求B6资格'):snapshot.reviewPolicy.version===2?(english?'Rule-level calibration; see frozen policy':'逐规则标定，详见策略快照'):(english?'unvalidated — not calibrated':'未标定（unvalidated）'),snapshot.resultScope==='initial'?resultSourceLabel('initial',language):english?'Final conclusions':'最终结论',returned?.reason||'',returned?.at||'',returned?.reviewer||'',JSON.stringify(routing?.returnAudit||{}),(routing?.reasons||[]).join('; '),JSON.stringify(routing?.policy||snapshot.reviewPolicy),JSON.stringify({...routing?.decision,...(routing?.exemptRuleIds?{effectiveExemptRuleIds:routing.exemptRuleIds,revocations:routing.ruleCalibrationRevocations}:{})}),Boolean(routing?.processedUnknown),routing?.resolutionAudit?.current?.reason||'',routing?.resolutionAudit?.current?.actor||'',routing?.resolutionAudit?.current?.at||'',JSON.stringify(routing?.resolutionAudit||{})];})};
}
export function triageReportNotice(snapshot,language='zh'){
  const raw=rawReportNotices(snapshot,language),rawNotice=raw.length?`<aside class="notice raw-quality-boundary">${raw.map(text=>`<p>${e(text)}</p>`).join('')}</aside>`:'';
  if(!hasReviewPolicy(snapshot))return rawNotice;const counts=triageMetrics(snapshot.records),english=language==='en',initial=snapshot.resultScope==='initial';
  if(snapshot.reviewPolicy.version===3){const summary=english?`AI initial effective (unconfirmed): ${counts.aiInitialEffectiveCount}; Human confirmed: ${counts.humanConfirmedCount}; Human modified: ${counts.humanChangedCount}; Still requiring human review: ${counts.pendingHumanCount}.`:`AI初判生效（未确认）${counts.aiInitialEffectiveCount} 条；人工确认 ${counts.humanConfirmedCount} 条；人工改判 ${counts.humanChangedCount} 条；仍需人工处理 ${counts.pendingHumanCount} 条。`;return rawNotice+`<aside class="notice result-provenance" data-result-scope="${initial?'initial':'final'}"><strong>${e(english?'Result provenance and review routing':'判定来源与分流')}</strong><p>${e(summary)}</p><p>${e(triageConclusionPolicy(snapshot.conclusionMode,language,snapshot.reviewPolicy))}</p><p>${e(english?'Classification repairs and evidence warnings remain in the accompanying audit. AI-effective results are not human-confirmed gold-standard samples.':'归类修复与证据风险保留在配套审计中。AI初判生效不等于人工确认金标准样本。')}</p></aside>`;}
  const summary=english?`AI final: ${counts.aiFinalCount}; Human confirmed: ${counts.humanConfirmedCount}; Awaiting human review: ${counts.pendingHumanCount}; Returned: ${counts.returnedCount}; Processed, still undetermined: ${counts.processedUnknownCount}.`:`AI终判 ${counts.aiFinalCount} 条；人工确认 ${counts.humanConfirmedCount} 条；待人工 ${counts.pendingHumanCount} 条；退回 ${counts.returnedCount} 条；已处理仍无法判定 ${counts.processedUnknownCount} 条。`;
  const manualOnly=snapshot.reviewPolicy.enabled===false?(english?'AI final is disabled; manual review only. Only current human confirmations enter final quality denominators. ':'AI免审已关闭；本任务仅本轮人工确认进入最终质量分母。'):'';
  const policy=snapshot.reviewPolicy.version===2?(english?`Rule-level calibration: ≥30 independent pairs and ≥80% agreement. PASS candidates: ${samplingDescription(snapshot.reviewPolicy,true)}. Observed errors >20% stop the rule and trigger recall. Rule sources and revocation events are included in the frozen routing audit.`:`规则级标定：独立验证≥30对、一致率≥80%。仅符合候选可免审，${samplingDescription(snapshot.reviewPolicy)}强制抽检；人工核验错误率>20%停用并回溯。逐规则来源与停用记录见分流审计。`):manualOnly+(english?`Saved confidence threshold: ${snapshot.reviewPolicy.confidenceThreshold}. Calibration: unvalidated — not calibrated against real business data. FAIL, UNCERTAIN and returned cases do not enter final quality denominators before current human confirmation.`:`保存的置信度门槛 ${snapshot.reviewPolicy.confidenceThreshold}；真实基准未标定（unvalidated）。FAIL、UNCERTAIN和退回记录在本轮人工确认前，不进入最终质量分母。`);
  const definition=english?'AI final counts conversations that qualify for a human-review waiver under the frozen policy and use AI as their final result. It is not the number of AI initial judgments or human confirmations.':'AI终判指依据冻结策略免予人工复核、直接采用AI结果形成最终结论的会话数；不同于AI初判数量或人工确认数量。';
  const zeroCause=snapshot.reviewPolicy.enabled===false?(english?'AI waivers are disabled in this batch.':'本批已关闭AI免审。'):snapshot.reviewPolicy.version===2&&snapshot.reviewPolicy.rules?.length?(english?'This batch has frozen rule-level calibration. Mandatory sampling, non-exempt checks or other eligibility conditions can prevent a conversation-level AI final; a waiver for some rules is not a waiver for the whole conversation.':'本批已有冻结的逐规则标定。强制抽检、非免审项或其他适用条件仍可能使会话级AI终判为0；部分规则免审不等于整个会话免审。'):snapshot.reviewPolicy.calibrationStatus==='unvalidated'||snapshot.reviewPolicy.version===2?(english?'The frozen policy has no calibrated rule-level waivers. Complete the applicable calibration and eligibility checks before using rule-level exemptions.':'冻结策略尚未包含可用的已标定免审规则，需完成适用的标定和条件核验后使用逐规则免审。'):(english?'Consult the frozen policy and routing audit for the applicable waiver conditions.':'具体免审条件以冻结策略和分流审计为准。');
  const zero=counts.aiFinalCount===0?(english?`Zero means no conversations currently have an AI final. ${zeroCause} It does not mean every conversation was human-confirmed. ${counts.pendingHumanCount} conversations still await human review.`:`为0表示本批当前没有AI免审终判会话。${zeroCause}不能据此认定全部会话已人工确认；当前仍有 ${counts.pendingHumanCount} 条待人工复核。`):'';
  return rawNotice+`<aside class="notice result-provenance" data-result-scope="${initial?'initial':'final'}"><strong>${e(english?'Result provenance and review routing':'判定来源与分流')}</strong><p>${e(summary)}</p><p class="ai-final-definition">${e(definition)}${zero?' '+e(zero):''}</p><p>${e(policy)}</p>${counts.processedUnknownCount?`<p>${e(english?'Processed records with undetermined conclusions remain separate. Work completion is not human confirmation or a pass and does not add to final quality denominators.':'已处理但结论仍无法判定的会话单列；工作完成不代表人工确认或通过，不增加最终质量分母。')}</p>`:''}${initial?`<p><strong>${e(english?'This view contains AI initial judgments, not final performance data.':'本视图导出AI初判，初判不作为最终绩效结论。')}</strong></p>`:''}</aside>`;
}
