import {t} from './i18n.mjs';

export const UNKNOWN_SITE_NOTE='运营商站点未识别，可在下方填写本批默认站点；不填写时统计为“未提供”。';
// This is a read-only projection. Source warnings and physical row numbers stay intact.
export function rowRanges(values){
 const rows=[...new Set(values)].sort((a,b)=>a-b),ranges=[];
 for(let i=0;i<rows.length;i++){const start=rows[i];let end=start;while(rows[i+1]===end+1)end=rows[++i];ranges.push(start===end?String(start):`${start}–${end}`);}
 return ranges.join(', ');
}
export function verificationNotes(warnings=[]){
 const entries=[],groups=new Map();
 for(const warning of warnings){
  const source=String(warning),match=source.match(/^(.*)第(\d+)行[：:]?(.*)$/u);
  if(!match){if(!entries.some(x=>x.source===source))entries.push({source});continue;}
  const [,sheet,row,body]=match;
  // Several missing-field warnings on one row are separate causes, not one new cause.
  const causes=body===UNKNOWN_SITE_NOTE?[body]:body.replace(/[。.]$/u,'').split('；');
  for(const cause of causes){const key=JSON.stringify([sheet,cause]);let group=groups.get(key);if(!group){group={sheet,cause,rows:[]};groups.set(key,group);entries.push(group);}group.rows.push(Number(row));}
 }
 return entries.map(entry=>entry.rows?t('工作表 {0} · 第 {1} 行：{2}',{0:entry.sheet,1:rowRanges(entry.rows),2:t(entry.cause)}):t(entry.source));
}
