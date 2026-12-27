// @ts-check
/** @typedef {{inputTokens?:number,outputTokens?:number,totalTokens?:number}} Usage */
export const SOURCE_SEARCH_TOKEN_LIMIT=500_000;

const defaultOutputLimit=16_384;
const framingAllowance=768;
export const SOURCE_SEARCH_BUDGET_REACHED='discovery_ai_search_budget_reached';
const limitReached=SOURCE_SEARCH_BUDGET_REACHED;
const usageUnavailable='discovery_ai_search_usage_unavailable';
/** @param {number|undefined} value */
const token=value=>value!==undefined&&Number.isSafeInteger(value)&&value>=0?value:null;

/** @param {unknown} value */
export const optionalSearchBound = value => value==='' || typeof value==='string' &&
  /^0*[1-9][0-9]*$/.test(value) && Number.isSafeInteger(Number(value));

/** @param {unknown} [value] */
export function sourceSearchLimit(value){
  if(value===undefined)return SOURCE_SEARCH_TOKEN_LIMIT;
  if(value==='')return null;
  if(!optionalSearchBound(value))throw Error('invalid_discovery_search_budget');
  return Number(value);
}

/** @param {number|null} [limit] */
export function createSourceSearchBudget(limit=SOURCE_SEARCH_TOKEN_LIMIT){
  let confirmed=0,missing=0,calls=0,reserved=0,largestReply=0,blocked=false;
  const reason=()=>limit===null?null:confirmed>=limit||blocked?limitReached:missing?usageUnavailable:null;
  return {
    reason,
    usage:()=>({limit,confirmedTokens:confirmed,calls,incompleteCalls:missing}),
    /** @param {object} body */
    reserve(body){
      const stopped=reason();
      if(stopped)throw Error(stopped);
      // The request bytes allow for local prompt framing. DeepSeek's web context is
      // added on its side, so past complete replies are used as a second estimate.
      const inputEstimate=Buffer.byteLength(JSON.stringify(body))+framingAllowance;
      const available=limit===null?Infinity:limit-confirmed-reserved;
      const outputLimit=limit===null?undefined:Math.min(defaultOutputLimit,available-inputEstimate);
      const cost=outputLimit===undefined?0:Math.max(inputEstimate+outputLimit,largestReply);
      if(outputLimit!==undefined&&(outputLimit<1||cost>available)){
        blocked=true;
        throw Error(limitReached);
      }
      reserved+=cost;
      calls++;
      let settled=false;
      return {
        outputLimit,
        /** @param {Usage|null} [usage] */
        settle(usage){
          if(settled)return;
          settled=true;
          reserved-=cost;
          const input=token(usage?.inputTokens),output=token(usage?.outputTokens);
          const total=input!==null&&output!==null?input+output:token(usage?.totalTokens);
          if(total===null||total===0){
            confirmed+=(input??0)+(output??0);
            missing++;
            return;
          }
          confirmed+=total;
          largestReply=Math.max(largestReply,total);
        }
      };
    }
  };
}
