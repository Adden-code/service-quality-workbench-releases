import {WorkspaceError,canonical,validateWorkspaceInScope} from './workspace-validation.mjs';
import {validateStoredWorkspace} from './workspace-integrity.mjs';
import {validateTaskLifecycle} from '../public/task-lifecycle.mjs';
const equal=(a,b)=>a===b||canonical(a)===canonical(b);
const terminal=value=>['已完成','已确认','COMPLETED','CONFIRMED'].includes(value);
const confirmed=s=>['已确认','CONFIRMED'].includes(s.review?.status);
export function historicalReadOnlyMetadata(state){
 const taskIds=(state?.tasks||[]).filter(t=>t.mode==='manual'&&(terminal(t.status)||terminal(t.lifecycle?.previousStatus))).map(t=>t.id),tasks=new Set(taskIds);
 const sessionIds=(state?.sessions||[]).filter(s=>tasks.has(s.taskId)||confirmed(s)).map(s=>s.id);
 return {schemaVersion:1,taskIds,sessionIds,reason:'historical-final-record'};
}
export function historicalReadOnlyError(){return Object.assign(new WorkspaceError('历史已完成或已确认记录只读。原结论与审核历史已保留；需要重新检核时请新建重检任务。',409),{code:'HISTORICAL_RECORD_READ_ONLY'});}
const exceptLifecycle=t=>Object.fromEntries(Object.entries(t).filter(([key])=>!['status','lifecycle'].includes(key)));
const runOrigin=run=>run&&Object.fromEntries(Object.entries(run).filter(([key])=>!['status','total','done','failed','completedAt'].includes(key)));
function protectHistory(state,previous,history,{trustedLifecycle=false}={}){
 if(!previous)return;
 for(const id of history.taskIds){const before=previous.tasks.find(t=>t.id===id),after=state.tasks.find(t=>t.id===id);if(!before)continue;if(!after||!equal(trustedLifecycle?exceptLifecycle(before):before,trustedLifecycle?exceptLifecycle(after):after))throw historicalReadOnlyError();if(trustedLifecycle)validateTaskLifecycle(after);}
 for(const id of history.sessionIds){
  const before=previous.sessions.find(s=>s.id===id);if(!before)continue;
  if(!equal(before,state.sessions.find(s=>s.id===id)))throw historicalReadOnlyError();
  // Aggregate counters/status can advance for unfinished siblings in the same
  // run. Its model, configuration and start/inspection origin cannot change;
  // this confirmed row's own execution and completion time are already frozen.
  if(before.aiExecution?.runId){const oldTask=previous.tasks.find(t=>t.id===before.taskId),task=state.tasks.find(t=>t.id===before.taskId),run=t=>[t?.aiRun,...(t?.aiRunHistory||[])].find(r=>r?.id===before.aiExecution.runId);if(!equal(runOrigin(run(oldTask)),runOrigin(run(task))))throw historicalReadOnlyError();}
 }
}
/** Determine affected tasks explicitly. A touched row validates its whole active
 * batch (classification and cross-record dependencies); frozen rows stay intact.
 * Shared catalog/configuration edits authenticate their own transition and never
 * reinterpret immutable task snapshots. Queue changes include referenced tasks. */
export function workspaceMutationScope(state,previous,history){
 const tasks=new Set(),sessions=new Set(),frozenTasks=new Set(history.taskIds),frozenSessions=new Set(history.sessionIds),oldTasks=new Map((previous?.tasks||[]).map(t=>[t.id,t])),oldSessions=new Map((previous?.sessions||[]).map(s=>[s.id,s]));
 for(const task of state.tasks)if(!equal(task,oldTasks.get(task.id)))tasks.add(task.id);
 for(const s of state.sessions)if(!equal(s,oldSessions.get(s.id)))tasks.add(s.taskId);
 const scheduler=!equal(state.aiTaskQueue,previous?.aiTaskQueue);if(scheduler)for(const e of state.aiTaskQueue?.entries||[])tasks.add(e.taskId);
 for(const s of state.sessions)if(tasks.has(s.taskId)&&!frozenSessions.has(s.id))sessions.add(s.id);
 for(const id of frozenTasks)tasks.delete(id);
 return {taskIds:tasks,sessionIds:sessions,scheduler};
}
export function validateWorkspaceMutation(state,catalog,previous,options={},history=historicalReadOnlyMetadata(null)){
 // Preserve the specific readonly error even for an attempted structurally bad edit.
 if(Array.isArray(state?.tasks)&&Array.isArray(state?.sessions))protectHistory(state,previous,history,options);
 validateStoredWorkspace(state,catalog);
 const scope=workspaceMutationScope(state,previous,history);
 return validateWorkspaceInScope(state,catalog,previous,options,scope);
}
