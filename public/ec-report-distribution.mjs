import {RATING_LINKED_CLASSIFICATION_POLICY,classificationRating,ratingReviewType,projectRatingClassification} from './ecommerce-classification-policy.mjs';

const array=value=>Array.isArray(value)?value:[];
const kinds=new Set(['none','substantive','strong-negative']);
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const currentReview=audit=>{const review=audit?.review?.classification;return review?.at&&review.runId&&review.runId===audit?.execution?.runId?review:null;};

export function hasRatingLinkedEcClassification(snapshot){
 return snapshot.classificationReviewPolicy===RATING_LINKED_CLASSIFICATION_POLICY||array(snapshot.sceneAudit).some(audit=>currentReview(audit)?.schemaVersion===RATING_LINKED_CLASSIFICATION_POLICY);
}

// Read only the frozen run. A stale or unsaved human form must not override AI,
// and a present but incomplete AI output must not fall back to an old record.
export function frozenEcReportClassification(snapshot,recordOrId){
 const record=typeof recordOrId==='object'?recordOrId:array(snapshot.records).find(row=>row.id===recordOrId);
 const audit=array(snapshot.sceneAudit).find(row=>row.id===record?.id),human=currentReview(audit),ai=audit?.capabilities?.outputs?.ecommerceClassification;
 const original=human|| (ai?.status==='completed'?ai.value:!ai&&kinds.has(record?.vocKind)?record:null);
 const source=human?'human':ai?.status==='completed'?'ai':original?'snapshot':'unknown';
 const rating=classificationRating(record),ratingLinked=snapshot.classificationReviewPolicy===RATING_LINKED_CLASSIFICATION_POLICY||human?.schemaVersion===RATING_LINKED_CLASSIFICATION_POLICY;
 const classification=original?(ratingLinked?projectRatingClassification(original,rating):{...original}):null;
 return{classification,source,rating,ratingLinked,reason:String(classification?.reason||ai?.reason||'')};
}

const children={
 '好评':[['好评正向','好评正向','Positive review — positive feedback'],['好评负向','好评负向','Positive review — negative feedback'],['无效评价','无效评价','Invalid review']],
 '中评':[['substantive','有效实质问题','Substantive issue'],['strong-negative','强烈负面（无具体问题）','Strong negative sentiment (no specific issue)'],['none','有意义非负面','Meaningful non-negative feedback'],['invalid','无效声音','Invalid feedback']],
 '差评':[['substantive','有效实质问题','Substantive issue'],['strong-negative','强烈负面（无具体问题）','Strong negative sentiment (no specific issue)'],['none','有意义非负面','Meaningful non-negative feedback'],['invalid','无效声音','Invalid feedback']],
};
const labels={'好评':['好评','Positive reviews'],'中评':['中评','Neutral reviews'],'差评':['差评','Negative reviews'],'无效评价':['无效评价（历史分类）','Invalid reviews (historical classification)'],'unknown':['待分类','Classification pending']};
const topType=value=>['好评正向','好评负向'].includes(value)?'好评':['中评','差评','无效评价'].includes(value)?value:'unknown';
const share=(count,total)=>total?count/total*100:0;

export function ecReportTypeDistribution(snapshot){
 const groups=['好评','中评','差评'].map(type=>({type,labels:labels[type],count:0,children:children[type].map(([key,zh,en])=>({key,labels:[zh,en],count:0}))})),byType=new Map(groups.map(group=>[group.type,group])),seen=new Set();
 for(const record of array(snapshot.records)){
  if(seen.has(record.id))continue;seen.add(record.id);
  const frozen=frozenEcReportClassification(snapshot,record),value=frozen.classification;
  const type=frozen.ratingLinked?(ratingReviewType(frozen.rating)||(value?.evaluationType==='无效评价'?'好评':topType(value?.evaluationType))):topType(value?.evaluationType||record.evaluationType);
  if(!byType.has(type)){const group={type,labels:labels[type]||labels.unknown,count:0,children:[]};groups.push(group);byType.set(type,group);}
  const group=byType.get(type);group.count++;
  let child='unknown';
  if(value){
   if(type==='好评'&&children['好评'].some(([key])=>key===value.evaluationType))child=value.evaluationType;
   else if(['中评','差评'].includes(type))child=value.voiceValidity==='invalid'||value.evaluationType==='无效评价'||frozen.source!=='human'&&value.polarity==='invalid'?'invalid':kinds.has(value.vocKind)?value.vocKind:'unknown';
   else if(type==='无效评价')child='invalid';
  }
  if(!group.children.some(row=>row.key===child))group.children.push({key:child,labels:child==='invalid'?['无效声音','Invalid feedback']:labels.unknown,count:0});
  group.children.find(row=>row.key===child).count++;
 }
 const total=seen.size;
 for(const group of groups){group.percentage=share(group.count,total);for(const child of group.children){child.percentage=share(child.count,total);child.groupPercentage=share(child.count,group.count);}}
 return{hierarchical:hasRatingLinkedEcClassification(snapshot),total,groups};
}

export function renderEcReportDistribution({snapshot,L=(zh,en)=>zh,chart}){
 const summary=ecReportTypeDistribution(snapshot),label=pair=>L(...pair),percent=value=>`${value.toFixed(1)}%`;
 const chartHtml=chart?chart(summary.groups.map(group=>({label:label(group.labels),value:group.count})),{title:L('评价类型分布','Review type distribution'),total:summary.total}):'';
 const body=summary.groups.map(group=>{
  const rows=group.children.length?group.children:[{labels:labels.unknown,count:0,percentage:0}];
  return `<tbody data-review-type="${({'好评':'positive','中评':'neutral','差评':'negative','无效评价':'invalid'})[group.type]||'unknown'}">${rows.map((row,index)=>`<tr>${index===0?`<th scope="rowgroup" rowspan="${rows.length}">${escape(label(group.labels))}<br><small>${escape(L(`${group.count} 条 · ${percent(group.percentage)}`,`${group.count} records · ${percent(group.percentage)}`))}</small></th>`:''}<td>${escape(label(row.labels))}</td><td>${row.count}</td><td>${percent(row.percentage)}</td></tr>`).join('')}</tbody>`;
 }).join('');
 return `${chartHtml}<div class="table-wrap"><table class="ec-type-distribution"><thead><tr>${[L('评价类型','Review type'),L('子分类 / 用户声音','Subtype / customer feedback'),L('条数','Records'),L('占本批比例','Share of batch')].map(header=>`<th scope="col">${escape(header)}</th>`).join('')}</tr></thead>${body}</table></div>`;
}
