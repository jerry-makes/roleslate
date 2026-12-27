// @ts-check
/**
 * @typedef {{suspend():Promise<unknown>,resume():unknown,hasActiveWork():boolean}} Runtime
 * @typedef {{once(event:'finish'|'close',fn:()=>void):unknown}} PendingResponse
 * @typedef {{runtime():Runtime|undefined,requireRecovery():void,recoveryRequired():boolean}} Host
 */

/** @param {Host} host */
export function createDesktopActivity(host) {
  let maintenance=false, requests=0, runtimeOperations=0, backupOperation=false;

  // Window close, update handoff and backup drain deliberately wait on
  // different sets of work. A backup must never wait for itself.
  const otherWork=()=>backupOperation || runtimeOperations>0 || !!host.runtime()?.hasActiveWork();
  const updateWorkBusy=()=>backupOperation || runtimeOperations>0 || maintenance || requests>0 ||
    !!host.runtime()?.hasActiveWork();

  /** @param {PendingResponse} response */
  function trackResponse(response) {
    requests++;
    let finished=false;
    const done=()=>{
      if (finished) return;
      finished=true;
      requests--;
    };
    response.once('finish',done);
    response.once('close',done);
  }

  /** @param {boolean} backup @param {boolean} runtime */
  function enter(backup,runtime) {
    if (backup && backupOperation) throw new Error('backup_busy');
    if (backup) backupOperation=true;
    if (runtime) runtimeOperations++;
    return ()=>{
      if (backup) backupOperation=false;
      if (runtime) runtimeOperations--;
    };
  }

  /** @template T @param {()=>T|Promise<T>} action */
  async function maintain(action) {
    if (maintenance) throw new Error('backup_busy');
    maintenance=true;
    try {
      await host.runtime()?.suspend();
      const deadline=Date.now()+5000;
      while (requests>0 || runtimeOperations>0) {
        if (Date.now()>deadline) throw new Error('backup_busy');
        await new Promise(resolve=>setTimeout(resolve,20));
      }
      return await action();
    } catch (error) {
      if (/** @type {{message?:string}} */(error).message==='restore_rollback_required') {
        host.requireRecovery();
      }
      throw error;
    } finally {
      maintenance=host.recoveryRequired();
      if (!maintenance) host.runtime()?.resume();
    }
  }

  return {get maintenance(){return maintenance;},trackResponse,enter,maintain,otherWork,updateWorkBusy};
}
