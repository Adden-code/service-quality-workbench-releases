// Isolated real app with synthetic records. External model calls are forbidden.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import {reviewFixture01131} from './review01131-fixture.mjs';
import {createWorkspaceStore} from '../server/workspace-store.mjs';
import {createWorkbenchServer} from '../server.mjs';

const out=path.resolve('outputs/service01134-20261202/classification');await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'C:/Users/42910/AppData/Local/ms-playwright/chromium-1228/chrome-win64/chrome.exe'}),checks=[];
try{for(const language of ['zh','en']){
 const f=await reviewFixture01131(),s=f.state.sessions[0],dataDir=await fs.mkdtemp(path.join(out,language+'-')),store=await createWorkspaceStore({dataDir});
 await store.putSource(f.bytes,f.initial.tasks[0].source.name);await store.save({state:f.initial,catalog:f.catalog,baseRevision:0,mutationId:'synthetic-initial'});await store.updateAI(()=>({state:f.state,catalog:f.catalog}));
 await store.reviewCommand({action:'accept',sessionId:s.id,at:'2026-12-01T09:00:00+08:00',mutationId:'synthetic-accept',expected:JSON.stringify(s.review)});await store.close();
 let modelCalls=0;const server=await createWorkbenchServer({dataDir,catalogSeed:null,sceneSeed:null,automaticBuiltinUpgrade:false,modelConfig:{publicConfig:()=>({configured:false,connectionTested:false}),getPrivate:()=>{throw Error('No model credentials');}},arkClient:{inspectEcommerceRow:async()=>{modelCalls++;throw Error('No model calls');}}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin=`http://127.0.0.1:${server.address().port}`,page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'}),errors=[];page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(15000);
 const packet=async()=>{const data=await(await fetch(origin+'/api/workspace')).json();return data.state.sessions.find(row=>row.id===s.id);};
 const save=async(action,status=200)=>{const response=page.waitForResponse(r=>r.url().endsWith('/api/review')&&r.request().method()==='POST');await page.locator(`[data-act="${action}"]`).click();const result=await response;assert.equal(result.status(),status,await result.text());await page.waitForTimeout(100);};
 try{
  const before=await packet();await page.goto(origin+'/#review');await page.locator('#ec-review-type').waitFor();await page.locator(`[data-act="ui-locale"][data-locale="${language}"]`).click();assert.deepEqual(await packet(),before);
  await page.locator('[data-rule="EC-STEPS"][data-verdict="不符合"]').click();await page.locator('[data-inline-reason="EC-STEPS"]').fill('Synthetic stale steps note');
  const privacyNote=page.locator('[data-inline-reason="EC-PRIVACY"]');if(!await privacyNote.isVisible())await page.locator('[data-inline-rule="EC-PRIVACY"] > .ai-original-audit > summary').click();await privacyNote.fill('Synthetic unrelated note stays');
  await page.locator('#ec-review-reason').fill('Synthetic classification reason stays');await page.locator('#ec-review-voc').selectOption('strong-negative');
  const preview=page.locator('#ec-classification-impact');assert.equal(await preview.isVisible(),true);assert.match(await preview.innerText(),language==='zh'?/无负面声音.*强烈负面情绪.*操作步骤结构/:/No negative feedback.*strong negative sentiment.*Reply structure/);assert.doesNotMatch(await preview.innerText(),/EC-STEPS|EC-TIME|EC-TARGET/);
  await page.locator('#ec-review-type').selectOption('无效评价');assert.equal(await page.locator('#ec-review-voc').inputValue(),'none');assert.equal(await page.locator('#ec-review-voc optgroup').count(),2);
  await page.locator('[data-act="result-filter"][data-value="问题项"]').click();assert.equal(await page.locator('#ec-review-reason').inputValue(),'Synthetic classification reason stays');assert.equal(await preview.isVisible(),true);
  await page.screenshot({path:path.join(out,language+'-preview.png'),fullPage:true});await save('ec-classification-save');
  const after=await packet(),steps=page.locator('[data-inline-rule="EC-STEPS"]');assert.equal(await page.locator('[data-classification-reselection]').count(),1);assert.equal(await steps.locator('[data-classification-reselection]').innerText(),language==='zh'?'需重选':'Needs reselection');
  assert.equal(await steps.evaluate(el=>el===document.activeElement),true);assert.ok(await steps.locator('details[open]').count()>0);assert.equal(await page.locator('[data-inline-reason="EC-PRIVACY"]').inputValue(),'Synthetic unrelated note stays');assert.notEqual(await page.locator('[data-inline-reason="EC-STEPS"]').inputValue(),'Synthetic stale steps note');
  for(const rule of ['EC-TIME','EC-TARGET'])assert.deepEqual(after.review.drafts[rule],before.review.drafts[rule]);assert.deepEqual(after.aiResults,before.aiResults);assert.deepEqual(after.sceneCapabilities,before.sceneCapabilities);
  await save('ec-inline-confirm',400);assert.match(await page.locator('#toast-root').innerText(),language==='zh'?/①.*保存分类复核.*②.*操作步骤结构.*③/:/①.*Save classification review.*②.*Reply structure.*③/);assert.doesNotMatch(await page.locator('#toast-root').innerText(),/EC-STEPS|EC-TIME|EC-TARGET/);assert.deepEqual(await packet(),after);
  await page.locator('[data-inline-reason="EC-STEPS"]').fill('Synthetic note is not a verdict selection');await save('ec-inline-confirm',400);assert.equal(await page.locator('[data-classification-reselection]').count(),1);
  await page.screenshot({path:path.join(out,language+'-reselection.png'),fullPage:true});await steps.locator('[data-verdict="符合"]').click();assert.equal(await page.locator('[data-classification-reselection]').count(),0);await save('ec-inline-confirm');
  const confirmed=await packet();assert.equal(confirmed.review.status,'已确认');assert.equal(confirmed.review.drafts['EC-PRIVACY'].reason,'Synthetic unrelated note stays');assert.deepEqual(confirmed.aiResults,before.aiResults);assert.deepEqual(confirmed.ecommerce,before.ecommerce);assert.deepEqual(errors,[]);assert.equal(modelCalls,0);checks.push({language,status:'passed',externalModelCalls:0});
 }catch(error){await page.screenshot({path:path.join(out,language+'-failure.png'),fullPage:true});await fs.writeFile(path.join(out,language+'-failure.html'),await page.content());throw error;}finally{await page.close();await new Promise(r=>server.close(r));}
}}finally{await browser.close();}
await fs.writeFile(path.join(out,'verification.json'),JSON.stringify({status:'passed',checks,externalModelCalls:0},null,2));console.log(JSON.stringify({status:'passed',checks,externalModelCalls:0}));
