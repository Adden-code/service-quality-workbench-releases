import {RATING_LINKED_CLASSIFICATION_POLICY as policy} from '../public/ecommerce-classification-policy.mjs';
import {sceneReportFixture} from './scene-report-fixtures.mjs';
import {reportFixture} from './business-report-fixtures.mjs';

export function classificationReportFixture(configured=true){
 const cases=[
  ['good-positive',5,'好评正向','positive','none'],['good-negative',4,'好评负向','negative','substantive'],['good-invalid',4,'无效评价','invalid','none'],
  ['neutral-substantive',2,'中评','negative','substantive'],['neutral-strong',3,'中评','negative','strong-negative'],['neutral-nonnegative',2,'中评','positive','none'],['neutral-invalid',3,'无效评价','invalid','none'],
  ['negative-substantive',1,'差评','negative','substantive'],['negative-strong',1,'差评','negative','strong-negative'],['negative-nonnegative',1,'差评','positive','none'],['negative-invalid',1,'无效评价','invalid','none'],
 ];
 const f=configured?sceneReportFixture('ecommerce',cases.length):reportFixture(),template=f.snapshot.records;
 f.snapshot.classificationReviewPolicy=policy;
 f.snapshot.records=cases.map(([id,rating,evaluationType],index)=>{const record={...structuredClone(template[index%template.length]),id,externalId:id,sourceRow:index+2,evaluationType};record.raw22[8]=`Synthetic ${id} review.`;record.raw22[10]=rating;return record;});
 f.snapshot.sceneAudit=cases.map(([id,_rating,evaluationType,polarity,vocKind],index)=>({...structuredClone(f.snapshot.sceneAudit?.[index]||{}),id,externalId:id,execution:{runId:'run-current',status:'completed'},review:{},capabilities:{outputs:{ecommerceClassification:{status:'completed',value:{evaluationType,polarity,vocKind},reason:'Synthetic classification.'}}}}));
 if(f.snapshot.metrics){f.snapshot.metrics.total=cases.length;f.snapshot.metrics.typeDistribution=[{type:'好评正向',count:999,percentage:999}];}
 return f;
}
