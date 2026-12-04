import {TRANSPORT_ERRORS} from '../public/model-transport-locale.mjs';

export const MODEL_NETWORK_MESSAGES=Object.freeze(Object.fromEntries(Object.entries(TRANSPORT_ERRORS).filter(([key])=>/^(TLS_|PROXY_|CONNECT|RESPONSE_|DNS_)/.test(key)).map(([key,[message]])=>[key.toLowerCase(),message])));
export const MODEL_NETWORK_STOP_CODES=Object.freeze(['tls_untrusted','tls_expired','tls_hostname','proxy_authentication','proxy_connection','dns_lookup','connection_refused']);
export const MODEL_NETWORK_RETRY_CODES=Object.freeze(['connect_timeout','response_timeout']);

const mapping={
 UNABLE_TO_VERIFY_LEAF_SIGNATURE:'TLS_UNTRUSTED',UNABLE_TO_GET_ISSUER_CERT_LOCALLY:'TLS_UNTRUSTED',
 UNABLE_TO_GET_ISSUER_CERT:'TLS_UNTRUSTED',DEPTH_ZERO_SELF_SIGNED_CERT:'TLS_UNTRUSTED',SELF_SIGNED_CERT_IN_CHAIN:'TLS_UNTRUSTED',CERT_UNTRUSTED:'TLS_UNTRUSTED',
 CERT_HAS_EXPIRED:'TLS_EXPIRED',CERT_NOT_YET_VALID:'TLS_EXPIRED',ERR_TLS_CERT_ALTNAME_INVALID:'TLS_HOSTNAME',
 UND_ERR_CONNECT_TIMEOUT:'CONNECT_TIMEOUT',ETIMEDOUT:'CONNECT_TIMEOUT',UND_ERR_HEADERS_TIMEOUT:'RESPONSE_TIMEOUT',UND_ERR_BODY_TIMEOUT:'RESPONSE_TIMEOUT',
 ENOTFOUND:'DNS_LOOKUP',EAI_AGAIN:'DNS_LOOKUP',ECONNREFUSED:'CONNECTION_REFUSED',
};
/** Read only allowlisted codes, including fetch.cause / AggregateError. Never
 * forward raw network messages, URLs, certificate contents or proxy credentials. */
export function classifyModelNetworkError(error){
 const pending=[error],seen=new Set();let proxyTls=false;
 for(let count=0;pending.length&&count<32;count++){
  const item=pending.shift();if(!item||typeof item!=='object'||seen.has(item))continue;seen.add(item);
  // Undici represents a rejected CONNECT as an abort with this fixed message,
  // not an HTTP Response. Extract only its status, never expose raw messages.
  const tunnel=item.code==='UND_ERR_ABORTED'&&typeof item.message==='string'&&item.message.match(/^Proxy response \((\d{3})\) !== 200 when HTTP Tunneling$/);
  if(tunnel){const code=tunnel[1]==='407'?'PROXY_AUTHENTICATION':'PROXY_CONNECTION';return{code,message:TRANSPORT_ERRORS[code][0],status:502,reasonCode:'PROXY_HTTP_'+tunnel[1]};}
  if(item.code==='UND_ERR_PRX_TLS')proxyTls=true;
  const code=mapping[item.code];if(code)return {code,message:TRANSPORT_ERRORS[code][0],status:code.endsWith('TIMEOUT')?504:502,reasonCode:item.code};
  if(item.cause)pending.push(item.cause);
  if(Array.isArray(item.errors))pending.push(...item.errors.slice(0,16));
 }
 return proxyTls?{code:'TLS_UNTRUSTED',message:TRANSPORT_ERRORS.TLS_UNTRUSTED[0],status:502,reasonCode:'UND_ERR_PRX_TLS'}:null;
}
