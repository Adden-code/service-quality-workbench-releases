const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const excellentCaseCsvTemplate='\uFEFFtitle,category,comment,reply,language\r\n';
// A local hint only. An imported example may intentionally quote another language.
function likelyLanguage(text){
 const clean=String(text||'').replace(/https?:\/\/\S+|@[\w.-]+/g,'');
 if(/\p{Script=Han}/u.test(clean))return 'zh';
 if(/[a-z]{2,}/i.test(clean))return 'en';
 return null;
}
export function caseLanguageWarnings(cases,choice,reportLanguage,language){
 const en=language==='en',messages=[],label=reportLanguage==='en'?(en?'English':'英文'):(en?'Chinese':'中文');
 const chosen=item=>choice==='file'?item.language:choice;
 const mismatch=cases.filter(item=>[item.comment,item.reply].some(value=>{
  const detected=likelyLanguage(value);return detected&&detected!==chosen(item);
 })).length;
 if(mismatch)messages.push(en?`The text in ${mismatch} case(s) appears to be in a different language from your selection. Check the comment and reply.`:`有 ${mismatch} 条案例的评价或回复与所选语种不一致，请核对。`);
 const otherLanguage=cases.some(item=>chosen(item)!==reportLanguage||
   item.language&&item.language!==reportLanguage||
   [item.comment,item.reply].some(value=>{const detected=likelyLanguage(value);return detected&&detected!==reportLanguage;}));
 if(otherLanguage)messages.push(en?`The current report language is ${label}. Cases in other languages will not be used in this report.`:`当前报告语种为${label}，如按其他语种保存，该语种案例不会在本报告引用。`);
 return messages;
}
export async function openExcellentCaseLibrary({token,language='zh',reportLanguage=language,onSaved=()=>{},fetchImpl=globalThis.fetch,document=globalThis.document}={}){
 const existing=document.querySelector('[data-excellent-library-dialog]');if(existing){existing.focus();return existing;}
 const english=language==='en',L=(zh,en)=>english?en:zh,dialog=document.createElement('dialog');dialog.dataset.excellentLibraryDialog='';dialog.setAttribute('aria-label',L('优秀回复库','Excellent reply library'));dialog.style.cssText='width:min(900px,92vw);max-height:88vh;border:1px solid #d6dce5;border-radius:12px;padding:24px;color:#172237;background:#fff;overflow:auto;font-family:Arial,Microsoft YaHei,sans-serif;font-size:14px;line-height:1.6';
 dialog.innerHTML=`<form method="dialog" style="display:flex;justify-content:space-between;align-items:center;gap:16px"><h2 style="margin:0">${L('优秀回复库','Excellent reply library')}</h2><button aria-label="${L('关闭','Close')}">${L('关闭','Close')}</button></form><p><strong>${L('英文报告引用英文案例，中文报告引用中文案例。','English reports use English cases. Chinese reports use Chinese cases.')}</strong></p><p>${L('由员工上传和维护的本机优秀回复案例。新报告的 Top3 改进方向会随机引用同语种案例；已有报告保留原引用。','Staff-uploaded excellent replies stored on this computer. Top 3 improvement directions in new reports randomly reference cases in the same language; existing reports retain their references.')}</p><p>${L('CSV/JSON，每次最多1 MB、500条；字段为 title（标题）、category（类别）、comment（用户评价）、reply（优秀回复）、language（zh/en）。选定单一语种时，以本页选择为准，多语种文件请选「按文件逐条读取」。','CSV/JSON, up to 1 MB and 500 cases per upload. Fields: title, category, comment, reply, language (zh/en). Your selection applies to the entire file. Choose Mixed to keep each row’s language.')}</p><p>${L('案例不足3条时可能复用；无匹配案例时提示补充，不自动编造或翻译。只追加上传，相同文件不会重复保存。案例库随工作区备份和恢复。','Fewer than three cases may be reused. Missing cases are marked; nothing is invented or automatically translated. Uploads are appended and identical files are not duplicated. Workspace backup and restore includes this library.')}</p><div style="display:flex;gap:12px;align-items:end;flex-wrap:wrap"><label>${L('案例语种','Case language')}<select data-library-language style="display:block;margin-top:5px"><option value="zh">${L('中文','Chinese')}</option><option value="en">${L('英文','English')}</option><option value="file">${L('多语种，按文件逐条读取','Mixed — use the language in each row')}</option></select></label><label>${L('上传人','Uploader')}<input data-library-uploader maxlength="100" autocomplete="name" style="display:block;margin-top:5px" /></label><div><span>${L('案例文件','Case file')}</span><div><input data-library-file type="file" accept=".csv,.json,text/csv,application/json" hidden /><button type="button" class="btn" data-library-choose>${L('选择文件','Choose file')}</button> <span data-library-filename>${L('尚未选择','No file selected')}</span></div></div><button type="button" class="btn" data-library-upload>${L('上传并保存','Upload and save')}</button><button type="button" class="btn" data-library-template>${L('下载空白CSV模板','Download blank CSV template')}</button></div><p data-library-status role="status" aria-live="polite"></p><section data-library-list></section><div style="display:flex;gap:12px;margin-top:16px"><button type="button" class="btn" data-library-prev>${L('上一页','Previous')}</button><button type="button" class="btn" data-library-next>${L('下一页','Next')}</button></div>`;
 document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove());dialog.showModal();
 const $=selector=>dialog.querySelector(selector),status=$('[data-library-status]'),list=$('[data-library-list]');let offset=0,total=0,busy=false;
 const selector=$('[data-library-language]');selector.value=reportLanguage;
 const credentials=()=>({'X-Workspace-Token':typeof token==='function'?token():token});
 async function request(options){const response=await fetchImpl('/api/excellent-case-library'+(options?'':'?offset='+offset),{...options,credentials:'same-origin',headers:{...credentials(),...options?.headers}});const value=await response.json();if(!response.ok)throw new Error(value.error||L('本机请求失败','Local request failed'));return value;}
 function actions(){selector.disabled=busy;for(const button of dialog.querySelectorAll('[data-library-upload],[data-library-prev],[data-library-next]'))button.disabled=busy; $('[data-library-prev]').disabled=busy||offset===0;$('[data-library-next]').disabled=busy||offset+50>=total;}
 function errorText(error){const message=String(error?.message||error);return english&&message.includes(' / ')?message.split(' / ').at(-1):message;}
 async function load(){const result=await request();total=result.total;list.innerHTML=`<h3>${L('已上传案例','Uploaded cases')} (${total})</h3>${result.cases.length?['en','zh'].map(lang=>{
  const group=result.cases.filter(item=>item.language===lang),n=result.counts?.[lang]??group.length;
  return `<h4 data-library-group="${lang}">${lang.toUpperCase()} · ${n} ${L('条','cases')}</h4>`+group.map(item=>`<details style="border-top:1px solid #e6eaf0;padding:12px 0"><summary><strong>${esc(item.title)}</strong> · ${esc(item.category)} · ${esc(item.language.toUpperCase())}</summary><p><strong>${L('用户评价','Customer comment')}:</strong> ${esc(item.comment)}</p><p><strong>${L('优秀回复','Excellent reply')}:</strong> ${esc(item.reply)}</p><p>${L('上传人','Uploader')}: ${esc(item.uploader)} · ${esc(item.uploadedAt)}</p><small style="overflow-wrap:anywhere">${L('原文件','Source file')}: ${esc(item.fileName)} · SHA-256: ${esc(item.sourceSha256)} · ${L('案例编号','Case ID')}: ${esc(item.id)}</small></details>`).join('');}).join(''):`<p>${L('尚未上传案例。请下载模板填写真实业务案例，再选择文件上传。','No cases uploaded. Download the template, fill it with real cases, then select the file to upload.')}</p>`}`;actions();}
 $('[data-library-choose]').onclick=()=>$('[data-library-file]').click();
 $('[data-library-file]').onchange=()=>{$('[data-library-filename]').textContent=$('[data-library-file]').files?.[0]?.name||L('尚未选择','No file selected');};
 $('[data-library-template]').onclick=()=>{const url=URL.createObjectURL(new Blob([excellentCaseCsvTemplate],{type:'text/csv;charset=utf-8'})),link=document.createElement('a');link.href=url;link.download='excellent-reply-library-template.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 $('[data-library-upload]').onclick=async()=>{
  const file=$('[data-library-file]').files?.[0],uploader=$('[data-library-uploader]').value.trim();if(!uploader||!file){status.textContent=L('请填写上传人并选择案例文件。','Enter the uploader and select a case file.');return;}if(file.size>1024*1024){status.textContent=L('文件不能超过1 MB。','The file must be no larger than 1 MB.');return;}
  busy=true;actions();status.textContent=L('正在保存到本机…','Saving locally…');
  try{const content=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await file.arrayBuffer()),choice=selector.value;
   const send=extra=>request({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({fileName:file.name,content,uploader,...choice==='file'?{}:{language:choice},...extra})});
   const preview=await send({preview:true}),warnings=caseLanguageWarnings(preview.cases,choice,reportLanguage,language);
   if(!dialog.isConnected)return;
   if(warnings.length&&!globalThis.confirm([...warnings,L('仍按所选语种保存吗？','Save with the selected language?')].join('\n'))){
    status.textContent=L('尚未保存。请核对案例语种。','Not saved. Check the case language.');return;
   }
   const result=await send({languageConfirmed:warnings.length>0});status.textContent=result.reused?L('该文件已存在，未重复保存。','This file is already in the library; no duplicate was saved.'):L(`已保存 ${result.added} 条案例；重新生成报告后使用。`,`Saved ${result.added} cases; generate a new report to use them.`);offset=0;await load();await onSaved(result);}
  catch(error){status.textContent=errorText(error);}finally{busy=false;actions();}
 };
 for(const [selector,delta] of [['[data-library-prev]',-50],['[data-library-next]',50]])$(selector).onclick=async()=>{if(busy)return;offset=Math.max(0,offset+delta);busy=true;actions();try{await load();}catch(error){status.textContent=errorText(error);}finally{busy=false;actions();}};
 try{await load();}catch(error){status.textContent=errorText(error);}return dialog;
}
