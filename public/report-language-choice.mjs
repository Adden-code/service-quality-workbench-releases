import {nativeReportLanguage} from './native-report-locale.mjs';

// A report is a view over a frozen inspection. Its prose and original-text
// translation columns have separate destinations. Never pass either into inspection.
export function mismatchedReasons(snapshot,language){
 const reasons=new Set();
 const inspect=item=>{
  const text=item?.reason;
  if(typeof text!=='string'||!text.trim())return;
  const validation=item.languageValidation,lang=validation?.language;
  const mismatch=validation?.status==='mismatch'||validation?.status==='verified'&&['zh','en'].includes(lang)&&lang!==language;
  const han=/\p{Script=Han}/u.test(text);
  if(mismatch||(!validation&&(language==='en'?han:!han&&/[A-Za-z]{2,}\s+[A-Za-z]{2,}/.test(text))))reasons.add(text);
 };
 for(const row of snapshot?.records||[])for(const key of ['ai','final','confirmed']){
  if(Array.isArray(row[key]))row[key].forEach(inspect);
 }
 for(const row of snapshot?.sceneAudit||[]){
  inspect({reason:row.classificationReason});
  if(Array.isArray(row.ai))row.ai.forEach(inspect);
  Object.values(row.capabilities?.outputs||{}).forEach(inspect);
 }
 return reasons;
}
export function needsReportTranslation(model,language){
 const snapshot=model.result?.snapshot;
 const native=nativeReportLanguage(snapshot)||model.job?.nativeLanguage;
 return (native?native!==language:language==='en')||mismatchedReasons(snapshot,language).size>0;
}
