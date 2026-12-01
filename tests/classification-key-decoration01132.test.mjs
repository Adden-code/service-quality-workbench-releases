import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const root=path.resolve(process.env.WORKBENCH_TEST_APP_ROOT||'.');
const load=p=>import(pathToFileURL(path.join(root,p)).href);
const {parseClassificationWire}=await load('server/scene-output-repair.mjs');
const {parseSceneCapability,executeSceneCapabilities}=await load('server/scene-capabilities.mjs');
const {createArkClient}=await load('server/ark-client.mjs');
const {createWorkflowTraceStore}=await load('server/workflow-traces.mjs');
const {defaultScenePackage,resolveSceneRuntime}=await load('public/scene-configuration.mjs');
const text='Synthetic customer reports a missing cable. نص اصطناعي';
const input={capability:'ecommerceClassification',rating:5,blocks:[{id:'turn-1',text,role:'customer'}]};
const body=()=>({status:'completed',value:{polarity:'negative',vocKind:'substantive'},confidence:'0.95',reason:'The customer reports a missing cable.',evidence:[{blockId:'turn-1',quote:text,start:0,end:text.length}]});
const renamed=(obj,key,replacement)=>{const copy=structuredClone(obj);copy[replacement]=copy[key];delete copy[key];return copy;};
const parse=b=>parseSceneCapability(JSON.stringify(b),input);
const punctuation=Array.from({length:94},(_,i)=>String.fromCharCode(33+i)).filter(c=>!/[A-Za-z0-9]/.test(c));

test('01132 accepts all ASCII punctuation and Unicode punctuation/symbol decorations, up to four on each side',()=>{
 for(const char of [...punctuation,'“','”','）','：','。','→','€'])for(const [prefix,suffix]of [[char,''],['',char],[char.repeat(4),char.repeat(4)]]){
  const key=prefix+'status'+suffix,result=parse(renamed(body(),'status',key));
  assert.equal(result.status,'completed',key);assert.equal(result.reason,body().reason);assert.equal(result.evidence[0].quote,text);
  const change=result.coercion.changes.find(c=>c.repaired==='status');assert.equal(change.original,key);assert.equal(change.reasonCode,'schema-key-decoration');
 }
});

test('01132 repairs root, nested value and evidence keys without rewriting content or enum values',()=>{
 const b=renamed(body(),'status',')status');b.value=renamed(renamed(b.value,'polarity',':polarity'),'vocKind','>vocKind');b.evidence[0]=renamed(b.evidence[0],'quote',')quote:');
 const result=parse(b);assert.equal(result.coercion.changes.length,4);assert.equal(result.value.polarity,'negative');assert.equal(result.evidence[0].quote,text);
 const uncertain=renamed({...body(),status:'uncertain',value:null,evidence:[]},'status',':status');assert.equal(parse(uncertain).status,'uncertain');assert.equal(parse(uncertain).value,null);
 const bad=renamed(body(),'status','>status');bad['>status']='>completed';assert.throws(()=>parse(bad),e=>e.code==='INVALID_OUTPUT');
});

test('01132 preserves alias collision and missing required key diagnostics at every repaired level',()=>{
 const cases=[
  [{...body(),')status':'uncertain'},'alias_collision'],
  [renamed({...body(),':status':'uncertain'},'status','>status'),'alias_collision'],
  [{...body(),value:{...body().value,':polarity':'positive'}},'alias_collision'],
  [{...body(),evidence:[{...body().evidence[0],')quote':'other'}]},'alias_collision'],
 ];
 for(const [b,code]of cases)assert.throws(()=>parseClassificationWire(JSON.stringify(b)),e=>e.diagnostic?.reasonCode===code);
 for(const key of ['status','value','confidence','reason','evidence']){
  let b=renamed(body(),key==='status'?'reason':'status',key==='status'?')reason':')status');delete b[key];
  assert.throws(()=>parseClassificationWire(JSON.stringify(b)),e=>e.diagnostic?.reasonCode==='missing_required_key');
 }
 for(const key of ['polarity','vocKind']){const b=renamed(body(),'status',')status');delete b.value[key];assert.throws(()=>parseClassificationWire(JSON.stringify(b)),e=>e.diagnostic?.reasonCode==='missing_required_key');}
 for(const key of ['blockId','quote','start','end']){const b=renamed(body(),'status',')status');delete b.evidence[0][key];assert.throws(()=>parseClassificationWire(JSON.stringify(b)),e=>e.diagnostic?.reasonCode==='missing_required_key');}
});

test('01132 rejects erased names, internal decoration, excessive decoration, letters, digits and control padding',()=>{
 for(const key of ['>',':',')','','sta:tus','sta>tus','STATUS','xstatus','status2','1status',' status','status\n','\tstatus','\u200bstatus','中status','éstatus','١status',')'.repeat(5)+'status','status'+':'.repeat(5)]){
  assert.throws(()=>parse(renamed(body(),'status',key)),e=>e.code==='INVALID_OUTPUT',key);
 }
 const source=JSON.stringify(body());assert.throws(()=>parseClassificationWire(source.replace('"status":','")status":"uncertain",")status":')),e=>e.diagnostic?.reasonCode==='duplicate_key');
 assert.throws(()=>parseClassificationWire(source.replace('"status":','"__proto__":{},"status":')),e=>e.diagnostic?.reasonCode==='unsafe_key');
});

test('01132 original token locations remain auditable for escaped punctuation; normalized output is idempotent',()=>{
 const wire=JSON.stringify(renamed(body(),'status',')status')).replace('")status"','"\\u0029status"');const first=parseClassificationWire(wire),change=first.changes[0];
 assert.equal(wire.slice(change.source.start,change.source.end),change.source.token);assert.equal(change.original,')status');
 assert.deepEqual(parseClassificationWire(JSON.stringify(first.body)),{body:first.body,changes:[]});
});

test('01132 seven synthetic damaged classifications complete on first attempt and persist repair evidence across restart',async()=>{
 const out=path.resolve(process.env.WORKBENCH_TEST_OUTPUT||'outputs/service01132-20261201/repair');await fs.mkdir(out,{recursive:true});const dataDir=await fs.mkdtemp(path.join(out,'trace-'));
 let store=await createWorkflowTraceStore({dataDir}),calls=0;const results=[];
 const keys=[')status',':status','>status','[status]','!?:)status>:;!','status)',':status>'];
 try{
  for(const [i,key]of keys.entries()){
   const b=renamed(body(),'status',key);if(i===0){b[key]='uncertain';b.value=null;b.evidence=[];}
   const wire=JSON.stringify(b),id='synthetic-01132-'+i;await store.begin({id,taskId:'SYNTHETIC',engine:'synthetic',kind:'classification',nodes:[1,2,3].flatMap(n=>['model-'+n,'validation-'+n])});let attempt=0;
   const base=createArkClient({fetchImpl:async()=>{calls++;return new Response(JSON.stringify({model:'synthetic',choices:[{finish_reason:'stop',message:{content:wire}}]}));}});
   const client={inspectSceneCapability:args=>{const n=++attempt;return base.inspectSceneCapability({...args,trace:{step:(node,data,op)=>store.step(id,node+'-'+n,data,op)}});}};
   const p=defaultScenePackage({id:'SYNTHETIC',name:'Synthetic',engine:'ecommerce'});p.configuration.executionMode='configured';p.configuration.capabilities=[{key:'ecommerceClassification',phase:'pre',dependsOn:[]}];
   const session={id:'SYNTHETIC-'+i,turns:[{id:1,role:'customer',text}],ecommerce:{raw:Array.from({length:22},(_,j)=>j===10?'5':'')}};
   const r=await executeSceneCapabilities({session,snapshot:{configuration:p.configuration,runtime:resolveSceneRuntime(p.configuration,{}),taxonomy:null},config:{model:'synthetic',baseUrl:'http://127.0.0.1:9/v1',authMode:'none'},client,retryDelayMs:0});
   const result=r.outputs.ecommerceClassification;assert.equal(result.status,i===0?'uncertain':'completed');assert.equal(result.attempts,1);assert.equal(result.coercion.requiresHumanReview,true);
   await store.finish(id,{status:'completed'});results.push({id,key,status:result.status,attempts:result.attempts,coercion:result.coercion});
  }
  await store.close();store=await createWorkflowTraceStore({dataDir});
  for(const result of results){const trace=await store.read(result.id),node=trace.nodes.find(n=>n.id==='validation-1');assert.equal(node.status,'completed');assert.ok(node.output.coercion.changes.some(c=>c.original===result.key&&c.repaired==='status'));}
  assert.equal(calls,7);await fs.writeFile(path.join(out,'seven-row-verification.json'),JSON.stringify({status:'passed',syntheticOnly:true,externalModelCalls:0,stubCalls:calls,failed:0,firstAttemptPassed:7,results},null,2));
 }finally{await store.close();}
});
