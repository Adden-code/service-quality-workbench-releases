import {WorkspaceError,canonical,validateWorkspaceInScope} from './workspace-validation.mjs';
import {validateStoredWorkspace} from './workspace-integrity.mjs';
import {validateTaskLifecycle} from '../public/task-lifecycle.mjs';
import {RATING_LINKED_CLASSIFICATION_POLICY} from '../public/ecommerce-classification-policy.mjs';
import {DEFAULT_EFFECTIVE_REVIEW_POLICY} from '../public/default-effective-review.mjs';
import {normalizeReviewPolicy} from '../public/ai-triage.mjs';
import {SCENE_SCHEMA,SCENE_CONTRACT} from '../public/scene-configuration.mjs';
const equal=(a,b)=>a===b||canonical(a)===canonical(b);
const terminal=value=>['已完成','已确认','COMPLETED','CONFIRMED'].includes(value);
const confirmed=s=>['已确认','CONFIRMED'].includes(s.review?.status);
// Inspect saved review contracts only. Startup must not re-run judgments,
// derive AI decisions or manufacture a newer human review for an old record.
function legacyReviewContract(session,task){
 try{if(task?.reviewPolicy!==undefined&&!equal(task.reviewPolicy,normalizeReviewPolicy(task.reviewPolicy)))return true;}catch{return true;}
 if(!equal(session.reviewPolicy,task?.reviewPolicy))return true;
 const execution=task?.executionSnapshot;
 if(execution&&(execution.contract!==SCENE_CONTRACT||(execution.schemaVersion!==SCENE_SCHEMA&&!(execution.schemaVersion===2&&execution.languageExecution?.mode==='native-v1'))))return true;
 const classification=session.review?.classification;
 if(classification&&classification.schemaVersion!==RATING_LINKED_CLASSIFICATION_POLICY)return true;
 if(!session.ecommerce)return false;
 const policies=[task?.classificationReviewPolicy,session.classificationReviewPolicy];
 if(policies.some(policy=>policy!==undefined&&policy!==RATING_LINKED_CLASSIFICATION_POLICY))return true;
 if(classification?.schemaVersion===RATING_LINKED_CLASSIFICATION_POLICY)return false;
 return !policies.every(policy=>policy===RATING_LINKED_CLASSIFICATION_POLICY)&&
  !(equal(task?.reviewPolicy,DEFAULT_EFFECTIVE_REVIEW_POLICY)&&equal(session.reviewPolicy,DEFAULT_EFFECTIVE_REVIEW_POLICY));
}
export function historicalReadOnlyMetadata(state){
 const tasks=new Map((state?.tasks||[]).map(task=>[task.id,task])),rows=state?.sessions||[];
 const sessionIds=rows.filter(session=>confirmed(session)&&legacyReviewContract(session,tasks.get(session.taskId))).map(session=>session.id),frozen=new Set(sessionIds);
 // An AI-final task may have no human confirmations. A mixed batch must keep
 // its compatible/unconfirmed rows editable while preserving each legacy row.
 const taskIds=[...tasks.values()].filter(task=>task.mode==='manual'&&(terminal(task.status)||terminal(task.lifecycle?.previousStatus))&&task.sessionIds.length>0&&task.sessionIds.every(id=>frozen.has(id))).map(task=>task.id);
 return {schemaVersion:1,taskIds,sessionIds,reason:'historical-final-record'};
}
export function historicalReadOnlyError(){return Object.assign(new WorkspaceError('历史确认记录使用旧审核契约，仅供只读追溯。原结论与审核历史已保留；需要重新检核时请新建重检任务。',409),{code:'HISTORICAL_RECORD_READ_ONLY'});}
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
/** Validate only records changed by this request. Cross-record evidence still
 * resolves against the complete state, without revalidating untouched siblings.
 * Shared catalog/configuration edits authenticate their own transition and never
 * reinterpret immutable task snapshots. Queue changes validate the scheduler. */
export function workspaceMutationScope(state,previous,history){
 const tasks=new Set(),sessions=new Set(),frozenTasks=new Set(history.taskIds),frozenSessions=new Set(history.sessionIds),oldTasks=new Map((previous?.tasks||[]).map(t=>[t.id,t])),oldSessions=new Map((previous?.sessions||[]).map(s=>[s.id,s]));
 for(const task of state.tasks)if(!frozenTasks.has(task.id)&&!equal(task,oldTasks.get(task.id)))tasks.add(task.id);
 for(const session of state.sessions)if(!frozenSessions.has(session.id)&&!equal(session,oldSessions.get(session.id)))sessions.add(session.id);
 const scheduler=!equal(state.aiTaskQueue,previous?.aiTaskQueue);
 // Parent contracts/source interpreters are dependencies of a row write, but
 // their other rows are not part of this request's business-validation scope.
 const contextTaskIds=new Set(tasks);for(const session of state.sessions)if(sessions.has(session.id))contextTaskIds.add(session.taskId);
 return {taskIds:tasks,sessionIds:sessions,contextTaskIds,scheduler};
}
export function validateWorkspaceMutation(state,catalog,previous,options={},history=historicalReadOnlyMetadata(null)){
 // Preserve the specific readonly error even for an attempted structurally bad edit.
 if(Array.isArray(state?.tasks)&&Array.isArray(state?.sessions))protectHistory(state,previous,history,options);
 validateStoredWorkspace(state,catalog);
 const scope=workspaceMutationScope(state,previous,history);
 return validateWorkspaceInScope(state,catalog,previous,options,scope);
}
