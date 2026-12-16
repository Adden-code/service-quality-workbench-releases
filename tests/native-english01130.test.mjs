import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {publishedFixture,sourceRow} from './v21-runtime-fixtures.mjs';
import {syntheticMaterial,nativePolicy} from './native-language-fixture.mjs';
import {modelEnvelope,config} from './native-language-stage2-fixture.mjs';
import {defaultScenePackage,resolveSceneRuntime} from '../public/scene-configuration.mjs';
import {nativePilotPromptDraft} from '../server/native-language-prompt-draft.mjs';
import {freezeNativeLanguage,freezeTaskLanguageContract,languageHash,authorizePilotMaterial} from '../server/native-language-materials.mjs';
import {nativeSourceConfiguration} from '../server/native-language-execution.mjs';
import {NATIVE_LANGUAGE_VALIDATOR} from '../public/native-language-validation.mjs';
import {createArkClient} from '../server/ark-client.mjs';
import {createReportJobs} from '../server/report-jobs.mjs';
import {createBusinessDeliverySnapshot,buildBusinessDeliveryXlsx} from '../public/business-delivery.mjs';
import {buildBusinessReportHtml} from '../public/business-report.mjs';
import {createReportLocale} from '../public/report-locale.mjs';
import {readXlsx} from '../public/io.mjs';

const evidence=path.resolve('../outputs/service01130-20261201/english-delivery');
const missingHistory='The historical human judgment in the source table has no specific issue description.';
function fixture(language='en',{emptyComment=false}={}){
 const scene='电商评论回复',base=publishedFixture([sourceRow({row:3,type:'好评正向'}),sourceRow({row:4,type:'好评负向'})]);
 const task=base.state.tasks[0],basis=task.basisSnapshot,pkg=defaultScenePackage({id:scene,name:'Synthetic EC',engine:'ecommerce'},basis);
 pkg.configuration.executionMode='configured';pkg.configuration.inspectionLanguage=language;pkg.template.renderMode='configured';pkg.template.groupBy='agent';
 const snapshot={configuration:pkg.configuration,template:pkg.template,runtime:resolveSceneRuntime(pkg.configuration,{outputLanguages:[language]},'Synthetic delivery'),taxonomy:null,exceptions:[],basis};
 const raw=(kind,id,source,ids)=>({...syntheticMaterial(kind,id),scene,version:String(source?.version||'V1.0'),...(source?{sourceHash:languageHash(source)}:{}),shared:{applicabilityIds:[],exceptionIds:[],dependencyIds:[],parameterRefs:[]},locales:{zh:{title:'合成材料',scope:'合成范围'},en:{title:'Synthetic '+id,scope:'Synthetic acceptance source'}},clauses:ids.map(clauseId=>({clauseId,kind:'instruction',locales:{zh:'合成测试依据。',en:'Synthetic source evidence for this test.'}}))});
 const template=raw('template',pkg.template.id,pkg.template,['title',...pkg.template.sections.map(s=>'section.'+s.key),...pkg.template.columnGroups.map(g=>'group.'+g.id),...pkg.template.columns.map(c=>'column.'+c.id)]);
 for(const clause of template.clauses)clause.locales.en='Synthetic '+clause.clauseId;
 const materials=[raw('glossary','EC-GLOSSARY',null,['terms']),raw('policy','NATIVE-CONFIG',nativeSourceConfiguration(snapshot),['configuration']),...basis.rules.map(r=>raw('rule',r.id,r,['pass','fail','exception'])),...basis.policies.map(p=>raw('policy',p.id,p,p.sections.map(s=>s.id))),template,nativePilotPromptDraft(scene)].map(m=>authorizePilotMaterial(m,{actor:'SYNTHETIC TEST',reason:'Synthetic fixture only; no business material approval.',authorizationId:'synthetic-01130',at:'2026-12-01T00:00:00Z'}));
 const frozen=freezeNativeLanguage(nativePolicy(language),{materials,promptId:'EC-NATIVE-PROMPTS',glossaryId:'EC-GLOSSARY',languageValidatorVersion:NATIVE_LANGUAGE_VALIDATOR});
 base.state.tasks[0]=freezeTaskLanguageContract({...task,name:'Synthetic English report',executionSnapshot:snapshot},nativePolicy(language),frozen);
 for(const [index,s]of base.state.sessions.entries()){
  s.ecommerce.raw[8]=index?'赠品没有收到。 SYNTHETIC-ISSUE':'产品很好。 SYNTHETIC-PRAISE';s.ecommerce.raw[9]='客服原文。 SYNTHETIC-REPLY';s.ecommerce.raw[11]='Synthetic agent';s.ecommerce.raw[21]='';
  if(index&&emptyComment)s.ecommerce.raw[8]='';
  for(let i=15;i<=20;i++)s.ecommerce.raw[i]='Pass';
  s.aiExecution={status:'completed',runId:'synthetic-inspection'};
  s.aiResults=basis.rules.map(r=>({ruleId:r.id,verdict:index&&r.id==='EC-TARGET'?'不符合':'符合',reason:language==='en'?(index&&r.id==='EC-TARGET'?'The agent does not address the specific customer request.':'The agent answers the customer request with specific information.'):'客服回应用户的具体诉求。',evidence:[2],referenceIds:[]}));
  // A VOC analysis is only displayed when the task has an actual classified voice.
  s.sceneCapabilities={outputs:{ecommerceClassification:{status:'completed',value:{
   evaluationType:index?'好评负向':'好评正向',polarity:index?'negative':'positive',vocKind:index?'substantive':'none'
  }}}};
  s.review={status:'待审核',reviewer:'Synthetic reviewer',drafts:{},history:[]};
 }
 return{...base,task:base.state.tasks[0],frozen};
}
async function delivery(t,language='en',options={}){
 const f=fixture(language,options),requests=[];await fs.mkdir(evidence,{recursive:true});const dir=await fs.mkdtemp(path.join(evidence,'synthetic-'));
 const client=createArkClient({fetchImpl:async(_url,fetchOptions)=>{
  const body=JSON.parse(fetchOptions.body),data=JSON.parse(body.messages[1].content);requests.push({system:body.messages[0].content,...data});const input=data.input;
  assert.ok(data.kind,'Report creation must never invoke inspection');
  const en=language==='en';let answer;
  if(data.kind==='translation')answer={items:input.items.map(i=>({id:i.id,isTargetLanguage:!en,detectedLanguage:'zh',translation:en?'The customer asks for the missing gift and the agent provides a response.':i.text,confidence:0.99}))};
  else if(data.kind==='issueClusters')answer={clusters:[{label:options.wrongCluster?'赠品与配件缺失':en?'Missing response to the gift request':'未回应赠品诉求',summary:en?'The agent does not address the missing gift reported by the customer.':'客服未回应用户报告的赠品缺失问题。',memberIds:input.records.map(r=>r.id),action:en?'The agent should check the missing gift and explain the next action.':'客服应核实赠品缺失并解释下一步处理。'}]};
  else if(data.kind==='voc')answer={items:input.records.map(r=>({id:r.id,valid:true,scene:'MISSING_ACCESSORIES',painPoint:en?'The customer did not receive the gift included with the product.':'用户未收到产品附带的赠品。',reason:en?'The customer describes a specific missing gift in the original comment.':'用户原文明确说明赠品缺失。',evidenceQuote:r.comment}))};
  else if(data.kind==='caseHighlights')answer={cases:input.candidates.slice(0,input.limit).map(r=>({id:r.id,score:5,commentary:en?'The agent provides a specific response to the customer request.':'客服对用户诉求提供了具体回应。',quote:r.reply}))};
  else throw new Error('Unexpected report request: '+data.kind);
  return modelEnvelope(answer);
 }});
 const store={read:async()=>({revision:1,state:structuredClone(f.state)}),readNativeMaterial:async()=>structuredClone(f.frozen)};
 const service=await createReportJobs({dataDir:dir,store,modelConfig:{getPrivate:()=>({...config,timeoutMs:30000})},client,retryDelayMs:0});
 t.after(async()=>{await service.close();assert.ok(dir.startsWith(evidence+path.sep));await fs.rm(dir,{recursive:true,force:true});});
 const before=JSON.stringify(f.state);await service.create({jobId:'synthetic-native-'+language,taskId:f.task.id,conclusionMode:'ai'});await service.waitForIdle();const result=await service.getResult('synthetic-native-'+language);
 assert.equal(result.job.status,options.wrongCluster?'completed_with_warnings':'completed',JSON.stringify(result.job));assert.equal(JSON.stringify(f.state),before,'Delivery must preserve original verdicts and reasons');
 return{...f,...result,requests,service,dir};
}

test('native English report requests carry the frozen target language and never rerun inspection',async t=>{
 const f=await delivery(t),native=f.requests.filter(r=>r.kind!=='translation');assert.deepEqual(new Set(native.map(r=>r.kind)),new Set(['issueClusters','voc','caseHighlights']));
 for(const request of native){assert.equal(request.contract,'native-report-v1');assert.equal(request.contentLanguage,'en');assert.equal(request.targetLang,'en');assert.doesNotMatch(request.system,/\p{Script=Han}/u);}
 assert.ok(native.find(r=>r.kind==='voc').input.records[0].comment.includes('赠品没有收到。'));
 assert.equal(f.enrichment.issueClusters[0].label,'Missing response to the gift request');
 await assert.rejects(f.service.create({jobId:'wrong-language',taskId:f.task.id,targetLang:'xx'}),{code:'INVALID_OUTPUT_LANGUAGE'});
});

test('native English HTML and Excel localize program enums and fixed history notes while retaining original audit',async t=>{
 const f=await delivery(t),before=JSON.stringify({snapshot:f.snapshot,enrichment:f.enrichment}),locale=createReportLocale(f.snapshot,f.enrichment),html=buildBusinessReportHtml(f.snapshot,f.enrichment,{language:'en'}),xlsx=await buildBusinessDeliveryXlsx(f.snapshot,f.enrichment,{language:'en'}),sheets=await readXlsx(xlsx);
 assert.equal(locale.display('符合'),'Pass');assert.equal(locale.display('不符合'),'Fail');assert.equal(locale.display('赠品与配件缺失'),'Missing gifts and accessories');
 assert.ok(f.snapshot.records.flatMap(r=>r.historical).every(r=>r.reason===missingHistory));
 const main=html.replace(/<details class="original-ai-audit"[\s\S]*?<\/details>/g,'').replace(/<div class="original">[\s\S]*?<\/div>/g,'');
 assert.match(main,/Missing gifts and accessories/);assert.match(main,/Missing response to the gift request/);assert.doesNotMatch(main,/>符合<|>不符合<|赠品与配件缺失|原表历史人工结论未附具体问题说明/);
 // Explicit source/identifier exclusions: a Han-script quote or immutable ID
 // is not a generated-English defect. Never strip arbitrary CJK wholesale.
 let prose=main;for(const source of [...f.snapshot.records.flatMap(r=>r.raw22),...f.snapshot.sceneAudit.flatMap(r=>[r.agent,r.product]),f.snapshot.executionSnapshot.configuration.id,f.snapshot.executionSnapshot.template.id].filter(Boolean))prose=prose.split(source).join('[SOURCE]');
 assert.deepEqual(prose.match(/.{0,24}\p{Script=Han}.{0,35}/gu)||[],[]);
 const business=sheets['All business columns'];assert.ok(business.flat().includes('Pass'));assert.ok(business.flat().includes('Fail'));assert.doesNotMatch(JSON.stringify(business),/符合|不符合/);
 const audit=sheets['Original AI Audit'];assert.ok(audit.flat().includes(missingHistory));assert.ok(sheets['Full audit trail'].flat().includes('The agent does not address the specific customer request.'));
 assert.ok(sheets['Original data 1'].flat().includes('赠品没有收到。 SYNTHETIC-ISSUE'));
 assert.doesNotMatch(JSON.stringify(sheets),/原表历史人工结论未附具体问题说明/);
 assert.equal(JSON.stringify({snapshot:f.snapshot,enrichment:f.enrichment}),before);
 await fs.writeFile(path.join(evidence,'native-en.html'),html);await fs.writeFile(path.join(evidence,'native-en.xlsx'),xlsx);await fs.writeFile(path.join(evidence,'native-en-requests.json'),JSON.stringify(f.requests,null,2));
});

test('Chinese frozen task keeps program notes and enum display in Chinese',async t=>{
 const f=await delivery(t,'zh'),locale=createReportLocale(f.snapshot,f.enrichment);assert.equal(locale.language,'zh');assert.equal(locale.display('符合'),'符合');assert.equal(locale.display('赠品与配件缺失'),'赠品与配件缺失');
 assert.ok(f.snapshot.records.flatMap(r=>r.historical).every(r=>r.reason==='原表历史人工结论未附具体问题说明。'));
 assert.match(buildBusinessReportHtml(f.snapshot,f.enrichment,{language:'zh'}),/<html lang="zh-CN"/);
});

test('English fixed note is generated locally without changing original human issue or legacy Chinese snapshots',()=>{
 const f=fixture(),native=structuredClone(f.state);delete native.tasks[0].executionSnapshot;
 const snapshot=createBusinessDeliverySnapshot(native,{taskId:f.task.id,targetLang:'en'});assert.ok(snapshot.records[0].historical.every(r=>r.reason===missingHistory));
 const source=structuredClone(native);source.sessions[0].ecommerce.raw[21]='原始人工问题。';const withIssue=createBusinessDeliverySnapshot(source,{taskId:f.task.id,targetLang:'en'});assert.equal(withIssue.records[0].raw22[21],'原始人工问题。');assert.equal(source.sessions[0].ecommerce.raw[21],'原始人工问题。');
});

test('wrong-language native cluster label is retained in attempt audit and never adopted as an English result',async t=>{
 const f=await delivery(t,'en',{wrongCluster:true}),node=f.job.nodes.find(n=>n.kind==='issueClusters');assert.equal(node.status,'failed');assert.equal(node.attempts,2);assert.equal(f.enrichment.issueClusters.length,0);
 const audit=await f.service.getNode(f.job.id,node.id);assert.ok(JSON.stringify(audit).includes('赠品与配件缺失'));assert.ok(JSON.stringify(audit).includes('language_unverified'));
 assert.ok(f.requests.every(r=>r.kind));
});

test('empty-comment VOC notice is generated in English locally without a VOC request',async t=>{
 const f=await delivery(t,'en',{emptyComment:true});assert.ok(!f.requests.some(r=>r.kind==='voc'));assert.equal(f.enrichment.vocItems[0].reason,'The comment is empty; no specific issue can be classified.');
 assert.equal(createReportLocale(f.snapshot,f.enrichment).display(f.enrichment.vocItems[0].reason),f.enrichment.vocItems[0].reason);
});



for(const language of ['en','zh'])test('01144 native '+language+' cross-language report preserves analysis and translates only the display',async t=>{
 const {createTranslationJobs}=await import('../server/translation-jobs.mjs');
 const f=await delivery(t,language),targetLang=language==='en'?'zh':'en',before=JSON.stringify(f.snapshot),requested=[];
 const synthetic=targetLang==='en'?'The reply addresses the specific customer request.':'回复已说明具体问题。';
 const client={async enrichBusinessReport({kind,input}){
  assert.equal(kind,'translation');assert.equal(input.targetLang,targetLang);requested.push(...input.items.map(v=>v.text));
  return {items:input.items.map(({id,text})=>({id,translation:synthetic,isTargetLanguage:false,detectedLanguage:language}))};
 }};
 const jobs=await createTranslationJobs({dataDir:f.dir,reportJobs:f.service,modelConfig:{getPrivate:()=>({...config,timeoutMs:30000})},client,retryDelayMs:0});
 try{
  const job=await jobs.create({jobId:'cross-translation-'+language,source:{kind:'report',jobId:f.job.id},targetLang});
  await jobs.waitForIdle();const result=await jobs.getResult(job.id);
  const original=language==='en'?'The agent does not address the specific customer request.':'客服回应用户的具体诉求。';
  assert.ok(requested.includes(original));assert.ok(result.translations.some(x=>x.sourceText===original&&x.text===synthetic));
  const options={language:targetLang,translations:result.translations,translationJob:result.job};
  const report=buildBusinessReportHtml(f.snapshot,f.enrichment,options);
  assert.ok(report.includes(targetLang==='en'?'<html lang="en"':'<html lang="zh-CN"'));
  assert.ok(report.includes(synthetic));assert.ok(!report.includes(original));assert.equal(JSON.stringify(f.snapshot),before);
  assert.equal(f.job.nativeLanguage,language);
 }finally{await jobs.close();}
});
