// Read-only projections. Never populate missing AI fields from later human decisions.
import {classificationReviewed} from './ecommerce-classification-review.mjs';
import {classificationRating,classificationTopType,classificationVoiceValidity,projectRatingClassification,ratingReviewType} from './ecommerce-classification-policy.mjs';

export const EC_FIELDS=[
 ['EC-TIME','回复时效','Reply timing'],['EC-TEXT','文本质量','Text quality'],
 ['EC-TARGET','模板化回复','Template replies'],['EC-STEPS','非结构化回复','Reply structure'],
 ['EC-PRIVACY','回复内容合规','Reply compliance'],
 ['TYPE','评价类型','Rating category'],['SUBTYPE','好评细分','Positive rating subtype'],['VOICE','用户声音','Customer voice']
];
const english=new Map([
 ['好评','Positive rating'],['中评','Neutral rating'],['差评','Negative rating'],
 ['好评正向','Positive'],['好评负向','Positive with negative feedback'],['无效评价','Invalid review'],
 ['实质问题','Substantive issue'],['强烈负面情绪','Strong negative sentiment'],
 ['无效声音','Invalid feedback'],['无负面声音','No negative feedback'],
 ['待确认','Awaiting confirmation'],['未执行','Not run'],['无法判定','Undetermined'],['未回复','Unreplied']
]);
export const verdict=value=>({通过:'Pass',符合:'Pass',PASS:'Pass',不通过:'Fail',不符合:'Fail',FAIL:'Fail',不适用:'NA',待判定:'无法判定'}[value]||value||'');
export function displayValue(value,language){
 const label=verdict(value);
 return language==='en'?(english.get(label)??label):label;
}
function fields(value,grade){
 const top=classificationTopType(value)||grade;
 const voice=classificationVoiceValidity(value)==='invalid'?'无效声音':
   ({substantive:'实质问题','strong-negative':'强烈负面情绪',none:'无负面声音'}[value?.vocKind]||'');
 return [top,top==='好评'?value?.evaluationType||'':'',voice];
}
export function classificationPairs(session){
 const rating=classificationRating(session),grade=ratingReviewType(rating);
 const output=session.sceneCapabilities?.outputs?.ecommerceClassification;
 const ai=output?.status==='completed'&&output.value?projectRatingClassification(output.value,rating):null;
 const reviewed=classificationReviewed(session),human=reviewed?session.review.classification:null;
 const initial=fields(ai,grade),current=human?fields(human,grade):initial;
 return EC_FIELDS.slice(5).map(([id],i)=>({
   id,initial:initial[i],current:current[i],reviewed,output,
   applicable:id!=='SUBTYPE'||[initial[0],current[0]].includes('好评'),
   changed:reviewed&&Boolean(ai)&&initial[i]!==current[i]
 }));
}
export function frozenClassificationPairs(record,audit){
 return classificationPairs({raw22:record.raw22,sceneCapabilities:audit?.capabilities,
   aiExecution:audit?.execution,review:audit?.review||{}});
}
