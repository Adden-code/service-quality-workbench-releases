import {readableTimeReason} from './ecommerce-readable-reason.mjs';
import {classificationRating,projectRatingClassification,classificationVoiceValidity,ratingClassificationDiffers} from './ecommerce-classification-policy.mjs';
import {groupedEvidenceView,ruleEvidenceReference} from './evidence-display-ui.mjs';
import {reasonContent,reasonTranslationNotice} from './reason-translation.mjs';
import {d as businessText,ruleDisplayName,businessContent} from './content-translation-ui.mjs';
import {e} from './ui.mjs';
import {getLocale} from './i18n.mjs';
import {getSessionRules,getTaskBasis,referenceKey} from './task-basis.mjs';
import {saveReview,acceptAI,confirmReview} from './domain.mjs';
import {requiresEcommerceClassification,classificationReviewed,classificationNeedsJudgment,classificationReselectionGuidance,saveClassificationReview} from './ecommerce-classification-review.mjs';
import {computeEcommerceTimeFacts,timePolicyReferences} from './ecommerce-time-results.mjs';
import {ecommerceSourceColumn,ecommerceTimeValues} from './ecommerce-schema.mjs';
import {isDefaultEffectivePolicy,classificationBlocksDefault} from './default-effective-review.mjs';
import {sceneReviewEvidence} from './scene-review-view.mjs';
const copy=v=>structuredClone(v),q=(zh,en)=>getLocale()==='en'?en:zh;
const verdicts=['符合','不符合','无法判定','不适用'],names=['Pass','Fail','Undetermined','NA'];
export const usesInlineEcommerce=s=>Boolean(s?.ecommerce&&s.expectedRuleIds);
export function inlineTimeDraft(state,s){
 const task=state.tasks.find(t=>t.id===s.taskId),basis=getTaskBasis(state,s),facts=computeEcommerceTimeFacts(s,basis,{inspectionAt:task.aiRun?.inspectionAt||task.createdAt,runtime:task.executionSnapshot?.runtime});
 const fieldEvidence=(s.contextFields||[]).filter(f=>[12,13].some(i=>f.source?.column===ecommerceSourceColumn(s.ecommerce,i))).map(f=>f.key);
 if(facts)return{ruleId:'EC-TIME',verdict:({pass:'符合',fail:'不符合',na:'不适用'})[facts.outcome]||'无法判定',reason:facts.reason,evidence:[],fieldEvidence,referenceIds:timePolicyReferences(basis)};
 const times=ecommerceTimeValues(s.ecommerce),ms=Date.parse(times.replyTime)-Date.parse(times.commentTime),valid=Number.isFinite(ms)&&ms>=0;
 return{ruleId:'EC-TIME',verdict:valid?(ms>s.ecommerce.thresholdHours*3600000?'不符合':'符合'):'无法判定',reason:valid?`自然耗时 ${ms/3600000} 小时，冻结阈值 ${s.ecommerce.thresholdHours} 小时；夜间与周末计入。`:'评论或首次回复时间缺失、无效或反向，待核对。',evidence:[],fieldEvidence,referenceIds:timePolicyReferences(basis)};
}
export function inlineDrafts(state,s,edits={}){
 const basis=getTaskBasis(state,s);
 return getSessionRules(state,s).map(rule=>{
  const ai=s.aiExecution?.status==='completed'?s.aiResults.find(r=>r.ruleId===rule.id):null;
  const refs=basis.policies.filter(p=>rule.policyIds.includes(p.id)).flatMap(p=>{const specific=p.sections.filter(x=>x.id.startsWith(rule.id+'-'));return(specific.length?specific:p.sections).map(x=>referenceKey(p,x));});
  const base=s.review.drafts[rule.id]||ai||(rule.id==='EC-TIME'?inlineTimeDraft(state,s):{ruleId:rule.id,verdict:'符合',reason:'',evidence:s.turns.map(t=>t.id),referenceIds:refs});
  return{...copy(base),referenceIds:base.referenceIds?.length?base.referenceIds:refs,...copy(edits[rule.id]||{}),ruleId:rule.id};
 });
}
/** One explicit action saves the five judgments atomically. Opening the page saves nothing. */
export function saveInlineEcommerce(state,id,edits={},at,{confirm=false,classification}={}){
 const s=state.sessions.find(s=>s.id===id);if(!usesInlineEcommerce(s)||s.review.status==='已确认')throw new Error('请先重新审核，才能修改这条会话。');
 const drafts=inlineDrafts(state,s,edits),missing=drafts.filter(d=>!d.reason?.trim()&&['不符合','无法判定'].includes(d.verdict));
 if(missing.length)throw new Error(`请填写以下项目的判定理由：${missing.map(d=>d.ruleId).join('、')}。`);
 let next=state;
 const priorClassification=projectRatingClassification(classificationReviewed(s)?s.review.classification:{...s.sceneCapabilities?.outputs?.ecommerceClassification?.value,reason:''},classificationRating(s));
 const editedClassification=classification&&(classification.reselected===true||ratingClassificationDiffers(priorClassification,classification)||(classification.reason||'')!==(priorClassification.reason||''));
 const needsClassification=isDefaultEffectivePolicy(s.reviewPolicy)?classificationBlocksDefault(s)||editedClassification:!classificationReviewed(s)||editedClassification;
 if(confirm&&requiresEcommerceClassification(s)&&needsClassification){
  const value=classification||projectRatingClassification(s.sceneCapabilities?.outputs?.ecommerceClassification?.value||{},classificationRating(s));
  next=saveClassificationReview(next,id,value,at);
 }
 const updated=next.sessions.find(r=>r.id===id);if(inlineNeedsReselection(updated,'EC-STEPS',edits))throw new Error(classificationReselectionGuidance());
 if(s.aiExecution?.status==='completed')next=acceptAI(next,id,at);
 for(const draft of drafts){
  const current=next.sessions.find(r=>r.id===id),ai=s.aiResults.find(r=>r.ruleId===draft.ruleId),edit=edits[draft.ruleId];
  if(!edit&&ai&&current.review.drafts[draft.ruleId]&&!classificationNeedsJudgment(current,draft.ruleId))continue;
  next=saveReview(next,id,{...draft,reason:draft.reason?.trim()||(draft.verdict==='不适用'?'人工核对适用范围，本项不适用。':'人工核对原文与冻结口径，未发现本项不符合。'),source:'人工修改'},at);
 }
 return confirm?confirmReview(next,id,at):next;
}
export function inlineAttention(d){return ['不符合','无法判定'].includes(d.verdict)||d.comparisonAssessment?.status==='incomplete';}
export function inlineNeedsReselection(s,ruleId,edits={}){return classificationNeedsJudgment(s,ruleId)&&!verdicts.includes(edits[ruleId]?.verdict);}
export function focusClassificationDependentCard(scope){
 const card=scope.querySelector('[data-inline-rule="EC-STEPS"]');if(!card)return false;
 for(const details of card.querySelectorAll('details'))details.open=true;
 card.scrollIntoView?.({block:'center',behavior:'instant'});card.focus?.();return true;
}
export function orderedInlineDrafts(state,s,edits={}){const base=new Map(inlineDrafts(state,s).map(d=>[d.ruleId,inlineAttention(d)]));return inlineDrafts(state,s,edits).sort((a,b)=>Number(inlineNeedsReselection(s,b.ruleId,edits))-Number(inlineNeedsReselection(s,a.ruleId,edits))||Number(base.get(b.ruleId))-Number(base.get(a.ruleId)));}
export function inlineMatchesResultFilter(draft,s,edits={},filter='全部'){
 if(inlineNeedsReselection(s,draft.ruleId,edits))return true;
 if(filter==='问题项')return draft.verdict==='不符合';
 if(filter==='人工修改')return Object.hasOwn(edits,draft.ruleId)||Boolean(s.review.drafts[draft.ruleId]&&s.review.drafts[draft.ruleId].source!=='AI接受');
 return true;
}
function inlineFilterEmpty(filter){
 const title=filter==='问题项'?q('当前没有不符合项','No failing checks'):q('当前没有人工修改记录','No human changes yet');
 return `<div class="empty-state ec-inline-filter-empty" role="status"><strong>${title}</strong><p>${q('可切换“全部”查看所有检查项。','Switch to All to view every check.')}</p></div>`;
}
// Render timing from the stored facts only. Editing still starts with the exact saved draft.
export function inlineReasonSummary(result,task){
 if(result?.ruleId==='EC-TIME'&&result.timeFacts)
  return e(readableTimeReason(result.timeFacts,result.verdict,getLocale()));
 return reasonContent(result.reason,{task,result});
}
export function inlineEcommerceView(state,s,ui){
 const readonly=s.review.status==='已确认'||Boolean(s.review.pendingResolution?.active),running=s.aiExecution?.status==='running',disabled=readonly||running;
 const edits=ui.ecInlineDrafts?.[s.id]||{},allDrafts=orderedInlineDrafts(state,s,edits),drafts=allDrafts.filter(d=>inlineMatchesResultFilter(d,s,edits,ui.resultFilter)),rules=getSessionRules(state,s),en=getLocale()==='en';
 return `<section class="ec-inline-review" data-inline-session="${e(s.id)}"><div class="ec-inline-tools"><button class="btn small" data-act="ec-inline-next-attention" ${drafts.some(d=>inlineAttention(d)||inlineNeedsReselection(s,d.ruleId,edits))?'':'disabled'}>${q('下一个需处理项','Next attention item')}</button><details><summary>${q('审核说明与快捷键','Review help and shortcuts')}</summary><p class="hint">${isDefaultEffectivePolicy(s.reviewPolicy)?q('AI完整检核且没有阻断项时，初判自动生效；人工改选后以人工结论为准。需重选／不符合／无法判定优先显示。符合无需填理由，不符合／无法判定须说明。','Completed AI judgments take effect when there are no blockers. Human changes take precedence. Reselection, Fail and Undetermined items appear first. PASS needs no typed reason; FAIL / Undetermined require a reason.'):q('需核对／不符合／无法判定优先显示。五项一起核对：默认符合仅为待确认草稿；AI待核对项保留原结论。符合无需填理由，不符合／无法判定须说明。','Attention items are shown first. Review all five checks together. Defaults are unconfirmed drafts; AI exceptions retain their verdicts. PASS needs no typed reason; FAIL / Undetermined require a reason.')}</p><p>${q('项目获得焦点时 1/2/3/4 选结论；Ctrl+Enter 确认五项；J/K 切会话。输入理由时不触发单键快捷键。','1/2/3/4: focused check verdict; Ctrl+Enter: confirm all five; J/K: conversations. Single-key shortcuts do not run while typing.')}</p></details></div>${reasonTranslationNotice(s,state.tasks.find(task=>task.id===s.taskId))}${groupedEvidenceView(s,s.aiResults,rules)}${drafts.length?drafts.map(d=>{const i=allDrafts.indexOf(d),needsReselection=inlineNeedsReselection(s,d.ruleId,edits);const ai=s.aiResults.find(r=>r.ruleId===d.ruleId),humanChosen=Boolean(edits[d.ruleId]||s.review.drafts[d.ruleId]),originalAIDraft=Boolean(ai?.reason&&d.reason?.trim()===ai.reason.trim()),savedNote=Boolean(d.reason?.trim()&&!originalAIDraft&&!edits[d.ruleId]&&s.review.drafts[d.ruleId]),collapsed=originalAIDraft||savedNote,rule=rules.find(r=>r.id===d.ruleId);return `<article class="ec-inline-row" data-inline-rule="${e(d.ruleId)}" data-needs-attention="${inlineAttention(d)||needsReselection}" data-needs-reselection="${needsReselection}" tabindex="0"><div class="ec-inline-row-heading"><h3>${i+1}. ${e(ruleDisplayName(rule||{id:d.ruleId}))}</h3>${needsReselection?`<span class="badge warning" data-classification-reselection>${q('需重选','Needs reselection')}</span>`:''}<small>${e(d.ruleId)} · ${ai?q('AI初判','AI'):q('待确认草稿','Unconfirmed draft')} ${e(ai?en?names[verdicts.indexOf(ai.verdict)]:ai.verdict:'')}</small></div><div class="ec-verdict-segments" role="group" aria-label="${e(q('人工结论','Human verdict'))}">${verdicts.map((v,j)=>`<button type="button" class="btn small ${d.verdict===v?'selected':''}" data-act="ec-inline-verdict" data-rule="${e(d.ruleId)}" data-verdict="${v}" aria-pressed="${d.verdict===v}" ${disabled?'disabled':''}>${en?names[j]:v}<kbd>${j+1}</kbd></button>`).join('')}</div>${ruleEvidenceReference(s,s.aiResults,d.ruleId)}${savedNote?`<div class="ai-reason-preview">${reasonContent(d.reason)}</div>`:ai?.reason&&!edits[d.ruleId]?.reason?`<div class="ai-reason-preview">${inlineReasonSummary(ai,state.tasks.find(task=>task.id===s.taskId))}</div>`:''}${collapsed&&!disabled?`<button type="button" class="text-btn ec-edit-reason" data-act="ec-inline-edit" data-rule="${e(d.ruleId)}">${savedNote?q('编辑原始理由','Edit saved reason'):q('与 AI 解释一致，点击编辑','Same as the AI explanation. Click to edit.')}</button>`:''}<div class="ec-reason-editor" ${collapsed?'hidden':''}><label class="field-label" for="inline-reason-${e(d.ruleId)}">${['符合','不适用'].includes(d.verdict)?q('备注（选填）','Original draft note (optional)'):q('判定理由（必填）','Original draft reason (required)')}</label><textarea class="field" id="inline-reason-${e(d.ruleId)}" data-business-original data-inline-reason="${e(d.ruleId)}" rows="${['不符合','无法判定'].includes(d.verdict)?2:1}" ${disabled?'disabled':''}>${collapsed?'':e(d.reason||'')}</textarea></div><div class="ec-inline-row-bottom">${ai?`${humanChosen?`<details class="ec-human-actions" ${needsReselection?'open':''}><summary>${q('更多操作','More actions')}</summary>`:''}<div class="toolbar-group"><button class="text-btn" data-act="ec-inline-use-ai" data-rule="${e(d.ruleId)}" ${disabled?'disabled':''}>${q('维持AI原判','Keep AI verdict')}</button></div>${humanChosen?'</details>':''}`:''}<details ${needsReselection?'open':''}><summary>${q('依据与证据（已预填，可核对）','Basis and evidence (prefilled)')}</summary><p>${q('参考条款','References')}：${d.referenceIds.map(e).join(' · ')}</p><p>${q('证据轮次','Source turns')}：${(d.evidence||[]).map(e).join(', ')||'—'} · ${q('字段','Fields')}：${(d.fieldEvidence||[]).map(e).join(', ')||'—'}</p>${ai?.comparisonAssessment?.status==='incomplete'?`<p class="soft-note warning">${q('相似比较尚未完整：仅③子维度待人工或重跑，①②原判保留。','Similarity comparison is incomplete: only sub-check 3 needs review or retry; checks 1–2 are preserved.')}</p>`:''}</details></div></article>`;}).join(''):inlineFilterEmpty(ui.resultFilter)}${sceneReviewEvidence(s,'EC-TIME',ui.ecClassificationDrafts?.[s.id],state.tasks.find(task=>task.id===s.taskId))}</section>`;
}
export function inlineEcommerceFooter(s){
 if(s.review.status==='已确认')return `<div class="results-footer ec-inline-footer"><span>${q('人工已确认','Human confirmed')}</span><button class="btn" data-act="reopen-review">${q('重新审核','Reopen')}</button><button class="btn primary" data-act="next-session">${q('下一条','Next')}</button></div>`;
 const disabled=s.aiExecution?.status==='running'?'disabled':'';
 return `<div class="results-footer ec-inline-footer"><div class="review-dock"><button class="btn" data-act="ec-inline-save" ${disabled}>${q('保存五项草稿','Save all drafts')}</button><button class="btn primary" data-act="ec-inline-confirm" data-review-session="${e(s.id)}" title="${e(q('保存草稿不会形成最终结论。确认将同时记录五项和评价分类复核。','Saving a draft does not finalize results. Confirm records all five checks and classification review.'))}" ${disabled}>${q('确认五项','Confirm all five')}</button></div></div>`;
}
