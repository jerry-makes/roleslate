// @ts-check
/** @typedef {{total:string, currency:string, kind?:'available'}} Balance */
/**
 * @typedef {{balance_infos?:{currency:string,total_balance:unknown}[],code?:number,status?:boolean,
 *   data?:{available_balance?:number}}} ProviderResult
 */
const invalid=()=>Error('ai_balance_invalid_response');
/** @param {unknown} value */
function decimal(value){
 if(typeof value!=='string'||value.length>80)throw invalid();
 if(!/^-?\d+(?:\.\d+)?$/.test(value))throw invalid();
 return value;
}
/** @param {unknown} n */
function kimiAmount(n){
 if(typeof n!=='number'||!Number.isFinite(n)||Math.abs(n)>Number.MAX_SAFE_INTEGER)throw invalid();
 // Expand JSON scientific notation without rounding small positive balances to zero.
 return decimal(n.toLocaleString('en-US',{useGrouping:false,maximumSignificantDigits:17}));
}

/**
 * @param {string} provider
 * @param {ProviderResult} data
 * @param {string} currency
 * @returns {Balance[]}
 */
export function parseResult(provider,data,currency){
 if(provider==='deepseek'){
  if(!Array.isArray(data?.balance_infos))throw invalid();
  return data.balance_infos.map(r=>{if(!['CNY','USD'].includes(r?.currency))throw invalid();return {currency:r.currency,total:decimal(r.total_balance)};});
 }
 if(provider==='kimi'){
  if(data?.code!==0||data.status===false)throw invalid();
  return [{currency,total:kimiAmount(data.data?.available_balance),kind:'available'}];
 }
 throw invalid();
}
