import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {once} from 'node:events';
import {createWorkbenchServer} from '../server.mjs';
import {createWorkspaceStore} from '../server/workspace-store.mjs';
import {nativeRouteStage} from '../server/native-route-stage.mjs';
import {assertNativeStageReady} from '../public/workspace-language.mjs';
import {createBusinessState,createImportedTask} from '../public/domain.mjs';
import {createCatalog} from '../public/catalog.mjs';
import {createBasisSnapshot} from '../public/task-basis.mjs';
import {nativePolicy} from './native-language-fixture.mjs';

const helpers=['/api/imports/prepare-mapping','/api/scene-config/prepare','/api/rules/prepare','/api/conversations/clean'];
const delivery=['/api/report-jobs','/api/translation-jobs'];
const scratch=path.resolve('outputs/service01131-20261201/import/native-route-workspaces');
const at='2026-12-01T00:00:00Z';

test('native helper routing requires Stage 2 and delivery remains independently gated at Stage 3',()=>{
 for(const language of ['zh','en'])for(const stage of [1,2,3,4]){
  const state={workspaceSettings:{languagePolicy:nativePolicy(language)}};
  for(const route of [...helpers,'/api/ai/queue/pause','/api/tasks/SYN/ai/resume']){
   const act=()=>assertNativeStageReady(state,{stage:nativeRouteStage(route,stage)});
   if(stage===1)assert.throws(act,{code:'NATIVE_LANGUAGE_STAGE_PENDING'},route);else assert.doesNotThrow(act,route);
  }
  for(const route of [...delivery,'/api/report-jobs/SYN/retry','/api/translation-jobs/SYN/resume']){
   const act=()=>assertNativeStageReady(state,{stage:nativeRouteStage(route,stage)});
   if(stage<3)assert.throws(act,{code:'NATIVE_LANGUAGE_STAGE_PENDING'},route);else assert.doesNotThrow(act,route);
  }
  assert.throws(()=>assertNativeStageReady(state,{stage:nativeRouteStage('/api/raw-structure-jobs',stage)}),{code:'NATIVE_LANGUAGE_STAGE_PENDING'});
 }
});

async function serverFixture(t,stage,{legacy=false}={}){
 await fs.mkdir(scratch,{recursive:true});const dataDir=await fs.mkdtemp(path.join(scratch,`synthetic-stage${stage}-`));let server,modelCalls=0,legacyState;
 t.after(async()=>{if(server)await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});assert.ok(dataDir.startsWith(scratch+path.sep));await fs.rm(dataDir,{recursive:true,force:true});});
 if(legacy){
  const store=await createWorkspaceStore({dataDir,nativeLanguageStage:0,catalogSeed:null,sceneSeed:null});
  try{
   const catalog=createCatalog(),source=await store.putSource(Buffer.from('SYNTHETIC legacy source only'),'synthetic.txt');
   legacyState=createImportedTask(createBusinessState(),{name:'Synthetic legacy route check',reviewer:'Synthetic operator',source,now:at,basisSnapshot:createBasisSnapshot(catalog,{ruleIds:['R004'],effectiveDate:'2026-12-01',now:at}),sessions:[{id:'SYN-ROUTE',scene:'新品产品咨询',startedAt:at,topic:'Synthetic topic',channel:'Synthetic',product:'Synthetic',agent:'Synthetic',customer:'Synthetic',completeness:'完整',missingNote:'',turns:[{id:1,role:'客户',text:'Synthetic question'},{id:2,role:'客服',text:'Synthetic response'}]}]});
   await store.save({baseRevision:0,mutationId:'synthetic-legacy',state:legacyState,catalog});
  }finally{await store.close();}
 }
 const noModel=async()=>{modelCalls++;throw new Error('No model call is authorized in this synthetic route guard test.');};
 server=await createWorkbenchServer({dataDir,nativeLanguageStage:stage,catalogSeed:null,sceneSeed:null,automaticBuiltinUpgrade:false,modelConfig:{getPrivate:()=>({configured:false,connectionTested:false,authMode:'none',baseUrl:'http://127.0.0.1:9/v1',model:'synthetic-disabled'})},arkClient:{prepareImportMapping:noModel,prepareScenePackage:noModel,prepareRules:noModel,prepareConversationCleaning:noModel}});
 server.listen(0,'127.0.0.1');await once(server,'listening');const origin=`http://127.0.0.1:${server.address().port}`,initial=await(await fetch(origin+'/api/workspace')).json();
 const post=async(route,input={},extra={})=>{const response=await fetch(origin+route,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Workspace-Token':initial.token,...extra},body:JSON.stringify(input)});return{status:response.status,body:await response.json()};};
 return{initial,post,legacyState,read:async()=>await(await fetch(origin+'/api/workspace')).json(),assertNoModel:()=>assert.equal(modelCalls,0)};
}

for(const stage of [1,2,3,4])test(`actual HTTP Stage ${stage} keeps pending selection blocked and routes selected-native helpers correctly`,async t=>{
 const f=await serverFixture(t,stage);assert.equal(f.initial.state.workspaceSettings.languagePolicy.mode,'pending-selection');
 for(const route of [...helpers,...delivery]){const result=await f.post(route);assert.equal(result.status,409,route);assert.equal(result.body.code,'LANGUAGE_SELECTION_REQUIRED',route);}
 const selected=await f.post('/api/workspace-language/select',{language:stage===3?'zh':'en',actor:'Synthetic route tester',operationId:'synthetic-select',baseRevision:f.initial.revision});
 assert.equal(selected.status,200,JSON.stringify(selected.body));assert.equal(selected.body.state.workspaceSettings.languagePolicy.mode,'native-v1');
 const before=await f.read();
 for(const route of helpers){
  const result=await f.post(route);
  if(stage===1){assert.equal(result.status,409,route);assert.equal(result.body.code,'NATIVE_LANGUAGE_STAGE_PENDING',route);}
  else {assert.equal(result.status,400,route+': '+JSON.stringify(result.body));assert.notEqual(result.body.code,'NATIVE_LANGUAGE_STAGE_PENDING',route);}
 }
 for(const route of delivery){
  const result=await f.post(route);
  if(stage<3){assert.equal(result.status,409,route);assert.equal(result.body.code,'NATIVE_LANGUAGE_STAGE_PENDING',route);}
  else {assert.equal(result.status,400,route+': '+JSON.stringify(result.body));assert.notEqual(result.body.code,'NATIVE_LANGUAGE_STAGE_PENDING',route);}
 }
 const raw=await f.post('/api/raw-structure-jobs');assert.equal(raw.status,409);assert.equal(raw.body.code,'NATIVE_LANGUAGE_STAGE_PENDING');
 if(stage>=2){const unauthorized=await f.post(helpers[0],{}, {'X-Workspace-Token':'invalid'});assert.equal(unauthorized.status,403);}
 const after=await f.read();assert.equal(after.revision,before.revision);assert.deepEqual(after.state,before.state);f.assertNoModel();
});

for(const stage of [1,4])test(`actual HTTP Stage ${stage} preserves legacy tasks and reaches normal input validation`,async t=>{
 const f=await serverFixture(t,stage,{legacy:true});assert.equal(f.initial.state.workspaceSettings.languagePolicy.mode,'legacy-display-v1');
 const before=await f.read();assert.deepEqual(before.state.tasks,f.legacyState.tasks);assert.deepEqual(before.state.sessions,f.legacyState.sessions);
 for(const route of [...helpers,...delivery]){const result=await f.post(route);assert.equal(result.status,400,route+': '+JSON.stringify(result.body));assert.notEqual(result.body.code,'NATIVE_LANGUAGE_STAGE_PENDING',route);assert.notEqual(result.body.code,'LANGUAGE_SELECTION_REQUIRED',route);}
 const after=await f.read();assert.equal(after.revision,before.revision);assert.deepEqual(after.state.tasks,before.state.tasks);assert.deepEqual(after.state.sessions,before.state.sessions);f.assertNoModel();
});
