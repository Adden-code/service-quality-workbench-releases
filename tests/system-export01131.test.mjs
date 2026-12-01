import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {workbook} from '../public/io.mjs';
import {parseEcommerceFile} from '../public/ecommerce-input.mjs';
import {parseBusinessInput} from '../public/business-input.mjs';
import {inspectMappedFile} from '../public/input-profiles.mjs';
import {inspectEcommerceMappingSource} from '../public/ecommerce-conversion.mjs';
import {SYSTEM_EC_HEADERS,systemColumns} from '../public/ecommerce-system-source.mjs';
import {validateEcommerceSource,validateEcommerceRecord,EC_HEADERS} from '../public/ecommerce-schema.mjs';
import {importFlowView} from '../public/import-flow-ui.mjs';
import {setLocale,translateError} from '../public/i18n.mjs';

// Synthetic only. The ordered contract is independent of the implementation.
const englishHeaders=['productId','orderCode','skuCode','skuName','carrierName','commentContent','replyContent','score','operator','commentTime','latestReplyTime','moderationStatus','emotionStatus','emotionMarkStatus','addlContent','addlTime','replyFirstTime','replyLastTime','showFirstTime','showLastTime','status','isShow','isReply'];
const values=()=>['000123','SYN-0002','000045','Synthetic item','VMALL-MX-HWB2C','Synthetic review <original>','Synthetic reply & original','5','Synthetic administrator','2026-12-01 09:00:00','2026-12-01 14:00:00','SYN-MODERATION-ONLY','SYN-EMOTION-ONLY','SYN-MANUAL-MARK-ONLY','SYN-ADDITIONAL-ONLY','2026-12-01 15:00:00','2026-12-01 10:00:00','2026-12-01 13:00:00','2026-12-01 16:00:00','2026-12-01 17:00:00','SYN-PROCESS-ONLY','true','true'];
const file=(bytes,name='synthetic-export.xlsx')=>({name,size:bytes.byteLength,arrayBuffer:async()=>bytes});
const make=async(headers=englishHeaders,rows=[values()])=>workbook([{name:'Synthetic export',headers,rows}]);

test('Chinese and English system 23 exports share the deterministic row-2 projection without a mapping receipt',async()=>{
 const parsed=[];
 for(const headers of [SYSTEM_EC_HEADERS,englishHeaders]){
  const bytes=await make(headers),r=await parseEcommerceFile(file(bytes),{standardOnly:true});
  assert.equal(r.valid,true,r.errors.join());assert.equal(r.sessions.length,1);const session=r.sessions[0],record=session.ecommerce;
  assert.equal(record.schemaVersion,6);assert.equal(record.row,2);assert.equal(record.systemSource.dataStartRow,2);assert.equal(record.systemSource.reviewedMapping,null);
  assert.deepEqual(record.systemSource.headers,[...headers]);assert.deepEqual(record.systemSource.values,values());
  assert.equal(record.fileSha256,createHash('sha256').update(bytes).digest('hex'));
  assert.deepEqual(record.systemSource.mappings.map(m=>m.sourceColumn),Array.from({length:23},(_,i)=>i+1));
  assert.equal(record.raw[11],values()[8]);assert.equal(record.raw[13],values()[16]);assert.equal(record.normalizedTimes.replyTime,'2026-12-01T10:00:00+08:00');
  assert.doesNotMatch(JSON.stringify({turns:session.turns,context:session.contextFields}),/SYN-(?:MODERATION|EMOTION|MANUAL|ADDITIONAL|PROCESS)-ONLY/);
  validateEcommerceSource(session);parsed.push(record.raw);
 }
 assert.deepEqual(parsed[0],parsed[1]);
});

test('English source preserves physical extension labels, values, header spelling and leading zeros',async()=>{
 const headers=[...englishHeaders,'Custom note','','Custom note'],row=[...values(),'001 extension','unnamed original','second original'];
 const r=await parseEcommerceFile(file(await make(headers,[row])),{standardOnly:true});assert.equal(r.valid,true,r.errors.join());
 const record=r.sessions[0].ecommerce;assert.deepEqual(record.systemSource.headers,headers);assert.deepEqual(record.systemSource.values,row);assert.equal(record.raw[4],'000123');
 const frozen=JSON.stringify(record);validateEcommerceRecord(record);assert.equal(JSON.stringify(record),frozen);
 const forged=structuredClone(record);forged.raw[8]='Rewritten source';assert.throws(()=>validateEcommerceRecord(forged),/原文不一致/);
});

test('missing, duplicate, misspelled and bilingual-conflicting headers cannot pass standard precheck',async()=>{
 for(const headers of [englishHeaders.slice(0,-1),englishHeaders.map((h,i)=>i===22?'status':h),englishHeaders.map((h,i)=>i===16?'replyFristTime':h),[...englishHeaders,'首次回复时间']]){
  const r=await parseEcommerceFile(file(await make(headers)),{standardOnly:true});assert.equal(r.valid,false);assert.deepEqual(r.sessions,[]);assert.equal(r.turnCount,0);
 }
 assert.throws(()=>systemColumns([...englishHeaders,'commentContent']),/重复/);
});

test('English system export still requires the first physical row as header and preserves selected-sheet identity',async()=>{
 const wrong=await make(['Synthetic title'],[englishHeaders,values()]);assert.equal((await parseEcommerceFile(file(wrong),{standardOnly:true})).valid,false);
 const bytes=await workbook([{name:'Chinese',headers:SYSTEM_EC_HEADERS,rows:[values()]},{name:'English',headers:englishHeaders,rows:[values()]}]);
 const pending=await parseEcommerceFile(file(bytes),{standardOnly:true});assert.equal(pending.valid,false);assert.deepEqual(pending.availableSheetNames,['Chinese','English']);assert.deepEqual(pending.sessions,[]);
 const selected=await parseEcommerceFile(file(bytes),{standardOnly:true,selectedSheet:'English'});assert.equal(selected.valid,true,selected.errors.join());assert.equal(selected.sessions[0].ecommerce.sheetIndex,2);
});

test('adding English aliases does not mutate frozen Chinese or legacy 22 source records',async()=>{
 const chinese=await parseEcommerceFile(file(await make(SYSTEM_EC_HEADERS)),{standardOnly:true});
 const raw=Array(22).fill('');Object.assign(raw,{4:'SYN-OLD',8:'Synthetic legacy review',9:'Synthetic legacy reply',10:'5',11:'Synthetic legacy administrator',12:'2026-12-01 09:00:00',13:'2026-12-01 10:00:00'});
 const legacyBytes=await workbook([{name:'Sheet4',headers:EC_HEADERS,rows:[Array(22).fill(''),raw]}]);
 const legacy=await parseEcommerceFile(file(legacyBytes));assert.equal(legacy.valid,true,legacy.errors.join());assert.equal(legacy.sessions[0].ecommerce.schemaVersion,2);
 const frozen=[chinese.sessions[0],legacy.sessions[0]],before=JSON.stringify(frozen);for(const session of frozen)validateEcommerceSource(session);
 const english=await parseEcommerceFile(file(await make()),{standardOnly:true});assert.equal(english.valid,true,english.errors.join());assert.equal(JSON.stringify(frozen),before);
});

test('frozen pre-0.11.31 Chinese source can retain an English-looking extension without remapping it',async()=>{
 const chinese=await parseEcommerceFile(file(await make(SYSTEM_EC_HEADERS)),{standardOnly:true}),record=structuredClone(chinese.sessions[0].ecommerce);
 // Earlier Chinese-only matching treated this additional header as an extension.
 record.systemSource.headers.push('productId');record.systemSource.values.push('SYN-HISTORIC-EXTENSION');
 const before=JSON.stringify(record);assert.doesNotThrow(()=>validateEcommerceRecord(record));assert.equal(JSON.stringify(record),before);assert.equal(record.raw[4],'000123');
});

test('all user import entry points give actionable XLS Save As guidance without reading old-format bytes',async()=>{
 const old={name:'synthetic-export.XLS',size:512,arrayBuffer:async()=>{assert.fail('Unsupported .xls must be rejected before reading');}};
 for(const parse of [parseEcommerceFile,parseBusinessInput,inspectMappedFile]){
  const r=await parse(old);assert.equal(r.valid,false);assert.match(r.errors.join(),/另存为/);assert.match(r.errors.join(),/\.xlsx/);assert.match(r.errors.join(),/重新上传/);
 }
 await assert.rejects(inspectEcommerceMappingSource(old),/另存为.*\.xlsx.*重新上传/);
});

test('renaming a legacy OLE workbook to XLSX keeps actionable Save As guidance',async()=>{
 const bytes=new Uint8Array([0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1,0,0,0,0]);
 for(const parse of [parseEcommerceFile,parseBusinessInput,inspectMappedFile]){
  const r=await parse(file(bytes));assert.equal(r.valid,false);assert.match(r.errors.join(),/另存为/);assert.match(r.errors.join(),/仅修改文件后缀无效/);
 }
 await assert.rejects(inspectEcommerceMappingSource(file(bytes)),/另存为/);
});

test('XLS upload explains Save As in both interface languages and does not offer AI conversion',async t=>{
 t.after(()=>setLocale('zh',{storage:null}));
 const parsed=await parseEcommerceFile({name:'synthetic.xls',arrayBuffer:async()=>new Uint8Array()});
 for(const locale of ['zh','en']){
  setLocale(locale,{storage:null});const html=importFlowView({file:{name:'synthetic.xls'},parsed},{ecommerce:true});
  assert.match(html,/synthetic.xls/);assert.doesNotMatch(html,/data-act="import-ai-convert"/);assert.match(html,locale==='zh'?/另存为/:/Save As/);
  assert.match(translateError(parsed.errors[0]),locale==='zh'?/重新上传/:/upload it again/);
 }
});
