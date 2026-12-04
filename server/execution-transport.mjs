import {readFileSync,lstatSync} from 'node:fs';
import {mkdir,open,rename,unlink} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import tls from 'node:tls';
import {TRANSPORT_ERRORS} from '../public/model-transport-locale.mjs';

export const EXECUTION_ENGINES=Object.freeze(['native-node','spring-ai']);
const failure=code=>Object.assign(new Error(TRANSPORT_ERRORS[code][0]),{code,status:code==='TRANSPORT_STORAGE'?500:409});
const valid=engine=>EXECUTION_ENGINES.includes(engine);
const filename=dataDir=>path.join(dataDir,'.secrets','execution-engine.json');
function savedPreference(dataDir){
 try{
  const file=filename(dataDir),stat=lstatSync(file);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>4096)throw failure('TRANSPORT_STORAGE');
  const value=JSON.parse(readFileSync(file,'utf8'));if(value?.schemaVersion!==1||!valid(value.engine))throw failure('TRANSPORT_STORAGE');return value.engine;
 }catch(error){if(error.code==='ENOENT')return 'native-node';throw failure('TRANSPORT_STORAGE');}
}
/** Startup-only selection. A failed request never triggers an implicit fallback. */
export function resolveExecutionEngine({dataDir,env=process.env,explicit}={}){
 const engine=explicit??env.QA_AI_ENGINE??savedPreference(dataDir);if(!valid(engine))throw failure('INVALID_ENGINE');return engine;
}
export const executionTransport=engine=>{
 if(!valid(engine))throw failure('INVALID_ENGINE');return {engine,contractVersion:'chat-completions-v1'};
};
/** NODE_OPTIONS flags are absent from execArgv. CLI flags take precedence. */
export function nodeNetworkOptions({env=process.env,args=process.execArgv}={}){
 const tokens=(env.NODE_OPTIONS||'').match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g)||[];
 const flags=[...tokens.map(value=>value.replace(/^["']|["']$/g,'')),...args];
 const enabled=(flag,variable)=>{let value=env[variable]==='1';for(const item of flags){if(item===`--${flag}`)value=true;if(item===`--no-${flag}`)value=false;}return value;};
 return{proxy:enabled('use-env-proxy','NODE_USE_ENV_PROXY'),systemCa:enabled('use-system-ca','NODE_USE_SYSTEM_CA')};
}
/** Connection approval is bound to the actual runtime trust configuration. Only
 * a digest is retained; no proxy credentials, paths or certificates reach UI. */
export function networkTrustBinding({env=process.env,engine='native-node'}={}){
 // Java may use custom trust stores/providers supplied by several launcher
 // mechanisms. Do not pretend Node's CA list describes Java: require a fresh
 // connection-only approval for each Java process. Business fingerprints stay.
 if(engine==='spring-ai')return createHash('sha256').update('spring-ai:'+randomUUID()).digest('hex');
 let extra=null;if(env.NODE_EXTRA_CA_CERTS){try{extra=createHash('sha256').update(readFileSync(env.NODE_EXTRA_CA_CERTS)).digest('hex');}catch{extra='unreadable';}}
 const proxyMode=nodeNetworkOptions({env}).proxy;
 const context={node:process.versions.node,roots:tls.getCACertificates?.('default')||tls.rootCertificates,extra,proxyMode,proxy:proxyMode?[env.HTTPS_PROXY,env.https_proxy,env.HTTP_PROXY,env.http_proxy,env.NO_PROXY,env.no_proxy]:[]};
 return createHash('sha256').update(JSON.stringify(context)).digest('hex');
}
export async function createExecutionPreference({dataDir,activeEngine,env=process.env}={}){
 if(!valid(activeEngine))throw failure('INVALID_ENGINE');
 let selectedEngine=resolveExecutionEngine({dataDir,env}),queue=Promise.resolve();
 const publicConfig=()=>({activeEngine,selectedEngine,restartRequired:selectedEngine!==activeEngine,environmentOverride:Boolean(env.QA_AI_ENGINE),systemCaEnabled:activeEngine==='native-node'&&nodeNetworkOptions({env}).systemCa,proxyEnvironmentEnabled:activeEngine==='native-node'&&nodeNetworkOptions({env}).proxy});
 return {publicConfig,update(value){
  const operation=queue.then(async()=>{
   if(!value||Array.isArray(value)||Object.keys(value).length!==1||!valid(value.engine))throw failure('INVALID_ENGINE');
   if(env.QA_AI_ENGINE)throw failure('TRANSPORT_OVERRIDE');
   const file=filename(dataDir),temporary=path.join(path.dirname(file),`.execution-engine-${randomUUID()}.tmp`);let handle;
   try{await mkdir(path.dirname(file),{recursive:true,mode:0o700});handle=await open(temporary,'wx',0o600);await handle.writeFile(JSON.stringify({schemaVersion:1,engine:value.engine}));await handle.sync();await handle.close();handle=null;await rename(temporary,file);selectedEngine=value.engine;}
   catch{await handle?.close().catch(()=>{});await unlink(temporary).catch(()=>{});throw failure('TRANSPORT_STORAGE');}
   return publicConfig();
  });queue=operation.catch(()=>{});return operation;
 }};
}
