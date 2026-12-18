// Apply only to generated descriptions. Customer text, quotes, links and audit data are source material.
const checks={
 TIME:['回复时效','reply timing'],TEXT:['文本质量','writing quality'],TARGET:['回复针对性','reply relevance'],
 STEPS:['回复结构','reply structure'],PRIVACY:['回复内容合规','privacy and content compliance']
};
const terms={
 substantive:['实质问题','specific issue'], 'strong-negative':['强烈负面情绪','strong negative sentiment'],
 positive:['正向评价','positive feedback'],negative:['负向评价','negative feedback'],invalid:['无效评价','invalid review'],
 ai_initial_effective:['AI 初判生效','effective AI result'],pending_human:['待人工确认','awaiting review'],
 human_confirmed:['人工确认','confirmed by a reviewer'],human_changed:['人工改判','changed by a reviewer'],
 ai_final:['AI 终判','final AI result'],unverified_quote:['引文未核验','unverified quote'],
 commentContent:['用户评价','customer review'],replyContent:['坐席回复','agent reply'],vocKind:['用户声音','customer feedback'],
 evaluationType:['评价类型','review type'],painPoint:['具体问题','specific issue'],evidenceQuotes:['原文引文','source quotes'],
 ruleId:['检核项','check'],fieldEvidence:['判定依据','evidence'],replyFirstTime:['首次回复时间','first reply time'],commentTime:['评价时间','review time']
};
const visibleValues=value=>Array.isArray(value)?value.flatMap(visibleValues):value&&typeof value==='object'
 ?Object.entries(value).filter(([key])=>!/(?:Id|Ids|version|contract|fingerprint|calibration|normalizationMethod|clusterKey|evidenceQuotes)$/i.test(key)).flatMap(([,v])=>visibleValues(v))
 :typeof value==='string'?[value]:[];
function clean(text,en){
 const i=Number(en);
 if(!en)text=text.replace(/(?:即构成|判定为|判为)\s*fail\b/gi,'判定不通过')
  .replace(/\b(?:pass|fail|na|n\/a|undetermined|not_run)\b/gi,key=>({pass:'通过',fail:'不通过',na:'不适用','n/a':'不适用',undetermined:'无法判定',not_run:'未执行'})[key.toLowerCase()]);
 text=text.replace(/原始标签与合并依据|同一检核规则内的明确同义词表|Original labels and merge audit/gi,'');
 return text.replace(/["'](?:[a-zA-Z][\w.-]*)["']\s*:\s*/g,'')
  .replace(/\b(?:curated_same_rule_synonym|unicode_whitespace_punctuation)\b/g,'')
  .replace(/\bEC-(TIME|TEXT|TARGET|STEPS|PRIVACY)(?:-[a-z0-9]+)*\b/gi,(_,id)=>checks[id.toUpperCase()][i])
  .replace(/\b(?:NP-R\d+(?:-[\w-]+)?|[a-z][a-z0-9-]+-v\d+(?:\.\d+)*)\b/gi,en?'the review criteria':'业务要求')
  .replace(/\b(?:strong-negative|[a-z0-9]+(?:_[a-z0-9]+)+|[a-z][A-Za-z0-9]*)\b/g,key=>Object.hasOwn(terms,key)&&(!/^[a-z]+$/.test(key)||key===text)?terms[key][i]:key)
  .replace(/\b(?:calibrationVersion|ruleVersion|contractVersion|schemaVersion|referenceIds|turnRefs|conflictsWith)\b/g,en?'review criteria':'业务要求');
}
export function businessProse(value,english=false){
 if(typeof value!=='string'||!value)return value;
 const en=Boolean(english);
 let text=value;
 if(/^\s*[[{]/.test(value)){
  try{text=visibleValues(JSON.parse(value)).join(en?' · ':'，')||(en?'See the original review.':'请查看原始评价。');}catch{}
 }
 // Some models append a compact JSON object to otherwise usable prose.
 text=text.replace(/\{\s*"[\w.-]+"\s*:[^{}]*\}/g,fragment=>{
  try{return visibleValues(JSON.parse(fragment)).join(en?' · ':'，');}catch{return fragment;}
 });
 if(!text.includes('@')&&!text.includes('://'))return clean(text,en);
 return text.split(/(https?:\/\/[^\s<>"']+|[\w.+-]{0,64}@[\w.-]+)/ig)
  .map((part,index)=>index%2?part:clean(part,en)).join('');
}
export function withTranslationGuide(html,english=false){
 if(!/class="missing"|待补译|译文尚未|译文缺失|翻译失败|Translation needed|Translation unavailable|Untranslated:|translation failed|translation pending/i.test(html)||html.includes('data-translation-guide'))return html;
 const message=english?'Some translations are missing. In the workbench, open Exports and click “Retry missing items”. When it finishes, generate and download the report again.':'有内容待补译。请到工作台「结果导出」点击「重试缺失项」，完成后重新生成并下载报告。';
 return html.replace(/<\/main>|<\/body>/,'<aside class="notice" data-translation-guide>'+message+'</aside>$&');
}
