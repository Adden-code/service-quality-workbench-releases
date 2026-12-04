import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import https from 'node:https';
import http from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
const execute=promisify(execFile),clientUrl=new URL('../server/ark-client.mjs',import.meta.url).href;
function cleanEnvironment(){const env={...process.env};for(const key of Object.keys(env))if(/^(NODE_OPTIONS|NODE_EXTRA_CA_CERTS|NODE_USE_SYSTEM_CA|NODE_USE_ENV_PROXY|NODE_TLS_REJECT_UNAUTHORIZED|HTTPS?_PROXY|ALL_PROXY|NO_PROXY|SSL_CERT_FILE|SSL_CERT_DIR|ARK_API_KEY)$/i.test(key))delete env[key];return env;}
async function probe(url,extra={}){
 const script=`import {createArkClient} from ${JSON.stringify(clientUrl)};try{const result=await createArkClient().test({config:{model:'synthetic',baseUrl:process.argv[1],authMode:'none',timeoutMs:3000}});console.log(JSON.stringify({ok:true,text:result.text}));}catch(error){console.log(JSON.stringify({ok:false,code:error.code,details:error.traceOutput}));}`;
 const result=await execute(process.execPath,['--use-system-ca','--input-type=module','--eval',script,url],{env:{...cleanEnvironment(),...extra},windowsHide:true,timeout:12000});return JSON.parse(result.stdout.trim());
}
test('real TLS: unknown CA rejected, startup extra CA accepted, hostname still enforced', {skip:process.platform!=='win32'},async t=>{
 const parent=path.resolve('outputs/stabilization-01139/tests');await fs.mkdir(parent,{recursive:true});const dir=await fs.mkdtemp(path.join(parent,'certs-'));let server;
 t.after(async()=>{server?.closeAllConnections();if(server)await new Promise(r=>server.close(r));assert.ok(dir.startsWith(parent+path.sep));await fs.rm(dir,{recursive:true,force:true});});
 await execute(process.env.SQWB_PWSH||'pwsh',['-NoProfile','-NonInteractive','-File',fileURLToPath(new URL('./support/synthetic-tls-certificates.ps1',import.meta.url)),'-Destination',dir],{windowsHide:true});
 server=https.createServer({key:await fs.readFile(path.join(dir,'server-key.pem')),cert:await fs.readFile(path.join(dir,'server.pem'))},(req,res)=>{req.resume();res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{message:{content:'OK'},finish_reason:'stop'}]}));});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port,env={NODE_EXTRA_CA_CERTS:path.join(dir,'root.pem')};
 assert.equal((await probe(`https://localhost:${port}/v1`)).code,'TLS_UNTRUSTED');
 assert.equal((await probe(`https://localhost:${port}/v1`,env)).ok,true);
 assert.equal((await probe(`https://127.0.0.1:${port}/v1`,env)).code,'TLS_HOSTNAME');
});
test('real explicit proxy: CONNECT 407 is identified as proxy authentication',async t=>{
 let connects=0;const proxy=http.createServer();proxy.on('connect',(req,socket)=>{connects++;socket.end('HTTP/1.1 407 Proxy Authentication Required\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');});
 await new Promise(r=>proxy.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>proxy.close(r)));
 const value=await probe('https://synthetic-model.invalid/v1',{NODE_USE_ENV_PROXY:'1',HTTPS_PROXY:`http://127.0.0.1:${proxy.address().port}`,NO_PROXY:''});
 assert.equal(connects,1);assert.equal(value.code,'PROXY_AUTHENTICATION');
});
