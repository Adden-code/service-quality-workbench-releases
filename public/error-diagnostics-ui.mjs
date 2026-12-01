import {getErrorDiagnostics,onErrorDiagnostic} from './error-diagnostics.mjs';
import {getLocale,onLocaleChange} from './i18n.mjs';

/** One accessible, collapsed entry for original diagnostics from every translated error surface. */
export function mountErrorDiagnostics(doc=globalThis.document){
 if(!doc?.body)return()=>{};
 const existing=doc.getElementById('original-error-diagnostics');if(existing)return()=>{};
 const host=doc.createElement('aside');host.id='original-error-diagnostics';host.setAttribute('aria-label','Original diagnostics');
 host.style.cssText='position:fixed;left:16px;bottom:16px;z-index:2000;max-width:min(600px,calc(100vw - 32px));max-height:60vh;overflow:auto;background:var(--surface,#fff);color:var(--text,#172033);border:1px solid var(--border,#ccd3df);border-radius:8px;padding:10px 14px;box-shadow:0 4px 20px #0002;font-size:13px';
 const details=doc.createElement('details'),summary=doc.createElement('summary'),list=doc.createElement('div');summary.style.cursor='pointer';details.append(summary,list);host.append(details);doc.body.append(host);
 const render=()=>{
  const entries=getErrorDiagnostics();host.hidden=getLocale()!=='en'||!entries.length;summary.textContent=`Original diagnostics (${entries.length})`;
  list.replaceChildren();
  for(const entry of entries.toReversed()){
   const item=doc.createElement('section'),heading=doc.createElement('h3'),meta=doc.createElement('p'),original=doc.createElement('pre');
   heading.textContent=entry.id;heading.style.fontSize='13px';meta.textContent=`Operation: ${entry.operation}${entry.code?' · Code: '+entry.code:''}`;
   original.setAttribute('data-business-original','');original.setAttribute('aria-label','Original diagnostic');original.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;font:inherit';
   original.textContent=`${entry.original}${entry.diagnosticPath?'\nDiagnostic path: '+entry.diagnosticPath:''}`;
   item.append(heading,meta,original);list.append(item);
  }
 };
 const stopErrors=onErrorDiagnostic(render),stopLocale=onLocaleChange(render);render();
 return()=>{stopErrors();stopLocale();host.remove();};
}
