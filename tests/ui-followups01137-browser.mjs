// Synthetic files, production managers and authenticated trace APIs. No model calls.
import fs from 'node:fs/promises';import path from 'node:path';import assert from 'node:assert/strict';import {pathToFileURL} from 'node:url';import {chromium} from 'playwright';
import {makeRun} from './ui-followups01137-fixtures.mjs';
import {createEcommerceSample} from './system-ec-fixture.mjs';
import {readXlsx,workbook} from '../public/io.mjs';
import {SYSTEM_EC_HEADERS} from '../public/ecommerce-system-source.mjs';
const root=path.resolve(process.env.FOLLOWUPS_APP_ROOT||'.'),out=path.resolve(process.env.FOLLOWUPS_OUTPUT||'outputs/service01137-20261202/browser');await fs.mkdir(out,{recursive:true});
const {createWorkbenchServer}=await import(pathToFileURL(path.join(root,'server.mjs'))),dataDir=await fs.mkdtemp(path.join(out,'workspace-'));
const server=await createWorkbenchServer({dataDir,publicDir:path.join(root,'public'),catalogSeed:null,sceneSeed:null,automaticBuiltinUpgrade:false,modelConfig:{publicConfig:()=>({configured:false}),getPrivate:()=>{throw Error('No model calls allowed');}}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin=`http://127.0.0.1:${server.address().port}`,definition=makeRun();
await server.traces.begin({id:definition.id,taskId:definition.taskId,kind:'synthetic',engine:'native-node',nodes:definition.nodes.map(({id,label})=>({id,label}))});
for(const n of definition.nodes)try{await server.traces.step(definition.id,n.id,n.input,async()=>{if(n.status==='failed')throw Object.assign(Error('synthetic'),{code:'INVALID_OUTPUT',traceOutput:n.output});return n.output;});}catch{}
await server.traces.finish(definition.id,{status:'partial'});
const original=await server.traces.read(definition.id),sheet=(await readXlsx(await createEcommerceSample())).Sheet4;
const bytes=await workbook([{name:'Sheet2',headers:SYSTEM_EC_HEADERS,rows:sheet.slice(1,5).map(r=>{r[4]='Unknown synthetic operator';return r;})}]);
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'C:/Users/42910/AppData/Local/ms-playwright/chromium-1228/chrome-win64/chrome.exe'}),checks=[],errors=[];
try{for(const locale of ['zh','en']){
 const page=await browser.newPage({viewport:{width:1440,height:1050}});page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/synthetic-ui-probe',r=>r.fulfill({contentType:'text/html',body:'<html><head><script src="/vendor/jszip.min.js"></script><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/workflow.css"><link rel="stylesheet" href="/import.css"><link rel="stylesheet" href="/import-flow.css"></head><body><div id="probe"></div></body></html>'}));
 await page.goto(origin+'/synthetic-ui-probe');
 await page.evaluate(async({locale,bytes})=>{
  const {setLocale}=await import('/i18n.mjs');setLocale(locale);const {createEcommerceManager}=await import('/ecommerce-manager.mjs');let dialog;
  window.ec=createEcommerceManager({getDialog:()=>dialog,openDialog:d=>{dialog=d;},renderDialog:()=>paint(),getRuleVersions:()=>[{title:'场景冻结口径',version:'V3.3'}],getSceneConfig:()=>null,download:async(blob,name)=>{window.templateDownload={name,bytes:[...new Uint8Array(await blob.arrayBuffer())]};}});
  const paint=()=>document.querySelector('#probe').innerHTML=ec.dialog(dialog);window.paint=paint;window.dialog=()=>dialog;
  await ec.action('ec-open');ec.change({target:{id:'ec-file',files:[new File([new Uint8Array(bytes)],'synthetic.xlsx')]}});while(dialog.loading)await new Promise(r=>setTimeout(r,10));if(!dialog.parsed?.valid){ec.change({target:{id:"ec-sheet",value:"Sheet2"}});while(dialog.loading)await new Promise(r=>setTimeout(r,10));}paint();
 },{locale,bytes:[...new Uint8Array(bytes)]});
 await page.evaluate(()=>ec.action('ec-template-download'));await page.waitForFunction(()=>window.templateDownload?.bytes?.length);
 const download=await page.evaluate(()=>window.templateDownload),template=await readXlsx(new Uint8Array(download.bytes));
 assert.equal(Object.keys(template).length,2);assert.ok(template[locale==='en'?'Instructions':'填写说明']);assert.equal(template[locale==='en'?'System export':'系统导出'][0][0],locale==='en'?'productId':'展示商品ID');
 await fs.writeFile(path.join(out,locale+'-dialog-debug.json'),JSON.stringify(await page.evaluate(()=>({parsed:dialog().parsed,error:dialog().error,fileName:dialog().fileName,loading:dialog().loading})),null,2));
 const notes=await page.locator('.soft-note.warning').innerText();assert.match(notes,/2–5/);assert.equal(await page.locator('.soft-note.warning li').count(),1);if(locale==='en')assert.doesNotMatch(notes,/[\u3400-\u9fff]/);
 await page.screenshot({path:path.join(out,locale+'-preflight.png'),fullPage:true});
 await page.evaluate(()=>{dialog().step=2;paint();});
 assert.match(await page.locator('#ec-basis-version').innerText(),locale==='en'?/Frozen scenario criteria · V3.3/:/场景冻结口径 · V3.3/);
 assert.match(await page.locator('.soft-note').last().innerText(),locale==='en'?/confirmation is optional/:/确认是可选/);assert.doesNotMatch(await page.locator('.soft-note').last().innerText(),/all judgments require human|所有初判均须/);
 await page.screenshot({path:path.join(out,locale+'-settings.png'),fullPage:true});
 await page.evaluate(async()=>{
  const {createWorkflowManager}=await import('/workflow-manager.mjs'),workspace=await(await fetch('/api/workspace')).json();
  const repaint=()=>document.querySelector('#probe').innerHTML=wf.render();window.downloaded=null;
  window.wf=createWorkflowManager({getToken:()=>workspace.token,onChange:repaint,pollMs:100,download:async blob=>window.downloaded=JSON.parse(await blob.text())});
  document.querySelector('#probe').addEventListener('click',event=>{const button=event.target.closest('[data-act]');if(button)void wf.handleAction(button.dataset.act,button);});await wf.open('synthetic-task');repaint();
 });
 const group=page.locator('[data-retry-group]').first();assert.equal(await group.locator('[aria-expanded]').getAttribute('aria-expanded'),'false');assert.equal(await group.locator('[data-act="workflow-node"]:visible').count(),0);assert.match(await group.innerText(),locale==='en'?/Retried successfully/:/重试已成功/);assert.equal(await page.locator('.workflow-retry-group.failed').count(),1);
 await page.screenshot({path:path.join(out,locale+'-retry-collapsed.png'),fullPage:true});
 await group.locator('[data-act="workflow-retry-toggle"]').click();await page.locator('[data-act="workflow-refresh"]').click();await page.waitForTimeout(250);assert.equal(await group.locator('[aria-expanded]').getAttribute('aria-expanded'),'true');
 await page.locator('[data-act="workflow-node"][data-id="r0-a1-cap-pre-ecommerceClassification-1-validation"]').click();await page.locator('.workflow-snapshot').last().locator('summary').click();assert.match(await page.locator('.workflow-detail').innerText(),/SQE-SYNTHETIC/);assert.equal(await page.locator('.workflow-detail .form-error').count(),0);
 await page.screenshot({path:path.join(out,locale+'-retry-details.png'),fullPage:true});
 await page.locator('[data-act="workflow-export"]').click();await page.waitForFunction(()=>window.downloaded);assert.deepEqual(await page.evaluate(()=>downloaded),original);
 if(locale==='en'){const text=await page.locator('#probe').evaluate(root=>{const clone=root.cloneNode(true);clone.querySelectorAll('[data-business-original]').forEach(n=>n.remove());return clone.innerText||clone.textContent;});assert.doesNotMatch(text,/[\u3400-\u9fff]/);}
 await page.evaluate(()=>wf.stop());await page.close();checks.push({locale,preflightGrouped:true,frozenLabel:true,policyAccurate:true,retryCollapsed:true,detailsPreserved:true,exportExact:true});
 }assert.deepEqual(errors,[]);const proof={status:'passed',externalModelCalls:0,checks,errors};await fs.writeFile(path.join(out,'verification.json'),JSON.stringify(proof,null,2));console.log(JSON.stringify(proof));
}finally{await browser.close();await new Promise(r=>server.close(r));}
