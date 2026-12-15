import {validatePartialReportResult} from './report-enrichment.mjs';

// A unit remains a single checkpoint. Only a previous content error warrants
// splitting the next request. Never fan out a rate limit or a transport error.
export function invalidTranslation(error){
 return ['invalid_output','output_truncated'].includes(String(error?.code??'').toLowerCase());
}

export async function completeTranslationItems({input,accepted,previousCode,request,validate,checkpoint}){
 const missing=input.items.filter(item=>!accepted.has(item.id));
 const split=missing.length>1&&invalidTranslation({code:previousCode});
 const groups=split?missing.map(item=>[item]):missing.length?[missing]:[];
 let failure;
 try{
  for(const [index,items] of groups.entries()){
   const part={...input,items};
   try{
    const generated=await request(part,split?'-s'+(index+1):'');
    const checked=validatePartialReportResult('translation',generated,part);
    for(const item of checked.items){
     try{
      const source=items.find(i=>i.id===item.id);
      accepted.set(item.id,validate?validate(item,source):item);
     }catch(error){if(!invalidTranslation(error))throw error;failure=error;}
    }
   }catch(error){
    if(!invalidTranslation(error))throw error;
    failure=error;
   }
  }
 }finally{
  if(accepted.size>0&&accepted.size<input.items.length){
   await checkpoint({partial:true,items:input.items.filter(i=>accepted.has(i.id)).map(i=>accepted.get(i.id))});
  }
 }
 if(accepted.size!==input.items.length)throw failure||Object.assign(new Error('Missing translations; valid items retained'),{code:'INVALID_OUTPUT'});
 return {items:input.items.map(item=>accepted.get(item.id))};
}

// Revalidate every persisted fragment against this job's own id, source and
// target. Reject duplicate ids even if one of the copies would validate.
export function verifiedTranslationItems(output,input,validate){
 const entries=Array.isArray(output?.items)?output.items:[];
 const result=new Map();
 for(const source of input.items){
  const matches=entries.filter(item=>item?.id===source.id);
  if(matches.length!==1)continue;
  try{
   const valid=validate({items:matches},{...input,items:[source]});
   result.set(source.id,valid.items[0]);
  }catch(error){if(!invalidTranslation(error))throw error;}
 }
 return result;
}
