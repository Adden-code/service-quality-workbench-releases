import {usesInlineEcommerce,orderedInlineDrafts,inlineReasonSummary} from './ecommerce-inline-review.mjs';
import {reviewRuleDisplayName as ruleDisplayName,nativeMaterialNotice,getReviewTaskBasis,nativeReviewLanguage} from './native-review-language.mjs';
import {html as h,t} from './i18n.mjs';
import {businessContent} from './content-translation-ui.mjs';
import {reasonContent,reasonTranslationNotice} from './reason-translation.mjs';
import {e,badge,dateTime} from './ui.mjs';
import {getSessionResults} from './domain.mjs';
const verdict=r=>r.final?.verdict||r.verdict||'未执行';
function overall(rows){const values=rows.map(verdict);return values.includes('不符合')?'不符合':values.includes('无法判定')?'无法判定':!values.length||values.includes('未执行')?'未执行':values.every(v=>v==='不适用')?'不适用':'符合';}
export function taskHistoryView(state,task,ui){
 const sessions=state.sessions.filter(s=>s.taskId===task.id),rules=getReviewTaskBasis(state,task).rules||[],rule=ui.historyRuleFilter||'',filter=ui.historyVerdictFilter||'';
 const all=sessions.map(s=>{
  const results=getSessionResults(s);
  if(usesInlineEcommerce(s)){
   const order=new Map(orderedInlineDrafts(state,s).map((item,i)=>[item.ruleId,i]));
   results.sort((a,b)=>(order.get(a.ruleId)??Infinity)-(order.get(b.ruleId)??Infinity));
  }
  return{s,results};
 });
 const visible=all.filter(({s,results})=>(!ui.historySessionFilter||s.id===ui.historySessionFilter)&&results.some(r=>(!rule||r.ruleId===rule)&&(!filter||verdict(r)===filter))||!rule&&!filter&&(!ui.historySessionFilter||s.id===ui.historySessionFilter));
 const select=(id,label,items,selected)=>h`<label>${e(t(label))} <select class="compact-select" id="${id}"><option value="">全部</option>${items.map(([value,title])=>h`<option value="${e(value)}" ${selected===value?'selected':''}>${e(title)}</option>`).join('')}</select></label>`;
 return h`<section class="panel history-review"><h2>${e(task.name)} · ${e(t(task.status))}</h2><p>历史只读 · 原文、AI原判、人工记录完整保留。归档任务可恢复与导出；作废任务不可继续审核。</p><div class="section-toolbar">${select('history-session-filter','会话',sessions.map(s=>[s.id,s.externalId||s.id]),ui.historySessionFilter)}${select('history-rule-filter','检查项',rules.map(r=>[r.id,`${r.id} ${ruleDisplayName(r)}`]),rule)}${select('history-verdict-filter','判定',['不符合','无法判定','未执行','符合','不适用'].map(v=>[v,t(v)]),filter)}<span>${visible.length} / ${sessions.length} 条会话</span></div>${visible.map(({s,results},index)=>h`<details class="panel" ${visible.length===1?'open':''} data-disclosure="history-${e(s.id)}"><summary><strong>${e(s.externalId||s.id)}</strong> · ${badge(overall(results))} · ${e(s.agent||'')} · ${e(t(s.review.status))}</summary><div class="history-conversation"><h3>会话原文</h3>${s.rawTranscript?h`<p data-business-original class="raw-quote-text" style="white-space:pre-wrap;overflow-wrap:anywhere" dir="auto">${e(s.rawTranscript.text)}</p>`:s.turns.map(turn=>h`<p dir="auto"><strong>${e(t(turn.role))}</strong> <span data-business-original>${e(turn.text)}</span></p>`).join('')}</div><div class="history-results">${nativeMaterialNotice(task)}${reasonTranslationNotice(s,task)}${results.filter(r=>(!rule||r.ruleId===rule)&&(!filter||verdict(r)===filter)).map(r=>h`<article class="panel"><h3>${e(r.ruleId)} · ${e(ruleDisplayName(rules.find(v=>v.id===r.ruleId)))}${badge(verdict(r))}</h3><p>AI原判：${e(t(r.verdict||'未执行'))} · 人工${t(s.review.status==='已确认'?'确认':'草稿')}：${e(t(r.final?.verdict||'未记录'))}</p><div>${r.final&&!['AI接受','AI终判','AI规则免审'].includes(r.final.source)?businessContent(r.final.reason)+(nativeReviewLanguage(task)&&r.reason?'<details class="ai-original-audit"><summary>'+e(t('AI初判'))+'</summary>'+reasonContent(r.reason,{task,result:r})+'</details>':''):r.reason?inlineReasonSummary(r,task):''}</div>${(r.final?.evidenceQuotes||r.evidenceQuotes||[]).map(q=>h`<blockquote data-business-original dir="auto">${e(q.quote||'')}</blockquote>`).join('')}</article>`).join('')}</div><details><summary>人工操作历史</summary>${(s.review.history||[]).map(v=>h`<p>${dateTime(v.at)} · ${e(v.reviewer||v.actor||s.review.reviewer||'')} · ${e(v.action||'')} · ${e(v.ruleId||'')} ${e(v.reason||'')}</p>`).join('')||h`<p>暂无人工操作记录</p>`}</details></details>`).join('')||h`<p>当前筛选没有记录。</p>`}</section>`;
}
