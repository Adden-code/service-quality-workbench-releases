import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createExcellentCaseLibrary,parseExcellentCases,freezeExcellentCaseReferences} from '../server/excellent-case-library.mjs';
import {excellentCaseForDirection,excellentCaseReferenceHtml} from '../public/excellent-case-library-report.mjs';
import {excellentCaseCsvTemplate} from '../public/excellent-case-library-ui.mjs';
import {createReportJobs} from '../server/report-jobs.mjs';
import {createWorkspaceStore} from '../server/workspace-store.mjs';
import {createWorkspaceRestore} from '../server/workspace-restore.mjs';
import {encodeWorkspaceArchive,decodeWorkspaceArchive} from '../server/workspace-archive.mjs';
import {createBusinessState} from '../public/domain.mjs';
import {createCatalog} from '../public/catalog.mjs';
import {createWorkbenchServer} from '../server.mjs';
import {publishedFixture,sourceRow} from './v21-runtime-fixtures.mjs';
import {consultationRuntimeFixture} from './consultation-runtime-fixture.mjs';

const base=path.resolve('outputs/excellent-case-library01135-tests'),sha=value=>createHash('sha256').update(value).digest('hex');
const cases=(language='en',count=4)=>Array.from({length:count},(_,index)=>({title:language==='en'?`Synthetic example ${index}`:`合成案例 ${index}`,category:language==='en'?'Synthetic support':'合成客服',comment:language==='en'?`Synthetic question ${index}`:`合成问题 ${index}`,reply:language==='en'?`Synthetic useful reply ${index}`:`合成优秀回复 ${index}`,language}));
const upload=(rows=cases())=>({fileName:'synthetic-cases.json',content:JSON.stringify(rows),uploader:'Synthetic uploader'});
async function directory(t){await fs.mkdir(base,{recursive:true});const dir=await fs.mkdtemp(path.join(base,'case-'));t.after(async()=>{assert.ok(path.resolve(dir).startsWith(base+path.sep));await fs.rm(dir,{recursive:true,force:true});});return dir;}

test('01135 uploaded CSV and JSON preserve real text, validate fields, language, limits and do not seed invented cases',()=>{
 const csv=excellentCaseCsvTemplate+'"Synthetic, title",support,"First line\nSecond line","Quoted ""reply""",en\r\n';
 assert.deepEqual(parseExcellentCases(csv,'fixture.csv'),[{title:'Synthetic, title',category:'support',comment:'First line\nSecond line',reply:'Quoted "reply"',language:'en'}]);
 assert.throws(()=>parseExcellentCases(excellentCaseCsvTemplate,'blank.csv'),/1–500/);
 assert.throws(()=>parseExcellentCases(JSON.stringify([{...cases()[0],reply:'中文误标'}]),'wrong.json'),/contains Chinese/);
 for(const content of ['{}','[]',JSON.stringify([{...cases()[0],unknown:'no'}]),JSON.stringify([{...cases()[0],reply:''}])])assert.throws(()=>parseExcellentCases(content,'invalid.json'));
 assert.throws(()=>parseExcellentCases('title,category,comment,reply,language\n"unterminated','bad.csv'),/not closed/);
 assert.throws(()=>parseExcellentCases('a'.repeat(1024*1024+1),'large.csv'),error=>error.status===413);
 const empty=freezeExcellentCaseReferences({revision:'empty',cases:[]});assert.equal(empty.status,'empty');assert.deepEqual(empty.cases,[]);
});

test('01135 library appends atomically, deduplicates parallel exact uploads, preserves source hash/audit across restart',async t=>{
 const dataDir=await directory(t),library=await createExcellentCaseLibrary({dataDir}),input=upload(),before=await library.read();assert.equal(before.cases.length,0);
 const results=await Promise.all([library.upload(input),library.upload(input)]);assert.deepEqual(results.map(r=>r.added),[4,0]);assert.equal(results[1].reused,true);
 const current=await library.read();assert.equal(current.cases.length,4);assert.notEqual(current.revision,before.revision);assert.ok(current.cases.every(row=>row.sourceSha256===sha(input.content)&&row.uploader===input.uploader&&Number.isFinite(Date.parse(row.uploadedAt))));
 await library.upload(upload(cases('zh',1)));const saved=await library.read();assert.equal(saved.cases.length,5);assert.equal(saved.uploads.length,2);assert.deepEqual(saved.cases.slice(0,4),current.cases);await library.close();
 const reopened=await createExcellentCaseLibrary({dataDir});assert.deepEqual(await reopened.read(),saved);await reopened.close();
 const file=path.join(dataDir,'excellent-case-library/library.json'),document=JSON.parse(await fs.readFile(file,'utf8'));document.uploads[0].content+=' ';await fs.writeFile(file,JSON.stringify(document));await assert.rejects(createExcellentCaseLibrary({dataDir}),error=>error.code==='EXCELLENT_CASE_STORAGE');
});

test('01135 random references use only matching-language uploads, no replacement, stable cycle for small libraries and HTML escaping',()=>{
 const rows=cases().map((row,i)=>({...row,id:`case-${i}`,uploader:'合成上传人',uploadedAt:'2026-12-02T00:00:00.000Z'})),catalog={revision:'frozen',cases:[...rows,...cases('zh',1)]};let calls=0;
 const frozen=freezeExcellentCaseReferences(catalog,{language:'en',choose:max=>{calls++;return max-1;}}),snapshot={excellentCaseLibrary:frozen};assert.equal(calls,3);assert.deepEqual(frozen.cases.map(row=>row.id),['case-3','case-2','case-1']);assert.equal(new Set(frozen.cases.map(row=>row.id)).size,3);assert.equal(excellentCaseForDirection(snapshot,0,{language:'en'}).id,'case-3');
 const html=excellentCaseReferenceHtml(snapshot,0,{english:true});assert.doesNotMatch(html,/\p{Script=Han}/u);assert.match(html,/Synthetic useful reply 3/);
 const small={excellentCaseLibrary:freezeExcellentCaseReferences({revision:'small',cases:[{...rows[0],reply:'<script>alert(1)</script>'}]},{language:'en'})};assert.equal(excellentCaseForDirection(small,2,{language:'en'}).id,rows[0].id);assert.match(excellentCaseReferenceHtml(small,2,{english:true}),/may reuse a case/);assert.doesNotMatch(excellentCaseReferenceHtml(small,2,{english:true}),/<script>/);
 const missing={excellentCaseLibrary:freezeExcellentCaseReferences({revision:'missing',cases:cases('zh')},{language:'en'})};assert.equal(missing.excellentCaseLibrary.status,'language-missing');assert.match(excellentCaseReferenceHtml(missing,0,{english:true}),/Upload a case/);assert.doesNotMatch(excellentCaseReferenceHtml(missing,0,{english:true}),/\p{Script=Han}/u);assert.equal(excellentCaseReferenceHtml({},0),'');
});

test('01135 report jobs freeze selected cases once; parallel same-parameter jobs deduplicate, new library revisions create new reports without rewriting old snapshots',async t=>{
 const dataDir=await directory(t),library=await createExcellentCaseLibrary({dataDir});await library.upload(upload());
 const {state}=publishedFixture([sourceRow({row:3,reply:'Synthetic reply',type:'好评负向'})]),taskId=state.tasks[0].id;
 const options={dataDir,store:{read:async()=>({state:structuredClone(state),revision:1})},modelConfig:{getPrivate:()=>({configured:false,authMode:'none',baseUrl:'http://127.0.0.1:1/v1',model:'synthetic'})},client:{enrichBusinessReport(){throw new Error('External calls prohibited');}},excellentCaseLibrary:library};let service=await createReportJobs(options);t.after(async()=>{await service.close();await library.close();});
 const results=await Promise.all([service.create({jobId:'first',taskId,targetLang:'en'}),service.create({jobId:'second',taskId,targetLang:'en'})]);assert.equal(results[1].id,'first');assert.equal(results[1].reused,true);await service.waitForIdle();
 const initial=await service.getResult('first'),file=path.join(dataDir,'report-jobs/first/snapshot.json'),bytes=await fs.readFile(file);assert.equal(initial.snapshot.excellentCaseLibrary.cases.length,3);assert.ok(initial.snapshot.excellentCaseLibrary.cases.every(row=>row.language==='en'));
 await library.upload(upload([{...cases()[0],title:'New revision'}]));assert.equal((await service.create({jobId:'first',taskId,targetLang:'en'})).reused,true);const next=await service.create({jobId:'after-upload',taskId,targetLang:'en'});assert.equal(next.reused,undefined);await service.waitForIdle();assert.notEqual((await service.getResult(next.id)).snapshot.excellentCaseLibrary.revision,initial.snapshot.excellentCaseLibrary.revision);
 assert.deepEqual(await fs.readFile(file),bytes);await service.close();service=await createReportJobs(options);assert.deepEqual((await service.getResult('first')).snapshot,initial.snapshot);assert.deepEqual(await fs.readFile(file),bytes);
 const languageSwitch=await service.create({jobId:'language-switch',taskId,targetLang:'en',reportLanguage:'zh'});assert.equal(languageSwitch.id,next.id);assert.equal(languageSwitch.reused,true);
 const nextResult=await service.getResult(next.id);assert.ok(nextResult.snapshot.excellentCaseLibrary.byLanguage.en.cases.length);assert.equal(nextResult.snapshot.excellentCaseLibrary.byLanguage.zh.cases.length,0);
});

test('01135 saved legacy jobs remain readable and byte-identical without adding a library field',async t=>{
 const dataDir=await directory(t),{state}=publishedFixture([sourceRow()]),taskId=state.tasks[0].id,options={dataDir,store:{read:async()=>({state:structuredClone(state),revision:1})},modelConfig:{getPrivate:()=>({configured:false,authMode:'none',baseUrl:'http://127.0.0.1:1/v1',model:'synthetic'})},client:{}};let service=await createReportJobs(options);t.after(()=>service.close());
 await service.create({jobId:'legacy',taskId});await service.waitForIdle();await service.close();const jobDir=path.join(dataDir,'report-jobs/legacy'),snapshotFile=path.join(jobDir,'snapshot.json'),jobFile=path.join(jobDir,'job.json'),snapshot=JSON.parse(await fs.readFile(snapshotFile,'utf8')),job=JSON.parse(await fs.readFile(jobFile,'utf8'));delete snapshot.excellentCaseLibrary;delete job.creationFingerprint;
 const canonical=value=>Array.isArray(value)?'['+value.map(canonical).join(',')+']':value&&typeof value==='object'?'{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}':JSON.stringify(value);const fingerprint=structuredClone(snapshot);delete fingerprint.createdAt;job.snapshotFingerprint=sha(canonical(fingerprint));await fs.writeFile(snapshotFile,JSON.stringify(snapshot));await fs.writeFile(jobFile,JSON.stringify(job));const before=await Promise.all([snapshotFile,jobFile].map(file=>fs.readFile(file)));
 service=await createReportJobs(options);assert.equal((await service.getResult('legacy')).snapshot.excellentCaseLibrary,undefined);await service.list();assert.deepEqual(await Promise.all([snapshotFile,jobFile].map(file=>fs.readFile(file))),before);
});

test('01135 consultation jobs retain legacy snapshot deduplication before and after library uploads and restart',async t=>{
 const dataDir=await directory(t),data=await consultationRuntimeFixture(1),library=await createExcellentCaseLibrary({dataDir});let reads=0;
 const options={dataDir,store:{read:async()=>({state:structuredClone(data.state),revision:1}),getSource:async()=>({...data.task.source,bytes:data.bytes})},modelConfig:{getPrivate:()=>({configured:false,authMode:'none',baseUrl:'http://127.0.0.1:1/v1',model:'synthetic'})},client:{},excellentCaseLibrary:{read(){reads++;throw new Error('Consultation jobs must not read the EC case library');}}};let service=await createReportJobs(options);t.after(async()=>{await service.close();await library.close();});
 const first=await service.create({jobId:'np-original',taskId:data.task.id});await service.waitForIdle();const result=await service.getResult(first.id);assert.equal(result.snapshot.deliveryType,'consultation-v1');assert.equal(result.snapshot.excellentCaseLibrary,undefined);
 const jobFile=path.join(dataDir,'report-jobs/np-original/job.json'),snapshotFile=path.join(dataDir,'report-jobs/np-original/snapshot.json'),job=JSON.parse(await fs.readFile(jobFile,'utf8'));assert.equal(job.creationFingerprint,undefined);const before=await Promise.all([jobFile,snapshotFile].map(file=>fs.readFile(file)));
 await library.upload(upload());const afterUpload=await service.create({jobId:'np-after-upload',taskId:data.task.id});assert.equal(afterUpload.id,first.id);assert.equal(afterUpload.reused,true);
 await service.close();service=await createReportJobs(options);await library.upload(upload(cases('zh',1)));const afterRestart=await service.create({jobId:'np-after-restart',taskId:data.task.id,reportLanguage:'en'});assert.equal(afterRestart.id,first.id);assert.equal(afterRestart.reused,true);assert.equal(reads,0);assert.deepEqual(await Promise.all([jobFile,snapshotFile].map(file=>fs.readFile(file))),before);
});

test('01135 workspace backup and actual restore carry library content and source audit, including restoration of older empty libraries',async t=>{
 const dataDir=await directory(t);let store=await createWorkspaceStore({dataDir}),library=await createExcellentCaseLibrary({dataDir});const recovery=await createWorkspaceRestore({dataDir});
 t.after(async()=>{await library.close();await store.close();await recovery.close();});await store.save({baseRevision:0,mutationId:'excellent-library-fixture',state:createBusinessState(),catalog:createCatalog()});
 const oldArchive=decodeWorkspaceArchive((await encodeWorkspaceArchive(dataDir)).bytes);await library.upload(upload());const saved=await library.read(),archive=decodeWorkspaceArchive((await encodeWorkspaceArchive(dataDir)).bytes);assert.ok(archive.files.has('excellent-case-library/library.json'));
 await library.upload(upload(cases('zh',1)));const restored=await recovery.preflight(archive);await recovery.apply({staged:restored,baseRevision:(await store.read()).revision,closeServices:async()=>{await library.close();await store.close();},openServices:async()=>{store=await createWorkspaceStore({dataDir});library=await createExcellentCaseLibrary({dataDir});}});assert.deepEqual(await library.read(),saved);
 const older=await recovery.preflight(oldArchive);await recovery.apply({staged:older,baseRevision:(await store.read()).revision,closeServices:async()=>{await library.close();await store.close();},openServices:async()=>{store=await createWorkspaceStore({dataDir});library=await createExcellentCaseLibrary({dataDir});}});assert.equal((await library.read()).cases.length,0);
});

test('01135 library HTTP route enforces local token and origin, round trips uploaded cases without invoking a model',async t=>{
 const dataDir=await directory(t);let calls=0;const server=await createWorkbenchServer({dataDir,automaticBuiltinUpgrade:false,modelConfig:{publicConfig:()=>({configured:false}),getPrivate:()=>({configured:false,authMode:'none',baseUrl:'http://127.0.0.1:1/v1',model:'synthetic'})},arkClient:{enrichBusinessReport(){calls++;throw new Error('must not run');}}});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const origin='http://127.0.0.1:'+server.address().port,doc=await (await fetch(origin+'/api/workspace')).json(),headers={'X-Workspace-Token':doc.token,Origin:origin,'Content-Type':'application/json'};
 assert.equal((await fetch(origin+'/api/excellent-case-library')).status,403);assert.equal((await fetch(origin+'/api/excellent-case-library',{headers:{...headers,Origin:'https://elsewhere.invalid'}})).status,403);
 let response=await fetch(origin+'/api/excellent-case-library',{method:'POST',headers,body:JSON.stringify(upload())});assert.equal(response.status,200);assert.equal((await response.json()).added,4);
 response=await fetch(origin+'/api/excellent-case-library',{headers});assert.equal(response.status,200);const value=await response.json();assert.equal(value.total,4);assert.equal(value.cases.length,4);assert.ok(value.cases.every(row=>row.sourceSha256===sha(upload().content)));assert.equal(calls,0);
 assert.equal((await fetch(origin+'/api/excellent-case-library',{method:'POST',headers:{...headers,Origin:'https://elsewhere.invalid'},body:JSON.stringify(upload())})).status,403);
});
