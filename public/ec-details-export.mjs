import {workbook} from './io.mjs';
import {createReportLocale} from './report-locale.mjs';
import {deliveryResults} from './business-delivery.mjs';
import {missingTranslation,originalTranslationCell} from './delivery-translation-status.mjs';
import {EC_ID_COLUMNS,ecIdentityValues} from './ec-delivery-identity.mjs';
import {SYSTEM_EC_HEADERS,SYSTEM_EC_HEADERS_EN,systemValue} from './ecommerce-system-source.mjs';
import {ecResultSourceLabel} from './triage-export.mjs';
import {sceneOverall} from './scene-aggregate.mjs';
import {EC_FIELDS,frozenClassificationPairs,displayValue,verdict} from './ec-comparison.mjs';

const identity=EC_ID_COLUMNS.map(c=>[c.zh,c.en]);
const fields=[...identity,['评价原文翻译','Translation of review original text'],['回复原文翻译','Translation of reply original text'],
 ...EC_FIELDS.flatMap(([,zh,en])=>[[zh+' · AI初判',en+' · AI initial'],[zh+' · 现行结论',en+' · Current']]),
 ['整体通过','Overall passed'],['不合格原因总结','Summary of Reasons for Non-compliance'],['AI原始理由摘要','Original AI reason summary'],
 ['结果来源','Result source'],['证据核验状态','Evidence verification status']];
function rawColumns(snapshot){
 const src=snapshot.records[0].systemSource;
 if(!src){
  const headers=[...snapshot.headers22,...(snapshot.extensions?.headers||[])];
  return {headers:headers.map(h=>[h,h]),values:r=>[...r.raw22,...(r.extensionValues||[])]};
 }
 const mapped=new Set(src.mappings.map(m=>m.sourceColumn-1));
 const extra=src.headers.map((_,i)=>i).filter(i=>!mapped.has(i));
 return {headers:[...SYSTEM_EC_HEADERS.map((h,i)=>[h,SYSTEM_EC_HEADERS_EN[i]]),...extra.map(i=>[src.headers[i],src.headers[i]])],
  values:r=>[...SYSTEM_EC_HEADERS.map((_,i)=>systemValue(r.systemSource,i)),...extra.map(i=>r.systemSource.values[i])]};
}
function uniqueHeaders(raw){
 // Keep both aliases unique even when an extension shadows a result column.
 const names=new Set(fields.flat().map(h=>h.toLowerCase()));
 return raw.map(([zh,en],index)=>{
  const base=[zh||'原始列 '+(index+1),en||'Source column '+(index+1)];
  let pair=base,n=1;
  while(pair.some(h=>names.has(h.toLowerCase()))){n++;pair=base.map(h=>h+' ('+n+')');}
  pair.forEach(h=>names.add(h.toLowerCase()));
  return pair;
 });
}
function evidenceLabel(entries,english){
 const statuses=entries.map(r=>r.finalStatus);
 if(!statuses.length||statuses.includes('未核验'))return english?'Unverified':'未核验';
 if(statuses.includes('人工提供'))return english?'Human provided':'人工提供';
 return english?'Verified':'已核验';
}
function translation(record,key,enrichment,locale){
 const raw=record.raw22[key==='comment'?8:9],entry=enrichment.translations?.[record.id]?.[key];
 if(!raw?.trim())return '';
 if(locale.language==='en'&&!locale.native)return originalTranslationCell(locale,raw);
 if(entry?.status==='same')return locale.language==='en'?'(Same as original)':'（同原文）';
 return entry?.status==='translated'&&entry.text?.trim()?entry.text:missingTranslation(raw,locale.language);
}
function detailRow(snapshot,r,audit,evidence,locale,enrichment){
 const lang=locale.language,en=lang==='en',label=v=>displayValue(v,lang);
 const notes=[],original=[],results=deliveryResults(r,'combined');
 const explain=(i,text)=>{
  if(!text)return '';
  const value=en&&!locale.native?locale.translation(text)?.text||text:text;
  return EC_FIELDS[i][en?2:1]+(en?': ':'：')+value;
 };
 const pairs=results.map((result,i)=>{
  const initial=audit?.ai?.find(a=>a.ruleId===result.id);
  const ai=initial?.verdict||(r.ai[i].source==='none'?'未执行':r.ai[i].verdict);
  const human=['confirmed','human_confirmed','human_changed'].includes(result.source)?audit?.review?.drafts?.[result.id]:null;
  const current=result.source==='pending_human'?'待确认':result.source==='none'?'未执行':
    human?.verdict||(['ai','ai_initial_effective','ai_final','human_changed'].includes(result.source)?initial?.verdict:null)||result.verdict;
  if(verdict(current)==='Fail')notes.push(explain(i,human?.reason||result.reason||initial?.reason));
  if((verdict(ai)!==verdict(current)||human?.source==='人工修改'&&human.reason!==initial?.reason)&&!['none','pending_human','historical'].includes(result.source))original.push(explain(i,initial?.reason||r.ai[i].reason));
  return [ai,current];
 });
 const classes=frozenClassificationPairs(r,audit);
 if(classes.some(c=>c.changed))original.push(explain(5,classes[0].output?.reason));
 const overall=r.routing?.needsReview&&snapshot.reviewPolicy?.version===3?'待确认':
  sceneOverall(snapshot.executionSnapshot,pairs.map(([,v])=>({Pass:'符合',Fail:'不符合',NA:'不适用','待确认':'无法判定'}[verdict(v)]||v)));
 return [...ecIdentityValues(snapshot,r),...['comment','reply'].map(k=>translation(r,k,enrichment,locale)),
  ...pairs.flat().map(label),...classes.flatMap(c=>[label(c.initial),label(c.current)]),
  label(overall),notes.filter(Boolean).join('\n'),original.filter(Boolean).join('\n'),ecResultSourceLabel(r,lang),evidenceLabel(evidence,en)];
}
// Split overlong values in the same row. A forwarded workbook never needs a third sheet.
function splitLongCells(headers,rows){
 const count=headers.length;
 for(let i=0;i<count;i++){
  const column=headers[i],start=headers.length;
  for(const row of rows){
   let rest=String(row[i]??''),part=0;
   while(rest.length>32767){
    const cut=/[\uD800-\uDBFF]/.test(rest[32766])?32766:32767;
    row[part?start+part-1:i]=rest.slice(0,cut);rest=rest.slice(cut);
    if(!headers[start+part])headers.push([column[0]+' · 续 '+(part+2),column[1]+' · Part '+(part+2)]);
    row[start+part]=rest;part++;
   }
  }
 }
}
export async function buildEcDetailsXlsx(snapshot,enrichment={},options={}){
 const source=rawColumns(snapshot),locale=createReportLocale(snapshot,enrichment,options),en=locale.language==='en';
 const aliases=[...uniqueHeaders(source.headers),...fields],audits=new Map((snapshot.sceneAudit||[]).map(a=>[a.id,a]));
 const evidence=new Map();
 for(const item of snapshot.evidenceAudit||[]){
  if(!evidence.has(item.sessionId))evidence.set(item.sessionId,[]);
  evidence.get(item.sessionId).push(item);
 }
 const rows=snapshot.records.map(r=>[...source.values(r),...detailRow(snapshot,r,audits.get(r.id),evidence.get(r.id)||[],locale,enrichment)]);
 splitLongCells(aliases,rows);
 const notes=aliases.map(([zh,eng],i)=>{
  const offset=i-source.headers.length;
  const note=offset<0?(en?'Source column':'原始数据列'):offset<3?EC_ID_COLUMNS[offset][en?'noteEn':'noteZh']:
   offset<5?(en?'Original text translated for this delivery':'本次交付的原文译文'):
   offset<21?(offset%2?(en?'Initial AI output or rating-derived value':'AI初判或评分派生值'):(en?'Current value including any effective human changes':'按当前生效结果显示，包含人工改判')):
   offset===23?(en?'Original reasons for changed judgments only':'仅列出改判项原始理由'):
   offset>=fields.length?(en?'Continuation of a long cell':'超长单元格续文'):(en?'Current result':'现行结果');
  return [i+1,zh,eng,note];
 });
 return workbook([{name:en?'Inspection details':'检核明细',headers:aliases.map(a=>a[en?1:0]),rows,
  widths:aliases.map(([zh])=>/评论内容|回复内容|追评内容|翻译|理由|原因/.test(zh)?52:/ID/.test(zh)?34:/ · /.test(zh)?24:21)},
  {name:en?'Field Guide':'字段说明',headers:en?['Column','Chinese alias','English alias','Description']:['列号','中文别名','英文别名','说明'],widths:[12,35,44,54],rows:notes}]);
}
