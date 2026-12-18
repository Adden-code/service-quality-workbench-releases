import test from 'node:test';
import assert from 'node:assert/strict';
import {setLocale} from '../public/i18n.mjs';
import {originalReasonLabel} from '../public/original-reason.mjs';
import {reasonText,reasonContent,reasonTranslationNotice,clearReasonTranslations,createReasonTranslationController} from '../public/reason-translation.mjs';
import {sessionDisplayFields} from '../public/session-display-fields.mjs';
import {nativeAssurance} from '../server/native-language-execution.mjs';
import {fixture} from './native-language-stage2-fixture.mjs';
import {classificationReviewForm} from '../public/ecommerce-classification-review.mjs';

const mixed='The customer describes a product defect: “สินค้าชำรุด”.';
const makeRow=reason=>({id:'REASON-SYNTHETIC',taskId:'REASON-TASK',ecommerce:{raw:Array(22).fill('')},aiExecution:{status:'failed'},aiResults:[{ruleId:'EC-TEXT',reason,verdict:'不符合'}],review:{status:'待审核',drafts:{},history:[]},sceneCapabilities:{outputs:{ecommerceClassification:{status:'completed',reason,value:{evaluationType:'差评',vocKind:'substantive'}}}}});
test.beforeEach(()=>clearReasonTranslations());
test.afterEach(()=>{clearReasonTranslations();setLocale('zh',{storage:null});});

test('original labels identify mixed English and Thai and localize the label without guessing ambiguous Latin prose',()=>{
 assert.equal(originalReasonLabel(mixed,'en'),'Original reason (English/Thai)');
 assert.equal(originalReasonLabel(mixed,'zh'),'原始理由（英语/泰语）');
 assert.equal(originalReasonLabel('สินค้าชำรุด','en'),'Original reason (Thai)');
 assert.equal(originalReasonLabel('Resolved','en'),'Original reason (Language unverified)');
 assert.equal(originalReasonLabel('用户描述产品缺陷。','en'),'Original reason (Chinese)');
});

for(const lang of ['en','zh'])test(`${lang}: pending, loading and failed rule/classification reasons are immediately visible and preserve saved verdicts`,async()=>{
 setLocale(lang,{storage:null});const row=makeRow(mixed),before=JSON.stringify(row);let release;
 const client={list:()=>new Promise(resolve=>release=()=>resolve({jobs:[]})),create:async()=>{throw Error('Synthetic offline translation');}};
 const controller=createReasonTranslationController({client,autoPoll:false});
 try{
  const check=status=>{
   const html=reasonContent(mixed);assert.match(html,new RegExp(`data-reason-status="${status}"`));
   assert.ok(html.includes(mixed));assert.match(html,/data-business-original[^>]*>/);assert.doesNotMatch(html,/<details/);
   assert.ok(reasonText(mixed,lang).includes(mixed));assert.ok(classificationReviewForm(row).includes(mixed));
   assert.match(html,lang==='en'?/Original reason \(English\/Thai\)/:/原始理由（英语\/泰语）/);
  };
  check('pending');const work=controller.ensure(row,{lang});check('loading');await new Promise(resolve=>setImmediate(resolve));release();await work;check('failed');
  assert.match(reasonTranslationNotice(row),lang==='en'?/Original reasons remain visible/:/原始理由已直接显示/);
  assert.doesNotMatch(reasonTranslationNotice(row),/collapsed audit/);assert.equal(JSON.stringify(row),before);
 }finally{controller.stop();}
});

test('successful translations supplement the original audit and mismatched source snapshots never replace the original',async()=>{
 setLocale('en',{storage:null});const row=makeRow(mixed),before=JSON.stringify(row);let job,valid=false;
 const client={list:async()=>({jobs:[]}),get:async()=>({job}),create:async input=>({job:job={...input,id:input.jobId,status:'completed'}}),result:async()=>({job,sourceSnapshot:{fields:valid?sessionDisplayFields(row):[{id:'unrelated',text:'unrelated'}]},translations:sessionDisplayFields(row).map(f=>({...f,sourceText:f.text,status:'translated',text:'The customer describes a damaged product.'}))})};
 const controller=createReasonTranslationController({client,autoPoll:false});
 try{
  await controller.ensure(row);assert.ok(reasonText(mixed,'en').includes(mixed));assert.match(reasonContent(mixed),/data-reason-status="failed"/);
  valid=true;await controller.ensure(row,{retry:true});assert.equal(reasonText(mixed,'en'),'The customer describes a damaged product.');
  assert.match(reasonContent(mixed),/data-reason-status="translated"/);assert.ok(!reasonContent(mixed).includes(mixed));assert.equal(JSON.stringify(row),before);
 }finally{controller.stop();}
});

for(const language of ['en','zh'])test(`${language}: native mismatch and unverified prose remain visible without changing assurance or using translation jobs`,async()=>{
 const f=fixture(language);setLocale(language,{storage:null});
 for(const text of [language==='en'?'用户描述产品缺陷。':mixed,'สินค้าชำรุด','Resolved <script>bad()</script>']){
  const result={ruleId:'SYNTHETIC',reason:text,verdict:'不符合'};result.languageValidation=nativeAssurance(result,f.context);
  const row={...makeRow(text),aiResults:[result]},before=JSON.stringify({row,task:f.task});let calls=0;
  const controller=createReasonTranslationController({client:new Proxy({},{get:()=>async()=>{calls++;throw Error('No native translation allowed');}}),autoPoll:false});
  try{
   const html=reasonContent(text,{task:f.task,result});assert.match(html,/data-reason-status="native-(mismatch|uncertain)"/);
   assert.doesNotMatch(html,/<details|<script>/);assert.ok(reasonText(text,language,{task:f.task,result}).includes(text));assert.match(html,/data-business-original/);
   await controller.ensure(row,{task:f.task,lang:language});assert.equal(calls,0);assert.equal(JSON.stringify({row,task:f.task}),before);
  }finally{controller.stop();}
 }
});
