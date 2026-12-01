import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {once} from 'node:events';
import {chromium} from 'playwright';
import {authorizePilotMaterial,languageHash} from '../server/native-language-materials.mjs';
import {nativePilotPromptDraft} from '../server/native-language-prompt-draft.mjs';
const scratch=path.resolve(process.env.NATIVE_PILOT_BROWSER_OUTPUT||'outputs/native-pilot-activation-browser');await fs.mkdir(scratch,{recursive:true});const root=await fs.mkdtemp(path.join(scratch,'synthetic-')),payload=path.join(root,'payload');
const full=Boolean(process.env.NATIVE_PILOT_BUNDLE&&process.env.NATIVE_PILOT_SEEDS),authorization={actor:'SYNTHETIC bundle author',reason:'Synthetic browser fixture; business review pending',authorizationId:'synthetic-browser',at:'2026-11-25T01:00:00Z'},bundle=full?JSON.parse((await fs.readFile(process.env.NATIVE_PILOT_BUNDLE,'utf8')).replace(/^\uFEFF/,'')):{schemaVersion:1,id:'synthetic-browser',version:'1',authorization,materials:[authorizePilotMaterial(nativePilotPromptDraft(),authorization)]};
let server,browser;const observations=[];
try{
 await fs.mkdir(path.join(payload,'resources'),{recursive:true});await fs.mkdir(path.join(payload,'packaging'),{recursive:true});
 await Promise.all(['server','public'].map(dir=>fs.cp(path.resolve(dir),path.join(payload,dir),{recursive:true})));await fs.copyFile(path.resolve('server.mjs'),path.join(payload,'server.mjs'));await fs.copyFile(path.resolve('packaging/version.mjs'),path.join(payload,'packaging/version.mjs'));await fs.writeFile(path.join(payload,'resources/native-pilot-materials.json'),JSON.stringify(bundle));
 if(full)for(const file of ['catalog-seed.json','scene-seed.json'])await fs.copyFile(path.join(process.env.NATIVE_PILOT_SEEDS,file),path.join(payload,'resources',file));
 const {createWorkbenchServer}=await import(pathToFileURL(path.join(payload,'server.mjs')));
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'C:/Users/42910/AppData/Local/ms-playwright/chromium-1228/chrome-win64/chrome.exe'});
 for(const language of ['en','zh']){
  const dataDir=path.join(root,'workspace-'+language),start=async()=>{server=await createWorkbenchServer({dataDir,nativeLanguageStage:4,...(full?{}:{catalogSeed:null,sceneSeed:null}),automaticBuiltinUpgrade:false,modelConfig:{getPrivate:()=>({configured:false}),publicConfig:()=>({configured:false,connectionTested:false})},arkClient:{test(){throw Error('Unexpected model call in activation-only browser check');}}});server.listen(0,'127.0.0.1');await once(server,'listening');return 'http://127.0.0.1:'+server.address().port;};let origin=await start();
  const initial=await(await fetch(origin+'/api/workspace')).json();assert.equal(initial.nativePilotStatus.status,'inactive');assert.equal(initial.state.languageMaterials,undefined);assert.ok(!initial.state.languageAudit.some(e=>e.action==='install-pilot-materials'));
  await new Promise(resolve=>server.close(resolve));server=null;origin=await start();let view=await(await fetch(origin+'/api/workspace')).json();assert.equal(view.revision,initial.revision);assert.deepEqual(view.state,initial.state);
  const post=async(body,headers={})=>{const r=await fetch(origin+'/api/workspace-language/pilot/activate',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Workspace-Token':view.token,...headers},body:JSON.stringify(body)});return{status:r.status,value:await r.json()};};
  const page=await browser.newPage({viewport:{width:1440,height:1050}});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(origin);await page.locator('[data-act="language-pick"][data-language="'+language+'"]').click();await page.locator('[data-act="language-confirm"]').click();await page.locator('[data-act="native-pilot-open"]').waitFor();
  view=await(await fetch(origin+'/api/workspace')).json();assert.equal(view.nativePilotStatus.status,full?'active':'blocked');
  if(full){const automatic=view.state.languageAudit.at(-1);assert.equal(automatic.action,'activate-pilot-materials');assert.equal(automatic.actor,'system-pilot-auto');assert.equal(automatic.reason,'项目组统一授权先行试用');assert.equal(automatic.after.acknowledgeUnreviewed,true);assert.equal(automatic.after.bundleHash,languageHash(bundle));assert.equal(view.state.languageAudit.filter(e=>e.action==='install-pilot-materials').length,1);}
  else{assert.equal(view.state.languageMaterials,undefined);assert.ok(!view.state.languageAudit.some(e=>['install-pilot-materials','activate-pilot-materials'].includes(e.action)));}
  assert.equal(await page.locator('[role="dialog"]').count(),0);assert.equal(await page.locator('[data-act="native-pilot-activate"]').count(),0);
  if(language==='en')assert.ok((await page.locator('[data-native-readiness]').innerText()).includes(full?'Trial materials are active; business review pending — verify findings against the source.':'Bundled trial materials were not activated'));
  const input={baseRevision:view.revision,operationId:'api-'+language,actor:'SYNTHETIC operator',reason:'Synthetic HTTP trial',acknowledgeUnreviewed:true,bundleHash:view.nativePilotStatus.bundleHash};
  assert.equal((await post(input,{'X-Workspace-Token':''})).status,403);assert.equal((await post(input,{Origin:'http://invalid.example'})).status,403);
  for(const change of [{acknowledgeUnreviewed:false},{actor:' '},{reason:''},{baseRevision:0},{bundleHash:'0'.repeat(64)},{material:bundle.materials[0]}])assert.equal((await post({...input,...change})).status,409);
  assert.equal((await(await fetch(origin+'/api/workspace')).json()).revision,view.revision);
  await page.locator('[data-act="native-pilot-open"]').click();const dialog=page.getByRole('dialog');assert.match(await dialog.innerText(),language==='en'?/have not completed.*business review/:/尚未完成.*业务核对/);
  assert.equal(await dialog.locator('input,textarea,[data-act="native-pilot-activate"]').count(),0);
  if(full){await dialog.getByText(language==='en'?'Installation and activation history':'安装与启用记录',{exact:true}).click();assert.match(await dialog.innerText(),/system-pilot-auto/);assert.ok((await dialog.innerText()).includes('项目组统一授权先行试用'));}
  await page.screenshot({path:path.join(scratch,'automatic-activation-'+language+'.png'),fullPage:true});assert.match(await dialog.innerText(),full?(language==='en'?/Trial materials are active/:/试用材料已启用/):(language==='en'?/were not activated/:/试用材料未启用/));
  const saved=await(await fetch(origin+'/api/workspace')).json();assert.equal(saved.revision,view.revision);assert.deepEqual(saved.state.languageAudit,view.state.languageAudit);assert.equal(saved.nativePilotStatus.status,full?'active':'blocked');assert.equal(saved.nativeLanguageReadiness.status,full?'ready':'blocked',full?'Both complete shipped scenes must be ready':'One prompt cannot make either scene ready');assert.equal(saved.state.languageMaterials?.releases.length||0,full?bundle.materials.length:0);assert.deepEqual(errors,[]);
  if(full){assert.equal(bundle.materials.length,52);assert.ok(saved.nativeLanguageReadiness.scenes.every(scene=>scene.status==='ready'));await dialog.locator('[data-act="close-modal"]').first().click();await page.locator('[data-act="new-task"]').first().click();for(const scene of ['新品产品咨询','电商评论回复'])assert.equal(await page.locator(`[data-act="task-scene"][data-scene="${scene}"]`).isEnabled(),true);await page.locator('[data-act="close-modal"]').first().click();}
  await page.close();await new Promise(resolve=>server.close(resolve));server=null;origin=await start();const restarted=await(await fetch(origin+'/api/workspace')).json();assert.equal(restarted.revision,saved.revision);assert.deepEqual(restarted.state.languageAudit,saved.state.languageAudit);await new Promise(resolve=>server.close(resolve));server=null;
  observations.push({language,materials:bundle.materials.length,bothScenesReady:full,pendingSelectionUnchanged:true,automaticActivationAfterSelection:full,incompleteBundleRejected:!full,authOriginRevision:true,readOnlyMaintenance:true,nonblockingBanner:true,bilingual:true,audit:true,restart:true,pageErrors:errors});
 }
 await fs.writeFile(path.join(scratch,'verification.json'),JSON.stringify({status:'passed',syntheticOnly:true,externalModelCalls:0,checks:observations},null,2));console.log(JSON.stringify(observations));
}finally{await browser?.close();if(server)await new Promise(resolve=>server.close(resolve));assert.ok(root.startsWith(scratch+path.sep));await fs.rm(root,{recursive:true,force:true});}
