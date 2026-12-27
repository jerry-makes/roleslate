// @ts-check
/** @param {AbortSignal} signal @param {()=>unknown} reason */
export function observeResolutionAbort(signal,reason){
  /** @type {()=>void} */
  let abort;
  /** @type {Promise<never>} */
  const interrupted=new Promise((_,reject)=>{
    abort=()=>reject(reason());
    signal.addEventListener('abort',abort,{once:true});
  });
  return {
    interrupted,
    dispose(){signal.removeEventListener('abort',abort);}
  };
}
