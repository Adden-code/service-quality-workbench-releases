// Display prose only. Frozen timing and duplicate evidence remain untouched.
const decimal=value=>Number.isFinite(value)?value.toFixed(2):null;
const verdictLabel=(value,en)=>({符合:en?'Pass':'符合',不符合:en?'Fail':'不符合',无法判定:en?'Undetermined':'无法判定',不适用:en?'Not applicable':'不适用'})[value]||(en?'Undetermined':'无法判定');
export function readableTimeReason(facts={},verdict,language='zh'){
 const en=language==='en',hours=decimal(Number.isFinite(facts.elapsedMs)?facts.elapsedMs/3600000:null),threshold=decimal(facts.thresholdHours),label=verdictLabel(verdict,en);
 if(hours!==null&&threshold!==null){
  const basis=facts.replyStatus==='unreplied'?(en?'No reply; measured to the frozen inspection time':'未回复，累计至冻结质检时间'):(en?'Elapsed to the first reply':'至首次回复实际耗时');
  const mode=facts.mode==='workingHours'?(en?' working hours':'工作小时'):(en?' hours':'小时');
  return en?`${basis}: ${hours}${mode}; limit ${threshold} hours. ${label}.`:`${basis}约 ${hours} ${mode}，适用阈值 ${threshold} 小时；判定${label}。`;
 }
 if(verdict==='不适用')return en?'This record is outside the frozen timing assessment scope. Not applicable.':'本条不在冻结时效考核范围内，判定不适用。';
 return en?'The timing inputs or applicable limit are missing, invalid or conflicting. Undetermined.':'时间依据或适用阈值缺失、无效或冲突，暂时无法判定。';
}
export function readableDuplicateReason({sessionIds=[],minimumSimilarity,threshold},language='zh'){
 const en=language==='en',score=decimal(minimumSimilarity),limit=decimal(threshold),ids=sessionIds.join(', ');
 return en?`Duplicate group: ${ids}${score!==null?`; minimum similarity ${score}${limit!==null?` ≥ ${limit}`:''}`:''}. Fail.`:`重复组涉及会话 ${ids}${score!==null?`；最低相似度 ${score}${limit!==null?` ≥ ${limit}`:''}`:''}，判定不符合。`;
}
export function readableTargetReason(semantic,{status='completed',pendingBlocks=0,duplicateReasons=[],advisory=false,missingAdministrator=false}={},language='zh'){
 const en=language==='en';
 const finding=duplicateReasons.length?duplicateReasons.join(' '):pendingBlocks||status!=='completed'?(en?`${pendingBlocks||'Some'} comparison blocks remain incomplete; duplicate assessment is undetermined.`:`仍有 ${pendingBlocks||'部分'} 个比较块未完成，重复子项无法判定。`):missingAdministrator?(en?'Administrator missing; duplicate assessment is undetermined.':'管理员未提供，重复子项无法判定。'):advisory?(en?'Only a two-record similarity match was found; no qualifying duplicate group.':'仅发现两条相似回复，未形成符合扣分条件的重复组。'):(en?'Batch comparison completed; no duplicate group found.':'批次复核完成，未发现重复组。');
 return [String(semantic||'').trim(),finding].filter(Boolean).join(' ');
}
