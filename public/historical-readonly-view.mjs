import {getLocale} from './i18n.mjs';
import {e} from './ui.mjs';
export const historicalReadOnlyMessage=()=>getLocale()==='en'?'Historical completed or confirmed record — read-only. Original judgments and audit history are retained. Create a new reinspection task to apply current criteria.':'历史已完成或已确认记录只读展示，原判定与审计完整保留。如需采用当前口径，请新建重检任务。';
export function historicalReadOnlyNotice(task){return `<div class="soft-note" data-history-read-only role="status"><p>${e(historicalReadOnlyMessage())}</p>${task?`<button class="btn" data-act="task-detail" data-id="${e(task.id)}">${getLocale()==='en'?'Task history, export and reinspection':'任务历史、导出与重检'}</button>`:''}</div>`;}
