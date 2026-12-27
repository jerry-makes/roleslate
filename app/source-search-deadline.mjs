// @ts-check
/** @template T @param {AbortSignal} signal @param {()=>T|Promise<T>} work @returns {Promise<T>} */
export function withSourceSearchSignal(signal,work){
 return new Promise((resolve,reject)=>{
  const abort=()=>reject(signal.reason);
  if(signal.aborted)return abort();
  signal.addEventListener('abort',abort,{once:true});
  Promise.resolve().then(()=>{signal.throwIfAborted();return work();}).then(
   value=>{signal.removeEventListener('abort',abort);resolve(value);},
   error=>{signal.removeEventListener('abort',abort);reject(error);}
  );
 });
}
