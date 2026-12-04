import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {resolveExecutionEngine,createExecutionPreference,executionTransport,networkTrustBinding} from '../server/execution-transport.mjs';
import {createModelConfig,modelConfigSnapshot,modelConfigFingerprint} from '../server/model-config.mjs';

async function directory(t){const parent=path.resolve('outputs/stabilization-01139/tests');await fs.mkdir(parent,{recursive:true});const dir=await fs.mkdtemp(path.join(parent,'transport-'));t.after(async()=>{assert.ok(dir.startsWith(parent+path.sep));await fs.rm(dir,{recursive:true,force:true});});return dir;}
test('NODE_OPTIONS proxy activation is visible and binds proxy configuration changes',async t=>{
 const env={NODE_OPTIONS:'--use-env-proxy',HTTPS_PROXY:'http://synthetic-proxy.invalid:81'},changed={...env,HTTPS_PROXY:'http://synthetic-proxy.invalid:82'};
 assert.notEqual(networkTrustBinding({env}),networkTrustBinding({env:changed}));
 const p=await createExecutionPreference({dataDir:await directory(t),activeEngine:'native-node',env});assert.equal(p.publicConfig().proxyEnvironmentEnabled,true);
});
test('Java connection approval is process-bound without resetting its business model fingerprint',async t=>{
 const base={dataDir:await directory(t),env:{},executionTransport:executionTransport('spring-ai')};
 const first=await createModelConfig({...base,networkBinding:networkTrustBinding({engine:'spring-ai'})});await first.update({authMode:'none'});const attempt=await first.beginConnectionTest();await first.finishConnectionTest(attempt.token,true);
 const next=await createModelConfig({...base,networkBinding:networkTrustBinding({engine:'spring-ai'})});assert.equal(first.publicConfig().connectionTested,true);assert.equal(next.publicConfig().connectionTested,false);assert.equal(modelConfigFingerprint(first.publicConfig()),modelConfigFingerprint(next.publicConfig()));
});
test('new installation defaults to Node; explicit Java preference survives restart without a hot switch',async t=>{
 const dataDir=await directory(t);assert.equal(resolveExecutionEngine({dataDir,env:{}}),'native-node');
 const preference=await createExecutionPreference({dataDir,activeEngine:'native-node',env:{}});
 const changed=await preference.update({engine:'spring-ai'});
 assert.equal(changed.activeEngine,'native-node');assert.equal(changed.selectedEngine,'spring-ai');assert.equal(changed.restartRequired,true);
 assert.equal(resolveExecutionEngine({dataDir,env:{}}),'spring-ai');
 const restarted=await createExecutionPreference({dataDir,activeEngine:'spring-ai',env:{}});
 assert.equal(restarted.publicConfig().restartRequired,false);
 await assert.rejects(preference.update({engine:'automatic-fallback'}),{code:'INVALID_ENGINE'});
 await assert.rejects(preference.update({engine:'spring-ai',apiKey:'NEVER-SAVE'}),{code:'INVALID_ENGINE'});
 assert.doesNotMatch(await fs.readFile(path.join(dataDir,'.secrets/execution-engine.json'),'utf8'),/NEVER-SAVE/);
});
test('launch override is visible and cannot be silently contradicted by saved settings',async t=>{
 const dataDir=await directory(t),env={QA_AI_ENGINE:'spring-ai'};
 const preference=await createExecutionPreference({dataDir,activeEngine:'spring-ai',env});
 assert.equal(resolveExecutionEngine({dataDir,env}),'spring-ai');assert.equal(preference.publicConfig().environmentOverride,true);
 await assert.rejects(preference.update({engine:'native-node'}),{code:'TRANSPORT_OVERRIDE'});
});
test('transport changes invalidate connection approval and model fingerprint without rewriting old snapshots',async t=>{
 const dataDir=await directory(t),options={dataDir,env:{}};
 const old={model:'synthetic',baseUrl:'http://127.0.0.1:1/v1',authMode:'none',timeoutMs:240000};
 const before=modelConfigSnapshot(old),fingerprint=modelConfigFingerprint(before);
 const native=await createModelConfig({...options,executionTransport:executionTransport('native-node')});await native.update(old);
 const attempt=await native.beginConnectionTest();await native.finishConnectionTest(attempt.token,true);
 assert.equal(native.publicConfig().connectionTested,true);
 const java=await createModelConfig({...options,executionTransport:executionTransport('spring-ai')});
 assert.equal(java.publicConfig().connectionTested,false);
 assert.notEqual(modelConfigFingerprint(native.publicConfig()),modelConfigFingerprint(java.publicConfig()));
 assert.notEqual(modelConfigFingerprint(native.publicConfig()),fingerprint);
 assert.deepEqual(modelConfigSnapshot(before),before);assert.equal(modelConfigFingerprint(before),fingerprint);
 const resumed=await createModelConfig({...options,executionTransport:executionTransport('native-node')});assert.equal(resumed.publicConfig().connectionTested,true);
});
test('trust configuration change requires a fresh connection test but does not rewrite the model contract',async t=>{
 const dataDir=await directory(t),base={dataDir,env:{},executionTransport:executionTransport('native-node')};
 const first=await createModelConfig({...base,networkBinding:'synthetic-trust-a'});await first.update({authMode:'none'});
 const attempt=await first.beginConnectionTest();await first.finishConnectionTest(attempt.token,true);
 const next=await createModelConfig({...base,networkBinding:'synthetic-trust-b'});
 assert.equal(next.publicConfig().connectionTested,false);
 assert.equal(modelConfigFingerprint(first.publicConfig()),modelConfigFingerprint(next.publicConfig()));
});
