import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {validateStoredDocument,verifyWorkspaceSourceFiles} from '../server/workspace-integrity.mjs';
import {WorkspaceError} from '../server/workspace-validation.mjs';
import {createWorkspaceStore} from '../server/workspace-store.mjs';
import {encodeWorkspaceArchive} from '../server/workspace-archive.mjs';
import {taskHistoryView} from '../public/task-history-view.mjs';

const golden=fileURLToPath(new URL('./fixtures/historical-workspaces/0.11.24/',import.meta.url));
const original=JSON.parse(await fs.readFile(path.join(golden,'workspace.json'),'utf8'));
const lifecycle=()=>({schemaVersion:1,events:[{action:'archive',at:'2026-11-24T09:00:00Z',actor:'Synthetic actor',reason:'Synthetic reason'}],deliverables:[{id:'synthetic-export',kind:'review',at:'2026-11-24T09:00:00Z'}]});
const corruptions={
 'null review history':s=>s.review.history=[null],
 'history scalar member':s=>s.review.history=['broken'],
 'history date type':s=>s.review.history[0].at={},
 'history actor type':s=>s.review.history[0].reviewer=[],
 'history missing rule reference':s=>s.review.history[0].ruleId='MISSING',
 'history non-object snapshot':s=>s.review.history[0].after=[],
 'history missing evidence reference':s=>s.review.history[0].after.evidence=[999],
 'null classification history':s=>s.review.classificationHistory=[null],
 'classification snapshot type':s=>s.review.classificationHistory[0].after='broken',
 'null review return history':s=>s.review.returnHistory=[null],
 'null review resolution history':s=>s.review.resolutionHistory=[null],
 'null review time segments':s=>s.review.timeSegments=[null],
 'null AI decision history':s=>s.aiDecisionHistory=[null],
 'null native retry history':s=>s.nativeLanguageRetryHistory=[null],
 'null rule decision':s=>s.aiDecision={ruleDecisions:[null]},
 'null context field':s=>s.contextFields=[null],
 'null quote':s=>s.aiResults[0].evidenceQuotes=[null],
 'non-array quotes':s=>s.aiResults[0].evidenceQuotes={},
 'quote text type':s=>s.aiResults[0].evidenceQuotes=[{quote:{},turnId:1}],
 'quote missing turn':s=>s.aiResults[0].evidenceQuotes=[{quote:'synthetic',turnId:999}],
 'null batch evidence':s=>s.aiResults[0].batchEvidence=[null],
 'non-array prose hints':s=>s.aiResults[0].turnRefs={},
 'null language validation field':s=>s.aiResults[0].languageValidation={fields:[null]},
 'null lifecycle event':(_s,t)=>{t.lifecycle=lifecycle();t.lifecycle.events=[null];},
 'lifecycle events non-array':(_s,t)=>{t.lifecycle=lifecycle();t.lifecycle.events={};},
 'lifecycle event text type':(_s,t)=>{t.lifecycle=lifecycle();t.lifecycle.events[0].reason=[];},
 'null lifecycle deliverable':(_s,t)=>{t.lifecycle=lifecycle();t.lifecycle.deliverables=[null];},
 'null task deletion audit':(_s,_t,d)=>d.state.taskDeletionAudit=[null],
 'null deleted task':(_s,_t,d)=>d.state.taskDeletionAudit=[{task:null}],
 'null queue entry':(_s,_t,d)=>d.state.aiTaskQueue={entries:[null]},
 'null task queue row':(_s,t)=>t.aiQueue={rows:[null]},
 'null catalog event':(_s,_t,d)=>d.catalog.events=[null],
 'null source configuration':(_s,_t,d)=>d.state.sceneConfigurations=[null],
};
for(const [name,mutate] of Object.entries(corruptions))test('stored history rejects '+name+' as an integrity error',()=>{
 const doc=structuredClone(original);mutate(doc.state.sessions[0],doc.state.tasks[0],doc);
 assert.throws(()=>validateStoredDocument(doc),error=>error instanceof WorkspaceError&&/存储完整性/.test(error.message));
});
test('historical labels and audit text are preserved without current verdict or lifecycle recomputation',()=>{
 const doc=structuredClone(original),s=doc.state.sessions[0],t=doc.state.tasks[0];
 t.lifecycle=lifecycle();t.lifecycle.events[0].action='synthetic-retired-action';s.review.history[0].after.verdict='synthetic-retired-verdict';s.review.history[0].at='synthetic-old-time-format';
 const before=structuredClone(doc);validateStoredDocument(doc);assert.deepEqual(doc,before);assert.doesNotThrow(()=>taskHistoryView(doc.state,t,{}));
});
test('absent calibration links remain valid in stored manual rule decisions',()=>{
 const doc=structuredClone(original);doc.state.sessions[0].aiDecision={ruleDecisions:[{ruleId:doc.state.sessions[0].expectedRuleIds[0],status:'manual',calibrationId:null}]};assert.doesNotThrow(()=>validateStoredDocument(doc));
});
test('corrupt historical audit rejects startup and backup without rewriting original bytes',async t=>{
 const base=fileURLToPath(new URL('../outputs/service01139-20261204/integrity-structure-tests/',import.meta.url));await fs.mkdir(base,{recursive:true});const dir=await fs.mkdtemp(path.join(base,'case-'));
 t.after(async()=>{assert.ok(path.resolve(dir).startsWith(base));await fs.rm(dir,{recursive:true,force:true});});await fs.cp(golden,dir,{recursive:true});
 const doc=structuredClone(original);doc.state.sessions[0].review.history=[null];assert.throws(()=>taskHistoryView(doc.state,doc.state.tasks[0],{}),TypeError);
 const bytes=Buffer.from(JSON.stringify(doc));await fs.writeFile(path.join(dir,'workspace.json'),bytes);
 await assert.rejects(createWorkspaceStore({dataDir:dir}),/存储完整性/);await assert.rejects(encodeWorkspaceArchive(dir),/存储完整性/);assert.deepEqual(await fs.readFile(path.join(dir,'workspace.json')),bytes);
});
test('null source metadata produces an integrity error instead of a property access crash',async()=>{
 const ref=original.state.tasks[0].source,files=new Map([['sources/'+ref.sha256,await fs.readFile(path.join(golden,'sources',ref.sha256))],['sources/'+ref.sha256+'.json',Buffer.from('null')]]);
 assert.throws(()=>verifyWorkspaceSourceFiles(original.state,original.catalog,files),error=>error instanceof WorkspaceError&&/存储完整性/.test(error.message));
});
