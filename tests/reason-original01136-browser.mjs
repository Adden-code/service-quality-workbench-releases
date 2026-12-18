// Local Chromium + production app; synthetic API only, no model or workspace writes.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {chromium} from 'playwright';
import {reviewFixture} from './ui-i18n01124-fixture.mjs';
import {fixture as nativeFixture} from './native-language-stage2-fixture.mjs';
import {nativeAssurance} from '../server/native-language-execution.mjs';
import {sessionDisplayFields} from '../public/session-display-fields.mjs';
import {clientBuild} from '../public/build-identity.mjs';

const root=path.resolve('public'),out=path.resolve('../outputs/service01136-20261202/reason');
await fs.mkdir(out,{recursive:true});
const server=http.createServer(async(req,res)=>{try{
 const file=path.resolve(root,'.'+decodeURI(req.url.split('?')[0]));if(!file.startsWith(root+path.sep))throw Error('outside');
 res.setHeader('Content-Type',file.endsWith('.mjs')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');res.end(await fs.readFile(file));
}catch{res.statusCode=404;res.end('Not found');}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'C:/Users/42910/AppData/Local/ms-playwright/chromium-1228/chrome-win64/chrome.exe'});
const fixture=reviewFixture('ecommerce'),mixed='The customer describes a product defect: “สินค้าชำรุด”.',version=JSON.parse(await fs.readFile('package.json','utf8')).productVersion;
fixture.state.sessions=fixture.state.sessions.slice(0,1);const row=fixture.state.sessions[0],task=fixture.state.tasks[0];task.sessionIds=[row.id];
row.sceneCapabilities.outputs.ecommerceClassification.reason=mixed;
row.aiResults=row.expectedRuleIds.map(ruleId=>({ruleId,reason:mixed,verdict:'不符合',evidence:[1],referenceIds:[],confidence:.9}));
const before=JSON.stringify(fixture),jobs=new Map(),calls=[],errors=[],unexpected=[],checks=[];let mode='blocked',unblock;
let gate=new Promise(resolve=>unblock=resolve);
const page=await browser.newPage({locale:'en-GB',viewport:{width:1440,height:1100}});page.setDefaultTimeout(12000);page.on('pageerror',e=>errors.push(e.message));
await page.route('**/*',async route=>{
 const req=route.request(),url=new URL(req.url());if(url.origin!==origin){unexpected.push(req.url());await route.abort();return;}if(!url.pathname.startsWith('/api/')){await route.continue();return;}
 const method=req.method();calls.push({method,path:url.pathname});let body,status=200;
 if(url.pathname==='/api/workspace')body={initialized:true,revision:1,token:'synthetic-token',productVersion:version,state:fixture.state,catalog:fixture.catalog};
 else if(url.pathname==='/api/build-info')body=clientBuild;
 else if(url.pathname==='/api/model/config')body={configured:true,keyConfigured:false,baseUrl:'http://127.0.0.1:1/v1',model:'synthetic-only',authMode:'none',timeoutMs:120000};
 else if(url.pathname==='/api/translation-jobs'&&method==='GET')body={jobs:[]};
 else if(url.pathname==='/api/translation-jobs'&&method==='POST'){
  if(mode==='blocked')await gate;
  if(mode==='failed'){status=503;body={error:'Synthetic unavailable translation'};}
  else{const input=req.postDataJSON(),fields=sessionDisplayFields(row,task),job={...input,id:input.jobId,status:'completed'};jobs.set(job.id,{job,sourceSnapshot:{fields},translations:fields.map(f=>({...f,sourceText:f.text,status:'translated',text:input.targetLang==='en'?'The customer describes a damaged product.':'用户描述产品损坏。'}))});body={job};}
 }else if(url.pathname.startsWith('/api/translation-jobs/')){const entry=jobs.get(url.pathname.split('/')[3]);if(!entry){status=404;body={error:'Synthetic job not found'};}else body=url.pathname.endsWith('/result')?entry:{job:entry.job};}
 else if(url.pathname==='/api/import-drafts')body={items:[]};
 else if(url.pathname==='/api/report-jobs')body={jobs:[]};
 else{unexpected.push(method+' '+url.pathname);status=501;body={error:'Unexpected synthetic API'};}
 await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
});
async function visibleOriginal(lang,status){
 const classification=page.locator('.classification-ai-reason').first(),rule=page.locator('.ai-reason-preview').first();
 for(const target of [classification,rule]){
  await target.locator(`[data-reason-status="${status}"]`).waitFor();
  assert.ok((await target.innerText()).includes(mixed));assert.equal(await target.locator('[data-business-original]').innerText(),mixed);
  assert.equal(await target.locator('details').count(),0);assert.match(await target.innerText(),lang==='en'?/Original reason \(English\/Thai\)/:/原始理由（英语\/泰语）/);
 }
 checks.push({language:lang,status,classificationVisible:true,ruleReasonVisible:true});
}
try{
 await page.goto(origin+'/index.html');await page.getByRole('heading',{name:'Overview',exact:true}).waitFor();
 await page.locator('.nav-link[data-page="tasks"]').click();await page.locator('[data-act="task-review"][data-id="T"]').click();
 for(const lang of ['en','zh']){
  if(lang==='zh'){mode='blocked';gate=new Promise(resolve=>unblock=resolve);await page.locator('[data-act="ui-locale"][data-locale="zh"]').click();}
  await visibleOriginal(lang,'loading');mode='failed';unblock();await visibleOriginal(lang,'failed');
  await page.screenshot({path:path.join(out,lang+'-visible-original.png'),fullPage:true});
  await page.locator('.classification-ai-reason').first().scrollIntoViewIfNeeded();await page.screenshot({path:path.join(out,lang+'-classification-original.png'),fullPage:true});
  mode='completed';await page.locator('[data-act="reason-translation-retry"]').first().click();
  const explanation=page.locator('.classification-ai-reason').first();await explanation.locator('[data-reason-status="translated"]').waitFor();
  assert.equal(await explanation.locator('[data-business-original]').textContent(),mixed);checks.push({language:lang,status:'translated',originalRetained:true});
 }
 // Native mismatches use the same actual DOM rendering with frozen contracts.
 for(const lang of ['en','zh']){
  const f=nativeFixture(lang),text=lang==='en'?'用户描述产品损坏。':mixed,result={reason:text,verdict:'不符合'};result.languageValidation=nativeAssurance(result,f.context);
  const snapshot=JSON.stringify({task:f.task,result});
  const html=await page.evaluate(async({lang,task,result})=>{const {setLocale}=await import('/i18n.mjs');const {reasonContent}=await import('/reason-translation.mjs');setLocale(lang,{storage:null});const div=document.createElement('div');div.id='native-reason-test';div.innerHTML=reasonContent(result.reason,{task,result});document.body.replaceChildren(div);return div.innerHTML;},{lang,task:f.task,result});
  assert.match(html,/data-reason-status="native-mismatch"/);assert.equal(await page.locator('#native-reason-test [data-business-original]').innerText(),text);assert.equal(await page.locator('#native-reason-test details').count(),0);assert.equal(JSON.stringify({task:f.task,result}),snapshot);checks.push({language:lang,status:'native-mismatch',originalVisible:true});
 }
 assert.equal(JSON.stringify(fixture),before);assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
 assert.deepEqual(calls.filter(c=>c.method!=='GET'&&c.path!=='/api/translation-jobs'),[]);
 await fs.writeFile(path.join(out,'browser-verification.json'),JSON.stringify({status:'passed',syntheticOnly:true,externalModelCalls:0,productionAppNavigation:true,workspaceUnmodified:true,checks,calls,errors,unexpected},null,2));
 console.log(`Reason original browser: ${checks.length} checks passed; no external calls or workspace writes.`);
}catch(error){await fs.writeFile(path.join(out,'browser-failure.txt'),await page.locator('body').innerText());await page.screenshot({path:path.join(out,'browser-failure.png'),fullPage:true});throw error;
}finally{mode='failed';unblock();await browser.close();await new Promise(resolve=>server.close(resolve));}
