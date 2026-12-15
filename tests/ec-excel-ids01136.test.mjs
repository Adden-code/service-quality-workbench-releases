import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {workbook,readXlsx} from '../public/io.mjs';
import {parseEcommerceFile} from '../public/ecommerce-input.mjs';
import {SYSTEM_EC_HEADERS} from '../public/ecommerce-system-source.mjs';
import {EC_RULE_IDS,EC_HEADERS} from '../public/ecommerce-schema.mjs';
import {createBusinessDeliverySnapshot,buildBusinessDeliveryXlsx} from '../public/business-delivery.mjs';
import {buildBusinessReportHtml} from '../public/business-report.mjs';
import {defaultScenePackage,resolveSceneRuntime} from '../public/scene-configuration.mjs';
import {ecOriginalConversationId} from '../public/ec-delivery-identity.mjs';
import {publishedFixture} from './v21-runtime-fixtures.mjs';
import {sceneReportFixture} from './scene-report-fixtures.mjs';
import {buildSceneDeliveryXlsx} from '../public/scene-delivery.mjs';

const englishHeaders=['productId','orderCode','skuCode','skuName','carrierName','commentContent','replyContent','score','operator','commentTime','latestReplyTime','moderationStatus','emotionStatus','emotionMarkStatus','addlContent','addlTime','replyFirstTime','replyLastTime','showFirstTime','showLastTime','status','isShow','isReply'];
async function fixture(format,configured,sourceLanguage='zh'){
 const system=format==='system',headers=system?[...(sourceLanguage==='en'?englishHeaders:SYSTEM_EC_HEADERS),'SYN extension']: [...EC_HEADERS,'SYN extension'];
 const records=[2,7].map((n)=>system?['00123',`SYN-ORDER-${n}`,'00045','Synthetic item','VMALL-MX-HWB2C',`Synthetic review ${n}`,`Synthetic reply ${n}`,'5','Synthetic operator','2026-12-01 09:00:00','','','','','','','2026-12-01 10:00:00','','','','','','',`Source extension ${n}`]:['','W49','','','00123',`SYN-ORDER-${n}`,'00045','Synthetic item',`Synthetic review ${n}`,`Synthetic reply ${n}`,'5','Synthetic operator','2026-12-01 09:00:00','2026-12-01 10:00:00','好评正向',...Array(7).fill(''),`Source extension ${n}`]);
 if(!system){[headers[8],headers[9]]=[headers[9],headers[8]];for(const row of records)[row[8],row[9]]=[row[9],row[8]];}
 const bytes=await workbook([{name:'Synthetic source',headers,rows:system?records:[Array(headers.length).fill('Synthetic criteria'),...records],rowNumbers:system?[2,7]:[2,3,7]}]);
 const parsed=await parseEcommerceFile({name:'synthetic-ids.xlsx',size:bytes.length,arrayBuffer:async()=>bytes});assert.equal(parsed.valid,true,parsed.errors.join(';'));
 const {state}=publishedFixture(parsed.sessions),task=state.tasks[0];task.source.worksheet={name:'Synthetic source',index:1};task.classificationReviewPolicy='rating-linked-v1';
 if(configured){const pkg=defaultScenePackage({id:'电商评论回复',name:'电商评论回复',engine:'ecommerce'},task.basisSnapshot);pkg.configuration.executionMode='configured';pkg.template.renderMode='configured';task.executionSnapshot={configuration:pkg.configuration,template:pkg.template,runtime:resolveSceneRuntime(pkg.configuration)};}
 for(const session of state.sessions){session.aiExecution={status:'completed',runId:'synthetic-export'};session.aiResults=EC_RULE_IDS.map(ruleId=>({ruleId,verdict:ruleId==='EC-TEXT'?'不符合':'符合',reason:'Synthetic source-backed finding.',evidence:[],referenceIds:[]}));}
 const snapshot=createBusinessDeliverySnapshot(state,{taskId:task.id,conclusionMode:'ai',now:'2026-12-02T08:00:00Z'});
 return{snapshot,state,parsed,headers,bytes};
}

for(const format of ['system','legacy22'])for(const configured of [false,true])for(const language of ['zh','en'])test(`${format} ${configured?'configured':'legacy'} ${language}: every detail row exposes task and original IDs with untouched sources`,async()=>{
 const {snapshot,state,headers,bytes}=await fixture(format,configured,language),before=JSON.stringify(snapshot),stateBefore=JSON.stringify(state);
 // Exercise a saved older snapshot that did not yet retain record.externalId.
 if(!configured)for(const record of snapshot.records)delete record.externalId;
 const savedBefore=JSON.stringify(snapshot),output=await buildBusinessDeliveryXlsx(snapshot,{}, {language}),tables=await readXlsx(output),main=tables[language==='en'?(format==='system'||configured?'Inspection details':'Inspection Details'):'检核明细'];
 const twoRows=format==='system'||configured,header=main[twoRows?1:0],sourceIndex=header.indexOf(language==='en'?'Source row':'来源物理行'),taskIndex=header.indexOf(language==='en'?'Inspection task ID':'质检任务ID'),originalIndex=header.indexOf(language==='en'?'Original conversation ID':'原会话ID');
 assert.equal(taskIndex,sourceIndex+1);assert.equal(originalIndex,taskIndex+1);assert.ok(sourceIndex>=22);
 if(format==='system')assert.deepEqual(header.slice(0,headers.length),headers);
 const rows=main.slice(2);assert.equal(rows.length,snapshot.records.length);
 for(const row of rows){const sourceRow=Number(row[sourceIndex]),record=snapshot.records.find(record=>record.sourceRow===sourceRow),session=state.sessions.find(session=>session.id===record.id);assert.equal(row[taskIndex],snapshot.taskId);assert.match(row[taskIndex],/^TASK-IMPORT-/);assert.equal(row[originalIndex],session.externalId);assert.match(row[originalIndex],/^EC-/);assert.notEqual(row[originalIndex],session.id);assert.deepEqual(row.slice(0,format==='system'?headers.length:22),format==='system'?record.systemSource.values:configured?headers.slice(0,22).map(header=>record.raw22[snapshot.headers22.indexOf(header)]):record.raw22);}
 const guide=tables[language==='en'?'Field Guide':'字段说明'];assert.ok(guide);
 assert.equal(header.at(-1),language==='en'?'Result source':'结果来源');
 const provenance=tables[language==='en'?'Result provenance':'判定来源与分流'];
 for(const row of rows)assert.equal(row.at(-1),provenance.find(entry=>entry[1]===row[originalIndex])?.[2]);
 for(const [label,index,alias] of [['质检任务ID',taskIndex,'Inspection task ID'],['原会话ID',originalIndex,'Original conversation ID']]){const item=guide.find(row=>row[1]===label);assert.equal(item[0],String(index+1));assert.equal(item[2],alias);}
 if(twoRows){const audit=tables[language==='en'?'Full audit trail':'完整审计附页'];assert.deepEqual(audit[0].slice(0,2),language==='en'?['Session ID','Source session ID']:['会话ID','原会话ID']);for(const row of rows)assert.ok(audit.slice(1).some(item=>item[1]===row[originalIndex]));const html=buildBusinessReportHtml(snapshot,{}, {language});for(const row of rows)assert.ok(html.includes(row[originalIndex]));}
 else{const map=tables[language==='en'?'Source Column Map':'源列映射'];const extension=map.find(row=>row[2]==='SYN extension');assert.equal(extension[1],String(header.indexOf('SYN extension')+1));}
 assert.equal(snapshot.classificationReviewPolicy,'rating-linked-v1');assert.equal(JSON.stringify(snapshot),savedBefore);assert.equal(JSON.stringify(state),stateBefore);assert.equal(JSON.parse(before).records[0].externalId,state.sessions[0].externalId);
 if(process.env.EC_ID_ARTIFACT_DIR){const dir=path.resolve(process.env.EC_ID_ARTIFACT_DIR);await fs.mkdir(dir,{recursive:true});const base=`${format}-${configured?'configured':'legacy'}-${language}`;await fs.writeFile(path.join(dir,base+'.xlsx'),output);await fs.writeFile(path.join(dir,base+'-source.xlsx'),bytes);await fs.writeFile(path.join(dir,base+'-snapshot.json'),JSON.stringify(snapshot,null,2));}
});

test('original ID resolution prefers the report audit, supports old evidence and never falls back to workspace UUIDs',()=>{
 const record={id:'internal-workspace-uuid',externalId:'EC-record',sourceRow:7},snapshot={taskId:'TASK-IMPORT-synthetic',records:[record],sceneAudit:[{id:record.id,externalId:'EC-case-card'}],evidenceAudit:[{sessionId:record.id,externalId:'EC-evidence'}]};
 assert.equal(ecOriginalConversationId(snapshot,record),'EC-case-card');delete snapshot.sceneAudit;assert.equal(ecOriginalConversationId(snapshot,record),'EC-record');delete record.externalId;assert.equal(ecOriginalConversationId(snapshot,record),'EC-evidence');delete snapshot.evidenceAudit;assert.equal(ecOriginalConversationId(snapshot,record),'');
 Object.assign(snapshot,{source:{sha256:'a'.repeat(64)},sourceSheet:{name:'Sheet4',index:4}});assert.equal(ecOriginalConversationId(snapshot,record),`EC-${'a'.repeat(32)}-Sheet4-7`);snapshot.sourceFormat='business-export-23.v1';assert.equal(ecOriginalConversationId(snapshot,record),`EC-${'a'.repeat(32)}-S4-7`);
});

test('configured English translation bindings follow the frozen visible columns after insertion and reorder',async()=>{
 const {snapshot,enrichment,translations}=sceneReportFixture('ecommerce',2),template=snapshot.executionSnapshot.template;
 snapshot.records.forEach((record,index)=>{record.externalId=`EC-configured-${index}`;snapshot.sceneAudit[index].externalId=record.externalId;});
 template.columns.reverse();template.columns.find(column=>column.generator==='rule').visible=false;
 const tables=await readXlsx(await buildSceneDeliveryXlsx(snapshot,enrichment,{language:'en',translations})),main=tables['Inspection details'],header=main[1];
 for(const column of template.columns.filter(column=>column.visible&&['commentTranslation','replyTranslation'].includes(column.field))){const english=translations.find(entry=>entry.sourceText===column.label)?.text||column.label;const index=header.indexOf(english);assert.ok(index>=0,header.join(' | '));for(const row of main.slice(2)){assert.equal(row[index],'Synthetic English translation.');}}
 assert.equal(main[2][header.indexOf('Original conversation ID')],'EC-configured-0');
});

test('configured consultation exports keep their original identity layout',async()=>{
 const {snapshot,enrichment}=sceneReportFixture('conversation',2),tables=await readXlsx(await buildSceneDeliveryXlsx(snapshot,enrichment,{language:'en'}));assert.equal(tables['Inspection details'][1].includes('Inspection task ID'),false);assert.equal(tables['Inspection details'][1].includes('Result source'),false);
});

test('native bilingual exports preserve source fields named like added identifiers and translate trailing status cells',async()=>{
 for(const language of ['zh','en']){
  const {snapshot}=await fixture('system',true);snapshot.systemSourceHeaders.push('原会话ID');for(const record of snapshot.records){record.systemSource.headers.push('原会话ID');record.systemSource.values.push('Original source-field value');record.final[0].verdict='待判定';}
  snapshot.executionSnapshot.configuration.aggregatePolicy='fail-only.v2';snapshot.executionSnapshot.languageExecution={mode:'native-v1',contentLanguage:language,selectedMaterialHash:'synthetic-hash'};snapshot.executionSnapshot.languageMaterialRef='synthetic-ref';snapshot.nativeDisplay={materialRef:'synthetic-ref',languageExecution:{selectedMaterialHash:'synthetic-hash'},terms:[],rules:[],template:snapshot.executionSnapshot.template};
  const before=JSON.stringify(snapshot),tables=await readXlsx(await buildBusinessDeliveryXlsx(snapshot,{}, {language})),main=tables[language==='en'?'Inspection details':'检核明细'],header=main[1],sourceCount=snapshot.systemSourceHeaders.length,guide=tables[language==='en'?'Field Guide':'字段说明'];
  assert.deepEqual(header.slice(0,sourceCount),snapshot.systemSourceHeaders);
  for(const row of main.slice(2)){assert.equal(row[sourceCount-1],'Original source-field value');assert.equal(row[sourceCount+1],snapshot.taskId);assert.match(row[sourceCount+2],/^EC-/);if(language==='en'){assert.equal(row[header.indexOf('Undetermined checks')],'1 undetermined checks');assert.match(row[header.indexOf('Evidence verification status')],/Verified|Unverified|Human provided/);}}
  const idGuide=guide.find(row=>row[0]===String(sourceCount+3));assert.equal(idGuide[1],'原会话ID');assert.equal(idGuide[2],'Original conversation ID');assert.equal(JSON.stringify(snapshot),before);
 }
});
