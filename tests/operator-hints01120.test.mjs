import test from 'node:test';
import assert from 'node:assert/strict';
import {reportLanguageControl} from '../public/report-export-view.mjs';
test('both languages remain available even on single-language tasks',()=>{
 for(const english of [true,false])for(const allow of [['zh'],['en'],undefined]){
  const view=reportLanguageControl('zh',english,allow);
  assert.match(view,/value="zh" selected/);assert.match(view,/value="en"/);
  assert.doesNotMatch(view,/disabled|新建批次|new batch/);
 }
});
