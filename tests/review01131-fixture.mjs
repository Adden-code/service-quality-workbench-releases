import assert from 'node:assert/strict';
import {createBusinessState,createImportedTask} from '../public/domain.mjs';
import {createBusinessCatalog} from '../public/catalog.mjs';
import {ensureEcommerceCatalog} from '../public/ecommerce-catalog.mjs';
import {createBasisSnapshot} from '../public/task-basis.mjs';
import {EC_HEADERS,EC_RULE_IDS} from '../public/ecommerce-schema.mjs';
import {workbook} from '../public/io.mjs';
import {parseEcommerceFile} from '../public/ecommerce-input.mjs';
import {inlineDrafts} from '../public/ecommerce-inline-review.mjs';

export const REVIEW_AT='2026-12-01T09:00:00+08:00';
export async function reviewFixture01131({rating=5,status='completed',comment='Synthetic product review'}={}){
 const raw=Array(22).fill('');
 Object.assign(raw,{0:'SYNTHETIC-01131',8:comment,9:'Synthetic agent response',10:String(rating),11:'Synthetic agent',12:'2026-11-30 09:00:00',13:'2026-11-30 10:00:00'});
 const bytes=await workbook([{name:'Sheet4',headers:[...EC_HEADERS],rows:[Array(22).fill(''),raw]}]);
 const parsed=await parseEcommerceFile({name:'synthetic-review01131.xlsx',size:bytes.length,arrayBuffer:async()=>bytes});
 assert.equal(parsed.valid,true);
 const catalog=ensureEcommerceCatalog(createBusinessCatalog());
 const initial=createImportedTask(createBusinessState(),{name:'Synthetic review 0.11.31',sessions:parsed.sessions,reviewer:'Synthetic reviewer',source:{name:'synthetic-review01131.xlsx',size:bytes.length,sha256:parsed.sessions[0].ecommerce.fileSha256},basisSnapshot:createBasisSnapshot(catalog,{ruleIds:EC_RULE_IDS,effectiveDate:'2026-11-30'}),reviewPolicy:{enabled:false},now:'2026-11-30T15:00:00+08:00'});
 const state=structuredClone(initial),s=state.sessions[0],task=state.tasks[0];
 task.aiStatus=status;
 task.aiRun={id:'SYNTHETIC-RUN-01131',modelId:'synthetic',status,total:1,done:status==='completed'?1:0,failed:status==='failed'?1:0,startedAt:'2026-11-30T15:01:00+08:00',completedAt:'2026-11-30T15:02:00+08:00'};
 s.aiExecution={status,runId:task.aiRun.id,modelId:'synthetic',startedAt:task.aiRun.startedAt,completedAt:task.aiRun.completedAt,...(status==='failed'?{errorCode:'invalid_output'}:{})};
 s.sceneCapabilities={outputs:{ecommerceClassification:{status:'completed',value:{evaluationType:rating===1?'差评':rating<=3?'中评':'好评正向',vocKind:'none'},reason:'Synthetic AI classification',confidence:.95}}};
 if(status==='completed')s.aiResults=inlineDrafts(state,s).map(d=>({...d,reason:'Synthetic AI check',confidence:.95,conflictsWith:[]}));
 const ui={dataMode:'manual',reviewTaskId:task.id,reviewStatus:'全部',reviewQuery:'',selectedId:s.id,resultFilter:'全部',openRules:[],highlightedTurns:[],showReviewRecords:true};
 return {state,initial,catalog,ui,bytes};
}
