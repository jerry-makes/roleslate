// @ts-check
/** @typedef {{retryable?:boolean;retryAfterMs?:number}} Retry */
/**
 * @template {object & {signal?:AbortSignal}} T
 * @template Result
 * @param {(input:T & {signal:AbortSignal,onActivity:()=>void})=>Promise<Result>} infer
 * @param {T} request
 * @param {{onRetry?:(attempt:number)=>void,requestTimeoutMs?:number}} [options]
 */
// Retry only model transport attempts. Tool execution and approvals never enter this loop.
export async function requestAgentModel(infer,request,{onRetry=()=>{},requestTimeoutMs=120000}={}){
 const outer=request.signal;
 for(let attempt=0;attempt<3;attempt++){
  outer?.throwIfAborted();
  const timeout=new AbortController();
  const timer=setTimeout(()=>timeout.abort(Object.assign(Error('agent_request_timeout'),{retryable:true})),requestTimeoutMs);
  const signal=outer?AbortSignal.any([outer,timeout.signal]):timeout.signal;
  /** @type {Retry|undefined} */
  let failure;
  try{return await abortable(()=>infer({...request,signal,onActivity:()=>{if(!signal.aborted)timer.refresh();}}),signal);}
  catch(error){outer?.throwIfAborted();failure=/** @type {Retry} */(error);}
  finally{clearTimeout(timer);}
  if(failure?.retryable!==true||attempt===2)throw failure;
  onRetry(attempt+1);
  const retryAfter=typeof failure.retryAfterMs==='number'&&Number.isFinite(failure.retryAfterMs)?Math.max(0,failure.retryAfterMs):0;
  await waitForRetry(Math.max(1000*2**attempt,retryAfter),outer);
 }
}
/**
 * @template T
 * @param {()=>Promise<T>} start
 * @param {AbortSignal} signal
 * @returns {Promise<T>}
 */
function abortable(start,signal){
 return new Promise((resolve,reject)=>{
  const abort=()=>{signal.removeEventListener('abort',abort);reject(signal.reason);};
  if(signal.aborted)return abort();signal.addEventListener('abort',abort,{once:true});
  Promise.resolve().then(()=>{signal.throwIfAborted();return start();}).then(value=>{signal.removeEventListener('abort',abort);resolve(value);},error=>{signal.removeEventListener('abort',abort);reject(error);});
 });
}
/** @param {number} ms @param {AbortSignal} [signal] */
async function waitForRetry(ms,signal){
 const until=Date.now()+ms;
 while(Date.now()<until){
  signal?.throwIfAborted();
  await /** @type {Promise<void>} */ (new Promise((resolve,reject)=>{
   const abort=()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);reject(signal?.reason);};
   const timer=setTimeout(()=>{signal?.removeEventListener('abort',abort);resolve();},Math.min(60000,Math.max(0,until-Date.now())));
   signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
  }));
 }
 signal?.throwIfAborted();
}

// Only transient transport errors qualify. Keep request and response bodies out of retry metadata.
/** @param {string|null} value */
function retryDelay(value){
 if(value===null)return 0;
 const seconds=Number(value);if(Number.isFinite(seconds)&&seconds>=0)return seconds*1000;
 const date=Date.parse(value);return Number.isFinite(date)?Math.max(0,date-Date.now()):0;
}
/** @param {number} status @param {string|null} after */
export function agentHttpRetry(status,after){
 return {retryable:[408,429,500,502,503,504].includes(status),retryAfterMs:retryDelay(after)};
}
/** @param {unknown} error */
export function agentNetworkRetry(error){
 const source=/** @type {{cause?:{code?:string};code?:string}|null} */(error);
 const code=source?.cause?.code??source?.code;
 return ['ECONNRESET','EAI_AGAIN','ETIMEDOUT','ENETUNREACH','ECONNREFUSED','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT','UND_ERR_SOCKET'].includes(code??'')||!code&&error instanceof TypeError&&error.message==='fetch failed';
}
