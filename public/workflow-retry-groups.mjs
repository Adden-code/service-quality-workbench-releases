// Pure display metadata, shared by the paged endpoint and trace viewer.
// Neither stored nodes nor raw JSON exports are modified.
export function retryIdentity(id){
 let m=String(id).match(/^(?:(r(\d+))-(a\d+|recovery)-)?cap-(pre|post)-([A-Za-z][A-Za-z0-9]*)-(\d+)-(model|validation)$/);
 if(m)return {key:`${m[1]||'run'}-${m[3]||''}-cap-${m[4]}-${m[5]}`,row:m[2]===undefined?null:Number(m[2])+1,capability:m[5],phase:m[4],attempt:Number(m[6]),step:m[7]};
 m=String(id).match(/^(r|c)(\d+)-a(\d+)-(model|validation|persist)$/);
 if(m)return {key:`${m[1]}${m[2]}-inspection`,row:Number(m[2])+1,capability:m[1]==='c'?'similarity':'inspection',attempt:Number(m[3]),step:m[4]};
 return null;
}
export function workflowRetryGroups(nodes){
 const candidates=new Map();
 for(const node of nodes){const identity=retryIdentity(node.id);if(!identity)continue;let group=candidates.get(identity.key);if(!group){group={id:identity.key,row:identity.row,capability:identity.capability,phase:identity.phase,nodes:[]};candidates.set(identity.key,group);}group.nodes.push({node,identity});}
 const groups=[];
 for(const group of candidates.values()){
  const byAttempt=new Map();for(const item of group.nodes){const n=item.identity.attempt;if(!byAttempt.has(n))byAttempt.set(n,[]);byAttempt.get(n).push(item);}
  const attempts=[...byAttempt].sort(([a],[b])=>a-b).map(([number,items])=>{
   const failed=items.some(({node})=>node.status==='failed'||node.output?.status==='failed'),running=items.some(({node})=>node.status==='running');
   const validated=items.some(({node,identity})=>identity.step==='validation'&&node.status==='completed');
   // A completed model or persist node alone is NOT proof of success.
   const saved=group.capability!=='inspection'&&group.capability!=='similarity'||items.some(({node,identity})=>identity.step==='persist'&&node.status==='completed'&&node.output?.status!=='failed');
   return {number,status:running?'running':failed?'failed':validated&&saved?'completed':'pending'};
  });
  const failed=attempts.filter(a=>a.status==='failed');if(!failed.length||attempts.filter(a=>a.status!=='pending').length<2)continue;
  const last=attempts.filter(a=>a.status!=='pending').at(-1),success=last.status==='completed'?last.number:null;
  groups.push({id:group.id,row:group.row,capability:group.capability,phase:group.phase,attempts,failedAttempts:failed.map(a=>a.number),successAttempt:success,status:success?'recovered':last.status==='running'?'running':'failed',nodeIds:group.nodes.map(x=>x.node.id),recoveredNodeIds:success?group.nodes.filter(({node,identity})=>node.status==='failed'&&identity.attempt<success).map(x=>x.node.id):[]});
 }
 return groups;
}
export function workflowTimelineItems(nodes,groups=workflowRetryGroups(nodes)){
 const groupByNode=new Map(groups.flatMap(group=>group.nodeIds.map(id=>[id,group]))),seen=new Set(),items=[];
 for(const node of nodes){const group=groupByNode.get(node.id);if(!group){items.push({node});continue;}if(!seen.has(group.id)){seen.add(group.id);items.push({group,nodes:nodes.filter(n=>group.nodeIds.includes(n.id))});}}
 return items;
}
