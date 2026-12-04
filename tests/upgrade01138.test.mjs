import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {legacyConfirmationFixture} from './legacy-confirmation01138-fixture.mjs';
import {createWorkspaceStore} from '../server/workspace-store.mjs';
import {validateWorkspace} from '../server/workspace-validation.mjs';
import {classificationNeedsJudgment} from '../public/ecommerce-classification-review.mjs';
import {reopenReview,confirmReview} from '../public/domain.mjs';
import {createEcommerceTemplate} from '../public/ecommerce-template.mjs';
import {readXlsx,workbook} from '../public/io.mjs';
import {SYSTEM_EC_HEADERS,SYSTEM_EC_HEADERS_EN} from '../public/ecommerce-system-source.mjs';
import {parseEcommerceFile} from '../public/ecommerce-input.mjs';
import {migrateLegacyConfirmations} from '../server/legacy-confirmation-migration.mjs';
import {normalizeReviewPolicy,applyAIDecisions,DEFAULT_EFFECTIVE_REVIEW_POLICY} from '../public/ai-triage.mjs';
import {saveInlineEcommerce} from '../public/ecommerce-inline-review.mjs';
import {reviewFixture01131} from './review01131-fixture.mjs';
import {calibratedReviewPolicy} from '../public/rule-calibration-policy.mjs';

test('legacy normalization respects v2 and default-effective policies, keeps changed judgments, and never accepts an unsupported history',async()=>{
 for(const policy of [calibratedReviewPolicy({},{}),DEFAULT_EFFECTIVE_REVIEW_POLICY]){
  const {state,catalog}=await legacyConfirmationFixture(),s=state.sessions[0],task=state.tasks[0];
  task.reviewPolicy=structuredClone(policy);s.reviewPolicy=structuredClone(policy);applyAIDecisions(state,task,s.review.completedAt);
  s.review.drafts['EC-TEXT'].source='人工修改';s.review.history.find(h=>h.ruleId==='EC-TEXT').after.source='人工修改';
  const migrated=migrateLegacyConfirmations({state,catalog});assert.equal(migrated.changed,true);assert.doesNotThrow(()=>validateWorkspace(migrated.state,catalog));assert.deepEqual(migrated.state.sessions[0].review.drafts,s.review.drafts);
  const invalid=structuredClone(state);invalid.sessions[0].review.history=[];assert.equal(migrateLegacyConfirmations({state:invalid,catalog}).changed,false);assert.throws(()=>validateWorkspace(invalid,catalog),/确认前须复核/);
  const newer=structuredClone(state);newer.sessions[0].review.classification.schemaVersion='rating-linked-v1';assert.equal(migrateLegacyConfirmations({state:newer,catalog}).changed,false);
 }
});

test('new confirmations do not gain legacy compatibility and retain strict classification reselection',async()=>{
 const {state,catalog}=await reviewFixture01131(),s=state.sessions[0];
 const confirmed=saveInlineEcommerce(state,s.id,{},'2026-12-03T09:00:00+08:00',{confirm:true,classification:{...s.sceneCapabilities.outputs.ecommerceClassification.value,reason:'Synthetic review'}});
 assert.doesNotThrow(()=>validateWorkspace(confirmed,catalog,state));assert.equal(migrateLegacyConfirmations({state:confirmed,catalog}).changed,false);
});

for(const storageMode of ['single','sharded'])test(`legacy confirmed data starts read-only without adding compatibility receipts (${storageMode})`,async t=>{
 const {state,catalog,bytes}=await legacyConfirmationFixture(),original=structuredClone(state),root=new URL('../outputs/service01138-20261203/test-workspaces/',import.meta.url);await fs.mkdir(root,{recursive:true});
 const dataDir=await fs.mkdtemp(path.join(fileURLToPath(root),'legacy-'));let store;
 t.after(async()=>{await store?.close();await fs.rm(dataDir,{recursive:true,force:true});});
 const saved={schemaVersion:1,revision:7,state,catalog,mutations:[]};await fs.writeFile(path.join(dataDir,'workspace.json'),JSON.stringify(saved));
 const source=state.tasks[0].source;await fs.mkdir(path.join(dataDir,'sources'));await fs.writeFile(path.join(dataDir,'sources',source.sha256),bytes);await fs.writeFile(path.join(dataDir,'sources',source.sha256+'.json'),JSON.stringify({...source,createdAt:state.tasks[0].createdAt}));
 assert.throws(()=>validateWorkspace(state,catalog),/确认前须复核/);
 store=await createWorkspaceStore({dataDir,storageMode});const loaded=await store.read(),s=loaded.state.sessions[0];
 assert.equal(s.review.status,'已确认');assert.deepEqual(s,original.sessions[0]);assert.deepEqual(loaded.state.activity,original.activity);assert.deepEqual(loaded.historicalReadOnly.sessionIds,[s.id]);assert.equal(s.review.legacyConfirmation,undefined);
 // The current business validator still rejects the obsolete contract. Reading
 // historical storage no longer invokes it or manufactures a compatibility event.
 assert.throws(()=>validateWorkspace(loaded.state,loaded.catalog),/确认前须复核/);
 const revision=loaded.revision;await store.close();store=await createWorkspaceStore({dataDir,storageMode});assert.equal((await store.read()).revision,revision);
 const reopened=reopenReview(loaded.state,s.id,'2026-12-03T09:00:00+08:00');assert.equal(classificationNeedsJudgment(reopened.sessions[0],'EC-STEPS'),true);assert.throws(()=>confirmReview(reopened,s.id,'2026-12-03T09:01:00+08:00'),/操作步骤结构/);
 await assert.rejects(store.save({baseRevision:revision,mutationId:'reopen-history',state:reopened,catalog:loaded.catalog}),e=>e.code==='HISTORICAL_RECORD_READ_ONLY');
});

for(const language of ['zh','en'])test(`downloaded ${language} template has readable instructions and row-two data round trips`,async()=>{
 const sheets=await readXlsx(await createEcommerceTemplate(language)),dataName=language==='en'?'System export':'系统导出',instructions=language==='en'?'Instructions':'填写说明';
 assert.deepEqual([...sheets[dataName][0]],language==='en'?SYSTEM_EC_HEADERS_EN:SYSTEM_EC_HEADERS);assert.ok(sheets[instructions]);assert.match(JSON.stringify(sheets[instructions]),language==='en'?/Row 1 must be the header row; reviews start from row 2/:/第1行.*表头.*第2行/);
 const row=Array(23).fill('');Object.assign(row,{0:'SYNTHETIC',4:'VMALL-MX-HWB2C',5:'Synthetic review',6:'Synthetic reply',7:'5',8:'Synthetic agent',9:'2026-12-02 09:00:00',16:'2026-12-02 10:00:00'});
 const bytes=await workbook(Object.entries(sheets).map(([name,rows])=>({name,headers:[...rows[0]],rows:name===dataName?[row]:rows.slice(1).map(r=>[...r])})));
 const parsed=await parseEcommerceFile({name:'synthetic-template.xlsx',size:bytes.length,arrayBuffer:async()=>bytes},{standardOnly:true});assert.equal(parsed.valid,true,parsed.errors.join(';'));assert.equal(parsed.sessions.length,1);assert.equal(parsed.sessions[0].ecommerce.row,2);
});
