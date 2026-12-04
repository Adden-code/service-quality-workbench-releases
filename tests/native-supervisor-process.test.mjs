import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {getConfig,stopInstance} from '../packaging/portable-runtime.mjs';
import {runPortableCommand} from '../packaging/portable-launch.mjs';

const freePort=async()=>{const server=http.createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;await new Promise(r=>server.close(r));return port;};
for(const environmentProxy of [false,true])test(`the real detached supervisor receives --use-system-ca and has no Java child; NODE_OPTIONS proxy=${environmentProxy}`,async t=>{
 const parent=path.resolve('outputs/stabilization-01139/tests');await fs.mkdir(parent,{recursive:true});const rootDir=await fs.mkdtemp(path.join(parent,'real-native-'));
 const env={...process.env,QA_AI_ENGINE:'native-node',LOCALAPPDATA:rootDir,DEMO_PORT:String(await freePort()),WORKBENCH_WORKER_PORT:String(await freePort()),PORTABLE_STARTUP_TIMEOUT_MS:'5000'};
 delete env.ARK_API_KEY;delete env.ARK_MODEL_ID;
 if(environmentProxy)Object.assign(env,{NODE_OPTIONS:'--use-env-proxy',HTTP_PROXY:'http://127.0.0.1:1',HTTPS_PROXY:'http://127.0.0.1:1',NO_PROXY:'',no_proxy:''});
 const config=getConfig({rootDir,env});let started=false;
 t.after(async()=>{if(started)await stopInstance(config);assert.ok(rootDir.startsWith(parent+path.sep));await fs.rm(rootDir,{recursive:true,force:true});});
 for(const relative of ['packaging/portable-runtime.mjs','packaging/portable-launch.mjs','packaging/startup-diagnostics.mjs','packaging/version.mjs','server/execution-transport.mjs','public/model-transport-locale.mjs']){await fs.mkdir(path.dirname(path.join(rootDir,relative)),{recursive:true});await fs.copyFile(path.resolve(relative),path.join(rootDir,relative));}
 await fs.mkdir(path.dirname(config.nodeExe),{recursive:true});await fs.copyFile(process.execPath,config.nodeExe);
 await fs.writeFile(path.join(config.publicDir,'index.html'),'synthetic');
 await fs.writeFile(config.serverModule,`import http from 'node:http';import tls from 'node:tls';export async function createWorkbenchServer(options){return http.createServer((req,res)=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify({engine:options.executionEngine,args:process.execArgv,systemRoots:tls.getCACertificates('system').length,defaultRoots:tls.getCACertificates('default').length,workerTokenProvided:options.bridgeToken!==undefined,noProxy:process.env.NO_PROXY}));});}`);
 const result=await runPortableCommand(['--no-open'],{config,env,write:()=>{}});started=true;
 assert.equal(result.engine,'native-node');assert.notEqual(result.pid,process.pid);
 const actual=await(await fetch(`http://127.0.0.1:${config.appPort}/probe`)).json();
 assert.ok(actual.args.includes('--use-system-ca'));assert.equal(actual.engine,'native-node');assert.equal(actual.workerTokenProvided,false);
 if(environmentProxy)assert.match(actual.noProxy,/localhost,127\.0\.0\.1,::1/);
 if(environmentProxy){
  const script=`import {getConfig,queryInstance} from ${JSON.stringify(new URL('../packaging/portable-runtime.mjs',import.meta.url).href)};console.log(JSON.stringify(await queryInstance(getConfig({rootDir:process.argv[1]}))));`;
  // The short-lived host must contact its loopback control server directly even
  // before the supervisor can add NO_PROXY to its own child environment.
  const control=await promisify(execFile)(process.execPath,['--input-type=module','--eval',script,rootDir],{env,windowsHide:true,timeout:10000});assert.equal(JSON.parse(control.stdout).engine,'native-node');
 }
 if(process.platform==='win32')assert.ok(actual.systemRoots>0&&actual.defaultRoots>=actual.systemRoots);
 assert.doesNotMatch(await fs.readFile(path.join(config.logsDir,'portable-startup.log'),'utf8'),/WORKER_HEALTHY|WORKER_EXIT/);
 await stopInstance(config);started=false;
});
