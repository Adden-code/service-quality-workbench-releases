import {getLocale} from './i18n.mjs';
import {e} from './ui.mjs';
export const historicalReadOnlyMessage=()=>getLocale()==='en'?'Legacy records are read-only. Historical confirmation uses a legacy review contract and is read-only. Original judgments and audit history are retained. Create a new reinspection task to apply current criteria.':'旧契约只读，不可操作。历史确认记录使用旧审核契约，仅供只读追溯；原判定与审计完整保留。如需采用当前口径，请新建重检任务。';
export function historicalReadOnlyNotice(task){return `<div class="soft-note" data-history-read-only role="status"><p>${e(historicalReadOnlyMessage())}</p>${task?`<button class="btn" data-act="task-detail" data-id="${e(task.id)}">${getLocale()==='en'?'Task history, export and reinspection':'任务历史、导出与重检'}</button>`:''}</div>`;}
