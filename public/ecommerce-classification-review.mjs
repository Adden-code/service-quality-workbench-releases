import {legacyConfirmationApplies} from './legacy-confirmation.mjs';
import {ratingClassificationForm,syncRatingClassificationForm} from './ecommerce-classification-form.mjs';
import {assertTaskWritable} from './task-lifecycle.mjs';
import {cloneReviewState,refreshTask} from './domain.mjs';
import {e} from './ui.mjs';
import {getLocale,t} from './i18n.mjs';
import {reasonContent} from './reason-translation.mjs';
import {classificationDependentRuleIds} from './ecommerce-timing-policy.mjs';
import {isDefaultEffectivePolicy,classificationBlocksDefault} from './default-effective-review.mjs';
import {RATING_LINKED_CLASSIFICATION_POLICY,classificationRating,ratingReviewType,classificationTopType,classificationVoiceValidity,projectRatingClassification,validRatingClassification,ratingClassificationDiffers} from './ecommerce-classification-policy.mjs';
export const hasEcommerceClassification=s=>Boolean(s.sceneCapabilities?.outputs?.ecommerceClassification);
export const requiresEcommerceClassification=s=>hasEcommerceClassification(s)||Boolean(s.ecommerce&&s.aiExecution?.status==='failed'&&(s.review?.status!=='已确认'||s.review?.classification?.origin==='manual-row-failed'));
export const classificationReviewed=s=>Boolean(s.review?.classification?.runId===s.aiExecution?.runId&&s.review.classification?.at);
export const classificationChanged=s=>classificationReviewed(s)&&s.review.classification.changed;
/** Legacy records remain readable; newly saved classifications carry the rating-linked contract. */
export function validHumanClassificationFields(value={},session){
 const {evaluationType,vocKind,reason,reviewer,at,schemaVersion,voiceValidity,requiresStepsReselection}=value;
 const match=typeof at==='string'&&at.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|[+-](\d{2}):(\d{2}))$/);
 const date=match&&Date.parse(match[1]+'T00:00:00Z'),validTime=Boolean(match&&Number.isFinite(date)&&!match[1].startsWith('0000-')&&new Date(date).toISOString().slice(0,10)===match[1]&&+match[2]<=23&&+match[3]<=59&&+match[4]<=59&&(match[5]==='Z'||(+match[6]<=14&&+match[7]<=59&&(+match[6]!==14||+match[7]===0)))&&Number.isFinite(Date.parse(at)));
 return ['好评正向','好评负向','中评','差评','无效评价'].includes(evaluationType)&&['substantive','strong-negative','none'].includes(vocKind)&&typeof reason==='string'&&Boolean(reason.trim())&&reason.length<=2000&&typeof reviewer==='string'&&Boolean(reviewer.trim())&&validTime&&(schemaVersion===undefined?voiceValidity===undefined&&requiresStepsReselection===undefined:schemaVersion===RATING_LINKED_CLASSIFICATION_POLICY&&typeof requiresStepsReselection==='boolean'&&validRatingClassification(value,classificationRating(session)));
}
const classificationDiffers=(a,b)=>['evaluationType','vocKind'].some(key=>a?.[key]!==b?.[key]);
export function classificationChangedFromAI(s,value){const ai=s.sceneCapabilities?.outputs?.ecommerceClassification?.value||{};return value?.schemaVersion===RATING_LINKED_CLASSIFICATION_POLICY?ratingClassificationDiffers(projectRatingClassification(ai,classificationRating(s)),value):classificationDiffers(ai,value);}
export function validateClassificationReviewTransition(before,after){
 const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b),old=before.review.classification??null,next=after.review.classification??null,history=before.review.classificationHistory||[],updated=after.review.classificationHistory||[];
 if(equal(old,next)){if(!equal(history,updated))throw Error('分类复核历史不可改写。');return;}
 if(!next||updated.length!==history.length+1||!equal(updated.slice(0,-1),history)||!equal(updated.at(-1),{before:old,after:next}))throw Error('分类复核历史须完整追加真实前后值。');
 const ai=before.sceneCapabilities?.outputs?.ecommerceClassification?.value||{},prior=projectRatingClassification(classificationReviewed(before)?old:ai,classificationRating(before));
 if((prior.evaluationType||before.aiExecution?.status==='completed')&&ratingClassificationDiffers(prior,next)&&!next.requiresStepsReselection)throw Error('归类改变后须重新核对操作步骤结构。');
}
function classificationReselectionAt(s){
 if(!classificationReviewed(s))return null;
 const ai=s.sceneCapabilities?.outputs?.ecommerceClassification?.value;
 const transitions=(s.review.classificationHistory||[]).filter(h=>h.after?.runId===s.aiExecution?.runId);
 for(const transition of transitions.toReversed()){
  const before=transition.before?.runId===transition.after.runId?transition.before:ai;
  if(transition.after.requiresStepsReselection||((before?.evaluationType||s.aiExecution?.status==='completed')&&(transition.after.schemaVersion===RATING_LINKED_CLASSIFICATION_POLICY?ratingClassificationDiffers(projectRatingClassification(before,classificationRating(s)),transition.after):classificationDiffers(before,transition.after))))return transition.after.at;
 }
 // Preserve the previous dependency check for records that predate history.
 return !transitions.length&&classificationChanged(s)?s.review.classification.at:null;
}
export function classificationNeedsJudgment(s,ruleId){
 if(legacyConfirmationApplies(s,ruleId))return false;
 if(!classificationDependentRuleIds().includes(ruleId))return false;
 const at=classificationReselectionAt(s),draft=s.review?.drafts?.[ruleId];
 return Boolean(at&&(!draft||draft.source==='AI接受'||!s.review.history?.some(h=>h.ruleId===ruleId&&Date.parse(h.at)>=Date.parse(at))));
}
export function classificationReselectionGuidance(){return getLocale()==='en'?'① If the classification review has not been saved, click “Save classification review” first. ② Select a verdict again in the “Reply structure” card marked “Needs reselection”. ③ Then confirm this row again.':'① 若尚未保存归类复核，请先点击“保存分类复核”。② 在“操作步骤结构”卡片重新选择结论（该卡片已标记“需重选”）。③ 完成后再次确认本行。';}
export function saveClassificationReview(state,id,packet,at){
 assertTaskWritable(state,state.sessions.find(s=>s.id===id));
 const next=cloneReviewState(state,id),s=next.sessions.find(s=>s.id===id);if(!s||!requiresEcommerceClassification(s))throw new Error('本会话尚无可复核分类；可先在执行明细运行或重试本行。');if(s.review.status==='已确认')throw new Error('本会话已确认，请先重新审核再修改分类。');if(!['completed','failed'].includes(s.aiExecution?.status))throw new Error('AI尚未完成，请等待本行结束；失败后可重试本行或完成人工独立检查。');
 const aiOutput=s.sceneCapabilities?.outputs?.ecommerceClassification,ai=aiOutput?.status==='completed'?aiOutput.value||{}:{},before=s.review.classification||null,rating=classificationRating(s),value={evaluationType:packet.evaluationType,vocKind:packet.vocKind,voiceValidity:packet.voiceValidity||classificationVoiceValidity(packet)},prior=projectRatingClassification(classificationReviewed(s)?before:ai,rating);
 if(!validRatingClassification(value,rating))throw new Error('归类与评分或用户声音不一致：请核对只读评价类型，选择允许的好评细分和用户声音。');
 const hasAi=validRatingClassification(projectRatingClassification(ai,rating),rating),reason=packet.reason?.trim()||(hasAi?aiOutput.reason?.trim()||'人工核对已有AI归类，保留原判。':'');
 if(!reason)throw new Error('AI尚未给出完整归类，请选择类型、细分和用户声音，并填写复核依据。');
 const requiresStepsReselection=packet.reselected===true||Boolean((prior?.evaluationType||s.aiExecution.status==='completed')&&ratingClassificationDiffers(prior,value));
 const after={...value,schemaVersion:RATING_LINKED_CLASSIFICATION_POLICY,requiresStepsReselection,reason,reviewer:s.review.reviewer,at,runId:s.aiExecution.runId,changed:false,origin:s.aiExecution.status==='failed'?'manual-row-failed':'human-review'};after.changed=classificationChangedFromAI(s,after);
 if(!validHumanClassificationFields(after,s))throw new Error('请选择分类、填写依据及审核人标签。');
 s.review.classification=after;s.review.classificationHistory=[...(s.review.classificationHistory||[]),{before,after:structuredClone(after)}];if(requiresStepsReselection)for(const ruleId of classificationDependentRuleIds())delete s.review.drafts[ruleId];s.review.status='已暂存';if(next.tasks?.some(task=>task.id===s.taskId))refreshTask(next,s.taskId);return next;
}
export function classificationCoercionNotice(ai){
 if(!ai?.coercion?.changes?.length)return '';const en=getLocale()==='en',cleared=ai.coercion.changes.some(c=>c.reasonCode==='uncertain-value-cleared'),negative=ai.coercion.changes.some(c=>c.reasonCode==='substantive-negative-content');
 const message=cleared?(en?'AI could not determine the classification. Its tentative value was cleared; please classify this review. The original output remains in the audit.':'AI未能确定分类，已清空其候选值，请人工选择；原始输出保留在审计中。'):negative?(en?'The model marked a substantive negative issue alongside positive sentiment. This combination was corrected to negative; please review it. Both values remain in the audit.':'模型同时标记正向情绪和实质负面问题，已按组合规则修正为负向，请复核；修改前后值均已留痕。'):(en?'The model output format was repaired. The original output and repair details remain in the audit.':'已修正模型输出格式；原始输出与修复记录保留在审计中。')+(ai.coercion.requiresHumanReview?(en?' Please review the classification.':'请人工核对归类。'):'');
 return `<p class="classification-coercion" role="note">${e(message)}</p>`;
}
const voiceText=(zh,en)=>getLocale()==='en'?en:zh;
// These four display choices still serialize to the existing three vocKind values.
// A read-only historical record is never normalized by rendering its form.
export function classificationVoiceValue(evaluationType,vocKind,{readonly=false}={}){
 return !readonly&&evaluationType==='无效评价'?'none':vocKind||'';
}
export function classificationVoiceOptions(evaluationType,vocKind,{readonly=false}={}){
 const invalid=evaluationType==='无效评价',selected=classificationVoiceValue(evaluationType,vocKind,{readonly});
 const option=(id,label,invalidChoice=false)=>`<option value="${id}" data-voice-group="${invalidChoice?'invalid':'valid'}" ${((invalidChoice?invalid:!invalid)||readonly&&id!=='none')&&selected===id?'selected':''} ${invalidChoice!==invalid?'disabled':''}>${e(label)}</option>`;
 return `<option value="" disabled ${selected?'':'selected'}>${voiceText('请选择用户声音','Choose customer voice')}</option><optgroup label="${voiceText('有效声音','Valid feedback')}">${option('substantive',voiceText('负面声音-实质问题','Negative feedback — substantive issue'))}${option('strong-negative',voiceText('负面声音-强烈负面情绪，不归具体问题类','Negative feedback — strong negative sentiment, no specific issue'))}${option('none',voiceText('无负面声音','No negative feedback'))}</optgroup><optgroup label="${voiceText('无效声音','Invalid feedback')}">${option('none',voiceText('无效声音','Invalid feedback'),true)}</optgroup>`;
}
export function classificationVoiceDescription(evaluationType,vocKind){
 if(evaluationType==='无效评价'&&vocKind==='none')return voiceText('仅限纯 Emoji 或无意义内容；须选择“无效评价”。','Only emoji-only or meaningless content; select “Invalid review”.');
 return ({substantive:voiceText('明确提及问题点，如“服务差、物流慢、缺少赠品”等。','Explicitly identifies an issue, such as poor service, slow delivery or a missing gift.'),'strong-negative':voiceText('无具体问题，如“非常糟糕的体验，以后再也不买了”。','Strong negative sentiment without a specific issue, such as “A terrible experience. I will never buy again.”'),none:voiceText('用户有具体反馈内容但不涉及负面，如“服务好，推荐购买、还行、一般”等。','Meaningful feedback with no negative content, such as “Good service”, “Recommended”, “Okay” or “Average”.')})[vocKind]||voiceText('先选择评价类型，再选择用户声音；原始评分不限制人工选择。','Choose a review type, then customer voice. The source rating does not restrict your choice.');
}
export function classificationDisplayLabel({evaluationType,vocKind,voiceValidity}={}){
 const voice=(voiceValidity==='invalid'||evaluationType==='无效评价')&&vocKind==='none'?voiceText('无效声音','Invalid feedback'):({substantive:voiceText('负面声音-实质问题','Negative feedback — substantive issue'),'strong-negative':voiceText('负面声音-强烈负面情绪，不归具体问题类','Negative feedback — strong negative sentiment, no specific issue'),none:voiceText('无负面声音','No negative feedback')})[vocKind];
 return `${t(evaluationType||'无法判定')}${voice?' / '+voice:''}`;
}
export function classificationChangePreview(s,value){
 const ai=s.sceneCapabilities?.outputs?.ecommerceClassification?.value||{};
 if(!value?.evaluationType||!value?.vocKind||(!value.reselected&&!ratingClassificationDiffers(projectRatingClassification(ai,classificationRating(s)),value)))return '';
 const from=classificationDisplayLabel(ai),to=classificationDisplayLabel(value);
 return voiceText(`归类已从『${from}』改为『${to}』。保存后，『操作步骤结构』结论需重新人工点选。`,`Classification changed from “${from}” to “${to}”. After saving, select a verdict again for “Reply structure”.`);
}
export function syncClassificationChangePreview(scope,s,value){
 const preview=scope.querySelector('#ec-classification-impact');if(!preview)return;
 preview.textContent=classificationChangePreview(s,value);preview.hidden=!preview.textContent;
}
export function syncClassificationVoiceForm(scope,options){
 const linked=syncRatingClassificationForm(scope,options);if(linked)return linked.vocKind;
 const type=scope.querySelector('#ec-review-type'),voice=scope.querySelector('#ec-review-voc');if(!type||!voice)return;
 if(!voice.disabled)voice.innerHTML=classificationVoiceOptions(type.value,voice.value);
 const help=scope.querySelector('#ec-review-voc-help');if(help)help.textContent=classificationVoiceDescription(type.value,voice.value);
 return voice.value;
}
export function readClassificationReviewForm(scope){
 const linked=syncRatingClassificationForm(scope);if(linked)return linked;
 const type=scope.querySelector('#ec-review-type');if(!type)return;
 return {evaluationType:type.value,vocKind:syncClassificationVoiceForm(scope),reason:scope.querySelector('#ec-review-reason').value};
}
function legacyClassificationReviewForm(s,draft,task){
 if(!requiresEcommerceClassification(s))return'';const ai=s.sceneCapabilities?.outputs?.ecommerceClassification||{},human=classificationReviewed(s)?s.review.classification:null,value=draft||human||ai.value||{},disabled=!['completed','failed'].includes(s.aiExecution?.status)||s.review.status==='已确认',en=getLocale()==='en',q=(zh,english)=>en?english:zh;
 const classificationEffective=isDefaultEffectivePolicy(s.reviewPolicy)&&s.aiExecution?.status==='completed'&&!classificationBlocksDefault(s),impact=disabled?'':classificationChangePreview(s,{...value,vocKind:classificationVoiceValue(value.evaluationType,value.vocKind,{readonly:disabled})});
 return`<section class="soft-note scene-classification"><strong>${q('评价归类','Review classification')} · ${human?q('已人工复核','Human reviewed'):classificationEffective?q('AI初判生效（未确认）','AI initial judgment effective (unconfirmed)'):q('待人工复核','Awaiting human review')}</strong>${classificationCoercionNotice(ai)}${s.aiExecution?.status==='failed'?`<p class="classification-failed-row">${q('人工（行失败）：可核对已有分类，或依据评价原文直接选择分类；五项人工检查完成后可确认。也可在执行明细重试本行。','Manual review (row failed): verify the classification or select it from the original review, then confirm all five checks. You may also retry this row in run details.')}</p>`:''}<p>${q('AI分类','AI classification')}: ${e(t(ai.value?.evaluationType||'无法判定'))}; ${q('置信度','Confidence')} ${e(ai.confidence??'—')}</p><div class="classification-ai-reason">${reasonContent(ai.reason||'',{task,result:ai})}</div><blockquote class="original-source"><small>${q('原文引文','Original quote')}</small><span data-business-original>${e((ai.evidence||[]).map(x=>x.quote).join('\n'))}</span></blockquote><p>${q('评价类型不受原始评分档限制；无效评价对应无效声音，其他评价在有效声音中选择。请填写复核依据。','The source rating does not restrict the review type. Invalid review uses Invalid feedback; other review types use Valid feedback. Enter your review reason.')}${q('分类更正后，须在“操作步骤结构”卡片重新人工点选结论。','After changing the classification, select a verdict again in the “Reply structure” card.')}</p><label>${q('评价类型','Review type')}<select class="field" id="ec-review-type" ${disabled?'disabled':''}><option value="" disabled ${value.evaluationType?'':'selected'}>${q('请选择评价类型','Choose a review type')}</option>${['好评正向','好评负向','中评','差评','无效评价'].map(x=>`<option value="${e(x)}" ${value.evaluationType===x?'selected':''}>${e(t(x))}</option>`).join('')}</select></label><label>${q('用户声音','Customer voice')}<select class="field" id="ec-review-voc" aria-describedby="ec-review-voc-help" ${disabled?'disabled':''}>${classificationVoiceOptions(value.evaluationType,value.vocKind,{readonly:disabled})}</select></label><p id="ec-review-voc-help" class="hint" aria-live="polite">${e(classificationVoiceDescription(value.evaluationType,classificationVoiceValue(value.evaluationType,value.vocKind,{readonly:disabled})))}</p>${value.evaluationType==='无效评价'&&value.vocKind&&value.vocKind!=='none'?`<p class="classification-voice-history" role="note">${disabled?q('历史记录只读保留；重新审核时，无效评价对应无效声音。','This historical record is preserved. On re-review, Invalid review uses Invalid feedback.'):q('原记录组合保留在历史中；本次保存将按“无效评价／无效声音”记录。','The original combination remains in history. Saving this review records Invalid review / Invalid feedback.')}</p>`:''}<label>${q('复核依据（原文）','Review reason (original)')}<textarea class="field" id="ec-review-reason" data-business-original ${disabled?'disabled':''}>${e(draft?.reason??human?.reason??'')}</textarea></label><button class="btn small" data-act="ec-classification-save" ${disabled?'disabled':''}>${q('保存分类复核','Save classification review')}</button><p id="ec-classification-impact" class="hint classification-impact" role="status" aria-live="polite" ${impact?'':'hidden'}>${e(impact)}</p><p>${q('模型归类问题请按内部流程反馈 Onebox；本机不自动发送。','Report model classification issues through the internal Onebox process. This workspace does not send them automatically.')}</p></section>`;
}

export function classificationReviewForm(s,draft,task){
 if(!requiresEcommerceClassification(s))return '';
 const human=classificationReviewed(s)?s.review.classification:null;
 if(s.review.status==='已确认'&&s.classificationReviewPolicy!==RATING_LINKED_CLASSIFICATION_POLICY&&human?.schemaVersion!==RATING_LINKED_CLASSIFICATION_POLICY)return (legacyConfirmationApplies(s,'EC-STEPS')?`<p class="soft-note">${getLocale()==='en'?'Legacy human confirmation preserved. Original draft sources and human history are unchanged; the upgrade is recorded in the audit.':'已保留旧版人工确认，原始草稿来源与人工历史未改写；升级兼容操作已留痕。'}</p>`:'')+legacyClassificationReviewForm(s,draft,task);
 const ai=s.sceneCapabilities?.outputs?.ecommerceClassification||{},effective=isDefaultEffectivePolicy(s.reviewPolicy)&&s.aiExecution?.status==='completed'&&!classificationBlocksDefault(s);
 return ratingClassificationForm(s,draft,task,{human,effective,coercion:classificationCoercionNotice(ai),impact:classificationChangePreview(s,draft||human||{})});
}
