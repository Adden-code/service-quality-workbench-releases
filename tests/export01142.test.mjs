import test from 'node:test';
import assert from 'node:assert/strict';
import {readXlsx,workbook} from '../public/io.mjs';
import {parseEcommerceFile} from '../public/ecommerce-input.mjs';
import {SYSTEM_EC_HEADERS_EN} from '../public/ecommerce-system-source.mjs';
import {reviewFixture01131} from './review01131-fixture.mjs';
import {DEFAULT_EFFECTIVE_REVIEW_POLICY,deriveAIDecision} from '../public/ai-triage.mjs';
import {saveInlineEcommerce} from '../public/ecommerce-inline-review.mjs';
import {createBusinessDeliverySnapshot,buildBusinessDeliveryXlsx} from '../public/business-delivery.mjs';
import {defaultScenePackage,resolveSceneRuntime} from '../public/scene-configuration.mjs';
import * as exportsUI from '../public/business-export-manager.mjs';
import {businessExportView} from '../public/business-export-view.mjs';
import {setLocale} from '../public/i18n.mjs';

const when='2026-12-15T04:00:00Z';
async function sample(){
 const f=await reviewFixture01131(),state=f.state,task=state.tasks[0],s=state.sessions[0];
 task.reviewPolicy=s.reviewPolicy=structuredClone(DEFAULT_EFFECTIVE_REVIEW_POLICY);
 const pkg=defaultScenePackage({id:task.scene,name:task.scene,engine:'ecommerce'},task.basisSnapshot);
 pkg.configuration.executionMode='configured';pkg.template.renderMode='configured';
 task.executionSnapshot={configuration:pkg.configuration,template:pkg.template,runtime:resolveSceneRuntime(pkg.configuration)};
 task.createdAt='2026-12-14T17:00:00Z';
 const row=Array(23).fill('');
 Object.assign(row,{0:'P1',4:'VMALL-MX-HWB2C',5:'Good product.',6:'Thank you.',7:'5',8:'Agent A',9:'2026-11-01 09:00:00',16:'2026-11-01 10:00:00',22:'Yes'});
 const headers=[...SYSTEM_EC_HEADERS_EN];headers.splice(4,0,'Extra');row.splice(4,0,'=KEEP()');
 const bytes=await workbook([{name:'System',headers,rows:[row]}]);
 const parsed=await parseEcommerceFile({name:'synthetic.xlsx',size:bytes.length,arrayBuffer:async()=>bytes});
 assert.equal(parsed.valid,true,JSON.stringify(parsed.errors));
 s.ecommerce=parsed.sessions[0].ecommerce;s.externalId=parsed.sessions[0].externalId;task.source={...task.source,sha256:s.ecommerce.fileSha256};
 s.aiResults.forEach(r=>{r.evidenceValidation={status:'verified'};r.languageValidation={status:'verified',language:'en'};});
 s.aiResults[1].reason='The original AI explanation.';s.aiExecution.modelId='Synthetic-Model';
 s.aiDecision=deriveAIDecision(s,s.reviewPolicy,{at:when,basis:task.basisSnapshot});
 return {state,task,s};
}
const snap=(state,mode='combined')=>createBusinessDeliverySnapshot(state,{taskId:state.tasks[0].id,now:when,conclusionMode:mode});
const modify=({state,s})=>saveInlineEcommerce(state,s.id,{'EC-TEXT':{verdict:'不符合',reason:'Ambiguous wording.'}},when,{confirm:true});
const find=(sheet,key,row=1)=>{const i=sheet[0].indexOf(key);assert.ok(i>=0,'Missing '+key+' in '+sheet[0]);return sheet[row][i];};
for(const language of ['en','zh']){
 const en=language==='en',L=(a,b)=>en?b:a;
 test('01142 '+language+' slim detail, raw extensions, dual fields and audit separation',async()=>{
  const f=await sample(),before=snap(f.state),saved=structuredClone(before);
  const changed=modify(f);
  const exportDetails=async snapshot=>readXlsx(await exportsUI.buildEcDetailsXlsx(snapshot,{translations:{[f.s.id]:{comment:{status:'same',text:'Good product.',detectedLanguage:'en'},reply:{status:'same',text:'Thank you.',detectedLanguage:'en'}}}},{language}));
  const plain=await exportDetails(before),sheets=await exportDetails(snap(changed));
  const [main,guide]=Object.values(sheets);assert.deepEqual(Object.keys(sheets),[L('检核明细','Inspection details'),L('字段说明','Field Guide')]);
  assert.equal(main.length,2);assert.equal(guide.length,main[0].length+1);
  assert.equal(main[0].length,24+3+2+16+4);
  assert.equal(main[1][23],'=KEEP()');assert.equal(main[0][23],'Extra');
  assert.ok(guide.some(r=>r.includes('展示商品ID')&&r.includes('productId')));
  const first=L('AI初判','AI initial'),current=L('现行结论','Current'),name=L('文本质量','Text quality');
  assert.equal(find(main,name+' · '+first),'Pass');assert.equal(find(main,name+' · '+current),'Fail');
  assert.equal(find(Object.values(plain)[0],name+' · '+current),'Pass');
  assert.ok(find(main,L('AI原始理由摘要','Original AI reason summary')).includes('original AI'));
  assert.ok(find(main,L('不合格原因总结','Summary of Reasons for Non-compliance')).includes('Ambiguous'));
  assert.equal(find(main,L('结果来源','Result source')),L('人工改判','Human modified'));
  assert.equal(find(main,L('好评细分','Positive rating subtype')+' · '+first),L('好评正向','Positive'));
  assert.equal(find(main,L('用户声音','Customer voice')+' · '+current),L('无负面声音','No negative feedback'));
  assert.equal(find(Object.values(await exportDetails(snap(changed,'ai')))[0],name+' · '+current),'Fail');
  assert.deepEqual(before,saved);
  const audit=await readXlsx(await buildBusinessDeliveryXlsx(snap(changed),{},{language}));
  assert.ok(Object.keys(audit).length>=8);assert.ok(audit[L('判定来源与分流','Result provenance')]);
 });
 test('01142 '+language+' opt-in audit and local quality controls',async()=>{
  const {state,task}=await sample();setLocale(language);
  const html=businessExportView(state,{businessTaskId:task.id,businessReportLanguage:language},{});
  assert.match(html,/id="business-audit"/);assert.doesNotMatch(html,/id="business-audit"[^>]+checked/);
  assert.match(html,/data-act="quality-download"/);
 });
}
test('01142 only actual reviews count, blocked rows retain the initial causes, engines use the matching run',async()=>{
 const f=await sample(),st=modify(f),first=st.sessions[0];
 for(const [i,flag] of ['none','language','repair','evidence','classification','failed'].entries()){
  const s=structuredClone(f.s);s.id+='-'+i;st.sessions.push(s);
  if(flag==='language')s.aiResults[2].languageValidation={language:'en',status:'mismatch',requiresHumanReview:true};
  if(flag==='repair')s.sceneCapabilities.outputs.ecommerceClassification.coercion={requiresHumanReview:true,changes:[{}]};
  if(flag==='evidence')s.aiResults[2].evidenceValidation={status:'unverified'};
  if(flag==='classification')s.sceneCapabilities.outputs.ecommerceClassification.status='failed';
  if(flag==='failed'){s.aiExecution.status='failed';s.aiResults=[];}
 }
 const saved=structuredClone(st);
 const opts={language:'en',from:'2026-12-15',to:'2026-12-15',taskIds:[first.taskId],runs:[{id:first.aiExecution.runId,taskId:first.taskId,engine:'spring-ai'}]};
 const sheets=await readXlsx(await exportsUI.buildQualityDataXlsx(st,opts));
 const items=sheets['Item details'],sessions=sheets['Sessions'],rates=sheets['Review changes'];
 assert.equal(items.length,1+7*8);assert.equal(sessions.length,8);
 assert.equal(find(items,'Engine'),'spring-ai');assert.equal(find(items,'Model'),'Synthetic-Model');
 assert.equal(find(items,'Source language'),'Unknown');assert.equal(find(items,'Validation language'),'en');
 assert.equal(find(items,'Review status',9),'untouched');
 const row=rates.findIndex(r=>r.includes('EC-TEXT'));
 assert.equal(find(rates,'Reviewed',row),'1');assert.equal(find(rates,'Untouched',row),'6');
 assert.equal(find(rates,'Changed',row),'1');assert.equal(find(rates,'Change rate',row),'1');
 assert.equal(find(sessions,'AI blocked',2),'No');
 for(const [i,reason] of ['language','repair','evidence','classification','row'].entries())assert.match(find(sessions,'Initial blockers',3+i),new RegExp(reason,'i'));
 const group=sheets['By validation language'];
 assert.equal(find(group,'Blocked',group.findIndex(r=>r[0]==='en')),'4');
 assert.equal(find(group,'Blocked',group.findIndex(r=>r[0]==='Unknown')),'1');
 assert.equal(find(sheets['By date'],'Sessions',1),'7');
 assert.deepEqual(st,saved);
 await assert.rejects(exportsUI.buildQualityDataXlsx(st,{...opts,from:'2026-12-16'}));
});

test('01142 classification pairs, changed subtype and voice, review and repair counts in both files',async()=>{
 const f=await sample();
 f.s.sceneCapabilities.outputs.ecommerceClassification.coercion={requiresHumanReview:true,changes:[{field:'polarity'}]};
 const state=saveInlineEcommerce(f.state,f.s.id,{'EC-STEPS':{verdict:'符合'}},when,{confirm:true,
  classification:{evaluationType:'好评负向',vocKind:'substantive',reason:'The customer reported a problem.'}});
 const snapshot=snap(state);
 const main=Object.values(await readXlsx(await exportsUI.buildEcDetailsXlsx(snapshot)))[0];
 assert.equal(find(main,'好评细分 · AI初判'),'好评正向');
 assert.equal(find(main,'好评细分 · 现行结论'),'好评负向');
 assert.equal(find(main,'用户声音 · 现行结论'),'实质问题');
 assert.match(find(main,'AI原始理由摘要'),/Synthetic AI classification/);
 const quality=await readXlsx(await exportsUI.buildQualityDataXlsx(state));
 const byItem=quality['逐项改判率'],session=quality['会话明细'];
 assert.equal(find(byItem,'改判率',byItem.findIndex(r=>r[0]==='SUBTYPE')),'1');
 assert.equal(find(byItem,'改判率',byItem.findIndex(r=>r[0]==='TYPE')),'0');
 assert.equal(find(session,'初始阻断'),'是');
 assert.equal(find(session,'当前待人工'),'否');
 assert.equal(find(quality['按批次'],'修复留痕率'),'1');
 assert.equal(find(quality['按批次'],'生效率'),'1');
 assert.equal(find(quality['置信度分布'],'AI结果'),'6');
});
test('01142 multi-task scope is inclusive, excludes voids, never guesses a missing engine, no inference or HTTP writes',async()=>{
 const {state,task,s}=await sample();
 for(const [i,id] of ['second','void','other'].entries()){
  const copy=structuredClone(task);copy.id=id;copy.name=id;copy.createdAt='2026-12-'+(16+i)+'T15:59:59Z';
  if(id==='void')copy.lifecycle={voidedAt:when};if(i===0)copy.lifecycle={archivedAt:when};
  state.tasks.push(copy);state.sessions.push({...structuredClone(s),taskId:id,id:'row-'+i});
 }
 const opts={language:'en',taskIds:[task.id,'second','void'],from:'2026-12-15',to:'2026-12-17'};
 const q=await readXlsx(await exportsUI.buildQualityDataXlsx(state,opts));
 assert.equal(q.Sessions.length,3);assert.equal(q['By date'].length,3);
 assert.equal(find(q.Sessions,'Engine'),'Unknown');
 assert.equal(find(q['Review changes'],'Change rate'),'—');
 const requests=[],ui={},downloads=[];setLocale('en');
 const manager=exportsUI.createBusinessExportManager({getState:()=>state,getUI:()=>ui,download:async v=>downloads.push(v),
  api:async(url,{method='GET'}={})=>{requests.push([method,url]);return {runs:[]};}});
 manager.handleChange('quality-task-second',true);
 manager.handleChange('quality-from','2026-12-16');
 await manager.handleAction('quality-download');
 assert.deepEqual(requests,[['GET','/api/workflow/runs?compact=1&taskId=second']]);
 assert.equal((await readXlsx(downloads[0])).Sessions[1][0],'second');manager.close();
});
test('01142 blocked output, human changes without confirmation and untouched AI are distinct',async()=>{
 const f=await sample();
 const state=saveInlineEcommerce(f.state,f.s.id,{'EC-TEXT':{verdict:'不符合',reason:'Wording.'}},when);
 const other=structuredClone(f.s);other.id+='-blocked';other.aiResults[0].evidenceValidation.status='unverified';
 state.sessions.push(other);
 const q=await readXlsx(await exportsUI.buildQualityDataXlsx(state,{language:'en'}));
 const rates=q['Review changes'];
 assert.equal(find(rates,'Reviewed',rates.findIndex(r=>r[0]==='EC-TEXT')),'1');
 assert.equal(find(rates,'Reviewed',rates.findIndex(r=>r[0]==='EC-STEPS')),'0');
 assert.equal(find(q.Sessions,'Result source',2),'Pending human');
 assert.equal(find(q.Sessions,'AI blocked',2),'Yes');
});
test('01142 compact export also works for a pre-23 source without a configured scene',async()=>{
 const f=await reviewFixture01131(),before=snap(f.state);
 const [main,guide]=Object.values(await readXlsx(await exportsUI.buildEcDetailsXlsx(before)));
 assert.equal(main.length,2);assert.equal(guide.length,main[0].length+1);
 assert.equal(find(main,'质检任务ID'),f.state.tasks[0].id);
});

import {reopenReview} from '../public/domain.mjs';
import {finalReviewSource,defaultEffectiveBlockers,requiresHumanReview} from '../public/ai-triage.mjs';
import {inlineEcommerceView} from '../public/ecommerce-inline-review.mjs';

for(const language of ['zh','en']){
 const L=(a,b)=>language==='en'?b:a;
 const cols=async state=>Object.values(await readXlsx(await exportsUI.buildEcDetailsXlsx(snap(state),{},{language})))[0];
 test('v81 '+language+' source tracks actual values, never past clicks, reverted drafts or reason-only edits',async()=>{
  const {state,s}=await sample(),initial=s.aiResults.find(r=>r.ruleId==='EC-PRIVACY');
  const check=async (current,changed)=>{
   const [r]=current.sessions;
   assert.equal(finalReviewSource(r),changed?'human_changed':'human_confirmed');
   const main=await cols(current);
   assert.equal(find(main,L('结果来源','Result source')),changed?L('人工改判','Human modified'):L('人工确认','Human confirmed'));
   assert.ok(find(main,L('AI原始理由摘要','Original AI reason summary')).includes(initial.reason));
   assert.equal(find(main,L('回复内容合规 · 现行结论','Reply compliance · Current')),changed?'Fail':'Pass');
   const audit=await readXlsx(await buildBusinessDeliveryXlsx(snap(current),{},{language}));
   assert.equal(audit[L('判定来源与分流','Result provenance')][1][2],find(main,L('结果来源','Result source')));
  };
  await check(saveInlineEcommerce(state,s.id,{},when,{confirm:true}),false);
  await check(saveInlineEcommerce(state,s.id,{'EC-PRIVACY':{...initial,reason:'Edited note only'}},when,{confirm:true}),false);
  const changed=saveInlineEcommerce(state,s.id,{'EC-PRIVACY':{verdict:'不符合',reason:'Human finding'}},when,{confirm:true});
  await check(changed,true);
  const reopened=reopenReview(changed,s.id,when);
  const restored=saveInlineEcommerce(reopened,s.id,{'EC-PRIVACY':initial},when,{confirm:true});
  await check(restored,false);
  assert.ok(restored.sessions[0].review.history.some(h=>h.after?.reason==='Human finding'));
  assert.equal(finalReviewSource(s),'ai_initial_effective');
 });
 test('v81 '+language+' program timing without quote vs explicit unverified evidence',async()=>{
  const {state,s}=await sample();
  const timing=s.aiResults.find(r=>r.ruleId==='EC-TIME');
  delete timing.evidenceValidation;delete timing.evidenceQuotes;
  timing.timeFacts={outcome:'pass',elapsedMs:3000,thresholdHours:24};
  assert.deepEqual(defaultEffectiveBlockers(s),[]);
  assert.equal(finalReviewSource(s),'ai_initial_effective');
  assert.ok(!((await cols(state))[0].includes(L('证据核验状态','Evidence verification status'))));
  s.aiResults.find(r=>r.ruleId==='EC-TARGET').evidenceValidation={status:'unverified'};
  assert.equal(requiresHumanReview(s),true);
  assert.equal(finalReviewSource(s),null);
  assert.equal(find(await cols(state),L('结果来源','Result source')),L('待人工处理','Pending human'));
  const audit=await readXlsx(await buildBusinessDeliveryXlsx(snap(state),{},{language}));
  assert.ok(audit[L('证据核验明细','Evidence verification')].some(r=>r[2]==='EC-TARGET'&&r[3]===L('未核验','Unverified')));
  setLocale(language);
  const card=inlineEcommerceView(state,s,{});
  assert.doesNotMatch(card,/evidence-unverified|Evidence unverified|依据未核验|>Change<|>改判</);
 });
}
