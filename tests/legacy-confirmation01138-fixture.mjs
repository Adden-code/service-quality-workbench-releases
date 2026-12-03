import {reviewFixture01131,REVIEW_AT} from './review01131-fixture.mjs';
export async function legacyConfirmationFixture(){
 const f=await reviewFixture01131(),s=f.state.sessions[0],t=f.state.tasks[0],at='2026-12-01T09:01:00+08:00';
 const prior={evaluationType:'好评负向',vocKind:'substantive',reason:'Synthetic negative classification',reviewer:s.review.reviewer,at:REVIEW_AT,runId:s.aiExecution.runId,changed:true,origin:'human-review'};
 const classification={...prior,evaluationType:'好评正向',vocKind:'none',reason:'Synthetic reviewer restored original classification',at,changed:false};
 s.review.classification=classification;s.review.classificationHistory=[{before:null,after:prior},{before:prior,after:structuredClone(classification)}];
 s.review.drafts=Object.fromEntries(s.aiResults.map(r=>[r.ruleId,{...structuredClone(r),source:'AI接受'}]));
 s.review.history=Object.values(s.review.drafts).map(after=>({ruleId:after.ruleId,at,reviewer:s.review.reviewer,before:null,after:structuredClone(after)}));
 s.review.status='已确认';s.review.completedAt=at;t.status='已完成';t.progress=100;
 f.state.activity.unshift({id:'ACT-LEGACY-CONFIRM',sessionId:s.id,taskId:t.id,action:'确认审核',at,reviewer:s.review.reviewer});
 return f;
}
