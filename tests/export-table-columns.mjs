import assert from 'node:assert/strict';
export function exportColumn(table,...labels){
 const index=table[0].findIndex(header=>labels.some(label=>label instanceof RegExp?label.test(header):label===header));
 assert.ok(index>=0,`Missing export column: ${labels.join(' / ')}`);
 return index;
}
export const commentColumn=table=>exportColumn(table,/^评价原文翻译/,'Customer review — English translation');
export const replyColumn=table=>exportColumn(table,/^回复原文翻译/,'Agent reply — English translation');
