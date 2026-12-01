import test from 'node:test';
import assert from 'node:assert/strict';
import {IMPORT_WORKSPACE_ERRORS01131_EN as dictionary} from '../public/import-workspace-errors01131-locale-en.mjs';
import {errorDisplay} from '../public/error-diagnostics.mjs';
import {parseBusinessInput} from '../public/business-input.mjs';
import {validateInputProfile} from '../public/input-profiles.mjs';
import {createImportedTask,createBusinessState} from '../public/domain.mjs';
import {createCatalog,createDraft} from '../public/catalog.mjs';
import {prepareRulePrompt} from '../server/rule-preparation.mjs';
import {prepareImportMappingPrompt} from '../server/import-mapping.mjs';
import {importDraftId} from '../server/import-drafts.mjs';

const tokens=value=>[...value.matchAll(/\{\d+\}/g)].map(m=>m[0]).sort();
const captured=fn=>{try{fn();assert.fail('Expected a real validation error.');}catch(error){if(error.code==='ERR_ASSERTION')throw error;return error;}};
const rendered=error=>{const before=String(error?.message??error),result=errorDisplay(error,dictionary);assert.equal(result.diagnostic,null,before);assert.doesNotMatch(result.message,/\p{Script=Han}|A diagnostic was reported|operation could not be completed/iu,before);assert.equal(String(error?.message??error),before);return result.message;};

test('import/workspace English error catalog preserves dynamic coordinates, limits and parameter placeholders',()=>{
 assert.ok(Object.keys(dictionary).length>=650);
 for(const [source,target]of Object.entries(dictionary)){
  assert.deepEqual(tokens(target),tokens(source),source);assert.doesNotMatch(target,/\p{Script=Han}/u,source);assert.ok(target.trim(),source);
  const sourceValue=source.replace(/\{(\d+)\}/g,'SYN_$1');
  assert.equal(rendered(sourceValue),target.replace(/\{(\d+)\}/g,'SYN_$1'),source);
 }
});

test('actual nested business-file XLS error keeps the file coordinate and actionable Save As guidance',async()=>{
 const file={name:'synthetic.xls',arrayBuffer:async()=>assert.fail('Legacy file must not be read')};
 const result=await parseBusinessInput(file);assert.equal(result.valid,false);const message=rendered(result.errors[0]);
 assert.match(message,/File.*row 1.*Content/);assert.match(message,/Save As.*\.xlsx.*upload it again/);
});

test('actual mapping, task and source-import validation errors retain distinct causes in English',()=>{
 const profileError=captured(()=>validateInputProfile({}));assert.match(rendered(profileError),/Profile ID.*nonempty.*64/);
 const taskError=captured(()=>createImportedTask(createBusinessState(),{name:'',now:'2026-12-01T00:00:00Z'}));assert.match(rendered(taskError),/task name.*nonempty.*1,000/i);
 const draftError=captured(()=>importDraftId('invalid-id'));assert.match(rendered(draftError),/valid UUID/);
 const ruleError=captured(()=>prepareRulePrompt({}));assert.match(rendered(ruleError),/source text.*business scene.*source name/);
 const mappingError=captured(()=>prepareImportMappingPrompt({}));assert.match(rendered(mappingError),/original filename.*actual source headers/);
 const catalogError=captured(()=>createDraft(createCatalog(),'unsupported-kind','SYNTHETIC'));
 assert.match(rendered(catalogError),/catalog type.*rules or policies/i);
});

test('nested extension-field and dynamic mapping errors retain coordinates and remediation',()=>{
 assert.match(rendered('Synthetic export第2行【Custom note】：此扩展字段为必填。'),/Synthetic export, row 2, \[Custom note\].*required/);
 assert.match(rendered('请明确映射必需字段 startedAt 的源表头。'),/source header.*startedAt/);
 assert.match(rendered('配置createdAt须为包含时区的真实ISO时间。'),/createdAt.*ISO timestamp.*time zone/);
 assert.match(rendered('映射列 startedAt须为非空文本，且最多160字符。'),/Mapped column startedAt.*nonempty.*160/);
 assert.match(rendered('电商源列映射存在重复字段或来源列冲突，每个核心字段须使用不同原列。'),/source-column mapping.*duplicated.*different source column/);
});
