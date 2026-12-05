import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath,pathToFileURL} from 'node:url';
import * as currentRuntime from '../packaging/portable-runtime.mjs';
import {javaCoreFiles} from '../packaging/startup-diagnostics.mjs';

const execute=promisify(execFile);
const project=fileURLToPath(new URL('..',import.meta.url));
const scratch=path.join(project,'outputs/service01139-20261205/installer-stop-closure');
const legacyRoot=process.env.INSTALLER_LEGACY_RUNTIME_ROOT;
const springRuntime=legacyRoot?await import(pathToFileURL(path.resolve(legacyRoot,'packaging/portable-runtime.mjs')).href):currentRuntime;
const readJson=async filename=>JSON.parse(await fs.readFile(filename,'utf8'));
const listen=server=>new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>resolve(server.address().port));});
async function unusedPort(){
 for(;;){const server=http.createServer(),port=await listen(server);await new Promise(resolve=>server.close(resolve));try{currentRuntime.getConfig({env:{DEMO_PORT:String(port),WORKBENCH_WORKER_PORT:port===4192?'4193':'4192'}});return port;}catch(error){if(error.code!=='UNSAFE_FETCH_PORT')throw error;}}
}

// Materialize the actual dontcopy declarations and extraction calls, rather than
// importing the launcher from the repository where missing siblings are hidden.
// The node executable is the test's bundled runtime; shell binaries are outside
// this JS dependency test. Inno's {tmp} prefix is omitted in its extracted tree.
async function extractStopTools(directory){
 const source=await fs.readFile(path.join(project,'packaging/business-setup.iss'),'utf8');
 const entries=[...source.matchAll(/^Source: "\{#PayloadDir\}\\([^"\r\n]+)";([^\r\n]*\bFlags: dontcopy[^\r\n]*)$/gm)].map(([,relative,options])=>({relative:relative.replaceAll('\\','/'),directory:options.match(/DestDir: "([^"]+)"/)?.[1]||'{tmp}'}));
 const stop=source.slice(source.indexOf('function StopOwnRuntime'),source.indexOf('function SnapshotOperation(Action:',source.indexOf('function StopOwnRuntime')));
 const bundled=stop.match(/if UseBundledTools then begin([\s\S]*?)\n  end;/)?.[1];assert.ok(bundled,'missing trusted installer stop branch');
 const selected=new Map();
 for(const [,filename]of bundled.matchAll(/ExtractTrustedOnce\('([^']+)'\)/g)){
  const entry=entries.find(item=>path.posix.basename(item.relative)===filename);assert.ok(entry,`undeclared trusted file ${filename}`);selected.set(filename,entry);
 }
 for(const [,pattern]of bundled.matchAll(/ExtractTemporaryFiles\('([^']+)'\)/g)){
  assert.match(pattern,/^\{tmp\}\\[^*]+\\\*$/,'temporary tree must stay inside the installer private directory');
  const prefix=pattern.slice(0,-1);let count=0;
  for(const entry of entries){const target=entry.directory+'\\'+path.posix.basename(entry.relative);if(target.startsWith(prefix)){selected.set(target.slice('{tmp}\\'.length).replaceAll('\\','/'),entry);count++;}}
  assert.ok(count,`no trusted files match ${pattern}`);
 }
 const extracted=[];
 for(const [relative,entry]of selected){
  if(!entry.relative.endsWith('.mjs')&&entry.relative!=='runtime/node/node.exe')continue;
  const target=path.resolve(directory,relative);assert.ok(target.startsWith(directory+path.sep));await fs.mkdir(path.dirname(target),{recursive:true});
  await fs.copyFile(entry.relative==='runtime/node/node.exe'?process.execPath:path.join(project,entry.relative),target);extracted.push({relative:relative.replaceAll('\\','/'),source:entry.relative});
 }
 const script=bundled.match(/ScriptPath := ExpandConstant\('\{tmp\}\\([^']+)'\)/)?.[1];assert.ok(script,'stop must execute a trusted temporary script');
 const node=bundled.match(/NodePath := ExpandConstant\('\{tmp\}\\([^']+)'\)/)?.[1];assert.ok(node,'stop must execute the bundled temporary node');
 return {node:path.join(directory,...node.split('\\')),script:path.join(directory,...script.split('\\')),extracted};
}

async function fixture(t){
 await fs.mkdir(scratch,{recursive:true});const root=await fs.mkdtemp(path.join(scratch,'case-')),home=path.join(root,'程序 with spaces'),data=path.join(root,'synthetic data'),temp=path.join(root,'installer temp');await fs.mkdir(home);await fs.mkdir(temp);
 const appPort=await unusedPort();let workerPort=await unusedPort();while(workerPort===appPort)workerPort=await unusedPort();
 const env={...process.env,LOCALAPPDATA:path.join(root,'local data'),DEMO_DATA_DIR:data,DEMO_PORT:String(appPort),WORKBENCH_WORKER_PORT:String(workerPort),QA_AI_ENGINE:'native-node',WORKBENCH_LAUNCHER_LANGUAGE:'en'};
 const tools=await extractStopTools(temp);let supervisor,child;
 t.after(async()=>{await supervisor?.stop();assert.ok(path.resolve(root).startsWith(scratch+path.sep));await fs.rm(root,{recursive:true,force:true});});
 const run=async(action,overrides={})=>{const result=await execute(tools.node,[tools.script,action,'--home',home],{cwd:temp,env:{...env,...overrides},windowsHide:true,timeout:30000});return JSON.parse(result.stdout);};
 const start=async(engine)=>{
  const runtime=engine==='spring-ai'?springRuntime:currentRuntime,config=runtime.getConfig({rootDir:home,env:{...env,QA_AI_ENGINE:engine}}),layout=runtime.getLayout(home);
  for(const filename of [layout.nodeExe,layout.runtimeScript,layout.launchScript,layout.serverModule,path.join(layout.publicDir,'index.html'),...(engine==='spring-ai'?[layout.jarPath,...javaCoreFiles.map(file=>path.join(home,'runtime/java',file))]:[])]){await fs.mkdir(path.dirname(filename),{recursive:true});await fs.writeFile(filename,filename.endsWith('.mjs')?'throw new Error("Damaged installed JS must never be loaded by installer stop");':'Synthetic resource');}
  await fs.mkdir(data,{recursive:true});const saved='{"synthetic":true,"revision":7}\n';await fs.writeFile(path.join(data,'workspace.json'),saved);
  const worker=`const http=require('node:http');const server=http.createServer((request,response)=>{if(request.headers['x-bridge-token']!==process.env.WORKBENCH_BRIDGE_TOKEN){response.writeHead(403);response.end();return;}response.setHeader('Content-Type','application/json');response.end(JSON.stringify({status:'ok',engine:'spring-ai'}));});server.listen(Number(process.env.WORKBENCH_WORKER_PORT),'127.0.0.1');process.once('SIGTERM',()=>server.close(()=>process.exit(0)));`;
  supervisor=await runtime.startSupervisor(config,{registerSignals:false,env,createWorkbenchServer:async()=>http.createServer((_request,response)=>response.end('synthetic')),spawnWorker:(_executable,_args,options)=>(child=spawn(process.execPath,['-e',worker],options))});
  return {config,saved,supervisor,get child(){return child;}};
 };
 return{root,home,data,env,tools,run,start};
}

test('installer temporary modules execute status and stop for a fresh empty installation',async t=>{
 const f=await fixture(t);assert.equal((await f.run('--status')).state,'stopped');assert.deepEqual(await f.run('--stop-installation'),{state:'stopped',stopped:false});
 assert.deepEqual(await fs.readdir(f.home),[]);await assert.rejects(fs.stat(f.data),{code:'ENOENT'});
 const moduleFiles=f.tools.extracted.filter(entry=>entry.relative.endsWith('.mjs'));
 assert.ok(moduleFiles.length>=6,'temporary stop closure must include its transport and locale dependencies');
 for(const entry of moduleFiles){assert.equal(entry.relative,'installer-runtime/'+entry.source);const content=await fs.readFile(path.join(path.dirname(f.tools.node),entry.relative),'utf8');for(const [,relative]of content.matchAll(/(?:from\s*|^\s*import\s*)['"](\.[^'"]+)['"]/gm)){const dependency=path.resolve(path.dirname(path.join(path.dirname(f.tools.node),entry.relative)),relative);assert.ok((await fs.stat(dependency)).isFile(),`${entry.relative} requires ${relative}`);}}
});

test('trusted extracted helper stops a native instance while damaged installation JS and data stay untouched',async t=>{
 const f=await fixture(t),running=await f.start('native-node');const damaged=await fs.readFile(running.config.launchScript);
 assert.equal((await f.run('--status')).engine,'native-node');assert.deepEqual(await f.run('--stop-installation'),{state:'stopped',stopped:true});assert.equal((await f.run('--status')).state,'stopped');
 assert.deepEqual(await fs.readFile(running.config.launchScript),damaged);assert.equal(await fs.readFile(path.join(f.data,'workspace.json'),'utf8'),running.saved);await assert.rejects(fs.stat(running.config.instanceFile),{code:'ENOENT'});
});

test('native-default extracted helper discovers and stops an existing Spring instance with its original identity',async t=>{
 const f=await fixture(t),running=await f.start('spring-ai');t.diagnostic(legacyRoot?'Spring supervisor loaded from explicit legacy runtime root':'Spring supervisor exercises the retained legacy control contract');
 const status=await f.run('--status');assert.equal(status.engine,'spring-ai');assert.equal(status.state,'ready');
 // The old instance may use a custom workspace different from the new installer environment.
 assert.deepEqual(await f.run('--stop-installation',{DEMO_DATA_DIR:path.join(f.root,'new default data')}),{state:'stopped',stopped:true});
 assert.ok(running.child.exitCode!==null||running.child.signalCode!==null);assert.equal(await fs.readFile(path.join(f.data,'workspace.json'),'utf8'),running.saved);await assert.rejects(fs.stat(running.config.instanceFile),{code:'ENOENT'});assert.equal((await f.run('--status')).state,'stopped');
});

test('extracted stop helper rejects a mismatched instance identity and leaves its process and data running',async t=>{
 const f=await fixture(t),running=await f.start('spring-ai'),original=await fs.readFile(running.config.instanceFile),record=JSON.parse(original);await fs.writeFile(running.config.instanceFile,JSON.stringify({...record,rootDir:path.join(f.root,'another installation')}));
 try{
  await assert.rejects(f.run('--stop-installation'),error=>error.code===1&&/identity|installation/i.test(error.stderr)&&!error.stderr.includes('ERR_MODULE_NOT_FOUND'));
  assert.equal(running.supervisor.status().state,'ready');assert.equal(running.child.exitCode,null);assert.equal(running.child.signalCode,null);assert.equal(await fs.readFile(path.join(f.data,'workspace.json'),'utf8'),running.saved);assert.equal((await readJson(running.config.instanceFile)).rootDir,path.join(f.root,'another installation'));
 }finally{await fs.writeFile(running.config.instanceFile,original);}
});
