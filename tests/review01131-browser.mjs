// Isolated synthetic workspace; no external model or real business records.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import {reviewFixture01131} from './review01131-fixture.mjs';
import {createWorkspaceStore} from '../server/workspace-store.mjs';
import {createWorkbenchServer} from '../server.mjs';

const out=path.resolve('outputs/service01131-20261201/review');await fs.mkdir(out,{recursive:true});
const f=await reviewFixture01131(),s=f.state.sessions[0];
s.aiResults.find(d=>d.ruleId==='EC-TEXT').verdict='不符合';
s.aiResults.find(d=>d.ruleId==='EC-TARGET').verdict='无法判定';
const dataDir=await fs.mkdtemp(path.join(out,'workspace-')),store=await createWorkspaceStore({dataDir});
await store.putSource(f.bytes,f.initial.tasks[0].source.name);
await store.save({state:f.initial,catalog:f.catalog,baseRevision:0,mutationId:'synthetic-initial'});
await store.updateAI(()=>({state:f.state,catalog:f.catalog}));await store.close();
let modelCalls=0;
const server=await createWorkbenchServer({dataDir,catalogSeed:null,sceneSeed:null,automaticBuiltinUpgrade:false,modelConfig:{publicConfig:()=>({configured:false,connectionTested:false}),getPrivate:()=>{throw Error('No credentials allowed in this synthetic test');}},arkClient:{inspectEcommerceRow:async()=>{modelCalls++;throw Error('No model call allowed');}}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'C:/Users/42910/AppData/Local/ms-playwright/chromium-1228/chrome-win64/chrome.exe'});
const page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
const ids=()=>page.locator('[data-inline-rule]').evaluateAll(rows=>rows.map(r=>r.dataset.inlineRule));
const tab=filter=>page.locator(`[data-act="result-filter"][data-value="${filter}"]`).click();
const save=async action=>{const response=page.waitForResponse(r=>r.url().endsWith('/api/review')&&r.request().method()==='POST');await page.locator(`[data-act="${action}"]`).click();const r=await response;assert.equal(r.status(),200,await r.text());await page.waitForTimeout(100);};
try{
 await page.goto(origin+'/#review');await page.locator('[data-inline-rule]').first().waitFor();assert.equal((await ids()).length,5);
 await page.locator('[data-act="ui-locale"][data-locale="en"]').click();
 assert.match(await page.locator('.topbar, .top-bar, header').first().innerText().catch(()=>page.locator('body').innerText()),/English/);
 await page.route('**/api/review',route=>route.fulfill({status:400,contentType:'application/json',body:JSON.stringify({error:'合成内部失败：测试文件无法读取',code:'EACCES',diagnosticPath:'D:\\合成测试\\diagnostics.json'})}));
 await page.locator('[data-act="ec-inline-save"]').click();
 await page.waitForFunction(()=>document.querySelector('#toast-root')?.textContent.includes('EACCES'));
 const diagnostic=page.locator('#original-error-diagnostics');await diagnostic.waitFor();assert.equal(await diagnostic.locator('details').getAttribute('open'),null);
 assert.doesNotMatch(await page.locator('#toast-root').innerText(),/[\u3400-\u9fff]/u);assert.match(await page.locator('#toast-root').innerText(),/Access to a local file was denied/);
 await diagnostic.locator('summary').click();assert.match(await diagnostic.innerText(),/EACCES/);assert.match(await diagnostic.innerText(),/合成内部失败/);assert.match(await diagnostic.innerText(),/D:\\合成测试\\diagnostics\.json/);assert.match(await diagnostic.innerText(),/\/api\/review/);
 await page.screenshot({path:path.join(out,'english-original-diagnostics.png'),fullPage:true});
 await diagnostic.locator('summary').click();await page.unroute('**/api/review');await page.locator('[data-act="ui-locale"][data-locale="zh"]').click();
 await tab('人工修改');assert.deepEqual(await ids(),[]);assert.match(await page.locator('.ec-inline-filter-empty').innerText(),/当前没有人工修改记录/);
 await tab('问题项');assert.deepEqual(await ids(),['EC-TEXT']);
 await page.locator('[data-inline-rule="EC-TEXT"]').focus();await page.keyboard.press('1');assert.deepEqual(await ids(),[]);
 await tab('全部');assert.equal((await ids()).length,5);assert.equal(await page.locator('[data-rule="EC-TEXT"][data-verdict="符合"]').getAttribute('aria-pressed'),'true');
 await page.locator('[data-inline-reason="EC-PRIVACY"]').fill('Synthetic hidden note survives filter and save.');
 await tab('人工修改');assert.deepEqual((await ids()).sort(),['EC-PRIVACY','EC-TEXT']);
 await tab('问题项');assert.deepEqual(await ids(),[]);await save('ec-inline-save');
 let doc=await (await fetch(origin+'/api/workspace')).json(),saved=doc.state.sessions.find(row=>row.id===s.id);
 assert.equal(Object.keys(saved.review.drafts).length,5);assert.equal(saved.review.drafts['EC-PRIVACY'].reason,'Synthetic hidden note survives filter and save.');assert.equal(saved.review.drafts['EC-TARGET'].verdict,'无法判定');
 await page.locator('#ec-review-type').selectOption('中评');await page.locator('#ec-review-voc').selectOption('substantive');await page.locator('#ec-review-reason').fill('Synthetic five-star review manually classified as neutral.');await save('ec-classification-save');
 await tab('全部');for(const rule of ['EC-TIME','EC-STEPS','EC-TARGET']){await page.locator(`[data-inline-rule="${rule}"]`).focus();await page.keyboard.press('1');}
 await tab('问题项');assert.deepEqual(await ids(),[]);await page.locator('#ec-review-reason').focus();
 const response=page.waitForResponse(r=>r.url().endsWith('/api/review')&&r.request().method()==='POST');await page.keyboard.press('Control+Enter');assert.equal((await response).status(),200);
 doc=await (await fetch(origin+'/api/workspace')).json();saved=doc.state.sessions.find(row=>row.id===s.id);
 assert.equal(saved.review.status,'已确认');assert.equal(saved.review.classification.evaluationType,'中评');assert.equal(saved.review.classification.vocKind,'substantive');assert.equal(saved.review.classificationHistory.length,1);
 assert.equal(saved.ecommerce.raw[10],'5');assert.deepEqual(saved.aiResults,s.aiResults);assert.equal(saved.review.drafts['EC-PRIVACY'].reason,'Synthetic hidden note survives filter and save.');assert.equal(Object.keys(saved.review.drafts).length,5);
 await page.screenshot({path:path.join(out,'confirmed-filtered-review.png'),fullPage:true});assert.deepEqual(errors,[]);assert.equal(modelCalls,0);
 await fs.writeFile(path.join(out,'browser-verification.json'),JSON.stringify({status:'passed',sourceRating:5,humanType:'中评',humanVoice:'substantive',allChecks:5,issueFilterExcludesUnknown:true,manualFilterExcludesAIAcceptance:true,hiddenDraftPreserved:true,keyboardVerdict:true,keyboardConfirm:true,sourceAndAIAuditPreserved:true,englishErrorCodePreserved:true,originalDiagnosticCollapsedAndReachable:true,diagnosticPathPreserved:true,pageErrors:errors,externalModelCalls:modelCalls},null,2));
 console.log('Review 0.11.31 browser passed');
}catch(error){await fs.writeFile(path.join(out,'browser-failure.txt'),await page.locator('body').innerText());await page.screenshot({path:path.join(out,'browser-failure.png'),fullPage:true});throw error;}
finally{await browser.close();await new Promise(r=>server.close(r));}
