import {workspaceLanguage} from '../public/workspace-language.mjs';

export const PILOT_AUTO_ACTOR='system-pilot-auto';
export const PILOT_AUTO_REASON='项目组统一授权先行试用';
const pending=new WeakMap();

// Invoke after language selection and when opening an existing workspace. The
// bundled bytes retain their pilot-unreviewed status. The resolver first checks
// source matching and complete execution coverage without installing the bytes.
export function autoActivateNativePilotMaterials(store,bundle){
  const previous=pending.get(store)||Promise.resolve();
  const operation=previous.catch(()=>{}).then(async()=>{
    let view=await store.read();
    if(!bundle||workspaceLanguage(view.state)?.mode!=='native-v1')return view;
    const status=store.nativePilotStatus(bundle);
    if(status.status==='active')return view;
    const preflight=await store.preflightNativePilotMaterials(bundle);
    if(!preflight.eligible)return store.read();
    view=await store.installNativePilotMaterials(bundle);
    return store.activateNativePilotMaterials(bundle,{
      baseRevision:view.revision,
      operationId:`auto-pilot-${status.bundleHash}-${view.revision}`,
      actor:PILOT_AUTO_ACTOR,
      reason:PILOT_AUTO_REASON,
      acknowledgeUnreviewed:true,
      bundleHash:status.bundleHash
    });
  });
  pending.set(store,operation);
  // Keep rejection on the returned promise while allowing a later startup or
  // language request to retry an interrupted install/activation safely.
  operation.then(()=>{if(pending.get(store)===operation)pending.delete(store);},()=>{if(pending.get(store)===operation)pending.delete(store);});
  return operation;
}
