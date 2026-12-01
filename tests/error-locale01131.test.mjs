import test from 'node:test';
import assert from 'node:assert/strict';
import {setLocale,getLocale,translateError,t} from '../public/i18n.mjs';
import {getErrorDiagnostics,clearErrorDiagnostics} from '../public/error-diagnostics.mjs';
import {errorLocaleCoverage} from '../scripts/error-locale-coverage.mjs';
import {nativeTaskAvailability} from '../public/workspace-language-ui.mjs';
import {assertNativeStageReady,validateLanguagePolicy} from '../public/workspace-language.mjs';
import {englishBusinessExportView} from '../public/report-export-view.mjs';
import {managerState,businessUI,summaryFixture} from './business-report-fixtures.mjs';
const han=/[\u3400-\u9fff]/u;
const english=fn=>{const before=getLocale();setLocale('en');clearErrorDiagnostics();try{return fn();}finally{setLocale(before);clearErrorDiagnostics();}};

test('every directly declared Chinese error template has a concrete English mapping',()=>english(()=>{
 const coverage=errorLocaleCoverage();assert.ok(coverage.total>=1641);assert.equal(coverage.missing,0,JSON.stringify(coverage.rows.filter(row=>!row.covered)));
 for(const row of coverage.rows){
  const shown=translateError(row.source);assert.doesNotMatch(shown,/Open Original diagnostics|The operation could not be completed/,row.files.join(','));
  assert.notEqual(shown,row.source);assert.deepEqual([...row.source.matchAll(/\{\d+\}/g)].map(x=>x[0]).sort(),[...t(row.source).matchAll(/\{\d+\}/g)].map(x=>x[0]).sort(),row.source);
 }
 assert.ok(coverage.dynamicArguments.length>0,'dynamic call sites remain explicitly inventoried, not claimed covered');
}));

test('native stage and material availability retain their original actionable English reason',()=>english(()=>{
 const state={workspaceSettings:{languagePolicy:{mode:'native-v1',contentLanguage:'en'}}};
 for(const code of ['NATIVE_SOURCE_MISMATCH','NATIVE_PILOT_ACTIVATION_REQUIRED','NATIVE_MATERIAL_AMBIGUOUS','EC_ARBITRATION_PENDING','MISSING']){
  const scene=code==='EC_ARBITRATION_PENDING'?'电商评论回复':'新品产品咨询',source=nativeTaskAvailability(state,{scenes:[{scene,status:'blocked',code}]},scene).message;
  assert.equal(translateError(new Error(source)),source);
 }
 let original;try{assertNativeStageReady(state,{stage:1});}catch(error){original=error;}
 assert.match(translateError(original),/^Native execution is not enabled in this implementation stage\. \[NATIVE_LANGUAGE_STAGE_PENDING\]$/);
 try{validateLanguagePolicy({});assert.fail('expected error');}catch(error){assert.equal(translateError(error),'Invalid workspace language policy. [LANGUAGE_POLICY_INVALID]');}
}));

test('unknown diagnostics keep distinct IDs, cause, code, operation and path outside the English message',()=>english(()=>{
 const error=Object.assign(new Error('合成内部失败：测试文件无法读取'),{code:'EACCES',operation:'POST /api/review',diagnosticPath:'D:\\合成测试\\diagnostics.json'}),before={message:error.message,...error};
 const text=translateError(error);assert.match(text,/Access to a local file was denied/);assert.match(text,/EACCES/);assert.doesNotMatch(text,han);
 const first=getErrorDiagnostics()[0];assert.equal(first.original,error.message);assert.equal(first.code,error.code);assert.equal(first.diagnosticPath,error.diagnosticPath);assert.equal(first.operation,error.operation);assert.match(text,new RegExp(first.id));
 assert.equal(translateError(error),text);assert.equal(getErrorDiagnostics().length,1);
 const other=translateError(new Error('合成内部另一个失败'));assert.notEqual(other,text);assert.equal(getErrorDiagnostics().length,2);assert.deepEqual({message:error.message,...error},before);
}));

test('known import templates keep their specific reason and coordinates when source names need original display',()=>english(()=>{
 const mapped=translateError('Synthetic export第2行【Custom】：此扩展字段为必填。');assert.doesNotMatch(mapped,han);assert.match(mapped,/2/);assert.match(mapped,/required/i);assert.doesNotMatch(mapped,/Original diagnostics/);
 const custom=translateError('自定义表第2行【我的备注】：此扩展字段为必填。');assert.doesNotMatch(custom,han);assert.match(custom,/2/);assert.match(custom,/required/i);assert.match(custom,/\[original value\]/);assert.equal(getErrorDiagnostics().at(-1).original,'自定义表第2行【我的备注】：此扩展字段为必填。');
}));

test('classification and XLS guidance remain actionable and preserve rule IDs in dynamic lists',()=>english(()=>{
 assert.match(translateError('分类已更正，请先保存分类复核，再核对并点选受影响项目的结论：EC-TIME、EC-STEPS'),/classification changed.*EC-TIME.*EC-STEPS/i);
 assert.match(translateError('请填写以下项目的判定理由：EC-TEXT、EC-TARGET。'),/judgment reason.*EC-TEXT.*EC-TARGET/i);
 assert.equal(t('需要另存为.xlsx'),'Save as .xlsx required');
 assert.match(translateError('旧版.xls文件暂不支持。请在Excel或WPS中选择“另存为”，将文件类型设为Excel工作簿（.xlsx），保存后重新上传；仅修改文件后缀无效。'),/Save As.*Excel Workbook.*Renaming the extension is not enough/);
}));

test('English report error surfaces preserve native English and isolate unverified provider language',()=>english(()=>{
 const state=managerState(),message='Native execution is not enabled in this implementation stage.',job=summaryFixture({status:'failed',nodes:[{id:'n',status:'failed',error:message,attempts:1}]});
 const html=englishBusinessExportView(state,{...businessUI(),businessReportLanguage:'en'},{job,error:message,translationError:message},state.tasks);
 assert.equal(html.split(message).length-1,3);assert.doesNotMatch(html,/The operation could not be completed/);
 const provider=translateError('La solicitud del modelo ha fallado.');assert.match(provider,/Original diagnostics/);assert.doesNotMatch(provider,/La solicitud/);assert.equal(getErrorDiagnostics().at(-1).original,'La solicitud del modelo ha fallado.');
}));
