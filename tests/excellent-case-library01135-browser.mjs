import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const root=path.resolve(process.env.REPORT_LAYOUT_APP_ROOT||'.'),output=path.resolve(process.env.EXCELLENT_LIBRARY_OUTPUT||'outputs/service01135-20261202/library-browser');await fs.mkdir(output,{recursive:true});
const {createWorkbenchServer}=await import(pathToFileURL(path.join(root,'server.mjs')));let modelCalls=0;
const dataDir=await fs.mkdtemp(path.join(output,'synthetic-workspace-')),server=await createWorkbenchServer({dataDir,automaticBuiltinUpgrade:false,modelConfig:{publicConfig:()=>({configured:false}),getPrivate:()=>({configured:false,authMode:'none',baseUrl:'http://127.0.0.1:1/v1',model:'synthetic'})},arkClient:{enrichBusinessReport(){modelCalls++;throw new Error('Unexpected model call');}}});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port,doc=await(await fetch(origin+'/api/workspace')).json(),browser=await chromium.launch({headless:true,channel:'msedge'}),results=[];
try{for(const language of ['en','zh']){
 const page=await browser.newPage({viewport:{width:1366,height:900}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/__library-ui',route=>route.fulfill({contentType:'text/html',body:`<!doctype html><html lang="${language}"><body><button id="open">${language==='en'?'Excellent reply library':'优秀回复库'}</button><script type="module">import{openExcellentCaseLibrary}from'/excellent-case-library-ui.mjs';document.querySelector('#open').onclick=()=>openExcellentCaseLibrary({token:${JSON.stringify(doc.token)},language:${JSON.stringify(language)},onSaved:result=>window.saved=result});</script></body></html>`}));
 await page.goto(origin+'/__library-ui');await page.locator('#open').click();const dialog=page.locator('[data-excellent-library-dialog]');await dialog.waitFor();
 const [download]=await Promise.all([page.waitForEvent('download'),page.locator('[data-library-template]').click()]);const file=path.join(output,`${language}-blank.csv`);await download.saveAs(file);assert.match(await fs.readFile(file,'utf8'),/title,category,comment,reply,language/);
 await page.locator('[data-library-upload]').click();await page.waitForFunction(()=>document.querySelector('[data-library-status]').textContent.length>0);
 const rows=[{title:language==='en'?'Synthetic fitted strap':'合成表带案例',category:language==='en'?'Product support':'产品支持',comment:language==='en'?'How do I fit the strap?':'如何安装表带？',reply:language==='en'?'Open the quick-release clasp and insert the fitted strap.':'打开快拆扣，再装入匹配的表带。',language}];
 await page.locator('[data-library-uploader]').fill('Synthetic reviewer');await page.locator('[data-library-file]').setInputFiles({name:`synthetic-${language}.json`,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(rows))});
 const picker=dialog.locator('[data-library-language]');
 assert.equal(await picker.inputValue(),language);
 await picker.selectOption(language==='en'?'zh':'en');
 const warning=page.waitForEvent('dialog').then(async confirmation=>{
  const message=confirmation.message();await confirmation.dismiss();
  assert.match(message,language==='en'?/different language/:/所选语种不一致/);
  assert.match(message,language==='en'?/current report language/:/当前报告语种/);
 });
 await Promise.all([warning,page.locator('[data-library-upload]').click()]);
 await page.waitForFunction(()=>/Not saved|尚未保存/.test(document.querySelector('[data-library-status]').textContent));
 assert.equal(await page.evaluate(()=>window.saved),undefined);
 assert.equal(await dialog.locator('details').count(),results.length);
 await picker.selectOption(language);
 await page.locator('[data-library-upload]').click();await page.waitForFunction(()=>window.saved?.added===1);
 assert.match(await dialog.locator(`[data-library-group="${language}"]`).textContent(),/· 1 /);
 assert.equal(await dialog.locator('details').count(),results.length+1);
 await page.locator('[data-library-upload]').click();await page.waitForFunction(()=>window.saved?.reused===true);assert.equal(await dialog.locator('details').count(),results.length+1);
 await dialog.locator('details').last().locator('summary').click();await page.screenshot({path:path.join(output,`${language}-uploaded.png`)});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});assert.equal(await dialog.count(),0);await page.locator('#open').click();await page.waitForFunction(()=>document.querySelectorAll('[data-library-list] details').length>0);assert.equal(await page.locator('[data-library-list] details').count(),results.length+1);assert.deepEqual(errors,[]);
 results.push({language,uploaded:1,warningAndCancel:true,groupsChecked:true,duplicateReused:true,templateDownloaded:true,persistedOnReopen:true,pageErrors:errors});await page.close();
}}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
assert.equal(modelCalls,0);await fs.writeFile(path.join(output,'verification.json'),JSON.stringify({status:'passed',syntheticOnly:true,externalModelCalls:0,dataDir,results},null,2));console.log(JSON.stringify({status:'passed',results}));

