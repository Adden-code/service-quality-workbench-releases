import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomBytes,randomInt} from 'node:crypto';
import {WorkspaceError} from './workspace-validation.mjs';

export const EXCELLENT_CASE_FIELDS=Object.freeze(['title','category','comment','reply','language']);
export const MAX_EXCELLENT_UPLOAD_BYTES=1024*1024;
const MAX_DOCUMENT_BYTES=24*1024*1024,MAX_CASES=5000;
const sha=text=>createHash('sha256').update(text).digest('hex');
const fail=(message,status=400,code='EXCELLENT_CASE_INVALID')=>{throw Object.assign(new WorkspaceError(message,status),{code});};
const invalidStorage=()=>fail('优秀回复库记录损坏；已保留原文件。 / The excellent reply library is damaged; its original file is preserved.',500,'EXCELLENT_CASE_STORAGE');
const canonical=value=>JSON.stringify(value);
const fieldLimits={title:160,category:160,comment:12000,reply:12000,language:2};
function csvRows(text){
 const rows=[];let row=[],value='',quoted=false,closed=false;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(quoted){if(c==='"'){if(text[i+1]==='"'){value+='"';i++;}else{quoted=false;closed=true;}}else value+=c;continue;}
  if(c==='"'&&!value&&!closed){quoted=true;continue;}
  if(c===','||c==='\n'||c==='\r'){row.push(value);value='';closed=false;if(c!==','){if(c==='\r'&&text[i+1]==='\n')i++;if(row.some(v=>v.trim()))rows.push(row);row=[];}continue;}
  if(closed||c==='"')fail('CSV 引号格式无效。 / Invalid CSV quoting.');value+=c;
 }
 if(quoted)fail('CSV 引号未闭合。 / An opening CSV quote is not closed.');
 row.push(value);if(row.some(v=>v.trim()))rows.push(row);return rows;
}
export function parseExcellentCases(content,fileName,{language,languageConfirmed=false}={}){
 if(language!==undefined&&!['zh','en'].includes(language)||typeof languageConfirmed!=='boolean')fail('请选择中文或英文。 / Choose Chinese or English.');
 if(typeof content!=='string'||Buffer.byteLength(content)>MAX_EXCELLENT_UPLOAD_BYTES)fail('文件须为不超过 1 MB 的 UTF-8 CSV/JSON。 / Use a UTF-8 CSV/JSON file up to 1 MB.',413);
 if(typeof fileName!=='string'||!fileName.trim()||fileName.length>200||/[\x00-\x1f\\/]/.test(fileName))fail('文件名无效。 / Invalid file name.');
 const text=content.replace(/^\uFEFF/,''),ext=path.extname(fileName).toLowerCase();let rows;
 if(ext==='.json'){try{rows=JSON.parse(text);}catch{fail('JSON 格式无效。 / Invalid JSON.');}}
 else if(ext==='.csv'){
  const parsed=csvRows(text),headers=parsed.shift()?.map(v=>v.trim());
  if(!headers||headers.length!==EXCELLENT_CASE_FIELDS.length&&!(language&&headers.length===4&&!headers.includes('language'))||new Set(headers).size!==headers.length||headers.some(v=>!EXCELLENT_CASE_FIELDS.includes(v)))fail('CSV 表头须为 title,category,comment,reply,language。 / CSV headers must be title,category,comment,reply,language.');
  rows=parsed.map((row,index)=>{if(row.length!==headers.length)fail(`CSV 第 ${index+2} 行列数无效。 / Invalid column count on CSV row ${index+2}.`);return Object.fromEntries(headers.map((key,i)=>[key,row[i]]));});
 }else fail('仅支持 CSV 或 JSON 文件。 / Only CSV or JSON files are supported.');
 if(!Array.isArray(rows)||rows.length<1||rows.length>500)fail('每次上传须包含 1–500 条案例。 / Each upload must contain 1–500 cases.');
 return rows.map((row,index)=>{
  if(!row||Array.isArray(row)||typeof row!=='object'||Object.keys(row).some(key=>!EXCELLENT_CASE_FIELDS.includes(key)))fail(`第 ${index+1} 条案例字段无效。 / Invalid fields in case ${index+1}.`);
  const clean={};for(const key of EXCELLENT_CASE_FIELDS){const value=key==='language'&&language?language:row[key];if(typeof value!=='string'||!value.trim()||value.length>fieldLimits[key]||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value))fail(`第 ${index+1} 条案例的 ${key} 为空或超长。 / Case ${index+1}: ${key} is empty, invalid or too long.`);clean[key]=value.trim();}
  if(!['zh','en'].includes(clean.language))fail(`第 ${index+1} 条案例 language 仅支持 zh/en。 / Case ${index+1}: language must be zh or en.`);
  // Prevent a wrongly labelled Chinese source from leaking into an English report.
  if(!languageConfirmed&&clean.language==='en'&&EXCELLENT_CASE_FIELDS.some(key=>key!=='language'&&/\p{Script=Han}/u.test(clean[key])))fail(`第 ${index+1} 条标记为 en 的案例含中文；请提供英文内容或改为 zh。 / English case ${index+1} contains Chinese text; provide English content or label it zh.`);
  return clean;
 });
}
// Keep the hash of old uploads stable. Bind new language choices to the
// library revision without rewriting the uploaded bytes or their digest.
const languageOptions=({language,languageConfirmed})=>({...language?{language}:{},...languageConfirmed?{languageConfirmed:true}:{}});
const revisionOf=uploads=>sha(canonical(uploads.map(row=>({id:row.id,sourceSha256:row.sourceSha256,...languageOptions(row)}))));
function entriesOf(upload){return parseExcellentCases(upload.content,upload.fileName,upload).map((row,i)=>({...row,id:`${upload.id}-${i+1}`,sourceRow:i+1,uploadId:upload.id,sourceSha256:upload.sourceSha256,uploader:upload.uploader,uploadedAt:upload.uploadedAt,fileName:upload.fileName}));}
function validateDocument(document){
 if(document?.schemaVersion!==1||!Array.isArray(document.uploads)||document.uploads.length>5000||document.revision!==revisionOf(document.uploads))invalidStorage();
 const ids=new Set(),hashes=new Set();let count=0;
 for(const upload of document.uploads){
  if(!upload||!/^[a-f0-9]{32}$/.test(upload.id)||ids.has(upload.id)||typeof upload.content!=='string'||sha(upload.content)!==upload.sourceSha256||hashes.has(upload.sourceSha256)||typeof upload.uploader!=='string'||!upload.uploader.trim()||upload.uploader.length>100||!Number.isFinite(Date.parse(upload.uploadedAt)))invalidStorage();
  ids.add(upload.id);hashes.add(upload.sourceSha256);try{count+=entriesOf(upload).length;}catch{invalidStorage();}
 }
 if(count>MAX_CASES)invalidStorage();return document;
}
export function validateExcellentCaseLibraryFile(bytes){try{if(bytes.length>MAX_DOCUMENT_BYTES)invalidStorage();return validateDocument(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)));}catch(error){if(error.code==='EXCELLENT_CASE_STORAGE')throw error;invalidStorage();}}
export function excellentCaseLibraryView(document){return{schemaVersion:1,revision:document.revision,cases:document.uploads.flatMap(entriesOf),uploads:document.uploads.map(({content,...audit})=>({...audit,count:entriesOf({...audit,content}).length}))};}
export function freezeExcellentCaseReferences(catalog,{language='zh',choose=randomInt}={}){
 const candidates=catalog.cases.filter(row=>row.language===language),pool=[...candidates],selected=[];
 while(pool.length&&selected.length<3){const index=choose(pool.length);if(!Number.isSafeInteger(index)||index<0||index>=pool.length)throw new TypeError('Invalid random index');selected.push(pool.splice(index,1)[0]);}
 return{schemaVersion:1,revision:catalog.revision,language,status:selected.length?'available':catalog.cases.length?'language-missing':'empty',eligibleCount:candidates.length,selectionPolicy:'random-without-replacement-up-to-three-v1',cases:structuredClone(selected)};
}
export async function createExcellentCaseLibrary({dataDir}={}){
 const root=path.resolve(dataDir),directory=path.join(root,'excellent-case-library'),file=path.join(directory,'library.json');let tail=Promise.resolve(),closing=false;
 let document={schemaVersion:1,revision:revisionOf([]),uploads:[]};
 async function plain(target,folder=false){let info;try{info=await fs.lstat(target);}catch(error){if(error.code==='ENOENT')return false;throw error;}if(info.isSymbolicLink()||(folder?!info.isDirectory():!info.isFile()||info.nlink!==1))invalidStorage();return true;}
 if(await plain(directory,true)){if(await plain(file)){document=validateExcellentCaseLibraryFile(await fs.readFile(file));}}
 const serial=operation=>{const next=tail.then(operation);tail=next.catch(()=>{});return next;};
 return{
  read(){return serial(()=>excellentCaseLibraryView(document));},
  upload(input){return serial(async()=>{
   if(closing)fail('服务正在关闭。 / Service is closing.',503);
   if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!['fileName','content','uploader','language','languageConfirmed'].includes(key))||typeof input.uploader!=='string'||!input.uploader.trim()||input.uploader.length>100||/[\x00-\x1f\x7f]/.test(input.uploader))fail('请填写上传人（不超过100字）。 / Enter an uploader name (up to 100 characters).');
   const rows=parseExcellentCases(input.content,input.fileName,input),sourceSha256=sha(input.content),existing=document.uploads.find(row=>row.sourceSha256===sourceSha256);
   if(existing)return{...excellentCaseLibraryView(document),reused:true,uploadId:existing.id,added:0};
   if(document.uploads.reduce((n,row)=>n+entriesOf(row).length,0)+rows.length>MAX_CASES)fail('案例库最多保存 5000 条。 / The library supports up to 5000 cases.',413);
   const upload={id:randomBytes(16).toString('hex'),fileName:input.fileName,content:input.content,sourceSha256,...languageOptions(input),uploader:input.uploader.trim(),uploadedAt:new Date().toISOString()},uploads=[...document.uploads,upload],next={schemaVersion:1,revision:revisionOf(uploads),uploads},bytes=JSON.stringify(next);
   if(Buffer.byteLength(bytes)>MAX_DOCUMENT_BYTES)fail('案例库已达到 24 MB 上限。 / The library has reached its 24 MB limit.',413);
   await fs.mkdir(directory,{recursive:true});await plain(directory,true);await plain(file);const temporary=path.join(directory,`.library-${randomBytes(8).toString('hex')}.tmp`);let handle;
   try{handle=await fs.open(temporary,'wx',0o600);await handle.writeFile(bytes);await handle.sync();await handle.close();handle=null;await fs.rename(temporary,file);}finally{await handle?.close();await fs.unlink(temporary).catch(error=>{if(error.code!=='ENOENT')throw error;});}
   document=next;return{...excellentCaseLibraryView(document),reused:false,uploadId:upload.id,added:rows.length};
  });},
  close(){closing=true;return tail;}
 };
}
