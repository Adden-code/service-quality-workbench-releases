import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {classificationReportFixture} from './ec-report-distribution01136-fixtures.mjs';
import {buildSceneReportHtml} from '../public/scene-delivery.mjs';
import {buildBusinessReportHtml} from '../public/business-report.mjs';
import {ecReportTypeDistribution} from '../public/ec-report-distribution.mjs';

const output=path.resolve('outputs/service01136-20261202/distribution');await fs.mkdir(output,{recursive:true});
const browser=await chromium.launch({headless:true,channel:'msedge'}),results=[];
try{for(const configured of [false,true])for(const language of ['zh','en']){
 const {snapshot,enrichment,translations}=classificationReportFixture(configured),name=`${configured?'configured':'legacy'}-${language}`;
 const html=(configured?buildSceneReportHtml:buildBusinessReportHtml)(snapshot,enrichment,{language,translations}),file=path.join(output,`${name}.html`);await fs.writeFile(file,html);
 const page=await browser.newPage({viewport:{width:1440,height:1100}}),errors=[],external=[];
 page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(/^https?:/.test(request.url()))external.push(request.url());});await page.goto(pathToFileURL(file).href);
 const table=page.locator('.ec-type-distribution');assert.equal(await table.count(),1);assert.equal(await table.locator('tbody').count(),3);assert.equal(await table.locator('tbody tr').count(),11);
 assert.deepEqual(await table.locator('tbody th').allTextContents(),language==='en'?['Positive reviews3 records · 27.3%','Neutral reviews4 records · 36.4%','Negative reviews4 records · 36.4%']:['好评3 条 · 27.3%','中评4 条 · 36.4%','差评4 条 · 36.4%']);
 assert.equal(await page.locator('.voc-positive tbody tr').count(),3);assert.equal(await page.locator('.voc-negative tbody tr').count(),5);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);await table.screenshot({path:path.join(output,`${name}-distribution.png`)});
 await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
 await page.emulateMedia({media:'print'});await page.pdf({path:path.join(output,`${name}.pdf`),format:'A4',printBackground:true});
 assert.equal(errors.length,0);assert.equal(external.length,0);results.push({name,total:11,groups:ecReportTypeDistribution(snapshot).groups.map(({type,count})=>({type,count})),positive:3,negative:5,invalid:3,desktopNoOverflow:true,mobileNoOverflow:true,pageErrors:errors,externalRequests:external.length});await page.close();
}}finally{await browser.close();}
await fs.writeFile(path.join(output,'verification.json'),JSON.stringify({status:'passed',syntheticOnly:true,externalModelCalls:0,results},null,2));console.log(JSON.stringify({status:'passed',results}));
