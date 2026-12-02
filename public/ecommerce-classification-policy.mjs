// Human form policy; independent of the model's polarity/vocKind contract.
export const RATING_LINKED_CLASSIFICATION_POLICY='rating-linked-v1';
export const CLASSIFICATION_TYPES=Object.freeze(['好评正向','好评负向','中评','差评','无效评价']);
export const VOICE_KINDS=Object.freeze(['substantive','strong-negative','none']);
export function normalizedRating(value){
 if(typeof value==='string'){if(!/^[1-5](?:\.0+)?$/.test(value.trim()))return null;value=Number(value);}
 return typeof value==='number'&&Number.isInteger(value)&&value>=1&&value<=5?value:null;
}
export function classificationRating(row){return normalizedRating(row?.ecommerce?.raw?.[10]??row?.raw22?.[10]??row?.rating);}
export function ratingReviewType(rating){const n=normalizedRating(rating);return n===null?'':n>=4?'好评':n>=2?'中评':'差评';}
export function classificationTopType(value){return ['好评正向','好评负向','无效评价'].includes(value?.evaluationType)?'好评':['中评','差评'].includes(value?.evaluationType)?value.evaluationType:'';}
export function classificationVoiceValidity(value){
 if(['valid','invalid'].includes(value?.voiceValidity))return value.voiceValidity;
 if(value?.evaluationType==='无效评价'||value?.polarity==='invalid')return 'invalid';
 return VOICE_KINDS.includes(value?.vocKind)?'valid':'';
}
export function projectRatingClassification(value={},rating){
 value=value||{};
 const result={...value},base=ratingReviewType(rating),validity=classificationVoiceValidity(value);
 if(base==='中评'||base==='差评')result.evaluationType=base;
 else if(base==='好评'&&!['好评正向','好评负向','无效评价'].includes(result.evaluationType))result.evaluationType=value.polarity==='invalid'?'无效评价':value.polarity==='negative'?'好评负向':value.polarity==='positive'?'好评正向':'';
 result.voiceValidity=validity;
 return result;
}
export function validRatingClassification(value,rating){
 if(!CLASSIFICATION_TYPES.includes(value?.evaluationType)||!VOICE_KINDS.includes(value?.vocKind)||!['valid','invalid'].includes(value?.voiceValidity))return false;
 const base=ratingReviewType(rating);if(base&&classificationTopType(value)!==base)return false;
 if(value.evaluationType==='好评正向')return value.vocKind==='none'&&value.voiceValidity==='valid';
 if(value.evaluationType==='无效评价')return value.vocKind==='none'&&value.voiceValidity==='invalid';
 if(value.evaluationType==='好评负向')return ['substantive','strong-negative'].includes(value.vocKind)&&value.voiceValidity==='valid';
 return value.vocKind==='none'||value.voiceValidity==='valid';
}
export function ratingClassificationDiffers(a,b){return a?.evaluationType!==b?.evaluationType||a?.vocKind!==b?.vocKind||classificationVoiceValidity(a)!==classificationVoiceValidity(b);}
