import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createModelConfig,ARK_BASE_URL,modelConfigSnapshot} from '../server/model-config.mjs';
import {sealModelBootstrap,openModelBootstrap,testFactoryModelConnection} from '../server/model-bootstrap.mjs';
import {factoryModelDefaults} from '../public/factory-model.mjs';
import {parseFactoryBuildArgs} from '../packaging/factory-resources.mjs';
import {buildPortable} from '../packaging/build-portable.mjs';

// Every credential/file in this suite is created here. Never read an installed
// user configuration, distribution bootstrap or external model endpoint.
const syntheticKey='SYNTHETIC-REVIEW-KEY-01130';
const crypto={protectSecret:async value=>'synthetic-encrypted:'+Buffer.from(value).toString('base64'),unprotectSecret:async value=>Buffer.from(value.slice('synthetic-encrypted:'.length),'base64').toString()};
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
async function fixture(t){
  const parent=path.resolve('outputs/service01130-20261201/model-review/scratch');await fs.mkdir(parent,{recursive:true});
  const root=await fs.mkdtemp(path.join(parent,'synthetic-'));t.after(async()=>{assert.ok(path.resolve(root).startsWith(parent+path.sep));await fs.rm(root,{recursive:true,force:true});});
  const bootstrapFile=path.join(root,'synthetic-bootstrap.json');await fs.writeFile(bootstrapFile,JSON.stringify(sealModelBootstrap(syntheticKey)));
  const dataDir=path.join(root,'data'),options={dataDir,env:{},initialDefaults:factoryModelDefaults,bootstrapFile,...crypto};
  return {root,dataDir,bootstrapFile,options,configFile:path.join(dataDir,'.secrets/ark-model.json')};
}
async function factory(t){const f=await fixture(t);return {...f,config:await createModelConfig(f.options)};}
async function pendingAuto(config){
  const started=deferred(),result=deferred();
  const operation=testFactoryModelConnection(config,{test:async()=>{started.resolve();return result.promise;}});
  await started.promise;return {result,operation};
}

test('01130 public defaults persist without credentials or an invented connection test',async t=>{
  const f=await fixture(t),config=await createModelConfig({...f.options,bootstrapFile:undefined});
  assert.deepEqual(modelConfigSnapshot(config.publicConfig()),factoryModelDefaults);
  assert.equal(config.publicConfig().configured,false);assert.equal(config.publicConfig().connectionTested,false);assert.equal(config.needsFactoryConnectionTest(),false);
  const raw=await fs.readFile(f.configFile,'utf8');assert.ok(!raw.includes(syntheticKey));assert.equal(JSON.parse(raw).apiKeyCiphertext,null);
});

test('01130 existing schema 1 and schema 2 settings are not overwritten by a bootstrap',async t=>{
  for(const schemaVersion of [1,2]){
    const f=await fixture(t);await fs.mkdir(path.dirname(f.configFile),{recursive:true});
    const old={schemaVersion,model:'SYNTHETIC-OLD-MODEL',apiKeyCiphertext:null,...(schemaVersion===2?{baseUrl:'http://synthetic-old.invalid/v1',authMode:'none',timeoutMs:37000,maxTokens:900,reasoningEffort:'low'}:{})};
    const raw=JSON.stringify(old);await fs.writeFile(f.configFile,raw);
    await fs.writeFile(f.bootstrapFile,'invalid synthetic bootstrap; must not be opened for existing settings');
    let protectCalls=0;const config=await createModelConfig({...f.options,protectSecret:async()=>{protectCalls++;throw Error('must not provision');}});
    assert.equal(config.publicConfig().model,old.model);assert.equal(config.publicConfig().baseUrl,schemaVersion===1?ARK_BASE_URL:old.baseUrl);
    assert.equal(await fs.readFile(f.configFile,'utf8'),raw);assert.equal(protectCalls,0);assert.equal(config.needsFactoryConnectionTest(),false);
  }
});

test('01130 legacy environment bindings bypass new factory provisioning',async t=>{
  const f=await fixture(t);await fs.writeFile(f.bootstrapFile,'must not be opened');
  const config=await createModelConfig({...f.options,env:{ARK_API_KEY:syntheticKey,ARK_MODEL_ID:'SYNTHETIC-ENV-MODEL'}});
  assert.equal(config.getPrivate().apiKey,syntheticKey);assert.equal(config.publicConfig().baseUrl,ARK_BASE_URL);assert.equal(config.publicConfig().model,'SYNTHETIC-ENV-MODEL');assert.equal(config.needsFactoryConnectionTest(),false);
  await assert.rejects(fs.stat(f.configFile),{code:'ENOENT'});
});

test('01130 internal initialization protects the bootstrap and tests only after client success',async t=>{
  const {config,configFile,options}=await factory(t);
  assert.equal(config.publicConfig().configured,true);assert.equal(config.publicConfig().connectionTested,false);assert.equal(config.needsFactoryConnectionTest(),true);
  assert.doesNotMatch(JSON.stringify(config.publicConfig()),/SYNTHETIC-REVIEW-KEY|synthetic-encrypted/);
  assert.ok(!(await fs.readFile(configFile,'utf8')).includes(syntheticKey));
  const pending=await pendingAuto(config);assert.equal(config.publicConfig().automaticConnectionStatus,'testing');assert.equal(config.publicConfig().connectionTested,false);
  pending.result.resolve({text:'Synthetic success'});await pending.operation;
  assert.equal(config.publicConfig().connectionTested,true);assert.equal(config.publicConfig().automaticConnectionStatus,'passed');
  const reopened=await createModelConfig(options);assert.equal(reopened.publicConfig().connectionTested,true);assert.equal(reopened.needsFactoryConnectionTest(),false);
  let calls=0;await testFactoryModelConnection(reopened,{test:async()=>{calls++;}});assert.equal(calls,0);
});

test('01130 bootstrap failure and abort never mark the connection tested',async t=>{
  for(const cancelled of [false,true]){
    const {config}=await factory(t),controller=new AbortController(),started=deferred(),result=deferred();
    const operation=testFactoryModelConnection(config,{test:async()=>{started.resolve();return result.promise;}},{signal:controller.signal});await started.promise;
    if(cancelled){controller.abort();result.resolve({text:'ignored result after cancel'});}else result.reject(Error('Synthetic failure'));
    await operation;assert.equal(config.publicConfig().connectionTested,false);assert.equal(config.publicConfig().automaticConnectionStatus,cancelled?'cancelled':'failed');
  }
});

test('01130 stale automatic failure cannot replace a newer successful manual test status on identical settings',async t=>{
  const {config}=await factory(t),pending=await pendingAuto(config);
  const manual=await config.beginConnectionTest();await config.finishConnectionTest(manual.token,true);
  const current=config.publicConfig();assert.equal(current.connectionTested,true);assert.equal(current.automaticConnectionStatus,undefined);
  pending.result.reject(Error('Older automatic failure'));await pending.operation;
  assert.deepEqual(config.publicConfig(),current);
});

test('01130 stale automatic success cannot replace a newer failed manual test on identical settings',async t=>{
  const {config}=await factory(t),pending=await pendingAuto(config);
  const manual=await config.beginConnectionTest();await config.finishConnectionTest(manual.token,false);
  const current=config.publicConfig();assert.equal(current.connectionTested,false);assert.equal(current.automaticConnectionStatus,undefined);
  pending.result.resolve({text:'Older automatic success'});await pending.operation;assert.deepEqual(config.publicConfig(),current);
});

test('01130 saved settings revoke automatic status ownership and reject the old result',async t=>{
  for(const success of [false,true]){
    const {config}=await factory(t),pending=await pendingAuto(config);
    await config.update({model:'SYNTHETIC-USER-MODEL'});const current=config.publicConfig();
    if(success)pending.result.resolve({text:'Older result'});else pending.result.reject(Error('Older error'));
    await pending.operation;assert.deepEqual(config.publicConfig(),current);assert.equal(config.needsFactoryConnectionTest(),false);
  }
});

test('01130 the newest automatic test owns status even when an older result finishes last',async t=>{
  const {config}=await factory(t),older=await pendingAuto(config),latest=await pendingAuto(config);
  latest.result.reject(Error('Latest failure'));await latest.operation;const current=config.publicConfig();
  assert.equal(current.automaticConnectionStatus,'failed');assert.equal(current.connectionTested,false);
  older.result.resolve({text:'Older success'});await older.operation;assert.deepEqual(config.publicConfig(),current);
});

test('01130 a factory test queued behind a user update does not test the user replacement settings',async t=>{
  const f=await fixture(t),encryption=deferred();let replacing=false;
  const config=await createModelConfig({...f.options,protectSecret:async key=>{if(replacing)await encryption.promise;return crypto.protectSecret(key);}});
  replacing=true;const update=config.update({model:'SYNTHETIC-USER-MODEL',apiKey:'SYNTHETIC-USER-REPLACEMENT'});
  let calls=0;const automatic=testFactoryModelConnection(config,{test:async()=>{calls++;}});
  encryption.resolve();await update;await automatic;
  assert.equal(calls,0);assert.equal(config.publicConfig().model,'SYNTHETIC-USER-MODEL');assert.equal(config.publicConfig().automaticConnectionStatus,undefined);
});

test('01130 real Windows DPAPI protects only a suite-generated synthetic credential',{skip:process.platform!=='win32'},async t=>{
  const f=await fixture(t),options={dataDir:f.dataDir,env:{},initialDefaults:factoryModelDefaults,bootstrapFile:f.bootstrapFile};
  const config=await createModelConfig(options),raw=await fs.readFile(f.configFile,'utf8');
  assert.ok(!raw.includes(syntheticKey));assert.equal(config.getPrivate().apiKey,syntheticKey);
  const reopened=await createModelConfig(options);assert.equal(reopened.getPrivate().apiKey,syntheticKey);assert.equal(reopened.publicConfig().connectionTested,false);
});

test('01130 public staging excludes a bootstrap present in source resources and internal staging requires the explicit flag',async t=>{
  const f=await fixture(t),sourceDir=path.join(f.root,'synthetic-source'),javaRuntime=path.join(f.root,'java');
  await fs.mkdir(path.join(sourceDir,'resources'),{recursive:true});await fs.copyFile(f.bootstrapFile,path.join(sourceDir,'resources/model-bootstrap.internal.json'));
  await fs.mkdir(path.join(javaRuntime,'bin'),{recursive:true});
  const inputs={nodeExe:path.join(f.root,'synthetic-node.exe'),nodeLicense:path.join(f.root,'synthetic-license.txt'),javaRuntime,jarPath:path.join(f.root,'synthetic-worker.jar')};
  for(const name of [inputs.nodeExe,inputs.nodeLicense,inputs.jarPath,path.join(javaRuntime,'bin/java.exe')])await fs.writeFile(name,'SYNTHETIC runtime placeholder; never execute');
  assert.deepEqual(parseFactoryBuildArgs(['--internal-model-bootstrap',f.bootstrapFile]),{modelBootstrapFile:f.bootstrapFile});
  for(const internal of [false,true]){
    const result=await buildPortable({...inputs,sourceDir,outputDir:path.join(f.root,internal?'internal-synthetic-stage':'public-synthetic-stage'),...(internal?{modelBootstrapFile:f.bootstrapFile}:{}),archive:false,split:false});
    const metadata=JSON.parse(await fs.readFile(path.join(result.root,'portable-info.json'),'utf8'));
    const filename=path.join(result.root,'resources/model-bootstrap.internal.json');
    assert.equal(metadata.credentialsIncluded,internal);assert.equal(metadata.distribution,internal?'internal-only':'public-no-credentials');
    if(internal)assert.equal(openModelBootstrap(JSON.parse(await fs.readFile(filename,'utf8'))).apiKey,syntheticKey);else await assert.rejects(fs.stat(filename),{code:'ENOENT'});
  }
});
