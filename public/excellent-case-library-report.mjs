const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function excellentCaseForDirection(snapshot,index,{language='zh'}={}){
 const frozen=snapshot?.excellentCaseLibrary,library=frozen?.byLanguage?.[language]||frozen;if(!library||library.schemaVersion!==1||library.language!==language||!Number.isInteger(index)||index<0)return null;
 const cases=(library.cases||[]).filter(item=>item.language===language&&(language!=='en'||!['title','category','comment','reply'].some(key=>/\p{Script=Han}/u.test(String(item[key]||'')))));
 return cases.length?cases[index%cases.length]:null;
}
export function excellentCaseReferenceHtml(snapshot,index,{english=false}={}){
 const frozen=snapshot?.excellentCaseLibrary,library=frozen?.byLanguage?.[english?'en':'zh']||frozen;if(!library)return ''; // Saved legacy reports retain their original rendering.
 const L=(zh,en)=>english?en:zh,example=excellentCaseForDirection(snapshot,index,{language:english?'en':'zh'});
 if(!example)return `<div class="excellent-library-reference missing" data-excellent-library-status="${esc(library.status||'language-missing')}"><strong>${L('优秀回复参考','Excellent reply reference')}</strong><p>${L('暂无当前报告语种的已上传案例。请在“优秀回复库”上传后重新生成报告；本报告未补造示例。','No uploaded case is available in this report language. Upload a case in the Excellent reply library and generate a new report; no example was invented.')}</p></div>`;
 const uploader=english&&/\p{Script=Han}/u.test(example.uploader||'')?L('上传人已登记','Uploader recorded'):example.uploader;
 return `<aside class="excellent-library-reference" data-excellent-case-id="${esc(example.id)}"><h4>${L('优秀回复参考','Excellent reply reference')} · ${esc(example.title)}</h4><p class="note">${L('来自员工上传的案例库，随机引用供学习参考，适用性需结合当前问题判断。','Random reference from the staff-uploaded library; assess its relevance to the current issue.')}${library.eligibleCount<3?L(' 同语种案例不足3条，不同方向可能复用同一案例。',' Fewer than three cases are available in this language; directions may reuse a case.'):''}</p><p><strong>${L('类别','Category')}:</strong> ${esc(example.category)}</p><div class="original"><strong>${L('用户评价','Customer comment')}:</strong> ${esc(example.comment)}</div><div class="original"><strong>${L('优秀回复','Excellent reply')}:</strong> ${esc(example.reply)}</div><p class="case-meta">${L('上传人','Uploader')}: ${esc(uploader)} · ${L('上传时间','Uploaded')}: ${esc(example.uploadedAt)} · ${L('来源编号','Source ID')}: ${esc(example.id)}</p></aside>`;
}
