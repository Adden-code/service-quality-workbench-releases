import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {verifiedEnglishProse} from '../public/translation-language.mjs';
import {reasonText,reasonContent,reasonTranslationNotice,createReasonTranslationController,clearReasonTranslations} from '../public/reason-translation.mjs';
import {setLocale} from '../public/i18n.mjs';
import {createTranslationJobs} from '../server/translation-jobs.mjs';
import {prepareReportEnrichment,parseReportEnrichment} from '../server/report-enrichment.mjs';
import {reportVocSceneLabel} from '../public/report-locale.mjs';
import {buildBusinessReportHtml} from '../public/business-report.mjs';
import {buildBusinessDeliveryXlsx} from '../public/business-delivery.mjs';
import {buildSceneReportHtml} from '../public/scene-delivery.mjs';
import {readXlsx} from '../public/io.mjs';
import {reportFixture} from './business-report-fixtures.mjs';
import {sceneReportFixture} from './scene-report-fixtures.mjs';

const english='The agent provides the information requested by the customer.';
const spanish='El agente no explica los pasos para resolver el problema.';
const evidenceDir=path.resolve('outputs/service01131-20261201/output-repair/english-display');
const scenes=[['产品质量','Product quality'],['兼容性与功能','Compatibility and features'],['赠品与配件缺失','Missing gifts and accessories'],['售后/退换货','After-sales and returns'],['物流配送','Delivery'],['客服响应','Customer service'],['价格','Price'],['其他','Other']];

test('01131 reliable English bypasses loading and API calls; foreign and ambiguous Latin prose never does',async()=>{
 clearReasonTranslations();setLocale('en',{storage:null});let calls=0;const controller=createReasonTranslationController({client:new Proxy({},{get:()=>async()=>{calls++;throw new Error('Unexpected API access');}}),autoPoll:false});
 const row={id:'S',taskId:'T',aiResults:[{ruleId:'R',reason:english}]},before=JSON.stringify(row);
 try{
  assert.equal(verifiedEnglishProse(english),true);assert.equal(reasonText(english,'en'),english);assert.match(reasonContent(english),/data-reason-status="original"/);assert.equal(reasonTranslationNotice(row), '');
  await controller.ensure(row,{lang:'en'});await controller.ensure(row,{lang:'en',retry:true});controller.ensureNext([row],{lang:'en'});assert.equal(calls,0);assert.equal(JSON.stringify(row),before);
  for(const text of [spanish,'Merci pour votre aide.','The agent 客服 gives information.','Acme','Warranty resolved','Hola','Customer']){assert.equal(verifiedEnglishProse(text),false,text);assert.match(reasonText(text,'en'),/Translation pending/,text);}
 }finally{controller.stop();clearReasonTranslations();setLocale('zh',{storage:null});}
});

test('01131 legacy pending/failed translation records cannot hide already-English reasons on reconstruction',async()=>{
 for(const status of ['paused','completed_with_warnings','running']){
  clearReasonTranslations();let calls=0;const row={id:'S',taskId:'T',aiResults:[{ruleId:'R',reason:english}]};
  const controller=createReasonTranslationController({client:{list:async()=>{calls++;return{jobs:[{id:'OLD',targetLang:'en',status}]};},result:async()=>{calls++;throw new Error('Old unavailable result');}},autoPoll:false});
  try{await controller.ensure(row,{lang:'en'});assert.equal(reasonText(english,'en'),english);assert.equal(calls,0);}finally{controller.stop();}
 }
 clearReasonTranslations();
});

test('01131 mixed legacy display jobs only request foreign prose, validate exact English passthrough and survive restart',async()=>{
 await fs.mkdir(evidenceDir,{recursive:true});const dataDir=await fs.mkdtemp(path.join(evidenceDir,'mixed-'));
 const row={id:'S',taskId:'T',aiResults:[{ruleId:'EN',reason:english},{ruleId:'ES',reason:spanish}]},doc={revision:11,state:{tasks:[{id:'T'}],sessions:[row]},catalog:{}},before=JSON.stringify(doc),requests=[];
 const options={dataDir,store:{read:async()=>structuredClone(doc)},modelConfig:{getPrivate:()=>({baseUrl:'http://127.0.0.1:9',model:'SYNTHETIC',authMode:'none',configured:true})},client:{async enrichBusinessReport({input}){requests.push(input);return{items:input.items.map(item=>({id:item.id,translation:'The agent does not explain the steps to resolve the issue.',isTargetLanguage:false,detectedLanguage:'es'}))};}},maxAttempts:1,retryDelayMs:0};
 let service=await createTranslationJobs(options);
 try{
  const source={kind:'session-display',taskId:'T',sessionId:'S'};await service.create({jobId:'mixed',source,targetLang:'en'});await service.waitForIdle();let result=await service.getResult('mixed');
  assert.equal(result.job.status,'completed');assert.deepEqual(requests.flatMap(r=>r.items.map(i=>i.text)),[spanish]);assert.deepEqual(result.translations.find(t=>t.sourceText===english),{id:'aiResults.EN.reason',sourceText:english,text:english,status:'same'});
  assert.equal(result.sourceSnapshot.fields.length,2);await service.close();service=await createTranslationJobs(options);result=await service.getResult('mixed');assert.equal(result.translations.find(t=>t.sourceText===english).text,english);assert.equal(JSON.stringify(doc),before);
  const prepared=prepareReportEnrichment('translation',{targetLang:'en',items:[{id:'en',text:english}]});assert.equal(parseReportEnrichment(JSON.stringify({items:[{id:'en',translation:english,isTargetLanguage:true,detectedLanguage:'en'}]}),prepared).items[0].translation,english);
  await fs.writeFile(path.join(evidenceDir,'mixed-job.json'),JSON.stringify({syntheticOnly:true,externalModelCalls:0,requests,result},null,2));
 }finally{await service.close();}
});

test('01131 all-English display jobs complete without a model and keep exact source bytes',async()=>{
 await fs.mkdir(evidenceDir,{recursive:true});const dataDir=await fs.mkdtemp(path.join(evidenceDir,'same-'));let calls=0;
 const row={id:'S',taskId:'T',aiResults:[{ruleId:'R',reason:english}]},service=await createTranslationJobs({dataDir,store:{read:async()=>({revision:1,state:{tasks:[{id:'T'}],sessions:[row]},catalog:{}})},modelConfig:{getPrivate:()=>({baseUrl:'http://127.0.0.1:9',model:'SYNTHETIC',authMode:'none',configured:false})},client:{async enrichBusinessReport(){calls++;throw new Error('Must stay offline');}},retryDelayMs:0});
 try{await service.create({jobId:'same-only',source:{kind:'session-display',taskId:'T',sessionId:'S'},targetLang:'en'});await service.waitForIdle();const result=await service.getResult('same-only');assert.equal(calls,0);assert.equal(result.job.status,'completed');assert.equal(result.job.nodes[0].notApplicable,true);assert.equal(result.translations[0].text,english);}finally{await service.close();}
});

test('01131 VOC enum labels map by report language with explicit unknown fallback',()=>{
 for(const [zh,en]of scenes){assert.equal(reportVocSceneLabel(zh,'en',()=>{throw new Error('Model translation should not be needed');}),en);assert.equal(reportVocSceneLabel(zh,'zh'),zh);}
 assert.equal(reportVocSceneLabel('强烈负面情绪','en'),'Strong negative sentiment');
 assert.equal(reportVocSceneLabel('模型新增分类','en',()=> '[Untranslated: English translation unavailable]'),'[Untranslated: English translation unavailable]');
});

test('01131 legacy HTML/Excel and configured HTML show English VOC enums while retaining raw audit values',async()=>{
 await fs.mkdir(evidenceDir,{recursive:true});const {snapshot,enrichment}=reportFixture(),base=structuredClone(snapshot.records[1]);
 snapshot.records=scenes.map(([scene],i)=>({...structuredClone(base),id:'VOC-'+i,sourceRow:i+3,evaluationType:'好评负向'}));
 enrichment.vocItems=scenes.map(([scene],i)=>({id:'VOC-'+i,valid:true,scene,painPoint:'Synthetic customer issue',reason:'The customer reports an issue.',evidenceQuote:'评论'}));enrichment.excellentCases=[];enrichment.issueClusters=[];
 const before=JSON.stringify({snapshot,enrichment}),html=buildBusinessReportHtml(snapshot,enrichment,{language:'en'}),xlsx=await buildBusinessDeliveryXlsx(snapshot,enrichment,{language:'en'}),tables=await readXlsx(xlsx),analysis=tables['Business Analysis'];
 for(const [zh,en]of scenes){assert.ok(html.includes(`<td>${en}</td>`),en);assert.ok(analysis.some(row=>row[2]==='scene'&&row[3]===en),en);assert.ok(tables['Original AI Audit'].flat().includes(zh),zh);}
 assert.equal(JSON.stringify({snapshot,enrichment}),before);
 const configured=sceneReportFixture('ecommerce',8);configured.enrichment.vocItems=scenes.map(([scene],i)=>({id:configured.snapshot.records[i].id,valid:true,scene,painPoint:'Synthetic customer issue',evidenceQuote:'What is the warranty?'}));
 const frozen=JSON.stringify(configured),configuredEn=buildSceneReportHtml(configured.snapshot,configured.enrichment,{language:'en'}),configuredZh=buildSceneReportHtml(configured.snapshot,configured.enrichment,{language:'zh'});
 for(const [zh,en]of scenes){assert.ok(configuredEn.includes(`<td>${en}</td>`),en);assert.ok(configuredZh.includes(`<td>${zh}</td>`),zh);}assert.equal(JSON.stringify(configured),frozen);
 await fs.writeFile(path.join(evidenceDir,'voc-en.html'),html);await fs.writeFile(path.join(evidenceDir,'voc-en.xlsx'),xlsx);await fs.writeFile(path.join(evidenceDir,'voc-configured-en.html'),configuredEn);
});
