// Metadata is issued by the store from its loaded baseline, never from a save payload.
export const historicalReadOnlyTask=(metadata,taskOrId)=>Boolean(metadata?.taskIds?.includes(typeof taskOrId==='string'?taskOrId:taskOrId?.id));
export const historicalReadOnlySession=(metadata,sessionOrId)=>Boolean(metadata?.sessionIds?.includes(typeof sessionOrId==='string'?sessionOrId:sessionOrId?.id));
