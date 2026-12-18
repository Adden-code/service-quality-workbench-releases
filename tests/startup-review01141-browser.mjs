// The browser, HTTP transport and record store are real. Only the gateway is synthetic.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {reviewFixture01131} from './review01131-fixture.mjs';
const root=path.resolve(process.env.REVIEW_FLOW_APP_ROOT||'.'),load=p=>import(pathToFileURL(path.join(root,p)).href);
const {createWorkspaceStore}=await load('server/workspace-store.mjs'),{createWorkbenchServer}=await load('server.mjs');
const {createModelConfig}=await load('server/model-config.mjs');
const {DEFAULT_EFFECTIVE_REVIEW_POLICY,deriveAIDecision,finalReviewSource}=await load('public/ai-triage.mjs');
const out=path.resolve(process.env.REVIEW_FLOW_OUTPUT||'outputs/service01141-20261215/browser');await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'C:/Users/42910/AppData/Local/ms-playwright/chromium-1228/chrome-win64/chrome.exe'});
const checked=[];
try{for(const language of ['en','zh']){
 const f=await reviewFixture01131({comment:'أحتاج الدعم بخصوص طلبي'}),s=f.state.sessions[0],dataDir=await fs.mkdtemp(path.join(out,language+'-')),store=await createWorkspaceStore({dataDir,storageMode:'sharded'});
 for(const state of [f.initial,f.state]){state.tasks[0].reviewPolicy=structuredClone(DEFAULT_EFFECTIVE_REVIEW_POLICY);state.sessions[0].reviewPolicy=structuredClone(DEFAULT_EFFECTIVE_REVIEW_POLICY);}
 s.aiDecision=deriveAIDecision(s,s.reviewPolicy,{at:'2026-12-02T10:00:00+08:00',basis:f.state.tasks[0].basisSnapshot});
 await store.putSource(f.bytes,f.initial.tasks[0].source.name);await store.save({state:f.initial,catalog:f.catalog,baseRevision:0,mutationId:'synthetic-initial'});await store.updateAI(()=>({state:f.state,catalog:f.catalog}));await store.close();
 const saved=await createModelConfig({dataDir,env:{}});await saved.update({authMode:'none',baseUrl:'http://synthetic.invalid/v1',model:'Synthetic-Model'});
 const gateway=Promise.withResolvers();let testCalls=0,manual=0,typed=false;
 const server=await createWorkbenchServer({dataDir,publicDir:path.join(root,'public'),storageMode:'sharded',catalogSeed:null,sceneSeed:null,automaticBuiltinUpgrade:false,arkClient:{
   async enrichBusinessReport({input}){
    return {items:input.items.map(item=>({id:item.id,translation:input.targetLang==='zh'?'请帮助我处理订单。':'Please help me with my order.',isTargetLanguage:false,detectedLanguage:/[ء-ي]/u.test(item.text)?'ar':'en'}))};
   },
   test:async()=>{testCalls++;await gateway.promise;return {text:'Connected'};}}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port,page=await browser.newPage({viewport:{width:1440,height:960}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.url().endsWith('/api/model/test'))manual++;});page.setDefaultTimeout(8000);
 const doc=async()=>await(await fetch(origin+'/api/workspace')).json();
 const packet=async()=> (await doc()).state.sessions.find(row=>row.id===s.id).review;
 const act=name=>page.locator('[data-act="'+name+'"]').first();
 const submit=async(action,status=200)=>{
  const response=page.waitForResponse(r=>r.url().endsWith('/api/review')&&r.request().method()==='POST');
  await act(action).click();const res=await response;assert.equal(res.status(),status,'Unexpected HTTP response for '+action);
  await page.waitForFunction(()=>document.body.getAttribute('aria-busy')!=='true');
 };
 const label=language==='en'?/Current connection tested successfully/:/当前连接已测试通过/;
 try{
  await page.goto(origin+'/#tasks');await page.locator('[data-act="ui-locale"][data-locale="'+language+'"]').click();
  await act('model-settings').click();await page.locator('#model-id:enabled').waitFor();
  assert.equal(testCalls,1);await page.locator('#model-id').fill('Unsaved-synthetic-value');
  gateway.resolve();
  await page.waitForFunction(pattern=>new RegExp(pattern).test(document.querySelector('#model-connection-status')?.textContent),label.source);
  assert.equal(await page.locator('#model-id').inputValue(),'Unsaved-synthetic-value');typed=true;
  assert.equal(manual,0);await page.locator('#overlay-root [data-act="close-modal"]').first().click();
  await act('task-review').click();await act('ec-inline-confirm').waitFor();
  const reading=page.locator('.review-reading-text').filter({hasText:language==='en'?'Please help me':'请帮助我'}).first();
  await reading.waitFor();
  assert.match(await page.locator('body').innerText(),/أحتاج الدعم/);
  assert.equal(await page.locator('[data-act="ec-inline-change"]').count(),0);
  const first=await packet();assert.equal(first.status,'待审核');assert.equal(first.history.length,0);
  // A stale 200 with an unchanged snapshot cannot produce a green confirmation.
  const old=await doc();
  await page.route('**/api/review',route=>route.fulfill({json:{...old,revision:old.revision+1}}),{times:1});
  await submit('ec-inline-confirm');await page.locator('#toast-root .toast.error').waitFor();
  const bad=await page.locator('#workspace-warning').innerText();
  assert.match(bad,language==='en'?/verif|acknowledg|recorded/i:/核实/);
  assert.equal((await packet()).history.length,0);
  await act('workspace-retry').click();await act('reopen-review').waitFor();
  const direct=await packet();assert.equal(direct.status,'已确认');assert.equal(direct.history.length,5);
  assert.equal(direct.classification,undefined);assert.equal(finalReviewSource((await doc()).state.sessions[0]),'human_confirmed');
  await act('reopen-review').click();await submit('do-reopen'); await act('ec-inline-confirm').waitFor();
  await submit('ec-inline-confirm');await act('reopen-review').waitFor();
  const normal=await packet();assert.equal(normal.status,'已确认');assert.equal(normal.history.length,5);
  await act('reopen-review').click();await submit('do-reopen');await act('ec-inline-confirm').waitFor();
  // A real write from a different client makes this page stale.
  await page.locator('[data-act="ec-inline-verdict"][data-rule="EC-TEXT"][data-verdict="不符合"]').click();
  await page.locator('#inline-reason-EC-TEXT').fill('Synthetic issue with the reply.');
  // Race a second writer only after the browser has frozen its revision.
  // A background sync may otherwise legitimately refresh it before the click.
  let conflictingWrite;
  await page.route('**/api/review',async route=>{
    const latest=await doc(),exported=await fetch(origin+'/api/task-lifecycle',{method:'POST',headers:{Origin:origin,'X-Workspace-Token':latest.token,'Content-Type':'application/json'},body:JSON.stringify({taskIds:[s.taskId],action:'deliverable',deliveryId:crypto.randomUUID(),kind:'excel'})});
    conflictingWrite={status:exported.status,before:latest.revision,after:(await doc()).revision};
    await route.continue();
  },{times:1});
  await submit('ec-inline-confirm',409);await page.locator('#toast-root .toast.error').waitFor();
  assert.equal(conflictingWrite.status,200);assert.equal(conflictingWrite.after,conflictingWrite.before+1);
  const stale=await page.locator('#workspace-warning').innerText();
  assert.match(stale,language==='en'?/reload/i:/重新加载/);
  if(language==='en')assert.doesNotMatch(stale+bad,/\p{Script=Han}/u);
  assert.notEqual((await packet()).status,'已确认');
  await act('workspace-reload').click();
  await page.waitForFunction(()=>!document.querySelector('#workspace-warning .storage-warning')&&document.body.getAttribute('aria-busy')!=='true');
  assert.equal(await page.locator('#inline-reason-EC-TEXT').inputValue(),'Synthetic issue with the reply.');
  await submit('ec-inline-confirm');await act('reopen-review').waitFor();
  const changed=await packet();assert.equal(changed.status,'已确认');assert.equal(changed.drafts['EC-TEXT'].verdict,'不符合');
  assert.equal(finalReviewSource((await doc()).state.sessions[0]),'human_changed');assert.equal(changed.history.length,6);assert.equal(testCalls,1);assert.equal(manual,0);
  assert.deepEqual(errors,[]);checked.push({language,typed,conflictingWrite,arabicReading:true,sourceBeforeAndAfter:true,automaticTests:testCalls,manual,initialHistory:direct.history.length,changedHistory:changed.history.length,rejectedStale:true,rejectedOldSuccess:true});
  console.log(JSON.stringify(checked.at(-1)));
 }finally{gateway.resolve();await page.close();await new Promise(r=>server.close(r));}
}}finally{await browser.close();}
await fs.writeFile(path.join(out,'receipt.json'),JSON.stringify({status:'passed',synthetic:true,checked},null,2));
