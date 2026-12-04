import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reviewView,reviewQueue,humanFooter} from '../public/review-view.mjs';
import {setLocale} from '../public/i18n.mjs';
import {taskDetailView} from '../public/task-workbench.mjs';
import {taskExecutionPage} from '../public/task-execution-page.mjs';

const document=JSON.parse(readFileSync(new URL('./fixtures/historical-workspaces/0.11.33/workspace.json',import.meta.url),'utf8'));
test('persisted final records display a bilingual read-only review view without changing saved judgments',()=>{
 const state=structuredClone(document.state),before=JSON.stringify(state),task=state.tasks[0],session=state.sessions[0];
 const historicalReadOnly={taskIds:[task.id],sessionIds:state.sessions.map(s=>s.id)};
 const ui={historicalReadOnly,reviewTaskId:task.id,selectedId:session.id,reviewStatus:'全部',openRules:[],resultFilter:'全部'};
 setLocale('en');try{
  const html=reviewView(state,ui);assert.match(html,/data-history-read-only/);assert.match(html,/read.only/i);assert.doesNotMatch(html,/data-act="(?:ec-inline-confirm|confirm-review|raw-confirm-next|save-draft|accept-ai|ec-inline-save)"/);
  assert.doesNotMatch(humanFooter(session,null,ui,state),/data-act=/);
  assert.equal(reviewQueue(state,{...ui,reviewStatus:'待确认'}).length,0);
  assert.equal(JSON.stringify(state),before);
 }finally{setLocale('zh');}
});

test('historical task details retain export and audit navigation, never execution or dependency retry controls',()=>{
 const state=structuredClone(document.state),task=state.tasks[0],session=state.sessions[0];
 const ui={historicalReadOnly:{taskIds:[task.id],sessionIds:[session.id]},taskDetailId:task.id};
 setLocale('en');try{
  const body=taskDetailView(state,ui);assert.match(body,/data-history-read-only/);assert.match(body,/data-act="task-detail-export"/);assert.match(body,/data-act="workflow-open"/);
  assert.doesNotMatch(body,/data-act="(?:run-ai|retry-ai|resume-ai|raw-inspect|raw-structure-start)"/);
  const page=taskExecutionPage({...task,aiQueue:{}},{...ui,executionPages:{[task.id]:{offset:0,total:1,rows:[{sessionId:session.id,businessId:'synthetic',status:'completed',dependency:{stale:true,count:1,canRetry:true}}]}}});
  assert.doesNotMatch(page,/data-act="retry-scene-dependencies"/);
 }finally{setLocale('zh');}
});
