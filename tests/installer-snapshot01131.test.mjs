import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import path from 'node:path';import {createHash} from 'node:crypto';
import {createInstallationSnapshot,retainInstallationSnapshots,cacheInstaller,finalizeInstallerCache,installerSnapshotCommand,installationDataDirectories} from '../packaging/installer-snapshot.mjs';
const base=path.resolve('outputs/service01131-20261201/installer/unit');
async function fixture(t){await fs.mkdir(base,{recursive:true});const root=await fs.mkdtemp(path.join(base,'case-')),data=path.join(root,'data'),snapshots=path.join(root,'snapshots');await fs.mkdir(data);await fs.mkdir(path.join(data,'workspace-records'));await fs.mkdir(path.join(data,'.secrets'));await fs.writeFile(path.join(data,'workspace.json'),'{"revision":8}');await fs.writeFile(path.join(data,'workspace-records','r.json'),'{"synthetic":true}');await fs.writeFile(path.join(data,'.secrets','model.json'),'synthetic-protected-bytes');t.after(async()=>{assert.ok(root.startsWith(base+path.sep));await fs.rm(root,{recursive:true,force:true});});return{root,data,snapshots,options:{dataDir:data,snapshotRoot:snapshots,version:'0.11.31'}};}
const read=async p=>JSON.parse(await fs.readFile(p,'utf8'));
test('installation snapshot includes shards and protected settings without changing source; skips caches/backups',async t=>{
 const f=await fixture(t);for(const dir of ['backups','desktop-profile']){await fs.mkdir(path.join(f.data,dir));await fs.writeFile(path.join(f.data,dir,'local-only'),'not copied');}
 const result=await createInstallationSnapshot(f.options),m=await read(path.join(result.snapshot,'manifest.json'));
 assert.equal(m.files.length,3);for(const file of m.files){const bytes=await fs.readFile(path.join(result.snapshot,'data',file.path));assert.equal(createHash('sha256').update(bytes).digest('hex'),file.sha256);assert.deepEqual(bytes,await fs.readFile(path.join(f.data,file.path)));}
 assert.equal((await read(path.join(f.data,'workspace.json'))).revision,8);assert.match(await fs.readFile(path.join(result.bucket,'installation-audit.jsonl'),'utf8'),/pre-overwrite-snapshot/);
});
test('new workspace needs no snapshot and a live writer blocks before copy',async t=>{
 const f=await fixture(t);assert.equal((await createInstallationSnapshot({...f.options,dataDir:path.join(f.root,'absent')})).status,'new-workspace');await fs.writeFile(path.join(f.data,'.workspace.lock'),JSON.stringify({pid:process.pid}));await assert.rejects(createInstallationSnapshot(f.options),{code:'WORKSPACE_RUNNING'});
});
test('interrupted snapshot leaves source unchanged, rerun makes a complete verified copy',async t=>{
 const f=await fixture(t);let n=0;await assert.rejects(createInstallationSnapshot({...f.options,copyFile:async(a,b)=>{if(++n===2)throw Object.assign(new Error('synthetic disk interruption'),{code:'ENOSPC'});return fs.copyFile(a,b);}}),/synthetic disk/);
 const r=await createInstallationSnapshot(f.options);assert.equal((await read(path.join(r.snapshot,'manifest.json'))).files.length,3);assert.equal((await read(path.join(f.data,'workspace.json'))).revision,8);
});
test('concurrent mutation fails snapshot without publishing a complete copy',async t=>{
 const f=await fixture(t);await assert.rejects(createInstallationSnapshot({...f.options,copyFile:async(a,b)=>{await fs.copyFile(a,b);if(a.endsWith('workspace.json'))await fs.appendFile(a,' ');}}),{code:'SNAPSHOT_CHANGED'});
});
test('retention runs only after installation success and retains newest two complete snapshots',async t=>{
 const f=await fixture(t),results=[];
 for(let i=0;i<3;i++){await fs.writeFile(path.join(f.data,'workspace.json'),JSON.stringify({revision:8+i}));results.push(await createInstallationSnapshot(f.options));}
 const dirs=()=>fs.readdir(results[0].bucket).then(a=>a.filter(n=>n.startsWith('snapshot-')));assert.equal((await dirs()).length,3);
 const removed=await retainInstallationSnapshots(results[2]);assert.equal(removed.length,1);assert.equal((await dirs()).length,2);assert.ok((await dirs()).includes(path.basename(results[2].snapshot)));
});
test('a newer damaged snapshot cannot evict the older recoverable copy',async t=>{
 const f=await fixture(t),results=[];for(let i=0;i<3;i++){await fs.writeFile(path.join(f.data,'workspace.json'),JSON.stringify({revision:i}));results.push(await createInstallationSnapshot(f.options));}
 await fs.unlink(path.join(results[1].snapshot,'data','workspace.json'));assert.deepEqual(await retainInstallationSnapshots(results[2]),[]);
 assert.equal((await read(path.join(results[0].snapshot,'data','workspace.json'))).revision,0);
});
test('discover captures active custom workspace before stop and persistent binding after stop',async t=>{
 const f=await fixture(t),home=path.join(f.root,'program'),instances=path.join(f.root,'instances'),bindings=path.join(f.root,'bindings');await fs.mkdir(home);
 const realHome=await fs.realpath(home),realData=await fs.realpath(f.data),norm=s=>process.platform==='win32'?s.toLowerCase():s,hash=s=>createHash('sha256').update(s).digest('hex');
 const key=hash(norm(realHome)),id=hash(norm(realHome)+'\0'+norm(realData)),entry={version:1,rootDir:realHome,dataDir:realData,rootId:id};
 for(const baseDir of [instances,bindings]){await fs.mkdir(path.join(baseDir,key),{recursive:true});await fs.writeFile(path.join(baseDir,key,id+'.json'),JSON.stringify(entry));}
 await fs.writeFile(path.join(bindings,key,id+'.json.'+'a'.repeat(32)+'.tmp'),'interrupted write, not JSON');
 const options={home,dataDir:path.join(f.root,'default-empty'),instances,bindings};assert.deepEqual(await installationDataDirectories(options),[options.dataDir,realData]);
 await fs.unlink(path.join(instances,key,id+'.json'));assert.deepEqual(await installationDataDirectories(options),[options.dataDir,realData]);
 const receipt=path.join(f.root,'receipt.json'),args=['--home',home,'--data',options.dataDir,'--instances',instances,'--bindings',bindings,'--receipt',receipt,'--snapshots',f.snapshots,'--installers',path.join(f.root,'installers'),'--version','0.11.31'];
 await installerSnapshotCommand(['discover',...args]);await installerSnapshotCommand(['prepare',...args]);const saved=await read(receipt);assert.equal(saved.snapshots[0].status,'new-workspace');assert.equal(saved.snapshots[1].status,'saved');assert.equal(saved.snapshots[1].fileCount,3);
});
test('overwritten or moved original installer uses verified cached previous release; unavailable is explicit',async t=>{
 const f=await fixture(t),cacheDir=path.join(f.root,'installers'),installer=path.join(f.root,'Setup.exe'),repair=path.join(f.root,'repair.ini'),receipt=path.join(f.root,'receipt.json');
 await fs.writeFile(installer,'synthetic previous installer');const expectedHash=createHash('sha256').update('synthetic previous installer').digest('hex');
 const previous=await cacheInstaller({installer,cacheDir,version:'0.11.30'});
 await fs.writeFile(repair,`[Repair]\nInstaller=${installer}\nSHA256=${expectedHash}\nVersion=0.11.30\n`);
 await fs.writeFile(installer,'synthetic newer installer in same download path');
 const args=['--data',f.data,'--snapshots',f.snapshots,'--installers',cacheDir,'--receipt',receipt,'--version','0.11.31','--repair',repair];
 await installerSnapshotCommand(['prepare',...args]);assert.equal((await read(receipt)).previous,previous);assert.equal((await read(receipt)).previousUnavailable,false);
 await fs.unlink(previous);await installerSnapshotCommand(['prepare',...args]);assert.equal((await read(receipt)).previous,null);assert.equal((await read(receipt)).previousUnavailable,true);
});
test('unsafe snapshot destination and directory links fail closed',async t=>{
 const f=await fixture(t);await assert.rejects(createInstallationSnapshot({...f.options,snapshotRoot:path.join(f.data,'nested')}),{code:'SNAPSHOT_LOCATION'});
 const outside=path.join(f.root,'outside');await fs.mkdir(outside);await fs.symlink(outside,path.join(f.data,'linked'),'junction');await assert.rejects(createInstallationSnapshot(f.options),{code:'SNAPSHOT_LINK'});
});
test('installer cache verifies old hash and retains two complete installer files',async t=>{
 const f=await fixture(t),cacheDir=path.join(f.root,'installers'),p=path.join(f.root,'Setup.exe');
 await fs.writeFile(p,'synthetic installer');await assert.rejects(cacheInstaller({installer:p,cacheDir,expectedHash:'0'.repeat(64)}),{code:'INSTALLER_HASH'});
 for(let i=0;i<3;i++){await fs.writeFile(p,'synthetic installer '+i);await cacheInstaller({installer:p,cacheDir,version:'test-'+i});}
 assert.equal((await fs.readdir(cacheDir)).filter(n=>n.endsWith('.exe')).length,3);await finalizeInstallerCache(cacheDir);assert.equal((await fs.readdir(cacheDir)).filter(n=>n.endsWith('.exe')).length,2);
});
test('a missing installer cannot occupy a rollback retention slot',async t=>{
 const f=await fixture(t),cacheDir=path.join(f.root,'cache'),source=path.join(f.root,'setup.exe'),files=[];
 for(let i=0;i<3;i++){await fs.writeFile(source,'synthetic '+i);files.push(await cacheInstaller({installer:source,cacheDir,version:'test-'+i}));}
 await fs.unlink(files[1]);await finalizeInstallerCache(cacheDir);assert.equal(await fs.readFile(files[0],'utf8'),'synthetic 0');assert.equal(await fs.readFile(files[2],'utf8'),'synthetic 2');
});
test('prepare/finish protocol saves receipt before overwrite and keeps current package on success',async t=>{
 const f=await fixture(t),receipt=path.join(f.root,'receipt.json'),cache=path.join(f.root,'installers'),installer=path.join(f.root,'Setup.exe');await fs.writeFile(installer,'synthetic executable bytes');
 const args=['--data',f.data,'--snapshots',f.snapshots,'--installers',cache,'--receipt',receipt,'--version','0.11.31','--installer',installer];
 await installerSnapshotCommand(['prepare',...args]);assert.equal((await read(receipt)).status,'saved');await installerSnapshotCommand(['finish',...args]);assert.equal((await fs.readdir(cache)).filter(n=>n.endsWith('.exe')).length,1);
});
test('setup does trusted stop and snapshot before overwrite; verification precedes retention',async()=>{
 const source=await fs.readFile('packaging/business-setup.iss','utf8');const prepare=source.slice(source.indexOf('function PrepareToInstall'));
 assert.ok(prepare.indexOf('StopOwnRuntime(True')<prepare.indexOf("SnapshotOperation('prepare'"));assert.ok(source.indexOf('VerifyInstalledPayload;')<source.indexOf("SnapshotOperation('finish'"));assert.match(source,/installer-snapshot\.mjs.*dontcopy/);assert.match(source,/IntegrityPassed then begin/);
 assert.match(source,/installation-snapshot\.json\.installer\.txt/);assert.match(source,/'Installer=' \+ RepairInstaller/);
 assert.equal((source.match(/ExtractTemporaryFile\(/g)||[]).length,1,'trusted executable extraction happens only through the once guard');
 assert.match(source,/BasePath := GetEnv\('LOCALAPPDATA'\)/,'installer and service must use the same registry and cache root');
});
