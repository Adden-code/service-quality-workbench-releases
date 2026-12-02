import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {parseClassificationWire} from '../server/scene-output-repair.mjs';
import {parseSceneCapability,executeSceneCapabilities} from '../server/scene-capabilities.mjs';
import {createArkClient,EMPTY_RESPONSE_MAX_ATTEMPTS} from '../server/ark-client.mjs';
import {createWorkflowTraceStore} from '../server/workflow-traces.mjs';
import {defaultScenePackage,resolveSceneRuntime} from '../public/scene-configuration.mjs';
import {fixture,ruleBody} from './native-language-stage2-fixture.mjs';
import {rawSession,rawBasis,rawWire,inspectionAt} from './raw-contract-r16-fixtures.mjs';

const config={model:'synthetic',baseUrl:'http://127.0.0.1:9/v1',authMode:'none'};
const source='แบตเตอรี่ใช้งานไม่ได้ — synthetic fixture only.';
const input={capability:'ecommerceClassification',rating:5,blocks:[{id:'turn-1',text:source,role:'customer'}]};
const classification=()=>({status:'completed',value:{polarity:'negative',vocKind:'substantive'},confidence:.95,reason:'The customer reports that the battery does not work.',evidence:[{blockId:'turn-1',quote:source,start:0,end:source.length}]});
const envelope=(content,completion_tokens=40)=>new Response(JSON.stringify({id:'synthetic-request',model:'synthetic',usage:{completion_tokens},choices:[{finish_reason:'stop',message:{content}}]}));
const classificationFixture=()=>{const p=defaultScenePackage({id:'SYNTHETIC',name:'Synthetic',engine:'ecommerce'});p.configuration.executionMode='configured';p.configuration.capabilities=[{key:'ecommerceClassification',phase:'pre',dependsOn:[]}];return{session:{id:'SYNTHETIC-1',turns:[{id:1,role:'customer',text:source}],ecommerce:{raw:Array.from({length:22},(_,i)=>i===10?'5':'')}},snapshot:{configuration:p.configuration,runtime:resolveSceneRuntime(p.configuration,{}),taxonomy:null}};};

test('01134 removes punctuation-only extra members only from complete classifications, preserving names and values',()=>{
 const b=classification();b[' )']=0;b.value['!?']={nested:['original',2]};b.evidence[0][':']=false;
 const wire=JSON.stringify(b),r=parseSceneCapability(wire,input);
 assert.deepEqual(r.value,{...classification().value,evaluationType:'好评负向'});
 assert.equal(r.reason,b.reason);assert.equal(r.evidence[0].quote,source);assert.equal(r.coercion.requiresHumanReview,true);
 assert.deepEqual(r.coercion.changes.map(c=>[c.originalKey,c.originalValue]),[[' )',0],['!?',{nested:['original',2]}],[':',false]]);
 for(const change of r.coercion.changes){assert.equal(change.action,'remove');assert.equal(wire.slice(change.source.start,change.source.end),change.source.token);}
 const fixed=parseClassificationWire(wire);assert.deepEqual(parseClassificationWire(JSON.stringify(fixed.body)).changes,[]);
});

test('01134 erased names, missing required fields, semantic unknowns and invalid values remain rejected',()=>{
 for(const missing of ['status','value','confidence','reason','evidence']){
  const b=classification();b[' )']=b[missing];delete b[missing];assert.throws(()=>parseSceneCapability(JSON.stringify(b),input),e=>e.code==='INVALID_OUTPUT');
 }
 const destroyed=classification();destroyed[':0,']=destroyed.reason;delete destroyed.reason;
 for(const b of [destroyed,{...classification(),metadata:0},{...classification(),reasonText:'extra'},{...classification(),' ':0},{...classification(),reason:'',' )':0},{...classification(),confidence:4,' )':0}])assert.throws(()=>parseSceneCapability(JSON.stringify(b),input),e=>e.code==='INVALID_OUTPUT');
 const wire=JSON.stringify({...classification(),' )':0});assert.throws(()=>parseClassificationWire(wire.replace('" )":0','" )":0," )":1')),e=>e.diagnostic.reasonCode==='duplicate_key');
});

for(const native of [false,true])for(const method of ['inspect','inspectEcommerceRow','inspectRaw'])test(`01134 ${native?'native':'legacy'} ${method} removes unknown optional field references with audit`,async()=>{
 const f=fixture('en'),raw=method==='inspectRaw',session=raw?rawSession():{...f.session,contextFields:[{key:'real',label:'Actual field',type:'text',value:'original',source:{sheet:'synthetic',row:2,column:'A'}}]},basis=raw?rawBasis():f.basis;
 let original,calls=0;
 const client=createArkClient({fetchImpl:async(_u,options)=>{
  if(++calls===1)return envelope('{}',2);
  const data=JSON.parse(JSON.parse(options.body).messages[1].content);
  const body=raw?rawWire(session):ruleBody(data,'en');
  for(const row of body.results){row.verdict=native?'PASS':'符合';row.fieldEvidence=raw?['invented']:['real','invented'];}
  original=structuredClone(body);return envelope(JSON.stringify(body));
 }});
 // Raw's native context needs its own frozen rule and policy material.
 const context=raw?{...f.context,rules:new Map(basis.rules.map(r=>[r.id,{id:r.id,version:r.version,clauses:[{clauseId:'pass',text:'Follow the policy.'},{clauseId:'fail',text:'Break the policy.'},{clauseId:'exception',text:'Evidence unavailable.'}]}])),frozen:{...f.context.frozen,selected:[...f.context.frozen.selected.filter(m=>m.kind!=='rule'&&m.kind!=='policy'),...basis.policies.map(p=>({kind:'policy',id:p.id,version:p.version,title:p.title,clauses:p.sections.map(s=>({clauseId:s.id,text:s.text}))}))]}}:f.context;
 context.clauses={...context.clauses,'inspection.ecommerce':'Inspect the synthetic ecommerce reply.','inspection.ecommerce-policy':'Use the supplied frozen policy.','inspection.raw':'Inspect the synthetic source cell.'};
 const answer=await client[method]({config,session,basis,inspectionAt,outputLanguage:'en',...(native?{nativeContext:context}:{})});
 assert.equal(calls,2);assert.equal(answer.transportRetry.attempts[0].reasonCode,'empty_object');
 for(const [i,result]of answer.results.entries()){
  assert.deepEqual(result.fieldEvidence,raw?[]:['real']);assert.equal(result.reason,original.results[i].reason);
  assert.deepEqual(result.evidenceQuotes.map(q=>q.quote),original.results[i].evidenceQuotes.map(q=>q.quote));
  assert.equal(result.coercion.requiresHumanReview,true);assert.equal(result.coercion.changes[0].originalKey,'invented');
 }
});

for(const [content,tokens,reason]of [['{}',2,'empty_object'],[' ',0,'empty_content'],['""',2,'empty_string'],[JSON.stringify(classification()),4,'tiny_completion']])test(`01134 ${reason} retries before validation without changing the validation budget`,async()=>{
 let calls=0;const nodes=[];
 const client=createArkClient({fetchImpl:async()=>++calls===1?envelope(content,tokens):envelope(JSON.stringify(classification()))});
 const result=await executeSceneCapabilities({...classificationFixture(),config,client,retryDelayMs:0,trace:{step:async(id,data,op)=>{const value=await op();nodes.push({id,data,value});return value;}}});
 assert.equal(result.outputs.ecommerceClassification.attempts,1);assert.equal(calls,2);
 assert.equal(nodes.filter(n=>n.id.endsWith('validation')).length,1);
 const model=nodes.find(n=>n.id.endsWith('model'));assert.equal(model.value.transportRetry.attempts[0].content,content);assert.equal(model.value.transportRetry.attempts[0].reasonCode,reason);
});

test('01134 transport exhaustion is bounded and cannot consume three classification validation rounds',async()=>{
 let calls=0,validations=0;
 const client=createArkClient({fetchImpl:async()=>{calls++;return envelope('{}',2);}});
 const result=await executeSceneCapabilities({...classificationFixture(),config,client,retryDelayMs:0,trace:{step:async(id,_data,op)=>{if(id.endsWith('validation'))validations++;return op();}}});
 assert.equal(calls,EMPTY_RESPONSE_MAX_ATTEMPTS);assert.equal(validations,0);assert.equal(result.outputs.ecommerceClassification.errorCode,'EMPTY_RESPONSE');
 assert.equal(result.outputs.ecommerceClassification.transportRetry.exhausted,true);
 assert.equal(result.outputs.ecommerceClassification.transportRetry.attempts.length,3);
});

test('01134 transport retries preserve correction attempts after malformed semantic JSON',async()=>{
 const sequence=['{}',JSON.stringify({...classification(),reasonText:'unsupported'}),'',JSON.stringify(classification())];let calls=0;
 const client=createArkClient({fetchImpl:async()=>envelope(sequence[calls++])});
 const result=await executeSceneCapabilities({...classificationFixture(),config,client,retryDelayMs:0});
 assert.equal(result.outputs.ecommerceClassification.attempts,2);assert.equal(result.outputs.ecommerceClassification.status,'completed');assert.equal(calls,4);
});

test('01134 connectivity OK is not retried for a legitimate tiny completion',async()=>{
 let calls=0;const client=createArkClient({fetchImpl:async()=>{calls++;return envelope('OK',1);}});
 assert.equal((await client.test({config})).text,'连接成功');assert.equal(calls,1);
});

test('01134 abort immediately stops empty transport retries',async()=>{
 let calls=0;const aborter=new AbortController();
 const client=createArkClient({fetchImpl:async()=>{calls++;aborter.abort();return envelope('{}',2);}});
 await assert.rejects(client.inspectSceneCapability({config,input,signal:aborter.signal}),e=>e.code==='ABORTED');assert.equal(calls,1);
});

test('01134 seven synthetic Thai-source repairs persist original model responses and coercion across restart',async()=>{
 const out=path.resolve('outputs/service01134-20261202/gateway-repair');await fs.mkdir(out,{recursive:true});const dir=await fs.mkdtemp(path.join(out,'traces-'));
 let store=await createWorkflowTraceStore({dataDir:dir});const summary=[];
 try{
  for(let i=0;i<7;i++){
   const b=classification();if(i<3)b[[' )',':','!?'][i]]={synthetic:i};else if(i===3){b['/status']=b.status;delete b.status;}
   const wire=JSON.stringify(b),id='synthetic-thai-'+i;await store.begin({id,taskId:'SYNTHETIC',engine:'synthetic',kind:'classification',nodes:['model','validation']});let calls=0;
   const client=createArkClient({fetchImpl:async()=>{calls++;return calls===1&&i>=4?envelope(i===4?'{}':i===5?'':wire,i===6?4:2):envelope(wire);}});
   const result=await client.inspectSceneCapability({config,input,trace:{step:(node,data,op)=>store.step(id,node,data,op)}});
   await store.finish(id,{status:'completed'});summary.push({id,status:result.status,calls,wire,changes:result.coercion?.changes??[]});
  }
  await store.close();store=await createWorkflowTraceStore({dataDir:dir});
  for(const item of summary){const run=await store.read(item.id),model=run.nodes.find(n=>n.id==='model'),validation=run.nodes.find(n=>n.id==='validation');assert.equal(model.output.content,item.wire);assert.equal(validation.status,'completed');assert.deepEqual(validation.output.coercion?.changes??[],item.changes);if(item.calls===2)assert.equal(model.output.transportRetry.attempts.length,1);}
  await fs.writeFile(path.join(out,'seven-row-synthetic-verification.json'),JSON.stringify({syntheticOnly:true,externalModelCalls:0,rows:7,failed:0,results:summary},null,2));
 }finally{await store.close();}
});

test('01134 successful and rejected rule repairs retain original responses and removal audits after trace restart',async()=>{
 const out=path.resolve('outputs/service01134-20261202/gateway-repair');await fs.mkdir(out,{recursive:true});const dir=await fs.mkdtemp(path.join(out,'rule-traces-'));
 let store=await createWorkflowTraceStore({dataDir:dir});const originals=new Map();
 try{
  for(const raw of [false,true])for(const valid of [false,true]){
   const id=`field-${raw?'raw':'structured'}-${valid?'valid':'invalid'}`,f=fixture('en'),session=raw?rawSession():f.session,basis=raw?rawBasis():f.basis;
   const body=raw?rawWire(session):{results:[{ruleId:basis.rules[0].id,verdict:'符合',reason:'The agent provides the requested product information.',referenceIds:[],evidence:[2],evidenceQuotes:[{turnId:2,role:session.turns[1].role,quote:session.turns[1].text}],confidence:.95,conflictsWith:[]}]};
   body.results[0].fieldEvidence=['invented-context'];if(!valid)body.results[0].confidence=2;
   const wire=JSON.stringify(body);originals.set(id,{wire,valid});await store.begin({id,taskId:'SYNTHETIC',engine:'synthetic',kind:'inspection',nodes:['model','validation']});
   const client=createArkClient({fetchImpl:async()=>envelope(wire)}),operation=()=>client[raw?'inspectRaw':'inspect']({config,session,basis,inspectionAt,trace:{step:(node,data,op)=>store.step(id,node,data,op)}});
   if(valid)await operation();else await assert.rejects(operation(),e=>e.code==='INVALID_OUTPUT');
   await store.finish(id,{status:valid?'completed':'failed'});
  }
  await store.close();store=await createWorkflowTraceStore({dataDir:dir});
  for(const [id,{wire,valid}]of originals){const run=await store.read(id),model=run.nodes.find(n=>n.id==='model'),validation=run.nodes.find(n=>n.id==='validation');assert.equal(model.output.content,wire);assert.equal(validation.input.content,wire);const coercion=valid?validation.output.results[0].coercion:validation.output.coercion;assert.equal(coercion.requiresHumanReview,true);assert.equal(coercion.changes[0].original,'invented-context');}
 }finally{await store.close();}
});
