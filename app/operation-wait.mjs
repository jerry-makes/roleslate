// @ts-check
// Reject the wait itself even when an operation cannot be interrupted.
// A result that arrives after cancellation must not be delivered.
/** @template T @param {()=>T|PromiseLike<T>} run @param {AbortSignal} [signal] @returns {Promise<T>} */
export function awaitMail(run,signal) {
  return new Promise((resolve,reject)=>{
    function detach() {
      signal?.removeEventListener('abort',stop);
    }
    function stop() {
      detach();
      reject(signal?.reason);
    }
    if (signal?.aborted) return stop();
    signal?.addEventListener('abort',stop,{once:true});
    Promise.resolve().then(()=>{
      signal?.throwIfAborted();
      return run();
    }).then(value=>{
      if (signal?.aborted) return stop();
      detach();
      resolve(value);
    },error=>{
      detach();
      reject(error);
    });
  });
}
