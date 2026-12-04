import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {validateStoredDocument} from '../server/workspace-integrity.mjs';
import {WorkspaceError} from '../server/workspace-validation.mjs';
import {createWorkspaceStore} from '../server/workspace-store.mjs';
import {encodeWorkspaceArchive} from '../server/workspace-archive.mjs';
import {taskDetailView} from '../public/task-workbench.mjs';
const golden=fileURLToPath(new URL('./fixtures/historical-workspaces/0.11.24-unfinished/',import.meta.url));
const original=JSON.parse(await fs.readFile(path.join(golden,'workspace.json'),'utf8'));
function comparison(queue){
 const sessionIds=queue.rows.map(row=>row.sessionId),representatives=sessionIds.map((id,i)=>({id:'REP-'+i,sessionIds:[id],agent:'Synthetic agent',reply:'Synthetic reply '+i})),repIds=representatives.map(r=>r.id);
 return{status:'synthetic-legacy-state',representatives,blocks:[{id:'CMP-1',kind:'synthetic-legacy-kind',status:'synthetic-legacy-state',representativeIds:repIds,leftIds:repIds,rightIds:[]}],groups:[{kind:'synthetic-legacy-kind',sessionIds,reason:'Synthetic stored grouping'}],exactGroups:[]};
}
const cases={
 'null batch':q=>q.batches=[null],
 'batch collection type':q=>q.batches={},
 'duplicate batch ID':q=>q.batches.push(structuredClone(q.batches[0])),
 'duplicate queue row':q=>q.rows.push(structuredClone(q.rows[0])),
 'missing queue row':q=>q.rows.pop(),
 'row missing batch':q=>q.rows[0].batchId='MISSING',
 'row in wrong batch':q=>{const batch=q.batches[0],id=batch.sessionIds.pop();q.batches.push({...batch,id:'segment-2',sessionIds:[id]});},
 'batch missing session':q=>q.batches[0].sessionIds[0]='MISSING',
 'batch duplicate session':q=>q.batches[0].sessionIds.push(q.rows[0].sessionId),
 'row status type':q=>q.rows[0].status={},
 'null comparison block':q=>q.comparison.blocks=[null],
 'comparison blocks type':q=>q.comparison.blocks={},
 'duplicate comparison block ID':q=>q.comparison.blocks.push(structuredClone(q.comparison.blocks[0])),
 'block status type':q=>q.comparison.blocks[0].status=[],
 'null comparison group':q=>q.comparison.groups=[null],
 'comparison groups type':q=>q.comparison.groups={},
 'group missing session':q=>q.comparison.groups[0].sessionIds=['MISSING'],
 'group duplicate session':q=>q.comparison.groups[0].sessionIds.push(q.rows[0].sessionId),
 'null exact group':q=>q.comparison.exactGroups=[null],
 'null representative':q=>q.comparison.representatives=[null],
 'duplicate representative ID':q=>q.comparison.representatives.push(structuredClone(q.comparison.representatives[0])),
 'representative missing session':q=>q.comparison.representatives[0].sessionIds=['MISSING'],
 'block missing representative':q=>q.comparison.blocks[0].representativeIds=['MISSING'],
 'block side outside block':q=>q.comparison.blocks[0].leftIds=['MISSING'],
 'null stored comparison pair':q=>q.comparison.blocks[0].result={checkedIds:['REP-0','REP-1'],similarPairs:[null]},
 'stored comparison result missing representative':q=>q.comparison.blocks[0].result={checkedIds:['MISSING'],similarPairs:[]},
 'stored comparison pair missing representative':q=>q.comparison.blocks[0].result={checkedIds:['REP-0','REP-1'],similarPairs:[{leftId:'REP-0',rightId:'MISSING',reason:'Synthetic'}]},
};
for(const [name,mutate] of Object.entries(cases))test('stored queue rejects '+name+' as an integrity error',()=>{
 const doc=structuredClone(original),q=doc.state.tasks[0].aiQueue;q.comparison=comparison(q);mutate(q);
 assert.throws(()=>validateStoredDocument(doc),e=>e instanceof WorkspaceError&&/存储完整性/.test(e.message));
});
test('stored queue keeps old phase, status, grouping and fingerprints without replaying current algorithms',()=>{
 const doc=structuredClone(original),q=doc.state.tasks[0].aiQueue;q.comparison=comparison(q);q.phase='synthetic-legacy-phase';q.status='synthetic-legacy-state';q.fingerprint='synthetic-legacy-fingerprint';q.batches[0].status='synthetic-legacy-state';q.rows[0].status='synthetic-legacy-state';
 const before=structuredClone(doc);validateStoredDocument(doc);assert.deepEqual(doc,before);assert.doesNotThrow(()=>taskDetailView(doc.state,{taskDetailId:doc.state.tasks[0].id}));
});
for(const name of ['null comparison block','null batch','duplicate queue row','row missing batch','group missing session'])test('corrupt queue '+name+' rejects startup and backup without rewriting original files',async t=>{
 const base=fileURLToPath(new URL('../outputs/service01139-20261204/queue-structure-tests/',import.meta.url));await fs.mkdir(base,{recursive:true});const dir=await fs.mkdtemp(path.join(base,'case-'));t.after(async()=>{assert.ok(path.resolve(dir).startsWith(base));await fs.rm(dir,{recursive:true,force:true});});await fs.cp(golden,dir,{recursive:true});
 const doc=structuredClone(original),task=doc.state.tasks[0],q=task.aiQueue;q.phase='comparison';q.comparison=comparison(q);cases[name](q);
 if(name==='null comparison block')assert.throws(()=>taskDetailView(doc.state,{taskDetailId:task.id}),TypeError);
 const bytes=Buffer.from(JSON.stringify(doc)),source=await fs.readFile(path.join(dir,'sources',task.source.sha256));await fs.writeFile(path.join(dir,'workspace.json'),bytes);
 await assert.rejects(createWorkspaceStore({dataDir:dir}),/存储完整性/);await assert.rejects(encodeWorkspaceArchive(dir),/存储完整性/);assert.deepEqual(await fs.readFile(path.join(dir,'workspace.json')),bytes);assert.deepEqual(await fs.readFile(path.join(dir,'sources',task.source.sha256)),source);
});
