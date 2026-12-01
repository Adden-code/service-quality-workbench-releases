// Local, in-memory error display records. Never persisted or sent to a service.
const records=new Map(),listeners=new Set();
const han=/[\u3400-\u9fff]/u;
const compiled=new WeakMap();
const escapeRegExp=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const replaceParams=(text,params)=>text.replace(/\{(\d+)\}/g,(all,key)=>params[key]??all);
function templates(dictionary){
 if(compiled.has(dictionary))return compiled.get(dictionary);
 const patterns=Object.entries(dictionary).filter(([key])=>/\{\d+\}/.test(key)).sort(([a],[b])=>b.replace(/\{\d+\}/g,'').length-a.replace(/\{\d+\}/g,'').length).map(([key,value])=>{
  const ids=[];let at=0,pattern='';
  for(const match of key.matchAll(/\{(\d+)\}/g)){pattern+=escapeRegExp(key.slice(at,match.index))+'([\\s\\S]*?)';ids.push(match[1]);at=match.index+match[0].length;}
  return{regex:new RegExp('^'+pattern+escapeRegExp(key.slice(at))+'$','u'),ids,value};
 });
 const prefixes=Object.entries(dictionary).filter(([key])=>!key.includes('{')&&/[：:]$/.test(key)).sort(([a],[b])=>b.length-a.length);
 const result={patterns,prefixes};compiled.set(dictionary,result);return result;
}
/** Only known UI error templates and fields are translated; unknown parameters remain diagnostic data. */
export function translateKnownError(source,dictionary,depth=0){
 source=String(source??'');if(Object.hasOwn(dictionary,source))return dictionary[source];
 if(!han.test(source)||depth>8)return source;
 const {patterns,prefixes}=templates(dictionary);
 for(const {regex,ids,value} of patterns){const match=source.match(regex);if(match)return replaceParams(value,Object.fromEntries(ids.map((id,index)=>[id,translateKnownError(match[index+1],dictionary,depth+1)])));}
 for(const [key,value] of prefixes)if(source.startsWith(key))return value+' '+translateKnownError(source.slice(key.length).trim(),dictionary,depth+1);
 const parts=source.split(/(?<=；|。|\n)|、/u);
 if(parts.length>1)return parts.map(part=>{const trimmed=part.trim(),suffix=trimmed.endsWith('；')?'；':'';return translateKnownError(suffix?trimmed.slice(0,-1):trimmed,dictionary,depth+1);}).filter(Boolean).join(' ');
 return source;
}
const fingerprint=value=>{let hash=2166136261;for(const char of value){hash^=char.codePointAt(0);hash=Math.imul(hash,16777619);}return(hash>>>0).toString(16).toUpperCase().padStart(8,'0');};
const stringField=value=>typeof value==='string'&&value.trim()?value.trim():'';
function operationOf(error,source){
 const supplied=stringField(error?.operation);if(supplied&&!han.test(supplied))return supplied;
 if(/分类|归类/.test(source))return 'classification review';
 if(/导入|XLSX|\.xls|工作表|表头/.test(source))return 'file import';
 if(/交付|报告/.test(source))return 'report generation';
 if(/翻译/.test(source))return 'translation';
 if(/模型|AI|能力|引文/.test(source))return 'AI execution';
 if(/工作区|保存|目录|磁盘|文件/.test(source))return 'workspace storage';
 if(/审核|判定|结论/.test(source))return 'human review';
 if(/场景|规则|政策/.test(source))return 'scenario configuration';
 if(/任务|队列/.test(source))return 'task management';
 return 'workbench operation';
}
const codeGuidance={
 INVALID_OUTPUT:'The model output did not pass validation. Retry this row or review its original evidence.',
 MODEL_TIMEOUT:'The model request timed out. Check the connection and retry this row.',
 TIMEOUT:'The request timed out. Check the connection and retry.',
 NETWORK_ERROR:'The service could not be reached. Check the connection and retry.',
 WORKSPACE_CONFLICT:'The workspace changed. Keep your edits, reload and review the latest records.',
 EACCES:'Access to a local file was denied. Check permissions for the diagnostic path.',
 EPERM:'A local file operation was denied. Check file permissions and whether another application has locked it.',
 ENOSPC:'There is not enough disk space. Free space on the workspace drive before retrying.',
 ENOENT:'A required file could not be found. Check the original path in diagnostics.',
};
export const getErrorDiagnostics=()=>[...records.values()].map(record=>({...record}));
export function onErrorDiagnostic(listener){listeners.add(listener);return()=>listeners.delete(listener);}
export function clearErrorDiagnostics(){records.clear();for(const listener of listeners)listener();}
export function recordErrorDiagnostic(error,source){
 const code=stringField(error?.code),operation=operationOf(error,source),diagnosticPath=stringField(error?.diagnosticPath||error?.diagnosticsPath||error?.logPath);
 const id='SQE-'+fingerprint(JSON.stringify([source,code,operation,diagnosticPath]));
 records.set(id,{id,code,operation,diagnosticPath,original:source});
 while(records.size>100)records.delete(records.keys().next().value);
 for(const listener of listeners)listener();return records.get(id);
}
export function errorDisplay(error,dictionary){
 const source=String(error?.message??error??'');if(!source)return{message:'',diagnostic:null};
 const translated=translateKnownError(source,dictionary),code=stringField(error?.code),path=stringField(error?.diagnosticPath||error?.diagnosticsPath||error?.logPath);
 const trustedEnglish=translated!==source||Object.values(dictionary).includes(source)||error?.language==='en'||/^(?:New tasks are blocked:|Trial materials could not|EC task creation |Several reviewed material versions match\.|Native |The |This |Cannot |Failed to |Error: |TypeError: |ReferenceError: |NetworkError: |fetch failed|Request |No |ENOENT|EACCES|EPERM|ENOSPC|ECONNREFUSED|ETIMEDOUT)/.test(source);
 const english=trustedEnglish&&!/[^\p{Script=Latin}\P{L}]/u.test(translated);
 const diagnostic=!english||path?recordErrorDiagnostic(error,source):null;
 if(english)return{message:translated+(code&&!translated.includes(code)?` [${code}]`:'')+(path?` See Original diagnostics (${diagnostic.id}) for the saved path.`:''),diagnostic};
 const hanCount=value=>(value.match(/[\u3400-\u9fff]/gu)||[]).length;
 if(translated!==source&&hanCount(translated)<hanCount(source)){
  const framework=translated.replace(/[^\p{Script=Latin}\P{L}]+/gu,'[original value]');
  return{message:`${framework}${code&&!framework.includes(code)?' ['+code+']':''} See Original diagnostics (${diagnostic.id}) for the original values.`,diagnostic};
 }
 const info=diagnostic,detail=codeGuidance[code]||`A diagnostic was reported during ${info.operation}.`;
 const codeText=code&&/^[A-Za-z0-9_.:-]+$/.test(code)?` [${code}]`:'';
 return{message:`${detail}${codeText} Open Original diagnostics (${info.id}) to inspect the specific cause before retrying.`,diagnostic};
}
