import {setTimeout as delay} from 'node:timers/promises';
import {readFile} from 'node:fs/promises';
import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {factoryModelDefaults} from '../public/factory-model.mjs';

// A recoverable distribution envelope, NOT cross-machine secret protection.
// This file is allowed only in the internal installer. DPAPI protects installed storage.
export function sealModelBootstrap(apiKey){
  if(typeof apiKey!=='string'||apiKey.length<8||apiKey.length>4096||/[\s\p{Cc}]/u.test(apiKey))throw new Error('Invalid bootstrap credential.');
  const key=randomBytes(32),iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
  const ciphertext=Buffer.concat([cipher.update(apiKey,'utf8'),cipher.final()]);
  return {schemaVersion:1,distribution:'internal-only',id:'huawei-qwen-factory-20261130-v1',model:{...factoryModelDefaults},key:key.toString('base64'),iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),ciphertext:ciphertext.toString('base64')};
}
export function openModelBootstrap(value){
  try{
    if(value?.schemaVersion!==1||value.distribution!=='internal-only'||value.id!=='huawei-qwen-factory-20261130-v1'||JSON.stringify(value.model)!==JSON.stringify(factoryModelDefaults))throw Error();
    const key=Buffer.from(value.key,'base64'),iv=Buffer.from(value.iv,'base64'),tag=Buffer.from(value.tag,'base64');
    if(key.length!==32||iv.length!==12||tag.length!==16)throw Error();
    const decipher=createDecipheriv('aes-256-gcm',key,iv);decipher.setAuthTag(tag);
    const apiKey=Buffer.concat([decipher.update(Buffer.from(value.ciphertext,'base64')),decipher.final()]).toString('utf8');
    if(apiKey.length<8||apiKey.length>4096||/[\s\p{Cc}]/u.test(apiKey))throw Error();
    return {id:value.id,apiKey,model:{...factoryModelDefaults}};
  }catch{throw Object.assign(new Error('The internal model preset is invalid. Reinstall the internal package; existing data is preserved.'),{code:'MODEL_BOOTSTRAP_INVALID'});}
}
export async function readModelBootstrap(filename){
  if(!filename)return null;
  let bytes;try{bytes=await readFile(filename);}catch(error){if(error.code==='ENOENT')return null;throw error;}
  if(bytes.length>16384)throw Object.assign(new Error('Invalid internal model preset size.'),{code:'MODEL_BOOTSTRAP_INVALID'});
  try{return openModelBootstrap(JSON.parse(bytes.toString('utf8')));}catch{throw Object.assign(new Error('The internal model preset is invalid. Reinstall the internal package.'),{code:'MODEL_BOOTSTRAP_INVALID'});}
}
// A single test token and settings generation cover the whole startup probe.
// Only gateway attempts retry. A manual probe, reconfiguration or shutdown wins.
const startupBackoffMs=[5000,10000];
export async function testFactoryModelConnection(config,client,{signal,startup=false}={}){
  if(!(startup?config.needsStartupConnectionTest?.():config.needsFactoryConnectionTest?.()))return;
  const pending=await config.beginConnectionTest({automatic:true,startup});
  if(!pending)return;
  const active=AbortSignal.any([signal,pending.signal].filter(Boolean));
  const backoff=startup?startupBackoffMs:[];
  try{
    for(let attempt=0;;attempt++){
      active.throwIfAborted();
      try{
        await client.test({config:pending.config,signal:active});
        break;
      }catch(error){
        if(active.aborted||attempt>=backoff.length)throw error;
        await delay(backoff[attempt],undefined,{signal:active});
      }
    }
    active.throwIfAborted();
    await config.finishConnectionTest(pending.token,true);
    config.setAutomaticConnectionStatus('passed',pending.token);
  }catch{
    await config.finishConnectionTest(pending.token,false);
    config.setAutomaticConnectionStatus(active.aborted?'cancelled':'failed',pending.token);
  }
}
