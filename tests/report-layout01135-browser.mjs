import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {sceneReportFixture} from './scene-report-fixtures.mjs';
import {freezeExcellentCaseReferences} from '../server/excellent-case-library.mjs';
const root=path.resolve(process.env.REPORT_LAYOUT_APP_ROOT||'.');
const {buildSceneReportHtml}=await import(pathToFileURL(path.join(root,'public/scene-delivery.mjs')));
const output=path.resolve(process.env.REPORT_LAYOUT_OUTPUT||'outputs/service01135-20261202/report-browser');await fs.mkdir(output,{recursive:true});
const browser=await chromium.launch({headless:true,channel:'msedge'}),results=[];
try{for(const language of ['zh','en']){
 const {snapshot,enrichment,translations}=sceneReportFixture('ecommerce',180,{largeFrozen:true});snapshot.targetLang=language;snapshot.taskCreatedAt='2026-11-19T09:00:00Z';
 for(const [i,r]of snapshot.records.entries()){r.vocKind=i%3===0?'substantive':'none';if(i%3!==0)r.evaluationType='好评正向';enrichment.translations[r.id]={comment:{status:'same',text:r.raw22[8],detectedLanguage:'en',confidence:1},reply:{status:'same',text:r.raw22[9],detectedLanguage:'en',confidence:1}};}
 const cases=Array.from({length:3},(_,i)=>({id:`synthetic-upload-${i}`,title:language==='en'?`Synthetic example ${i+1}`:`合成案例 ${i+1}`,category:language==='en'?'Support':'客服',comment:language==='en'?'How can I change the fitted strap?':'如何更换合适的表带？',reply:language==='en'?'Open the quick-release clasp and fit the matching strap. Contact us for the size guide.':'打开快拆扣并安装匹配的表带，可联系我们获取尺寸说明。',language,uploader:'Synthetic reviewer',uploadedAt:'2026-12-02T00:00:00Z',sourceSha256:'b'.repeat(64)}));
 snapshot.excellentCaseLibrary=freezeExcellentCaseReferences({revision:'synthetic',cases},{language,choose:()=>0});
 enrichment.issueClusters=Array.from({length:3},(_,i)=>({...enrichment.issueClusters[0],label:`Synthetic cause ${i+1}`,action:`Synthetic action ${i+1}`}));
 const html=buildSceneReportHtml(snapshot,enrichment,{language,translations}),file=path.join(output,`ec-${language}.html`);await fs.writeFile(file,html);
 const page=await browser.newPage({viewport:{width:1440,height:1100}}),errors=[],external=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url());});await page.goto(pathToFileURL(file).href);
 assert.equal(await page.locator('.report-section').count(),6);assert.equal(await page.locator('footer,.provenance-strip,.original-ai-audit').count(),0);assert.equal(await page.locator('#overview .stat').count(),4);assert.equal(await page.locator('#overview th').count(),5);assert.equal(await page.locator('#dimensions th').count(),4);assert.equal(await page.locator('.rate-comparison').count(),0);assert.ok((await page.locator('.report-banner').innerText()).includes('W47'));
 assert.equal(await page.locator('#improvements .excellent-library-reference').count(),3);assert.equal(await page.locator('.voc-positive tbody tr').count(),120);assert.equal(await page.locator('.voc-negative tbody tr').count(),60);
 const good=page.locator('.good-case').first();assert.match(await good.innerText(),/Synthetic customer review/);assert.match(await good.innerText(),/Synthetic agent reply/);if(language==='en')assert.equal(await good.locator('.translation,.missing').count(),0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);await page.screenshot({path:path.join(output,`ec-${language}-cover.png`)});for(const id of ['dimensions','cases','improvements'])await page.locator(`#${id}`).screenshot({path:path.join(output,`ec-${language}-${id}.png`)});
 let printed=false;await page.exposeFunction('markPrint',()=>printed=true);await page.evaluate(()=>window.print=()=>window.markPrint());await page.getByRole('button').click();assert.ok(printed);
 await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);await page.screenshot({path:path.join(output,`ec-${language}-mobile.png`)});await page.emulateMedia({media:'print'});await page.pdf({path:path.join(output,`ec-${language}.pdf`),format:'A4',printBackground:true});assert.ok(Buffer.byteLength(html)<2*1024*1024);assert.equal(errors.length,0);assert.equal(external.length,0);
 results.push({language,records:180,positive:120,negative:60,referenceCases:3,bytes:Buffer.byteLength(html),desktopNoOverflow:true,mobileNoOverflow:true,printButton:true,pageErrors:errors,externalRequests:external.length});await page.close();
}}finally{await browser.close();}
await fs.writeFile(path.join(output,'verification.json'),JSON.stringify({status:'passed',syntheticOnly:true,externalModelCalls:0,results},null,2));console.log(JSON.stringify({status:'passed',results}));

