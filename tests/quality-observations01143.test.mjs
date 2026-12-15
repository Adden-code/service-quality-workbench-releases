import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewFixture01131,REVIEW_AT} from './review01131-fixture.mjs';
import {readXlsx} from '../public/io.mjs';
import {buildQualityDataXlsx} from '../public/ai-quality-export.mjs';
import {DEFAULT_EFFECTIVE_REVIEW_POLICY,deriveAIDecision} from '../public/ai-triage.mjs';

async function sample(size,{traces=0,bad=0}={}){
 const {state}=await reviewFixture01131(),task=state.tasks[0];
 const policy=task.reviewPolicy=structuredClone(DEFAULT_EFFECTIVE_REVIEW_POLICY);
 state.sessions=Array.from({length:size},(_,n)=>{
  const s=structuredClone(state.sessions[0]);s.reviewPolicy=policy;s.id+='-'+n;s.externalId+='-'+n;
  s.aiExecution.modelId='DeepSeek-synthetic';s.sourceLanguage='en';
  for(const a of s.aiResults){
   a.evidenceValidation={status:'verified'};a.languageValidation={status:'verified',language:'en'};
   if(a.ruleId==='EC-TEXT'){
    if(n<traces)a.evidenceQuotes=[{quote:'Synthetic',locatorRepair:{method:'unique-exact'}}];
    if(n>=size-bad)a.evidenceValidation.status='unverified';
   }
  }
  s.sceneCapabilities.outputs.ecommerceClassification.evidence=[{blockId:'comment',quote:'Synthetic'}];
  s.aiDecision=deriveAIDecision(s,policy,{at:REVIEW_AT,basis:task.basisSnapshot});
  return s;
 });
 return state;
}
const get=(sheet,col,row=1)=>{
 assert.ok(sheet[0].includes(col),col);return sheet[row][sheet[0].indexOf(col)];
};
for(const language of ['zh','en']){
 const l=(zh,en)=>language==='zh'?zh:en;
 const summary=l(['按模型','按批次','按日期','按输出校验语种','按原文语种'],['By model','By batch','By date','By validation language','By source language']);
 const exportData=async state=>readXlsx(await buildQualityDataXlsx(state,{language}));
 test('01143 '+language+' a session without any inspection is not effective or a repair',async()=>{
  const state=await sample(1),s=state.sessions[0];
  s.aiResults=[];delete s.aiDecision;delete s.sceneCapabilities;s.aiExecution={status:'queued'};
  const data=await exportData(state);
  assert.equal(get(data[summary[0]],l('生效会话数','Effective sessions')),'0');
  assert.equal(get(data[summary[0]],l('修复需复核','Output repair')),'0');
  assert.equal(get(data[summary[0]],l('证据核验通过率','Evidence pass rate')),'—');
 });
 test('01143 '+language+' separates effective outcomes, locator traces and blocking repairs on all five dimensions',async()=>{
  for(const traces of [9,0]){
   const data=await exportData(await sample(10,{traces,bad:1}));
   for(const name of summary){
    const sheet=data[name];assert.equal(sheet.length,2);
    const offset=sheet[0].indexOf(l('会话数','Sessions'));
    assert.equal(sheet[0][offset+5],l('生效会话数','Effective sessions'));
    assert.equal(sheet[0][offset+6],l('生效率','Effective rate'));
    assert.equal(sheet[1][offset+5],'9');assert.equal(sheet[1][offset+6],'0.9');
    assert.equal(get(sheet,l('初始阻断数','Blocked')),'1');
    assert.equal(get(sheet,l('修复需复核','Output repair')),'0');
    assert.equal(get(sheet,l('有修复留痕的会话','Sessions with repair traces')),String(traces));
    assert.equal(get(sheet,l('修复留痕率','Repair trace rate')),String(traces/10));
    assert.equal(get(sheet,l('需核验引文数','Evidence eligible')),'50');
    assert.equal(get(sheet,l('证据核验通过率','Evidence pass rate')),'0.98');
   }
   const notes=data[l('统计说明','Read me')].flat().join(' ');
   for(const key of l(['生效会话数','生效率','引文定位','不适用'],['Effective sessions','Effective rate','locator','N/A']))assert.ok(notes.includes(key),key);
  }
 });
 test('01143 '+language+' EC-TIME is N/A even with legacy verification flags, while missing AI quotes score zero',async()=>{
  const state=await sample(22,{bad:22});
  for(const s of state.sessions){
   const time=s.aiResults.find(a=>a.ruleId==='EC-TIME');
   if(s===state.sessions[0])delete time.evidenceValidation;
   const derived=s.aiResults.find(a=>a.ruleId==='EC-PRIVACY');
   derived.source='program-derived';
  }
  const data=await exportData(state),rates=data[l('逐项改判率','Review changes')],items=data[l('逐项明细','Item details')];
  const rate=l('证据核验通过率','Evidence pass rate'),na=l('不适用','N/A');
  for(const [id,expected] of [['EC-TIME',na],['EC-PRIVACY',na],['EC-TEXT','0'],['EC-STEPS','1']]){
   const row=rates.findIndex(r=>r[0]===id);
   assert.equal(get(rates,rate,row),expected,id);assert.equal(get(rates,l('有AI结果','AI results'),row),'22');
   if(expected===na){
    assert.equal(get(rates,l('需核验引文数','Evidence eligible'),row),'0');
    const matches=items.slice(1).filter(a=>a.includes(id));assert.equal(matches.length,22);
    for(const line of matches)assert.equal(line[items[0].indexOf(l('AI证据核验状态','AI evidence status'))],na);
   }
  }
  for(const key of [...summary,l('会话明细','Sessions')])assert.equal(get(data[key],rate),'0.75');
 });
}
