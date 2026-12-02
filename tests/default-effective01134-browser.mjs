// Real app and persistence, synthetic data only; no model calls or credentials.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {reviewFixture01131} from './review01131-fixture.mjs';
const root=path.resolve(process.env.REVIEW_FLOW_APP_ROOT||'.'),load=p=>import(pathToFileURL(path.join(root,p)).href);
const {createWorkspaceStore}=await load('server/workspace-store.mjs'),{createWorkbenchServer}=await load('server.mjs');
const {DEFAULT_EFFECTIVE_REVIEW_POLICY,deriveAIDecision}=await load('public/ai-triage.mjs');
const {createBusinessDeliverySnapshot}=await load('public/business-delivery.mjs');
const out=path.resolve(process.env.REVIEW_FLOW_OUTPUT||'outputs/service01134-20261202/browser');await fs.mkdir(out,{recursive:true});const checks=[];
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'C:/Users/42910/AppData/Local/ms-playwright/chromium-1228/chrome-win64/chrome.exe'});
try{for(const language of ['zh','en']){
 const f=await reviewFixture01131(),s=f.state.sessions[0],dataDir=await fs.mkdtemp(path.join(out,language+'-')),store=await createWorkspaceStore({dataDir});
 for(const state of [f.initial,f.state]){state.tasks[0].reviewPolicy=structuredClone(DEFAULT_EFFECTIVE_REVIEW_POLICY);state.sessions[0].reviewPolicy=structuredClone(DEFAULT_EFFECTIVE_REVIEW_POLICY);}
 s.aiDecision=deriveAIDecision(s,s.reviewPolicy,{at:'2026-12-02T10:00:00+08:00',basis:f.state.tasks[0].basisSnapshot});
 await store.putSource(f.bytes,f.initial.tasks[0].source.name);await store.save({state:f.initial,catalog:f.catalog,baseRevision:0,mutationId:'synthetic-initial'});await store.updateAI(()=>({state:f.state,catalog:f.catalog}));await store.close();
 let modelCalls=0;const server=await createWorkbenchServer({dataDir,publicDir:path.join(root,'public'),catalogSeed:null,sceneSeed:null,automaticBuiltinUpgrade:false,modelConfig:{publicConfig:()=>({configured:false,connectionTested:false}),getPrivate:()=>{throw Error('No model credentials');}},arkClient:{inspectEcommerceRow:async()=>{modelCalls++;throw Error('No model calls');}}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin=`http://127.0.0.1:${server.address().port}`,page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
 const packet=async()=>{const doc=await(await fetch(origin+'/api/workspace')).json();return doc.state.sessions.find(row=>row.id===s.id);};
 const save=async action=>{const response=page.waitForResponse(r=>r.url().endsWith('/api/review')&&r.request().method()==='POST');await page.locator(`[data-act="${action}"]`).click();const r=await response;assert.equal(r.status(),200,await r.text());await page.waitForTimeout(100);};
 try{
  const before=await packet();await page.goto(origin+'/#tasks');await page.locator('[data-act="task-review"]').first().click();await page.locator('#ec-review-voc').waitFor();await page.locator(`[data-act="ui-locale"][data-locale="${language}"]`).click();assert.deepEqual(await packet(),before,'Opening or switching locale must not write');
  const initialDoc=await(await fetch(origin+'/api/workspace')).json();const initialReport=createBusinessDeliverySnapshot(initialDoc.state,{taskId:s.taskId});assert.equal(initialReport.metrics.aiInitialEffectiveCount,1);assert.equal(initialReport.metrics.pendingHumanCount,0);
  assert.equal(await page.locator('[data-act="ec-inline-verdict"]').first().isEnabled(),true);
  const type=page.locator('#ec-review-type'),voice=page.locator('#ec-review-voc'),reason=page.locator('#ec-review-reason'),help=page.locator('#ec-review-voc-help');
  assert.deepEqual(await voice.locator('optgroup').evaluateAll(xs=>xs.map(x=>x.label)),language==='zh'?['有效声音','无效声音']:['Valid feedback','Invalid feedback']);
  assert.equal(await voice.locator('option[data-voice-group]').count(),4);assert.equal(await voice.locator('[data-voice-group="invalid"]').evaluate(el=>el.disabled),true,await voice.innerHTML());
  await reason.fill('Synthetic review reason stays while changing categories.');await voice.selectOption('strong-negative');assert.match(await help.innerText(),language==='zh'?/无具体问题/:/without a specific issue/);
  await type.selectOption('无效评价');assert.equal(await voice.inputValue(),'none');assert.equal(await voice.evaluate(el=>el.selectedOptions[0].dataset.voiceGroup),'invalid');
  assert.equal(await voice.locator('[data-voice-group="valid"]:enabled').count(),0);assert.equal(await voice.locator('[data-voice-group="invalid"]').evaluate(el=>el.disabled),false);assert.match(await help.innerText(),/Emoji|emoji/);assert.equal(await reason.inputValue(),'Synthetic review reason stays while changing categories.');
  await page.locator('[data-act="result-filter"][data-value="问题项"]').click();assert.equal(await voice.evaluate(el=>el.selectedOptions[0].dataset.voiceGroup),'invalid');assert.equal(await reason.inputValue(),'Synthetic review reason stays while changing categories.');await save('ec-classification-save');
  let row=await packet();assert.equal(row.review.classification.evaluationType,'无效评价');assert.equal(row.review.classification.vocKind,'none');assert.equal(row.ecommerce.raw[10],'5');
  await type.selectOption('中评');assert.equal(await voice.evaluate(el=>el.selectedOptions[0].dataset.voiceGroup),'valid');assert.equal(await voice.locator('[data-voice-group="invalid"]').evaluate(el=>el.disabled),true);assert.match(await help.innerText(),language==='zh'?/用户有具体反馈内容但不涉及负面/:/Meaningful feedback with no negative content/);
  await voice.selectOption('substantive');assert.match(await help.innerText(),language==='zh'?/明确提及问题点/:/Explicitly identifies an issue/);await voice.selectOption('none');await save('ec-classification-save');
  row=await packet();assert.equal(row.review.classification.evaluationType,'中评');assert.equal(row.review.classification.vocKind,'none');assert.equal(row.review.classificationHistory.length,2);assert.equal(row.review.classificationHistory[1].before.evaluationType,'无效评价');
  await page.locator('[data-act="result-filter"][data-value="全部"]').click();for(const rule of ['EC-TIME','EC-TEXT','EC-TARGET','EC-STEPS','EC-PRIVACY'])await page.locator(`[data-act="ec-inline-verdict"][data-rule="${rule}"][data-verdict="符合"]`).click();
  await save('ec-inline-confirm');row=await packet();assert.equal(row.review.status,'已确认');assert.equal(row.review.classification.vocKind,'none');assert.deepEqual(row.aiResults,s.aiResults);assert.deepEqual(row.ecommerce,s.ecommerce);
  await page.reload();await page.locator('[data-act="view-confirmed"], [data-act="review-status"][data-value="已确认"]').first().click();await voice.waitFor();assert.equal(await voice.isDisabled(),true);assert.equal(await voice.evaluate(el=>el.selectedOptions[0].dataset.voiceGroup),'valid');assert.deepEqual(await packet(),row);
  if(language==='en'){const labels=await page.locator('.scene-classification label, .scene-classification option, .scene-classification optgroup, #ec-review-voc-help').allTextContents();assert.doesNotMatch(labels.join(' '),/\p{Script=Han}/u);}
  await page.screenshot({path:path.join(out,language+'-voice-groups.png'),fullPage:true});assert.deepEqual(errors,[]);assert.equal(modelCalls,0);checks.push({language,status:'passed',twoGroups:true,onlyThreePersistedEnums:true,invalidLinkedBothDirections:true,ratingDecoupled:true,reasonAndDraftPreserved:true,historyAndSourcePreserved:true,confirmedAndReloaded:true,defaultEffectiveWithoutConfirmation:true,effectiveRowsEditable:true});
 }catch(error){await page.screenshot({path:path.join(out,language+'-failure.png'),fullPage:true});await fs.writeFile(path.join(out,language+'-failure.html'),await page.content());throw error;}finally{await page.close();await new Promise(r=>server.close(r));}
}}finally{await browser.close();}
await fs.writeFile(path.join(out,'verification.json'),JSON.stringify({status:'passed',checks,externalModelCalls:0},null,2));console.log(JSON.stringify({status:'passed',languages:checks.length,externalModelCalls:0}));

