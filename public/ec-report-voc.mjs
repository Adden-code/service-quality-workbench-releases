import {reportTable} from './report-presentation.mjs';
import {reportVocSceneLabel} from './report-locale.mjs';

const array=value=>Array.isArray(value)?value:[];
const text=value=>String(value??'');
const escape=value=>text(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const validTypes=new Set(['好评正向','好评负向','中评','差评']);
const kinds=new Set(['none','substantive','strong-negative']);

// Report grouping is a projection of frozen classification, never a second
// sentiment judgement. Human review can intentionally separate rating/type from
// voice, including a neutral/negative-rated review with no negative feedback.
export function frozenEcReportVoice(snapshot,recordOrId){
 const record=typeof recordOrId==='object'?recordOrId:array(snapshot.records).find(r=>r.id===recordOrId);
 const audit=array(snapshot.sceneAudit).find(row=>row.id===record?.id),human=audit?.review?.classification,ai=audit?.capabilities?.outputs?.ecommerceClassification;
 const currentHuman=Boolean(human?.at&&human.runId&&human.runId===audit?.execution?.runId);
 const classification=currentHuman?human:ai?.status==='completed'?ai.value:!ai&&kinds.has(record?.vocKind)?record:null;
 const source=currentHuman?'human':ai?.status==='completed'?'ai':classification?'snapshot':'unknown';
 if(!classification)return{group:'unknown',source,vocKind:null};
 const {vocKind,evaluationType}=classification,invalid=evaluationType==='无效评价'||source!=='human'&&classification.polarity==='invalid';
 const valid=validTypes.has(evaluationType)||source!=='human'&&['positive','negative'].includes(classification.polarity);
 const group=invalid?'invalid':valid&&vocKind==='none'?'positive':valid&&['substantive','strong-negative'].includes(vocKind)?'negative':'unknown';
 return{group,source,vocKind:kinds.has(vocKind)?vocKind:null,evaluationType:evaluationType||record?.evaluationType||'',reason:text(classification.reason||ai?.reason)};
}

export function ecReportVocSummary(snapshot,enrichment={}){
 const result={positive:[],negative:[],invalid:[],unknown:[]},analyses=new Map(),seen=new Set();
 for(const item of array(enrichment.vocItems)){if(analyses.has(item.id))analyses.set(item.id,null);else analyses.set(item.id,item);}
 for(const record of array(snapshot.records)){
  if(seen.has(record.id))continue;seen.add(record.id);
  const classification=frozenEcReportVoice(snapshot,record),original=text(record.raw22?.[8]??record.comment),candidate=analyses.get(record.id);
  const quote=text(candidate?.evidenceQuote),grounded=quote.trim()&&original.normalize('NFC').includes(quote.normalize('NFC'));
  const analysis=classification.group==='negative'&&classification.vocKind==='substantive'&&candidate?.valid===true&&grounded&&text(candidate.scene).trim()&&text(candidate.painPoint).trim()?candidate:null;
  result[classification.group].push({id:record.id,record,classification,original,analysis});
 }
 result.counts=Object.fromEntries(Object.entries(result).map(([key,items])=>[key,items.length]));
 result.counts.valid=result.counts.positive+result.counts.negative;result.counts.total=seen.size;
 return result;
}

export function ecReportVocAnalysisRecords(snapshot){
 return array(snapshot.records).filter(record=>{const voice=frozenEcReportVoice(snapshot,record);return voice.group==='negative'&&voice.vocKind==='substantive'&&text(record.raw22?.[8]??record.comment).trim();});
}

// T translates generated prose, translation looks up the full original comment.
// Original text is never passed through a prose translator or invented from a
// model's membership list. Missing analysis/translation stays explicitly absent.
export function renderEcReportVoc({snapshot,enrichment={},T=value=>value,L=(zh,en)=>zh,source=value=>value,translation=()=>({status:'missing',text:''}),table=reportTable}){
 const summary=ecReportVocSummary(snapshot,enrichment),{counts}=summary,language=L('zh','en');
 const note=(value,cls='')=>`<p class="note ${cls}">${escape(value)}</p>`;
 const sourceId=item=>source(item.record.externalId||array(snapshot.sceneAudit).find(a=>a.id===item.id)?.externalId||item.id);
 const translated=item=>{const value=translation(item.original,item.record);return ['same','translated'].includes(value?.status)&&text(value.text).trim()?value.text:L('译文尚未取得；请核对原文。','Translation unavailable; review the original.');};
 const positiveTitle=L('用户正向声音','Positive customer feedback'),negativeTitle=L('用户负向声音','Negative customer feedback');
 let html=note(L('按有效反馈的正负向声音统计。','Counts cover positive and negative valid feedback.'));
 html+=table([L('声音分组','Feedback group'),L('条数','Records'),L('占有效声音比例','Share of valid feedback')],[[positiveTitle,counts.positive,counts.valid?`${(counts.positive/counts.valid*100).toFixed(1)}%`:'—'],[negativeTitle,counts.negative,counts.valid?`${(counts.negative/counts.valid*100).toFixed(1)}%`:'—']]);
 html+=note(L(`无效评价 ${counts.invalid} 条、待分类 ${counts.unknown} 条，不计入正负声音。`,`Invalid feedback: ${counts.invalid}; classification pending: ${counts.unknown}. Both are excluded from positive/negative counts.`),'voc-exclusions');
 html+=`<div class="voc-positive"><h3>${escape(positiveTitle)} · ${counts.positive}</h3>`;
 html+=summary.positive.length?table([L('原会话ID','Source conversation ID'),L('用户评价原文','Customer review — Original'),L('译文','Translation')],summary.positive.map(item=>[sourceId(item),item.original,translated(item)])):note(L('本批没有已归类的正面声音。','No classified positive feedback in this batch.'),'voc-empty');
 html+='</div><div class="voc-negative"><h3>'+escape(negativeTitle)+' · '+counts.negative+'</h3>';
 html+=summary.negative.length?table([L('原会话ID','Source conversation ID'),L('声音分类','Voice category'),L('痛点 / 态度','Pain point / attitude'),L('用户评价原文','Customer review — Original'),L('译文','Translation')],summary.negative.map(item=>{
  const strong=item.classification.vocKind==='strong-negative',scene=strong?L('强烈负面情绪','Strong negative sentiment'):item.analysis?reportVocSceneLabel(item.analysis.scene,language,T):L('实质问题（分析待补充）','Substantive issue (analysis pending)');
  const insight=strong?L('明确负面态度，不归具体问题类型。','Clear negative attitude; no specific issue category is assigned.'):item.analysis?T(item.analysis.painPoint):L('痛点分析尚未取得，保留原声供复核。','Pain-point analysis is unavailable; the original is retained for review.');
  return[sourceId(item),scene,insight,item.original,translated(item)];
 })):note(L('本批没有已归类的负面声音。','No classified negative feedback in this batch.'),'voc-empty');
 html+='</div>';
 return html;
}
