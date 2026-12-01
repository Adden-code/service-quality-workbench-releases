import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {pathToFileURL} from 'node:url';

const digest=value=>createHash('sha256').update(value).digest('hex');
const fingerprint=files=>digest(JSON.stringify(files.map(({path,size,sha256})=>({path,size,sha256}))));
const fileHash=async file=>{const h=createHash('sha256');for await(const chunk of createReadStream(file))h.update(chunk);return h.digest('hex');};
const exists=async file=>{try{await fs.access(file);return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}};
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const inside=(root,file)=>{const rel=path.relative(root,file);return rel&&!rel.startsWith('..'+path.sep)&&rel!=='..'&&!path.isAbsolute(rel);};
const normalize=value=>process.platform==='win32'?value.toLowerCase():value;
const excluded=(relative,name)=>!relative&&['desktop-profile','backups','diagnostics','.portable-instance.json','.portable-instance.lock','.workspace-control.lock','.workspace-control.lock.recovery'].includes(name)||name.startsWith('.creating-')||/^\..*\.tmp$/.test(name)||/^\.(workspace|workflow)\.lock(?:\.recovery)?$/.test(name);
async function directory(dir){const s=await fs.lstat(dir);if(!s.isDirectory()||s.isSymbolicLink())fail('UNSAFE_DIRECTORY','A snapshot directory is a link or not a regular directory. No program files were changed.');return fs.realpath(dir);}
async function assertOffline(dataDir){
 for(const name of ['.portable-instance.lock','.workspace-control.lock','.workspace.lock','.workflow.lock']){
  const file=path.join(dataDir,name);if(!await exists(file))continue;
  let record;try{record=JSON.parse(await fs.readFile(file,'utf8'));}catch{fail('UNVERIFIED_WRITER',`Cannot verify the workspace lock ${name}. Close Quality Workbench and retry the installer.`);}
  if(!Number.isSafeInteger(record.pid)||record.pid<=0)fail('UNVERIFIED_WRITER',`Cannot verify the workspace lock ${name}. Close Quality Workbench and retry the installer.`);
  try{process.kill(record.pid,0);}catch(e){if(e.code==='ESRCH')continue;throw e;}
  fail('WORKSPACE_RUNNING','Quality Workbench is still writing data. Close its window and retry the installer.');
 }
}
async function scan(root){
 const files=[];async function walk(dir,relative='',depth=0){
  if(depth>40)fail('SNAPSHOT_DEPTH','Workspace directory nesting exceeds the snapshot limit.');
  for(const entry of (await fs.readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name,'en'))){
   if(excluded(relative,entry.name))continue;
   const full=path.join(dir,entry.name),rel=relative?relative+'/'+entry.name:entry.name,s=await fs.lstat(full);
   if(s.isSymbolicLink()||!inside(root,await fs.realpath(full)))fail('SNAPSHOT_LINK',`Workspace contains a directory link: ${rel}. No program files were changed.`);
   if(s.isDirectory()){await walk(full,rel,depth+1);continue;}
   if(!s.isFile()||s.nlink!==1)fail('SNAPSHOT_FILE',`Workspace contains a non-regular file: ${rel}.`);
   files.push({path:rel,size:s.size,mtimeMs:s.mtimeMs,ino:s.ino});
  }
 }await walk(root);return files;
}
async function atomicJson(file,value){const temp=file+'.'+randomUUID()+'.tmp';await fs.writeFile(temp,JSON.stringify(value,null,2)+'\n',{flag:'wx',mode:0o600});await fs.rename(temp,file);}
async function audit(root,event){await fs.appendFile(path.join(root,'installation-audit.jsonl'),JSON.stringify({at:new Date().toISOString(),actor:'installer',...event})+'\n',{mode:0o600});}
// Discover before stopping the old shell: its graceful exit removes live
// locators. Persistent bindings keep custom workspaces discoverable offline.
export async function installationDataDirectories({home,dataDir,instances,bindings}={}){
 const root=await directory(home),rootKey=digest(normalize(root)),found=new Map([[normalize(path.resolve(dataDir)),path.resolve(dataDir)]]);
 for(const base of [instances,bindings].filter(Boolean)){
  const dir=path.join(base,rootKey);if(!await exists(dir))continue;await directory(dir);
  const files=await fs.readdir(dir);if(files.length>1000)fail('INSTALLATION_BINDINGS','Too many workspace bindings. Inspect the installation diagnostics.');
  for(const name of files){
   // An interrupted atomic registration is not a published binding. Do not
   // read it, follow it or let it prevent a later overwrite repair.
   if(/^[a-f0-9]{64}\.json\.[a-f0-9]{32}\.tmp$/.test(name))continue;
   if(!/^[a-f0-9]{64}\.json$/.test(name))fail('INSTALLATION_BINDINGS','An installation workspace binding has an invalid name.');
   const file=path.join(dir,name),s=await fs.lstat(file);if(!s.isFile()||s.isSymbolicLink()||s.size>65536)fail('INSTALLATION_BINDINGS','An installation workspace binding is not a regular small file.');
   const value=JSON.parse(await fs.readFile(file,'utf8'));
   if(value.version!==1||typeof value.dataDir!=='string'||!path.isAbsolute(value.dataDir)||typeof value.rootDir!=='string'||normalize(value.rootDir)!==normalize(root)||value.rootId!==name.slice(0,-5)||value.rootId!==digest(normalize(root)+'\0'+normalize(value.dataDir)))fail('INSTALLATION_BINDINGS','An installation workspace identity does not match. No program files were changed.');
   found.set(normalize(value.dataDir),value.dataDir);
  }
 }
 return [...found.values()];
}
export async function createInstallationSnapshot({dataDir,snapshotRoot,version,copyFile=fs.copyFile}={}){
 if(!await exists(path.join(dataDir,'workspace.json')))return{status:'new-workspace',dataDir:path.resolve(dataDir)};
 const source=await directory(dataDir);await assertOffline(source);
 await fs.mkdir(snapshotRoot,{recursive:true,mode:0o700});const parent=await directory(snapshotRoot);
 if(parent===source||inside(source,parent)||inside(parent,source))fail('SNAPSHOT_LOCATION','The installation snapshot folder must be separate from the data folder.');
 const bucket=path.join(parent,digest(process.platform==='win32'?source.toLowerCase():source));await fs.mkdir(bucket,{recursive:true,mode:0o700});await directory(bucket);
 const name='snapshot-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID(),staging=path.join(bucket,'.creating-'+name),final=path.join(bucket,name);
 await fs.mkdir(staging,{mode:0o700});
 try{
  const before=await scan(source),files=[];
  for(const entry of before){
   const from=path.join(source,...entry.path.split('/')),to=path.join(staging,'data',...entry.path.split('/'));
   await fs.mkdir(path.dirname(to),{recursive:true,mode:0o700});await copyFile(from,to);
   const hash=await fileHash(to),sourceHash=await fileHash(from),after=await fs.lstat(from);
   if(after.size!==entry.size||after.mtimeMs!==entry.mtimeMs||after.ino!==entry.ino||hash!==sourceHash)fail('SNAPSHOT_CHANGED','Workspace data changed while making the safety copy. Close the workbench and rerun the installer.');
   files.push({path:entry.path,size:entry.size,sha256:hash});
  }
  await assertOffline(source);if(JSON.stringify(await scan(source))!==JSON.stringify(before))fail('SNAPSHOT_CHANGED','Workspace files changed while making the safety copy. Close the workbench and rerun the installer.');
  const manifest={format:'workbench-installation-snapshot',version:1,createdAt:new Date().toISOString(),targetVersion:version,source,contentHash:fingerprint(files),files,excluded:['browser profile','existing backups','diagnostic exports','transient locks and unfinished writes'],restore:'Close the workbench. Preserve the current data folder separately, then restore the data subfolder to the recorded source path. Credentials remain protected for the same Windows user.'};
  await atomicJson(path.join(staging,'manifest.json'),manifest);await fs.rename(staging,final);
  const result={status:'saved',snapshot:final,bucket,contentHash:manifest.contentHash,fileCount:files.length};await audit(bucket,{event:'pre-overwrite-snapshot',version,snapshot:name,contentHash:manifest.contentHash});return result;
 }catch(error){await audit(bucket,{event:'snapshot-failed',version,code:error.code||'IO_ERROR'}).catch(()=>{});throw error;}
}
export async function retainInstallationSnapshots(result,{keep=2}={}){
 if(result.status!=='saved')return[];
 if(!Number.isSafeInteger(keep)||keep<2)throw new TypeError('Keep at least two installation snapshots.');
 const bucket=await directory(result.bucket),current=path.resolve(result.snapshot);
 if(!inside(bucket,current)||path.dirname(current)!==bucket)fail('SNAPSHOT_LOCATION','Invalid snapshot retention path.');
 const entries=[];
 for(const entry of await fs.readdir(bucket,{withFileTypes:true})){
  if(!entry.isDirectory()||!/^snapshot-/.test(entry.name))continue;
  const full=path.join(bucket,entry.name);await directory(full);
  let m;try{m=JSON.parse(await fs.readFile(path.join(full,'manifest.json'),'utf8'));}catch{continue;}
  if(m.format!=='workbench-installation-snapshot'||m.version!==1||!Number.isFinite(Date.parse(m.createdAt)))continue;
  let valid=typeof m.source==='string'&&path.isAbsolute(m.source)&&digest(normalize(m.source))===path.basename(bucket)&&Array.isArray(m.files)&&m.files.length>0&&m.contentHash===fingerprint(m.files);
  const names=new Set();
  if(valid)for(const file of m.files){
   if(typeof file.path!=='string'||!file.path||file.path.split('/').some(p=>!p||p==='.'||p==='..')||/[\\:\x00-\x1f]/.test(file.path)||file.path.startsWith('/')||names.has(normalize(file.path))||!Number.isSafeInteger(file.size)||file.size<0||!/^[a-f0-9]{64}$/.test(file.sha256)){valid=false;break;}
   names.add(normalize(file.path));const p=path.join(full,'data',...file.path.split('/'));
   try{const s=await fs.lstat(p);if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||s.size!==file.size||!inside(full,await fs.realpath(p))||await fileHash(p)!==file.sha256){valid=false;break;}}catch{valid=false;break;}
  }
  if(valid)entries.push({full,m});else await audit(bucket,{event:'snapshot-retention-skipped-invalid',snapshot:entry.name});
 }
 if(!entries.some(e=>e.full===current))fail('SNAPSHOT_VERIFICATION','The latest snapshot did not pass verification. Older safety copies were retained.');
 entries.sort((a,b)=>b.m.createdAt.localeCompare(a.m.createdAt));
 const retained=new Set([current]);for(const e of entries)if(retained.size<keep)retained.add(e.full);
 const removed=[];
 for(const e of entries){if(retained.has(e.full))continue;if(!inside(bucket,e.full)||path.dirname(e.full)!==bucket)fail('SNAPSHOT_LOCATION','Invalid snapshot cleanup path.');await directory(e.full);await fs.rm(e.full,{recursive:true});removed.push(path.basename(e.full));await audit(bucket,{event:'snapshot-retention-removed',snapshot:path.basename(e.full),contentHash:e.m.contentHash});}
 return removed;
}
export async function cacheInstaller({installer,cacheDir,version,expectedHash}={}){
 if(!installer||!await exists(installer))return null;
 const s=await fs.lstat(installer);if(!s.isFile()||s.isSymbolicLink())fail('INSTALLER_FILE','The installer must be a regular file.');
 const hash=await fileHash(installer);if(expectedHash&&hash!==expectedHash.toLowerCase())fail('INSTALLER_HASH','The previous installer no longer matches its recorded fingerprint.');
 await fs.mkdir(cacheDir,{recursive:true,mode:0o700});await directory(cacheDir);
 const target=path.join(cacheDir,`QualityWorkbench-${hash}.exe`);
 if(!await exists(target)||await fileHash(target)!==hash){const temp=target+'.'+randomUUID()+'.tmp';await fs.copyFile(installer,temp);if(await fileHash(temp)!==hash)fail('INSTALLER_HASH','The rollback installer copy failed verification.');await fs.rename(temp,target);}
 await atomicJson(target+'.json',{format:'workbench-rollback-installer',version,sha256:hash,savedAt:new Date().toISOString()});return target;
}
export async function finalizeInstallerCache(cacheDir){
 if(!await exists(cacheDir))return;const root=await directory(cacheDir),entries=[];
 for(const entry of await fs.readdir(root)){
  if(!/^QualityWorkbench-[a-f0-9]{64}\.exe\.json$/.test(entry))continue;
  try{const sidecar=path.join(root,entry),sideStat=await fs.lstat(sidecar);if(!sideStat.isFile()||sideStat.isSymbolicLink()||sideStat.size>65536)continue;
   const m=JSON.parse(await fs.readFile(sidecar,'utf8')),exe=path.join(root,entry.slice(0,-5)),s=await fs.lstat(exe);
   if(m.format==='workbench-rollback-installer'&&Number.isFinite(Date.parse(m.savedAt))&&entry===`QualityWorkbench-${m.sha256}.exe.json`&&s.isFile()&&!s.isSymbolicLink()&&s.nlink===1&&await fileHash(exe)===m.sha256)entries.push({entry,m});
  }catch{continue;}
 }
 entries.sort((a,b)=>b.m.savedAt.localeCompare(a.m.savedAt));
 for(const {entry} of entries.slice(2)){for(const name of [entry,entry.slice(0,-5)]){const file=path.resolve(root,name);if(path.dirname(file)!==root)fail('INSTALLER_PATH','Invalid rollback file path.');const s=await fs.lstat(file);if(!s.isFile()||s.isSymbolicLink())fail('INSTALLER_PATH','Unsafe rollback file.');await fs.unlink(file);}}
}
async function previousInstaller({installer,cacheDir,version,expectedHash}){
 if(!/^[a-f0-9]{64}$/i.test(expectedHash||''))return null;
 // The original download may have been moved or overwritten with a newer
 // release. Prefer the old fingerprint's verified cached copy in that case.
 const cached=path.join(cacheDir,`QualityWorkbench-${expectedHash.toLowerCase()}.exe`);
 for(const candidate of [...new Set([cached,installer].filter(Boolean))]){
  try{const saved=await cacheInstaller({installer:candidate,cacheDir,version,expectedHash});if(saved)return saved;}
  catch(error){if(error.code!=='INSTALLER_HASH')throw error;}
 }
 return null;
}
// This standalone helper is extracted from the new installer; it never imports
// the old installation, nor runs an incomplete installed Node/Java runtime.
export async function installerSnapshotCommand(args){
 const get=key=>{const at=args.indexOf(key);return at<0?undefined:args[at+1];},action=args[0],receipt=get('--receipt');
 if(!receipt)throw new Error('Missing --receipt');
 if(action==='discover'){
  const roots=await installationDataDirectories({home:get('--home'),dataDir:get('--data'),instances:get('--instances'),bindings:get('--bindings')});
  await atomicJson(receipt+'.roots.json',roots);return;
 }
 if(action==='prepare'){
  const roots=await exists(receipt+'.roots.json')?JSON.parse(await fs.readFile(receipt+'.roots.json','utf8')):[get('--data')],snapshots=[];
  for(const dataDir of roots)snapshots.push(await createInstallationSnapshot({dataDir,snapshotRoot:get('--snapshots'),version:get('--version')}));
  const repair=get('--repair');let previous=null;
  const hadPrevious=repair&&await exists(repair);
  if(hadPrevious){const ini=await fs.readFile(repair,'utf8'),extract=key=>ini.match(new RegExp('^'+key+'=(.*)$','m'))?.[1]?.trim();previous=await previousInstaller({installer:extract('Installer'),expectedHash:extract('SHA256'),version:extract('Version'),cacheDir:get('--installers')});}
  await atomicJson(receipt,{...snapshots[0],snapshots,previous,previousUnavailable:!!hadPrevious&&!previous});return;
 }
 if(action==='finish'){
  const result=JSON.parse(await fs.readFile(receipt,'utf8'));const current=await cacheInstaller({installer:get('--installer'),cacheDir:get('--installers'),version:get('--version')});
  for(const snapshot of result.snapshots||[result])await retainInstallationSnapshots(snapshot);await finalizeInstallerCache(get('--installers'));
  if(current)await fs.writeFile(receipt+'.installer.txt',current);return;
 }
 throw new Error('Unsupported installation snapshot action');
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){try{await installerSnapshotCommand(process.argv.slice(2));}catch(error){const message=`${error.code||'INSTALLATION_SNAPSHOT_FAILED'}: ${error.message}`;console.error(message);const at=process.argv.indexOf('--error-file');if(at>=0&&process.argv[at+1])await fs.writeFile(process.argv[at+1],message).catch(()=>{});process.exitCode=1;}}
