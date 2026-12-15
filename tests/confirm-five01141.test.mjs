import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs/promises';
import {createWorkbenchServer} from '../server.mjs';
import {createWorkspaceStore} from '../server/workspace-store.mjs';
import {createWorkspaceClient} from '../public/workspace-client.mjs';
import {reviewFixture01131} from './review01131-fixture.mjs';
import {DEFAULT_EFFECTIVE_REVIEW_POLICY,deriveAIDecision} from '../public/ai-triage.mjs';

async function setup(t,{incremental=true}={}){
 const root=path.resolve('outputs/confirm-fixtures01141');await fs.mkdir(root,{recursive:true});
 const dataDir=await fs.mkdtemp(path.join(root,'check-'));
 const f=await reviewFixture01131(),row=f.state.sessions[0];
 for(const state of [f.initial,f.state]){
  state.tasks[0].reviewPolicy=structuredClone(DEFAULT_EFFECTIVE_REVIEW_POLICY);
  state.sessions[0].reviewPolicy=structuredClone(DEFAULT_EFFECTIVE_REVIEW_POLICY);
 }
 row.aiDecision=deriveAIDecision(row,row.reviewPolicy,{at:'2026-12-02T10:00:00+08:00',basis:f.state.tasks[0].basisSnapshot});
 const store=await createWorkspaceStore({dataDir,storageMode:'sharded'});
 await store.putSource(f.bytes,f.initial.tasks[0].source.name);
 await store.save({state:f.initial,catalog:f.catalog,baseRevision:0,mutationId:'init-fixture'});
 await store.updateAI(()=>({state:f.state,catalog:f.catalog}));await store.close();
 let server,origin,intercept;
 const start=async()=>{server=await createWorkbenchServer({dataDir,storageMode:'sharded',catalogSeed:null,sceneSeed:null,automaticBuiltinUpgrade:false,modelConfig:{publicConfig:()=>({configured:false}),getPrivate:()=>({configured:false})}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin='http://127.0.0.1:'+server.address().port;
 };
 const stop=()=>new Promise(resolve=>server.close(resolve));
 await start();
 const direct=(url,opts={})=>fetch(origin+url,{...opts,headers:{...opts.headers,Origin:origin}});
 const client=createWorkspaceClient({incrementalTransport:incremental,structuralSharing:true,fetchImpl:(url,opts)=>intercept&&url==='/api/review'?intercept(opts,()=>direct(url,opts)):direct(url,opts)});
 t.after(async()=>{client.close();await stop();assert.equal(path.dirname(dataDir),root);await fs.rm(dataDir,{recursive:true,force:true});});
 const initial=await client.load(),snapshot=async()=>await(await direct('/api/workspace')).json();
 const read=async()=> (await snapshot()).state.sessions.find(s=>s.id===row.id).review;
 const command=(action='ecommerce',edits={})=>client.reviewCommand({sessionId:row.id,action,at:new Date().toISOString(),...(action==='ecommerce'?{edits,classification:{evaluationType:'好评正向',vocKind:'none',reason:''},confirm:true}:{})});
 const bump=async()=>{const other=createWorkspaceClient({incrementalTransport:incremental,fetchImpl:direct});await other.load();await other.taskLifecycle([row.taskId],'deliverable',{deliveryId:crypto.randomUUID(),kind:'excel'});other.close();};
 return {client,initial,command,read,bump,snapshot,row,intercept:fn=>{intercept=fn;},restart:async()=>{await stop();await start();}};
}
for(const incremental of [true,false]){
 test('01141 rejects stale five-check confirmations after another tab exports with transport '+incremental,async t=>{
  const f=await setup(t,{incremental});await f.bump();const revision=(await f.snapshot()).revision;
  assert.ok(revision>f.client.revision);
  await assert.rejects(f.command(),e=>e.status===409&&/版本|更新/.test(e.message));
  assert.equal((await f.read()).status,'待审核');assert.equal((await f.read()).history.length,0);
  await f.client.reload();await f.command();
  const saved=await f.read();assert.equal(saved.status,'已确认');assert.equal(saved.history.length,5);
  await f.restart();assert.deepEqual(await f.read(),saved);
 });
 test('01141 stale HTTP 200 cannot confirm or discard the retry when the review was not stored '+incremental,async t=>{
  const f=await setup(t,{incremental});let count=0;
  f.intercept(async(opts,send)=>{
   if(count++===0)return Response.json({...f.initial,revision:f.initial.revision+1});
   return send();
  });
  await assert.rejects(f.command(),/未确认|未核实|核对/);
  assert.equal(f.client.hasPending,true);assert.equal((await f.read()).history.length,0);
  const accepted=await f.client.retryPending();assert.equal(accepted.state.sessions[0].review.status,'已确认');
  assert.equal((await f.read()).history.length,5);
 });
}
test('01141 a response from another mutation cannot acknowledge a confirmation even with a confirmed row',async t=>{
 const f=await setup(t,{incremental:false});
 f.intercept(async(_,send)=>{const data=await(await send()).json();return Response.json({...data,reviewReceipt:{...data.reviewReceipt,mutationId:'wrong'}});});
 await assert.rejects(f.command(),/未确认|未核实|核对/);assert.equal(f.client.hasPending,true);
 f.intercept(null);await f.client.retryPending();assert.equal((await f.read()).history.length,5);
});
test('01141 a success receipt without all five saved histories cannot produce a success message',async t=>{
 const f=await setup(t,{incremental:false});
 f.intercept(async(_,send)=>{
  const data=await(await send()).json();
  const review=data.patch.sessions[0].review;review.history.pop();
  return Response.json(data);
 });
 await assert.rejects(f.command(),/未确认|未核实|核对/);assert.equal(f.client.hasPending,true);
 f.intercept(null);await f.client.retryPending();assert.equal((await f.read()).history.length,5);
});
test('01141 direct confirm, export, reopen, modify, lost response and retry after restart commit exactly once',async t=>{
 const f=await setup(t);await f.bump();await f.client.refresh();
 await f.command();const first=await f.read();assert.equal(first.status,'已确认');assert.equal(first.history.length,5);
 await f.command('reopen');const reopened=await f.read();assert.notEqual(reopened.status,'已确认');
 f.intercept(async(_,send)=>{await(await send()).arrayBuffer();throw Error('Simulated lost acknowledgement');});
 await assert.rejects(f.command('ecommerce',{'EC-TEXT':{verdict:'不符合',reason:'Synthetic reason for change'}}),/未确认|未核实/);
 const saved=await f.read();assert.equal(saved.status,'已确认');assert.equal(saved.history.length,reopened.history.length+1);assert.equal(saved.drafts['EC-TEXT'].verdict,'不符合');
 f.intercept(null);await f.restart();await f.client.retryPending();
 assert.deepEqual(await f.read(),saved);assert.deepEqual(f.client.snapshot.state.sessions[0].review,saved);
});
