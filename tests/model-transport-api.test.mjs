import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createWorkbenchServer} from '../server.mjs';
import {modelDialog} from '../public/model-ui.mjs';
import {diagnosticDialog} from '../public/diagnostics-ui.mjs';
import {setLocale} from '../public/i18n.mjs';

test('protected transport API stores next-start choice and exposes it in model settings without switching an active client',async t=>{
 const parent=path.resolve('outputs/stabilization-01139/tests');await fs.mkdir(parent,{recursive:true});const dataDir=await fs.mkdtemp(path.join(parent,'api-'));
 const server=await createWorkbenchServer({dataDir,automaticBuiltinUpgrade:false});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(async()=>{await new Promise(r=>server.close(r));await server.closeWorkspace();assert.ok(dataDir.startsWith(parent+path.sep));await fs.rm(dataDir,{recursive:true,force:true});});
 const origin=`http://127.0.0.1:${server.address().port}`,initial=await(await fetch(origin+'/api/workspace')).json();
 const headers={'Content-Type':'application/json',Origin:origin,'X-Workspace-Token':initial.token};
 assert.equal((await fetch(origin+'/api/model/transport',{method:'PUT',body:JSON.stringify({engine:'spring-ai'})})).status,403);
 const changed=await fetch(origin+'/api/model/transport',{method:'PUT',headers,body:JSON.stringify({engine:'spring-ai'})});assert.equal(changed.status,200);const response=await changed.json();
 assert.equal(response.transport.selectedEngine,'spring-ai');assert.equal(response.transport.activeEngine,'native-node');assert.equal(response.transport.restartRequired,true);
 const model=await(await fetch(origin+'/api/model/config')).json();assert.deepEqual(model.transport,response.transport);
 assert.equal(model.executionTransport.engine,'native-node');
});
test('English model settings and diagnostics expose a visible explicit Java fallback and restart requirement',()=>{
 setLocale('en');try{
  const body=modelDialog({config:{transport:{activeEngine:'native-node',selectedEngine:'spring-ai',restartRequired:true}}}).body;
  assert.match(body,/model-transport-save/);assert.match(body,/spring-ai/);assert.match(body,/restart/i);assert.doesNotMatch(body,/[\u3400-\u9fff]/);
  assert.match(diagnosticDialog({type:'diagnostics'}),/data-act="model-settings"/);
 }finally{setLocale('zh');}
});
