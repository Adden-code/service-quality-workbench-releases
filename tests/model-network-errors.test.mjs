import test from 'node:test';
import assert from 'node:assert/strict';
import {createArkClient} from '../server/ark-client.mjs';
import {setLocale,translateError} from '../public/i18n.mjs';

const config={model:'synthetic-network-probe',baseUrl:'https://model.invalid/v1',authMode:'none',timeoutMs:1000};
for(const [causeCode,expected] of [
 ['UNABLE_TO_VERIFY_LEAF_SIGNATURE','TLS_UNTRUSTED'],['SELF_SIGNED_CERT_IN_CHAIN','TLS_UNTRUSTED'],
 ['CERT_HAS_EXPIRED','TLS_EXPIRED'],['ERR_TLS_CERT_ALTNAME_INVALID','TLS_HOSTNAME'],
 ['UND_ERR_CONNECT_TIMEOUT','CONNECT_TIMEOUT'],['UND_ERR_HEADERS_TIMEOUT','RESPONSE_TIMEOUT'],
 ['UND_ERR_BODY_TIMEOUT','RESPONSE_TIMEOUT'],['ENOTFOUND','DNS_LOOKUP'],['ECONNREFUSED','CONNECTION_REFUSED'],
])test(`native network failure ${causeCode} has a specific, bilingual and secret-free action`,async()=>{
 const client=createArkClient({fetchImpl:async()=>{throw new TypeError('fetch failed: Bearer DO-NOT-LEAK',{cause:new AggregateError([Object.assign(new Error('https://user:DO-NOT-LEAK@internal'),{code:causeCode})])});}});
 await assert.rejects(client.test({config}),error=>{
  assert.equal(error.code,expected);assert.equal(error.traceOutput.network.reasonCode,causeCode);
  assert.doesNotMatch(JSON.stringify(error),/DO-NOT-LEAK|internal/);
  setLocale('en');try{assert.doesNotMatch(translateError(error),/[\u3400-\u9fff]|Original error|Check the current settings/);}finally{setLocale('zh');}
  return true;
 });
});
test('HTTP 407 identifies proxy authentication, distinct from model credentials',async()=>{
 await assert.rejects(createArkClient({fetchImpl:async()=>new Response('',{status:407})}).test({config}),error=>error.code==='PROXY_AUTHENTICATION');
});
test('caller cancellation remains cancellation, never a network or certificate error',async()=>{
 const controller=new AbortController();controller.abort();
 await assert.rejects(createArkClient().test({config,signal:controller.signal}),error=>error.code==='ABORTED');
});
test('unrecognized errors do not expose raw network messages',async()=>{
 await assert.rejects(createArkClient({fetchImpl:async()=>{throw new Error('private-response');}}).test({config}),error=>error.code==='NETWORK'&&!error.message.includes('private-response'));
});
