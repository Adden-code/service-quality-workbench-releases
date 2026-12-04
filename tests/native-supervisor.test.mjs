import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {getConfig,startSupervisor,queryInstance,validateResources} from '../packaging/portable-runtime.mjs';
import {createExecutionPreference} from '../server/execution-transport.mjs';
const listen=server=>new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server.address().port)));
test('native default starts without Java, does not bind the worker port, and stops only its own resources',async t=>{
 const parent=path.resolve('outputs/stabilization-01139/tests');await fs.mkdir(parent,{recursive:true});const dir=await fs.mkdtemp(path.join(parent,'supervisor-'));
 const occupied=http.createServer((req,res)=>res.end('unrelated worker-port owner')),workerPort=await listen(occupied);
 const temp=http.createServer();const appPort=await listen(temp);await new Promise(r=>temp.close(r));
 const config=getConfig({rootDir:dir,env:{LOCALAPPDATA:dir,DEMO_PORT:String(appPort),WORKBENCH_WORKER_PORT:String(workerPort)}});
 for(const file of [config.nodeExe,config.runtimeScript,config.launchScript,config.serverModule,path.join(config.publicDir,'index.html')]){await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,'synthetic');}
 let supervisor,creates=0,closes=0; t.after(async()=>{await supervisor?.stop();await new Promise(r=>occupied.close(r));assert.ok(dir.startsWith(parent+path.sep));await fs.rm(dir,{recursive:true,force:true});});
 assert.equal(config.executionEngine,'native-node');await validateResources(config);
 supervisor=await startSupervisor(config,{registerSignals:false,env:{},spawnWorker:()=>assert.fail('native mode must never spawn Java'),createWorkbenchServer:async options=>{
  creates++;assert.equal(options.executionEngine,'native-node');const app=http.createServer((req,res)=>res.end('native ready'));app.on('close',()=>{closes++;});return app;
 }});
 assert.equal(supervisor.status().engine,'native-node');assert.equal((await queryInstance(config)).engine,'native-node');assert.equal(creates,1);
 assert.equal(await(await fetch(`http://127.0.0.1:${appPort}`)).text(),'native ready');
 await supervisor.stop();assert.equal(closes,1);assert.equal(occupied.listening,true);assert.equal(await queryInstance(config),null);
 const preference=await createExecutionPreference({dataDir:config.dataDir,activeEngine:'native-node',env:{}});await preference.update({engine:'spring-ai'});
 const fallback=getConfig({rootDir:dir,env:{LOCALAPPDATA:dir,DEMO_PORT:String(appPort),WORKBENCH_WORKER_PORT:String(workerPort)}});
 assert.equal(fallback.executionEngine,'spring-ai');await assert.rejects(validateResources(fallback),error=>error.code==='MISSING_DEPENDENCY'&&error.details.missingFiles.includes('runtime/java/lib/modules'));
});
