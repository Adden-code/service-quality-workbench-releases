import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createWorkspaceStore} from '../server/workspace-store.mjs';
import {createAiService} from '../server/ai-service.mjs';
import {encodeWorkspaceArchive,decodeWorkspaceArchive} from '../server/workspace-archive.mjs';
import {createWorkspaceRestore} from '../server/workspace-restore.mjs';
import {upgradeBuiltinOnStartup} from '../server/startup-builtin-upgrade.mjs';
import {fixture as seedFixture} from './ec-target01121-fixtures.mjs';
const golden=fileURLToPath(new URL('./fixtures/historical-workspaces/',import.meta.url));
const fixtures=JSON.parse(await fs.readFile(path.join(golden,'manifest.json'),'utf8')).fixtures.filter(f=>f.kind==='unfinished');
const scratch=fileURLToPath(new URL('../outputs/service01139-20261204/unfinished-tests/',import.meta.url));
async function fixture(t,entry){
 await fs.mkdir(scratch,{recursive:true});const root=await fs.mkdtemp(path.join(scratch,'case-')),dataDir=path.join(root,'workspace');await fs.cp(path.join(golden,entry.path),dataDir,{recursive:true});
 const original=JSON.parse(await fs.readFile(path.join(dataDir,'workspace.json'),'utf8')),store=await createWorkspaceStore({dataDir});
 t.after(async()=>{await store.close();assert.ok(path.resolve(root).startsWith(scratch));await fs.rm(root,{recursive:true,force:true});});return{root,dataDir,original,store};
}
test('all four historical source versions have fixed paused and pending queue artifacts',()=>{
 assert.deepEqual(fixtures.map(f=>f.version),['0.11.24','0.11.30','0.11.33','0.11.38']);
 for(const f of fixtures){assert.equal(f.historicalValidatorPassed,true);assert.match(f.derivation,/createAiService/);assert.match(f.commit,/^[a-f0-9]{40}$/);}
});
for(const entry of fixtures){
 test(`${entry.version}: unfinished records survive startup, backup, restore and seed upgrade unchanged`,async t=>{
  const f=await fixture(t,entry),loaded=await f.store.read(),task=loaded.state.tasks[0];
  assert.deepEqual(loaded.state,f.original.state);assert.deepEqual(loaded.historicalReadOnly.taskIds,[]);assert.deepEqual(loaded.historicalReadOnly.sessionIds,[]);
  assert.equal(task.aiQueue.status,'paused');assert.deepEqual(task.aiQueue.rows.map(row=>row.status),['completed','pending']);assert.equal(loaded.state.sessions[0].review.status,'待审核');
  const decoded=decodeWorkspaceArchive((await encodeWorkspaceArchive(f.dataDir)).bytes);assert.deepEqual(decoded.document.state,f.original.state);
  const target=path.join(f.root,'restored');let restored=await createWorkspaceStore({dataDir:target});const manager=await createWorkspaceRestore({dataDir:target});t.after(async()=>{await restored.close();await manager.close();});
  await restored.save({baseRevision:0,mutationId:'empty-target',state:{schemaVersion:1,businessMigrationVersion:1,tasks:[],sessions:[],activity:[]},catalog:{schemaVersion:1,rules:[],policies:[],events:[]}});
  await manager.apply({staged:await manager.preflight(decoded),baseRevision:1,closeServices:()=>restored.close(),openServices:async()=>{restored=await createWorkspaceStore({dataDir:target});}});
  assert.deepEqual((await restored.read()).state,f.original.state);
  const seed=seedFixture(),upgrade=await upgradeBuiltinOnStartup({store:restored,dataDir:target,catalogSeed:seed.catalog,sceneSeed:seed.newSeed,productVersion:'0.11.39'});assert.equal(upgrade.status,'upgraded',JSON.stringify(upgrade));
  const after=await restored.read();for(const key of ['tasks','sessions','activity','aiTaskQueue'])assert.deepEqual(after.state[key],f.original.state[key]);
 });
 test(`${entry.version}: unfinished edits use current validation and stale revisions remain rejected`,async t=>{
  const {store}=await fixture(t,entry),loaded=await store.read(),invalid=structuredClone(loaded.state);
  invalid.sessions[1].review.status='已确认';invalid.sessions[1].review.completedAt='2026-12-04T00:00:00Z';
  await assert.rejects(store.save({baseRevision:loaded.revision,mutationId:'invalid-pending-confirm',state:invalid,catalog:loaded.catalog}),/确认前必须逐项完成/);
  const modified=structuredClone(loaded.state);modified.sessions[0].review.notes='Synthetic human work after old AI completion';modified.sessions[1].review.notes='Synthetic pending row note';
  const saved=await store.save({baseRevision:loaded.revision,mutationId:'valid-unfinished-note',state:modified,catalog:loaded.catalog});assert.deepEqual(saved.state.sessions.map(s=>s.review.notes),modified.sessions.map(s=>s.review.notes));
  await assert.rejects(store.save({baseRevision:loaded.revision,mutationId:'stale-unfinished-note',state:modified,catalog:loaded.catalog}),e=>e.status===409);
  const forged=structuredClone(saved.state);forged.sessions[0].aiResults[0].reason='Replaced original judgment';await assert.rejects(store.save({baseRevision:saved.revision,mutationId:'forged-original-ai',state:forged,catalog:saved.catalog}),/AI|不可/);
 });
 for(const change of ['model','transport'])test(`${entry.version}: ${change} change rejects paused resume without calling provider or changing old records`,async t=>{
  const {store}=await fixture(t,entry),loaded=await store.read(),config={...loaded.state.tasks[0].aiRun.modelConfig,connectionTested:true,apiKey:'SYNTHETIC-NEVER-SENT',...(change==='model'?{model:'synthetic-other-model'}:{executionTransport:{engine:'native-node',contractVersion:'chat-completions-v1'}})};
  const ai=await createAiService({store,modelConfig:{getPrivate:()=>config},client:{inspect(){assert.fail('No provider invocation is permitted');}}});
  try{const before=await store.read();await assert.rejects(ai.resume(entry.taskId),/模型或参数已变化/);assert.deepEqual(await store.read(),before);}finally{await ai.close();}
 });
}
