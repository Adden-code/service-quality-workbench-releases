import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import path from 'node:path';
import {setLocale} from '../public/i18n.mjs';
import {verificationNotes,UNKNOWN_SITE_NOTE} from '../public/import-verification-notes.mjs';
import {d,ruleDisplayName} from '../public/content-translation-ui.mjs';
import {reviewPolicyDescription,triagePolicyFields} from '../public/review-routing-ui.mjs';
import {taskReviewPolicySummary} from '../public/task-queue-ui.mjs';
import {DEFAULT_EFFECTIVE_REVIEW_POLICY} from '../public/default-effective-review.mjs';
import {workflowRetryGroups,workflowTimelineItems} from '../public/workflow-retry-groups.mjs';
import {workflowView} from '../public/workflow-view.mjs';
import {createWorkflowManager} from '../public/workflow-manager.mjs';
import {createWorkflowTraceStore} from '../server/workflow-traces.mjs';
import {capabilityChain,makeRun} from './ui-followups01137-fixtures.mjs';

for(const locale of ['zh','en']){
 test(`${locale}: preflight groups only same sheet/cause and preserves gaps and source`,()=>{
  setLocale(locale);const warnings=[...[5,2,4,3,8,8].map(n=>`Sheet2第${n}行${UNKNOWN_SITE_NOTE}`),`Sheet3第2行${UNKNOWN_SITE_NOTE}`,'Sheet2第3行：缺少评论内容；缺少回复内容。','Sheet2第4行：缺少评论内容'];const before=structuredClone(warnings),notes=verificationNotes(warnings);
  assert.equal(notes.length,4);assert.match(notes[0],/2–5, 8/);assert.match(notes[1],/Sheet3/);assert.match(notes[2],/3–4/);assert.deepEqual(warnings,before);if(locale==='en')assert.doesNotMatch(notes.join(''),/[\u3400-\u9fff]/);
 });
 test(`${locale}: all EC preflight warning families translate without changing sheet names`,()=>{
  setLocale(locale);const warnings=['缺少评论内容','缺少回复内容','缺少管理员，不能核对同管理员批次重复','评论时间无法识别为有效北京时间','缺少评论时间','首次回复时间无法识别为有效北京时间','缺少首次回复时间','首次回复时间早于评论时间，时效待判定'].map(x=>`Sheet2第2行：${x}`);
  warnings.push('已忽略未选工作表：Sheet1；仅导入Sheet2。','Sheet2的Region/区域重叠别名按22个核心字段保留的原相对顺序定位，请核对两个区域字段；原表头与核心字段相对顺序保留该依据。','Sheet2已使用用户分别确认字段映射与原文样例的源列映射；原文件、原表头、原列值和物理行列保持不变。','Sheet2扩展列表头含空标签或重复标签，已按原列位置完整保留。');
  const notes=verificationNotes(warnings);assert.equal(notes.length,12);if(locale==='en')assert.doesNotMatch(notes.join(''),/[\u3400-\u9fff]/);
 });
 test(`${locale}: frozen criteria label is available offline, custom names remain original`,()=>{
  setLocale(locale);const item={title:'场景冻结口径',version:'V3.3'},before=structuredClone(item);assert.equal(d(item.title),locale==='en'?'Frozen scenario criteria':item.title);assert.equal(ruleDisplayName(item),d(item.title));assert.deepEqual(item,before);assert.match(d('自定义冻结口径'),/自定义冻结口径/);
 });
 test(`${locale}: wizard and task describe actual mode without stale mandatory confirmation`,()=>{
  setLocale(locale);const policy=DEFAULT_EFFECTIVE_REVIEW_POLICY,summary=reviewPolicyDescription(policy),fields=triagePolicyFields(policy,{allowDefaultEffective:true});assert.ok(fields.includes(summary));assert.ok(taskReviewPolicySummary({reviewPolicy:policy}).includes(summary));assert.match(summary,locale==='en'?/confirmation is optional/:/确认是可选/);assert.doesNotMatch(summary,/all judgments require human|所有初判均须/);
  assert.match(reviewPolicyDescription({version:1,enabled:false}),locale==='en'?/after human confirmation/:/人工确认后/);assert.match(reviewPolicyDescription({version:2,enabled:true}),/5%/);assert.match(reviewPolicyDescription({version:1,enabled:true}),locale==='en'?/confidence/:/置信度/);
 });
 test(`${locale}: recovered attempts collapse, failures stay red, details retain raw diagnostics`,()=>{
  setLocale(locale);const run=makeRun(),groups=workflowRetryGroups(run.nodes),state={active:true,runs:[run],run,runId:run.id,taskId:run.taskId,nodeId:run.nodes[1].id};
  const html=workflowView(state);assert.equal((html.match(/data-retry-group=/g)||[]).length,2);assert.match(html,/aria-expanded="false"/);assert.match(html,/workflow-retry-group failed/);assert.match(html,/workflow-recovered-error/);assert.match(html,/SQE-SYNTHETIC/);assert.match(html,locale==='en'?/Retried successfully/:/重试已成功/);const opened=workflowView({...state,expandedRetryGroups:[groups[0].id]});assert.match(opened,/aria-expanded="true"/);assert.deepEqual(run.nodes[1].status,'failed');
 });
}
test('completed model and persist cannot conceal a failed validation',()=>{
 const nodes=[1,2,3].flatMap(i=>['model','validation','persist'].map(step=>({id:`r0-a${i}-${step}`,status:step==='validation'?'failed':'completed',output:step==='persist'?{status:'failed'}:{}})));const g=workflowRetryGroups(nodes)[0];assert.equal(g.status,'failed');assert.deepEqual(g.recoveredNodeIds,[]);
});
test('groups never cross rows, capabilities or recovery scopes; later failed attempt is not recovered',()=>{
 const nodes=[...capabilityChain(),...capabilityChain(1),...capabilityChain(0,undefined,'intent'),...capabilityChain().map(n=>({...n,id:n.id.replace('-a1-','-recovery-')}))];const g=workflowRetryGroups(nodes);assert.equal(g.length,4);assert.equal(workflowTimelineItems(nodes).length,4);assert.equal(workflowRetryGroups(capabilityChain(0,['failed','completed','failed']))[0].status,'failed');
});
test('incomplete retry has no invented success; single attempt keeps normal detail',()=>{
 assert.equal(workflowRetryGroups(capabilityChain(0,['failed'])).length,0);const g=workflowRetryGroups(capabilityChain(0,['failed','running']))[0];assert.equal(g.status,'running');assert.deepEqual(g.recoveredNodeIds,[]);
});
test('grouped paging keeps entire retry chains together; stored and exported JSON unchanged',async t=>{
 const base=path.resolve('outputs/service01137-20261202');await fs.mkdir(base,{recursive:true});const dir=await fs.mkdtemp(path.join(base,'trace-'));const store=await createWorkflowTraceStore({dataDir:dir});t.after(()=>store.close());
 const definition=makeRun(),nodes=definition.nodes;await store.begin({id:definition.id,taskId:definition.taskId,kind:'test',engine:'synthetic',nodes:nodes.map(({id,label})=>({id,label}))});
 for(const n of nodes)try{await store.step(definition.id,n.id,n.input,async()=>{if(n.status==='failed')throw Object.assign(new Error('synthetic failure'),{code:'INVALID_OUTPUT',traceOutput:n.output});return n.output;});}catch{}
 await store.finish(definition.id,{status:'partial'});const before=await fs.readFile(path.join(dir,'workflow-runs',definition.id+'.json'));
 const page=await store.readPage(definition.id,{grouped:true,limit:1});assert.equal(page.nodes.length,6);assert.equal(page.retryGroups[0].status,'recovered');assert.equal(page.totalTimelineItems,2);assert.equal(page.pageEnd,1);assert.ok(page.nodes.every(n=>n.snapshotDeferred&&n.output===null));
 const second=await store.readPage(definition.id,{grouped:true,limit:1,offset:page.pageEnd});assert.equal(second.retryGroups[0].status,'failed');assert.equal(second.nodes.length,6);const raw=await store.read(definition.id);assert.equal(raw.nodes[1].status,'failed');assert.deepEqual(await fs.readFile(path.join(dir,'workflow-runs',definition.id+'.json')),before);assert.equal((await store.readPage(definition.id,{limit:1})).nodes.length,1);
});
test('manager preserves group expansion across refresh, export remains exact',async()=>{
 const run=makeRun(),downloads=[];const manager=createWorkflowManager({getToken:()=> 'synthetic',fetchImpl:async url=>({ok:true,json:async()=>url.includes('?')?{runs:[run]}:structuredClone(run)}),download:async blob=>downloads.push(JSON.parse(await blob.text()))});
 try{await manager.open(run.taskId);const id=workflowRetryGroups(run.nodes)[0].id;await manager.handleAction('workflow-retry-toggle',{dataset:{id}});await manager.handleAction('workflow-refresh');assert.deepEqual(manager.getState().expandedRetryGroups,[id]);assert.equal(manager.getState().nodeId,run.nodes[7].id);await manager.handleAction('workflow-export');await new Promise(r=>setTimeout(r,0));assert.deepEqual(downloads[0],run);}finally{manager.stop();}
});
