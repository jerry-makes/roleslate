// @ts-check
import {randomUUID} from 'node:crypto';
import {mkdir, open, rename, rm} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';

// Windows may briefly hold the destination open during a concurrent profile read.
/** @param {string} temp @param {string} path
 * @param {{move?:(temp:string,path:string)=>Promise<void>,windows?:boolean}} [options]
 */
export async function publishProfileFile(temp,path,{move=rename,windows=process.platform==='win32'}={}){
  const waits=[15,35,70,120];
  for(let attempt=0;;attempt++){
    try{return await move(temp,path);}
    catch(error){
      if(!windows||!['EPERM','EBUSY'].includes(/** @type {{code:string}} */(error).code)||attempt>=waits.length)throw error;
      await delay(waits[attempt]);
    }
  }
}

// Each profile store owns one queue, including reads that need a write barrier.
// Only the tail catches failures. The originating caller receives its own result.
/** @param {string} directory */
export function createProfileWrites(directory){
  /** @type {Promise<unknown>} */
  let writes = Promise.resolve();
  /** @template T @param {()=>T|PromiseLike<T>} action @returns {Promise<T>} */
  const serializeWrite = (action) => {
    const next = writes.then(action);
    writes = next.catch(() => {});
    return next;
  };

  /** @param {string} path @param {unknown} value */
  const writeJsonFile = async (path, value) => {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const temp = `${path}.${randomUUID()}.tmp`;
    try {
      const file = await open(temp, 'wx', 0o600);
      try { await file.writeFile(JSON.stringify(value)); await file.sync(); }
      finally { await file.close(); }
      await publishProfileFile(temp,path);
    } finally { await rm(temp, { force: true }); }
  };
  return {serializeWrite,writeJsonFile};
}
