import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {createModelConfig} from '../server/model-config.mjs';
import {createWorkbenchServer} from '../server.mjs';
import {createBusinessState,createImportedTask} from '../public/domain.mjs';
import {createCatalog} from '../public/catalog.mjs';
import {createBasisSnapshot} from '../public/task-basis.mjs';

async function fixture(t,{engine='native-node',keyless=false,provisioned=true,fail=false,gate,certified=false}={}){
 const root=path.resolve('outputs/test-startup01141');await fs.mkdir(root,{recursive:true});
 const dataDir=await fs.mkdtemp(path.join(root,'saved-'));
 const options={dataDir,env:{},protectSecret:async v=>'fixture:'+Buffer.from(v).toString('base64'),unprotectSecret:async v=>Buffer.from(v.slice(8),'base64').toString()};
 t.after(async()=>{assert.equal(path.dirname(dataDir),root);await fs.rm(dataDir,{force:true,recursive:true});});
 const saved=await createModelConfig(options);
 if(provisioned){
  await saved.update({baseUrl:'http://synthetic.invalid/v1',model:'Synthetic-Model',...(keyless?{authMode:'none'}:{apiKey:'local-synthetic-test-value'})});
  if(certified){const old=await saved.beginConnectionTest();await saved.finishConnectionTest(old.token,true);}
 }
 const config=await createModelConfig(options),tests=[],inspected=[],started=Promise.withResolvers(),times=[];
 const signals=[];
 const arkClient={engine,test:async({config,signal})=>{
   signals.push(signal);
   times.push(performance.now());started.resolve();
   tests.push({model:config.model,endpoint:config.baseUrl,authorized:keyless?config.apiKey===null:config.apiKey==='local-synthetic-test-value'});
   if(gate)await gate.promise;
   if(fail===true||tests.length<=Number(fail)||signal.aborted)throw Error('Synthetic outage');
   return {text:'Connected',modelId:config.model};
  },inspect:async({basis})=>{
   inspected.push(basis.rules.length);
   return {results:basis.rules.map(r=>({ruleId:r.id,verdict:'符合',reason:'Synthetic test',evidence:[1],referenceIds:[]})),modelId:'Synthetic-Model',requestId:'synthetic',promptVersion:'synthetic'};
  }};
 const server=await createWorkbenchServer({dataDir,executionEngine:engine,modelConfig:config,arkClient,catalogSeed:null,sceneSeed:null,automaticBuiltinUpgrade:false});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(async()=>{gate?.resolve();if(server.listening)await new Promise(resolve=>server.close(resolve));});
 const origin='http://127.0.0.1:'+server.address().port;
 const initial=await(await fetch(origin+'/api/workspace')).json();
 const headers={Origin:origin,'Content-Type':'application/json','X-Workspace-Token':initial.token};
 const status=async()=>await(await fetch(origin+'/api/model/config')).json();
 const settled=async()=>{
  const deadline=Date.now()+30000;
  while(Date.now()<deadline){const value=await status();if(value.automaticConnectionStatus!=='testing')return value;await delay(50);}
  throw Error('Startup test did not settle');
 };
 return {origin,server,tests,times,signals,started:started.promise,inspected,status,settled,initial,headers,config,options};
}
for(const engine of ['native-node','spring-ai'])test('01141 '+engine+' checks the saved user endpoint on startup and allows an inspection without a manual test',async t=>{
 const f=await fixture(t,{engine,keyless:engine==='spring-ai'});
 const connected=await f.settled();
 assert.equal(connected.automaticConnectionStatus,'passed');
 assert.equal(connected.connectionTested,true);
 assert.deepEqual(f.tests,[{model:'Synthetic-Model',endpoint:'http://synthetic.invalid/v1',authorized:true}]);
 assert.ok(!JSON.stringify(connected).includes('local-synthetic'));
 const request=(url,method,body)=>fetch(f.origin+url,{method,headers:f.headers,body:JSON.stringify(body)});
 const upload=await fetch(f.origin+'/api/sources',{method:'POST',headers:{...f.headers,'Content-Type':'application/octet-stream','X-File-Name':'synthetic.json'},body:Buffer.from('synthetic startup only')});
 const source=await upload.json(),catalog=createCatalog();
 const state=createImportedTask(createBusinessState(),{name:'Synthetic startup',fileName:source.name,source,reviewer:'Tester',basisSnapshot:createBasisSnapshot(catalog,{effectiveDate:'2026-11-10',ruleIds:['R004']}),sessions:[{id:'SYNTHETIC-1',scene:'新品产品咨询',startedAt:'2026-11-04T09:00:00+08:00',topic:'Fixture',channel:'Web',product:'Fixture',agent:'Agent',customer:'Customer',completeness:'完整',missingNote:'',turns:[{id:1,role:'客服',text:'Synthetic reply.'}]}]});
 const saved=await request('/api/workspace','PUT',{baseRevision:f.initial.revision,mutationId:'init-startup',state,catalog});
 assert.equal(saved.status,200,await saved.text());
 const run=await request('/api/tasks/'+state.tasks[0].id+'/ai','POST',{runId:'auto-connected'});
 assert.equal(run.status,202,await run.text());await f.server.waitForAiIdle();
 assert.deepEqual(f.inspected,[1]);assert.equal(f.tests.length,1);
});
test('01141 startup rechecks even a previously certified endpoint and a failure cannot reuse the old success',async t=>{
 const f=await fixture(t,{certified:true,fail:true});
 const config=await f.settled();assert.equal(config.automaticConnectionStatus,'failed');assert.equal(config.connectionTested,false);assert.equal(f.tests.length,3);
 assert.equal((await createModelConfig(f.options)).publicConfig().connectionTested,false);
});
for(const engine of ['native-node','spring-ai'])test('01143 '+engine+' serves the workspace during a transient outage and recovers without a click',async t=>{
 const outages=engine==='native-node'?1:2;
 const f=await fixture(t,{engine,fail:outages});
 await f.started;
 const first=await f.status();
 assert.ok(f.initial.token);assert.equal(first.automaticConnectionStatus,'testing');assert.equal(first.connectionTested,false);
 assert.equal(f.tests.length,1);
 const result=await f.settled();
 assert.equal(result.automaticConnectionStatus,'passed');assert.equal(result.connectionTested,true);
 assert.deepEqual(f.tests,Array(outages+1).fill(f.tests[0]));
 assert.ok(f.times[1]-f.times[0]>=4900);
 if(outages===2)assert.ok(f.times[2]-f.times[1]>=9900);
 assert.equal((await createModelConfig(f.options)).publicConfig().connectionTested,true);
});
test('01143 concurrent manual probe and changed settings each supersede a pending automatic retry',async t=>{
 const manual=await fixture(t,{fail:1}),edited=await fixture(t,{fail:1});
 await Promise.all([manual.started,edited.started]);
 assert.equal((await manual.status()).automaticConnectionStatus,'testing');
 const response=await fetch(manual.origin+'/api/model/test',{method:'POST',headers:manual.headers,body:'{}'});
 assert.equal(response.status,200);assert.equal((await response.json()).config.connectionTested,true);
 await edited.config.update({model:'Replacement'});
 assert.equal(manual.signals[0].aborted,true);assert.equal(edited.signals[0].aborted,true);
 await delay(5300);
 assert.equal(manual.tests.length,2);assert.equal(edited.tests.length,1);
 assert.equal((await manual.status()).connectionTested,true);assert.equal((await edited.status()).connectionTested,false);
 assert.equal((await manual.status()).automaticConnectionStatus,undefined);
 assert.equal((await edited.status()).automaticConnectionStatus,undefined);
});
test('01143 shutdown cancels a startup retry without waiting for the delay',async t=>{
 const f=await fixture(t,{fail:true});await f.started;
 assert.equal((await f.status()).automaticConnectionStatus,'testing');
 await new Promise(resolve=>f.server.close(resolve));
 assert.ok(f.signals[0].aborted);assert.equal(f.tests.length,1);
});
test('01141 no credential means no startup model traffic',async t=>{
 const f=await fixture(t,{provisioned:false});assert.deepEqual(f.tests,[]);assert.equal((await f.status()).connectionTested,false);
});
test('01141 a delayed startup probe cannot approve changed settings',async t=>{
 const gate=Promise.withResolvers(),f=await fixture(t,{gate,certified:true});await f.started;
 assert.equal((await f.status()).automaticConnectionStatus,'testing');assert.equal((await f.status()).connectionTested,false);
 await f.config.update({model:'New-synthetic-model'});gate.resolve();await new Promise(resolve=>setImmediate(resolve));
 const config=await f.status();assert.equal(config.connectionTested,false);assert.equal(config.automaticConnectionStatus,undefined);assert.equal(f.tests.length,1);
});
