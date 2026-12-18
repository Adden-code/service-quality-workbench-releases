import {EC_ID_COLUMNS,ecIdentityValues} from './ec-delivery-identity.mjs';
import {ecResultSourceLabel} from './triage-export.mjs';

// Added after localization and all source/extension columns. The grouped scene
// view may reorder conversations, and old workbooks can contain duplicate headers.
export function appendEcResultSource(sheets,snapshot,language='zh'){
 const english=language==='en',title=english?'Result source':'结果来源';
 const main=sheets[0],guide=sheets.find(s=>s.name===(english?'Field Guide':'字段说明'));
 if(main.headers.length>=16384)throw new Error(english?'The detail sheet exceeds 16,384 columns.':'检核明细超出 Excel 的 16384 列限制。');
 const offset=guide.sourceColumnCount??snapshot.headers22.length;
 const note=english
  ?'The final source at generation time is AI initial effective (unconfirmed), AI final, Human confirmed or Human modified. Only a different check or classification value counts as Human modified. Pending human and processed undetermined records remain separate. No result yet means inspection has not run. Not recorded means the historical snapshot lacks a source. In AI-only exports the judgment columns still show the initial AI decisions.'
  :'生成报告时的会话结果来源包括 AI初判生效（未确认）、AI 终局、人工确认、人工改判。仅当检核结论或归类值与 AI 初判不同时计人工改判。待人工处理及已处理仍无法判定的记录单列。尚无结果表示尚未执行，未记录表示历史快照没有保存来源。仅导出 AI 初判时，判定列显示原判，本列仍表示生成时的最终来源。';
 const records=new Map(snapshot.records.map(record=>[record.id,record]));
 const byIdentity=new Map(),mismatch=english?'Cannot match result source to the exported conversation.':'结果来源与导出会话标识不匹配。';
 for(const {sourceRow,recordId} of snapshot.original?.rows??snapshot.records.map(r=>({sourceRow:r.sourceRow,recordId:r.id}))){
  const record=records.get(recordId);
  if(!record)throw new Error(mismatch);
  const key=JSON.stringify(ecIdentityValues(snapshot,{...record,sourceRow}));
  if(byIdentity.has(key))throw new Error(mismatch);
  byIdentity.set(key,ecResultSourceLabel(record,language));
 }
 const rows=main.rows.map((row,index)=>{
  if(index===0)return [...row,main.headerDepth===2?title:note];
  const source=byIdentity.get(JSON.stringify(row.slice(offset,offset+EC_ID_COLUMNS.length)));
  if(!source)throw new Error(mismatch);
  return [...row,source];
 });
 const headers=[...main.headers,title];
 return sheets.map(sheet=>sheet===main?{...main,headers,rows}:sheet===guide?{...guide,rows:[...guide.rows,[headers.length,'结果来源','Result source',note]]}:sheet);
}
