// Export-only identifiers. Never substitute the workspace record UUID for a
// source conversation ID, or mutate a saved report while rendering it.
export const EC_ID_COLUMNS=Object.freeze([
 Object.freeze({key:'sourceRow',zh:'来源物理行',en:'Source row',noteZh:'原工作表中的物理行号。',noteEn:'Physical row number in the source worksheet.'}),
 Object.freeze({key:'taskId',zh:'质检任务ID',en:'Inspection task ID',noteZh:'生成本报告的质检任务标识；每条明细重复留存。',noteEn:'Inspection task that produced this report; retained on every detail row.'}),
 Object.freeze({key:'externalId',zh:'原会话ID',en:'Original conversation ID',noteZh:'与报告案例一致的原会话标识，不是工作区内部会话ID。',noteEn:'Original conversation identifier used by report cases, not the internal workspace record ID.'}),
]);
export const ecIdentityHeaders=(language='zh')=>EC_ID_COLUMNS.map(column=>column[language]);
export function ecOriginalConversationId(snapshot,record){
 const audit=snapshot.sceneAudit?.find(item=>item.id===record.id);
 const evidence=snapshot.evidenceAudit?.find(item=>item.sessionId===record.id);
 const saved=[audit?.externalId,record.externalId,evidence?.externalId].find(value=>typeof value==='string'&&value.trim()&&(value!==record.id||value.startsWith('EC-')));
 if(saved)return saved;
 if(typeof record.id==='string'&&record.id.startsWith('EC-'))return record.id;
 const hash=snapshot.source?.sha256,sheet=snapshot.sourceSheet;
 if(!/^[a-f\d]{64}$/i.test(hash||'')||!Number.isSafeInteger(record.sourceRow)||record.sourceRow<1)return'';
 // The schema stores an index for v3+ sources; v1/v2 explicitly use Sheet4.
 const coordinate=(snapshot.sourceFormat==='business-export-23.v1'||snapshot.extensions||snapshot.sourceColumns)&&Number.isSafeInteger(sheet?.index)&&sheet.index>=1?`S${sheet.index}`:sheet?.name==='Sheet4'?'Sheet4':null;
 return coordinate?`EC-${hash.slice(0,32)}-${coordinate}-${record.sourceRow}`:'';
}
export const ecIdentityValues=(snapshot,record)=>[record.sourceRow,snapshot.taskId||'',ecOriginalConversationId(snapshot,record)];
export const ecIdentityStandards=(language='zh')=>EC_ID_COLUMNS.map(column=>column[language==='en'?'noteEn':'noteZh']);
export const ecIdentityGuide=(headers,language='zh',sourceCount=0)=>EC_ID_COLUMNS.map(column=>[headers.indexOf(column[language],sourceCount)+1,column.zh,column.en,column[language==='en'?'noteEn':'noteZh']]);
