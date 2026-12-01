import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {parseClassificationWire} from '../server/scene-output-repair.mjs';
import {parseSceneCapability,prepareSceneCapability,executeSceneCapabilities,SCENE_CLASSIFICATION_CORRECTION_CONTRACT} from '../server/scene-capabilities.mjs';
import {createArkClient} from '../server/ark-client.mjs';
import {createWorkflowTraceStore} from '../server/workflow-traces.mjs';
import {defaultScenePackage,resolveSceneRuntime} from '../public/scene-configuration.mjs';

const evidenceDir=path.resolve('outputs/service01131-20261201/output-repair');
const text='😀 Synthetic source: battery fails. "status": ".completed." مرحبا';
const input={capability:'ecommerceClassification',rating:5,blocks:[{id:'turn-1',text,role:'customer'}]};
const config={model:'synthetic-Qwen-V36-27B',baseUrl:'http://127.0.0.1:9/v1',authMode:'none'};
const body=()=>({status:'completed',value:{polarity:'negative',vocKind:'substantive'},confidence:'0.95',reason:'The customer reports that the battery does not work.',evidence:[{blockId:'turn-1',quote:text,start:0,end:text.length}]});
const parse=b=>parseSceneCapability(typeof b==='string'?b:JSON.stringify(b),input);
const decorated=()=>({'.status.':'.completed.','"value"':{'.polarity.':'“negative”',"'vocKind'":'`substantive`'},confidence:'0.95',reason:body().reason,evidence:[{'"blockId"':'turn-1','.quote.':text,start:0,end:text.length}]});
const invalid=fn=>assert.throws(fn,e=>e.code==='INVALID_OUTPUT');
const envelope=content=>new Response(JSON.stringify({model:config.model,choices:[{finish_reason:'stop',message:{content}}]}));
const fixture=()=>{const p=defaultScenePackage({id:'SYNTHETIC',name:'Synthetic',engine:'ecommerce'});p.configuration.executionMode='configured';p.configuration.capabilities=[{key:'ecommerceClassification',phase:'pre',dependsOn:[]}];return{session:{id:'SYNTHETIC-1',turns:[{id:1,role:'customer',text}],ecommerce:{raw:Array.from({length:22},(_,i)=>i===10?'5':'')}},snapshot:{configuration:p.configuration,runtime:resolveSceneRuntime(p.configuration,{}),taxonomy:null}};};

test('01131 repairs identifiable schema keys and paired enum shells while preserving all prose and quotes',()=>{
 const original=decorated(),before=JSON.stringify(original),content=' \n```json\n'+before+'\n``` \t';
 const repaired=parse(content),plain=parse(body());
 assert.deepEqual({...repaired,coercion:undefined},{...plain,coercion:undefined});assert.equal(JSON.stringify(original),before);
 assert.equal(repaired.reason,original.reason);assert.equal(repaired.evidence[0].quote,text);assert.equal(repaired.coercion.requiresHumanReview,true);
 assert.equal(repaired.coercion.changes.length,9);
 for(const change of repaired.coercion.changes){assert.ok(change.path.startsWith('$'));assert.ok(change.original);assert.ok(change.repaired);assert.equal(change.normalized,change.repaired);if(change.source)assert.equal(content.slice(change.source.start,change.source.end),change.source.token);}
 assert.deepEqual(repaired.coercion.changes.find(c=>c.path==='$.status'),{field:'status',path:'$.status',original:'.completed.',repaired:'completed',normalized:'completed',method:'schema-enum-paired-shell',reasonCode:'schema-enum-paired-shell'});
});

test('01131 supports only complete known enum values wrapped in bounded paired shells',()=>{
 for(const [left,right]of [['.','.'],['"','"'],["'","'"],['`','`'],['“','”'],['‘','’']]){
  const b=body();b.status=left+'completed'+right;b.value.polarity=left+'negative'+right;b.value.vocKind=left+'substantive'+right;
  assert.equal(parse(b).status,'completed');assert.equal(parse(b).value.polarity,'negative');
 }
 for(const status of ['completed.','.completed',' completed ','xcompletedx','.completed.extra.','.“completed”.extra','.....completed.....','“completed“','completed|uncertain','COMPLETED','status']){const b=body();b.status=status;invalid(()=>parse(b));}
 const uncertain=body();uncertain.status='.uncertain.';uncertain.value=null;uncertain.evidence=[];assert.equal(parse(uncertain).value,null);
});

test('01131 never invents erased keys, reorders fields into meaning, translates aliases or strips prose',()=>{
 for(const key of ['>',':','','stat','STATUS','Status','状态','sta.tus','prefix.status','status.extra',' status ','[status]','.....status.....']){
  const b=body();delete b.status;b[key]='completed';invalid(()=>parse(b));
 }
 for(const b of [{':':'status',value:body().value,confidence:.95,reason:body().reason,evidence:body().evidence},{validation:{status:'completed'},valid:true},{...body(),metadata:{}},{...body(),'.polarity.':'negative'},{...decorated(),value:body().value}])invalid(()=>parse(b));
 const b=body();b.reason='.completed. "status" : "negative"';assert.equal(parse(b).reason,b.reason);
 assert.throws(()=>parseSceneCapability(JSON.stringify({'.status.':'completed',value:{siteId:'A'},confidence:.9,reason:'Synthetic reason',evidence:body().evidence}),{...input,capability:'site',sites:[{id:'A'}]}));
});

test('01131 rejects exact duplicates, escaped-name duplicates and normalization collisions before values are lost',()=>{
 const source=JSON.stringify(body());
 for(const wire of [source.replace('"status":','"status":"uncertain","status":'),source.replace('"status":','"\\u0073tatus":"uncertain","status":'),source.replace('"polarity":','"polarity":"positive","polarity":'),source.replace('"quote":','"quote":"lost","quote":'),source.replace('"status":','".status.":"completed","status":'),source.replace('"status":','".status.":"completed","\\\"status\\\"":'),source.replace('"polarity":','".polarity.":"positive","polarity":')])invalid(()=>parse(wire));
 assert.equal(parseClassificationWire(source.replace('"status"','"\\u0073tatus"')).changes.length,0);
});

test('01131 structural repair rejects missing required members and leaves ordinary locator recovery intact',()=>{
 for(const key of ['status','value','confidence','reason','evidence']){const b=body();delete b[key];invalid(()=>parse(b));}
 for(const key of ['polarity','vocKind']){const b=decorated();b['"value"']=body().value;delete b['"value"'][key];invalid(()=>parse(b));}
 for(const key of ['blockId','quote','start','end']){const b=decorated();b.evidence=body().evidence;delete b.evidence[0][key];invalid(()=>parse(b));}
 const ordinary=body();delete ordinary.evidence[0].start;assert.equal(parse(ordinary).evidence[0].locatorRepair.method,'unique-exact');
 const b=decorated();b.evidence[0].extra='ambiguous';invalid(()=>parse(b));
});

test('01131 does not relax confidence, enum combinations, unsafe names, JSON grammar or evidence validation',()=>{
 for(const confidence of ['high','1.1','NaN','0x1',null]){const b=decorated();b.confidence=confidence;invalid(()=>parse(b));}
 for(const [polarity,vocKind]of [['invalid','substantive'],['positive','strong-negative'],['negative','unsupported'],['.unknown.','none']]){const b=decorated();b['"value"']={polarity,vocKind};invalid(()=>parse(b));}
 for(const wire of ['{""status"":"completed"}','{“status”:"completed"}',JSON.stringify(decorated())+',','prefix '+JSON.stringify(decorated()),JSON.stringify(decorated()).replace('"confidence":','"__proto__":{},"confidence":')])invalid(()=>parse(wire));
 const b=decorated();b.evidence[0]['.quote.']='missing source text';assert.throws(()=>parse(b),e=>e.validationReason==='evidence_unverified'&&e.unverifiedCandidate.origin==='unverified'&&e.unverifiedCandidate.coercion.changes.length>0&&e.traceOutput.coercion.changes.length>0);
 const ordinary=body();ordinary.evidence[0].start='100';ordinary.evidence[0].end='120';const r=parse(ordinary);assert.equal(r.evidence[0].quote,text);assert.equal(r.evidence[0].locatorRepair.method,'unique-exact');assert.equal(r.confidence,.95);
 const semantic=decorated();semantic['"value"']={polarity:'positive',vocKind:'substantive'};assert.equal(parse(semantic).coercion.changes.at(-1).reasonCode,'substantive-negative-content');
});

test('01131 rejects oversized/deep/complex input within explicit scanner bounds',()=>{
 invalid(()=>parse(' '.repeat(1_000_001)));
 invalid(()=>parse('{"value":'+'['.repeat(26)+'0'+']'.repeat(26)+'}'));
 invalid(()=>parse('{"value":['+'0,'.repeat(20_001)+'0]}'));
 const b=body();b.reason='x'.repeat(100_001);assert.throws(()=>parse(b));
 const within=body();within.reason='x'.repeat(99_999);assert.equal(parse(within).reason.length,99_999);
});

test('01131 valid parser output is unchanged and schema repair is idempotent',()=>{
 const source=JSON.stringify(body()),first=parseClassificationWire(source);assert.deepEqual(first.body,body());assert.deepEqual(first.changes,[]);
 const repair=parseClassificationWire(JSON.stringify(decorated())),second=parseClassificationWire(JSON.stringify(repair.body));assert.deepEqual(second.body,repair.body);assert.deepEqual(second.changes,[]);
});

test('01131 synthetic adapter preserves original and repaired fields in persisted node history across restart',async()=>{
 await fs.mkdir(evidenceDir,{recursive:true});const dataDir=await fs.mkdtemp(path.join(evidenceDir,'trace-'));let store=await createWorkflowTraceStore({dataDir});
 const contents=[JSON.stringify(decorated()),JSON.stringify({...decorated(),confidence:'high'})],results=[];let calls=0;
 const client=createArkClient({fetchImpl:async()=>{calls++;return envelope(contents[calls-1]);}});
 try{
  for(let i=0;i<2;i++){
   const id='synthetic-repair-'+i;await store.begin({id,taskId:'SYNTHETIC',engine:'synthetic',kind:'classification',nodes:['model','validation']});
   const options={input,config,trace:{step:(node,data,op)=>store.step(id,node,data,op)}};
   if(i===0)results.push(await client.inspectSceneCapability(options));else await assert.rejects(client.inspectSceneCapability(options));
   await store.finish(id,{status:i===0?'completed':'failed'});
  }
  await store.close();store=await createWorkflowTraceStore({dataDir});
  for(let i=0;i<2;i++){const run=await store.read('synthetic-repair-'+i),model=run.nodes.find(n=>n.id==='model'),validation=run.nodes.find(n=>n.id==='validation');assert.equal(model.output.content,contents[i]);assert.equal(validation.status,i===0?'completed':'failed');assert.ok(validation.output.coercion.changes.every(c=>c.original&&c.repaired&&c.path&&c.method));}
  assert.equal(results[0].status,'completed');assert.equal(calls,2);await fs.writeFile(path.join(evidenceDir,'node-history-evidence.json'),JSON.stringify({syntheticOnly:true,externalModelCalls:0,stubCalls:calls,dataDir},null,2));
 }finally{await store.close();}
});

test('01131 correction retries demand classification JSON rather than reports; irrecoverable keys exhaust the existing budget',async()=>{
 const requests=[];const client=createArkClient({fetchImpl:async(_u,options)=>{requests.push(JSON.parse(options.body));return envelope(JSON.stringify({'>':'completed',value:body().value,confidence:.95,reason:body().reason,evidence:body().evidence}));}});
 const output=await executeSceneCapabilities({...fixture(),config,client,retryDelayMs:0});
 assert.equal(output.outputs.ecommerceClassification.status,'failed');assert.equal(output.outputs.ecommerceClassification.attempts,3);assert.equal(requests.length,3);
 assert.ok(requests[1].messages[0].content.includes(SCENE_CLASSIFICATION_CORRECTION_CONTRACT));assert.ok(requests[2].messages[0].content.includes(SCENE_CLASSIFICATION_CORRECTION_CONTRACT));
 assert.match(prepareSceneCapability(input,{code:'INVALID_OUTPUT'}).messages[0].content,/Do not return a validation report/);
 let calls=0;const successful=createArkClient({fetchImpl:async()=>{calls++;return envelope(calls===1?'{"validationReport":{"valid":true}}':JSON.stringify(decorated()));}});
 const recovered=await executeSceneCapabilities({...fixture(),config,client:successful,retryDelayMs:0});assert.equal(recovered.outputs.ecommerceClassification.status,'completed');assert.equal(recovered.outputs.ecommerceClassification.attempts,2);assert.equal(calls,2);
});

test('01131 native runtime retry adds the classification contract while frozen messages remain unchanged',async()=>{
 const nativeContext={language:'en',clauses:{'capability.ecommerceClassification':'Synthetic frozen classification instruction.','context':'Use source evidence only.','retry':'Return a complete replacement.','program.capability-failed':'Synthetic capability failed.'},execution:{selectedMaterialHash:'SYNTHETIC'},attempt:2,maxAttempts:3};
 const before=structuredClone(nativeContext),requests=[];const client=createArkClient({fetchImpl:async(_u,options)=>{requests.push(JSON.parse(options.body));return envelope(JSON.stringify(decorated()));}});
 const result=await client.inspectSceneCapability({input,config,nativeContext,retryFeedback:{code:'INVALID_OUTPUT'}});
 assert.equal(result.languageValidation.status,'verified');assert.deepEqual(nativeContext,before);assert.ok(requests[0].messages[0].content.includes(SCENE_CLASSIFICATION_CORRECTION_CONTRACT));assert.doesNotMatch(requests[0].messages[0].content,/\p{Script=Han}/u);
});
