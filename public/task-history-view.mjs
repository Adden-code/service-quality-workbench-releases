import {usesInlineEcommerce,orderedInlineDrafts,inlineReasonSummary} from './ecommerce-inline-review.mjs';
import {reviewRuleDisplayName as ruleDisplayName,nativeMaterialNotice,getReviewTaskBasis,nativeReviewLanguage} from './native-review-language.mjs';
import {html as h,t,getLocale} from './i18n.mjs';
import {businessContent} from './content-translation-ui.mjs';
import {reasonContent,reasonTranslationNotice,readingText,readingNotice} from './reason-translation.mjs';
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
 if(ui.historicalReadOnly?.taskIds?.includes(task.id)||sessions.length&&sessions.every(s=>ui.historicalReadOnly?.sessionIds?.includes(s.id))){
  return legacyReview(state,task,ui,all,rules);
 }
 const visible=all.filter(({s,results})=>(!ui.historySessionFilter||s.id===ui.historySessionFilter)&&results.some(r=>(!rule||r.ruleId===rule)&&(!filter||verdict(r)===filter))||!rule&&!filter&&(!ui.historySessionFilter||s.id===ui.historySessionFilter));
 const select=(id,label,items,selected)=>h`<label>${e(t(label))} <select class="compact-select" id="${id}"><option value="">全部</option>${items.map(([value,title])=>h`<option value="${e(value)}" ${selected===value?'selected':''}>${e(title)}</option>`).join('')}</select></label>`;
 return h`<section class="panel history-review"><h2>${e(task.name)} · ${e(t(task.status))}</h2><p>历史只读 · 原文、AI原判、人工记录完整保留。归档任务可恢复与导出；作废任务不可继续审核。</p><div class="section-toolbar">${select('history-session-filter','会话',sessions.map(s=>[s.id,s.externalId||s.id]),ui.historySessionFilter)}${select('history-rule-filter','检查项',rules.map(r=>[r.id,`${r.id} ${ruleDisplayName(r)}`]),rule)}${select('history-verdict-filter','判定',['不符合','无法判定','未执行','符合','不适用'].map(v=>[v,t(v)]),filter)}<span>${visible.length} / ${sessions.length} 条会话</span></div>${visible.map(({s,results},index)=>h`<details class="panel" ${visible.length===1?'open':''} data-disclosure="history-${e(s.id)}"><summary><strong>${e(s.externalId||s.id)}</strong> · ${badge(overall(results))} · ${e(s.agent||'')} · ${e(t(s.review.status))}</summary><div class="history-conversation"><h3>会话原文</h3>${s.rawTranscript?h`<p data-business-original class="raw-quote-text" style="white-space:pre-wrap;overflow-wrap:anywhere" dir="auto">${e(s.rawTranscript.text)}</p>`:s.turns.map(turn=>h`<p dir="auto"><strong>${e(t(turn.role))}</strong> <span data-business-original>${e(turn.text)}</span></p>`).join('')}</div><div class="history-results">${nativeMaterialNotice(task)}${reasonTranslationNotice(s,task)}${results.filter(r=>(!rule||r.ruleId===rule)&&(!filter||verdict(r)===filter)).map(r=>h`<article class="panel"><h3>${e(r.ruleId)} · ${e(ruleDisplayName(rules.find(v=>v.id===r.ruleId)))}${badge(verdict(r))}</h3><p>AI原判：${e(t(r.verdict||'未执行'))} · 人工${t(s.review.status==='已确认'?'确认':'草稿')}：${e(t(r.final?.verdict||'未记录'))}</p><div>${r.final&&!['AI接受','AI终判','AI规则免审'].includes(r.final.source)?businessContent(r.final.reason)+(nativeReviewLanguage(task)&&r.reason?'<details class="ai-original-audit"><summary>'+e(t('AI初判'))+'</summary>'+reasonContent(r.reason,{task,result:r})+'</details>':''):r.reason?inlineReasonSummary(r,task):''}</div>${(r.final?.evidenceQuotes||r.evidenceQuotes||[]).map(q=>h`<blockquote data-business-original dir="auto">${e(q.quote||'')}</blockquote>`).join('')}</article>`).join('')}</div><details><summary>人工操作历史</summary>${(s.review.history||[]).map(v=>h`<p>${dateTime(v.at)} · ${e(v.reviewer||v.actor||s.review.reviewer||'')} · ${e(v.action||'')} · ${e(v.ruleId||'')} ${e(v.reason||'')}</p>`).join('')||h`<p>暂无人工操作记录</p>`}</details></details>`).join('')||h`<p>当前筛选没有记录。</p>`}</section>`;
}

// Use the review panes but never construct a writable form from a legacy row.
// Only one record is mounted, even for large archived tasks.
function legacyReview(state,task,ui,all,rules){
 const L=(zh,en)=>getLocale()==='en'?en:zh;
 const rule=ui.historyRuleFilter||'',filter=ui.historyVerdictFilter||'';
 const matches=r=>(!rule||r.ruleId===rule)&&(!filter||verdict(r)===filter);
 const list=all.filter(({results})=>!rule&&!filter||results.some(matches));
 const current=list.find(x=>x.s.id===ui.historySessionFilter)||list.find(x=>x.s.id===ui.selectedId)||list[0];
 const name=id=>{const r=rules.find(r=>r.id===id);return r?ruleDisplayName(r):id;};
 const select=(id,title,entries,selected)=>`<label>${title} <select class="compact-select" id="history-${id}-filter"><option value="">${L('全部','All')}</option>${entries.map(([k,v])=>`<option value="${e(k)}" ${k===selected?'selected':''}>${e(v)}</option>`).join('')}</select></label>`;
 const filters=select('session',L('会话','Conversation'),list.map(({s})=>[s.id,s.externalId||s.id]),current?.s.id)
  +select('rule',L('检核项','Check'),[...new Set(all.flatMap(x=>x.results.map(r=>r.ruleId)))].map(id=>[id,name(id)]),rule)
  +select('verdict',L('判定','Verdict'),['不符合','无法判定','未执行','符合','不适用'].map(v=>[v,t(v)]),filter);
 const head=`<div class="section-toolbar">${filters}<span>${list.length} / ${all.length}</span></div>`;
 if(!current)return head+`<p>${L('当前筛选没有记录。','No records match these filters.')}</p>`;
 const {s,results}=current;
 const buttons=list.map(({s:item,results:items})=>`<button class="session-item ${item.id===s.id?'active':''}" data-act="history-view-session" data-id="${e(item.id)}" aria-pressed="${item.id===s.id}"><span class="mono">${e(item.externalId||item.id)}</span><p>${badge(overall(items))} · ${e(t(item.review.status))}</p></button>`).join('');
 const source=s.rawTranscript?[{text:s.rawTranscript.text}]:s.turns||[];
 const messages=source.map(turn=>`<article class="message ${turn.role==='客户'?'customer':'agent'}"><div class="message-main"><strong>${e(t(turn.role||'原文'))}</strong><div class="message-bubble">${readingText(turn.text)}</div></div></article>`).join('');
 const cards=results.filter(matches).map(r=>{
  const manual=s.review.drafts?.[r.ruleId],original=s.aiResults?.find(a=>a.ruleId===r.ruleId);
  const quotes=new Set([...(original?.evidenceQuotes||[]),...(manual?.evidenceQuotes||[])].map(q=>q.quote||q).filter(q=>typeof q==='string'));
  return `<article class="ec-inline-row"><h3>${e(name(r.ruleId))} ${badge(verdict(r))}</h3>
    <p>${L('AI 初判','AI initial')} · ${e(t(original?.verdict||'未执行'))}</p>
    ${original?.reason?inlineReasonSummary(original,task):''}
    ${manual?`<p>${L('人工记录','Human review')} · ${e(t(manual.verdict))}</p>${manual.reason&&manual.reason!==original?.reason?reasonContent(manual.reason):''}`:''}
    ${[...quotes].map(q=>`<blockquote data-business-original dir="auto">${e(q)}</blockquote>`).join('')}</article>`;
 }).join('');
 const history=(s.review.history||[]).map(entry=>`<p data-business-original dir="auto">${e(entry.at)} · ${e(entry.reviewer||entry.actor||'')} · ${e(name(entry.ruleId)||'')} ${e(t(entry.after?.verdict||entry.action||''))} ${e(entry.after?.reason||entry.reason||'')}</p>`).join('');
 const {turns,rawTranscript,aiResults,review,...legacy}=s;
 const details=`<details><summary>${L('旧版字段与原始记录（只读）','Legacy fields and original records (read-only)')}</summary><pre data-business-original dir="auto">${e(JSON.stringify({legacy,aiResults,review,...(rawTranscript?{rawTranscript}:{turns})},null,2))}</pre></details>`;
 return `<div class="review-page history-reading">${head}${readingNotice(s)}<div class="review-shell">
  <aside class="review-queue"><div class="queue-head"><h2>${L('会话列表','Conversations')}</h2></div><div class="session-queue-list">${buttons}</div></aside>
  <section class="conversation-pane"><div class="conversation-top"><h2>${e(s.externalId||s.id)}</h2></div><div id="messages" class="messages">${messages}</div></section>
  <section class="results-pane"><div class="result-list">${cards}<details><summary>${L('人工操作历史','Human review history')}</summary>${history||'—'}</details>${details}</div></section>
 </div></div>`;
}
