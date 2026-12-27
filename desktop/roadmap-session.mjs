// @ts-check
import {chapterForPath} from '../app/public/roadmap-steps.mjs';

/**
 * @typedef {{origin:string,close():Promise<void>}} Practice
 * @typedef {{
 *   enabled:boolean, current?:Practice|null, returning:boolean,
 *   url():string, origin():string, open():Promise<Practice>, closed():boolean,
 *   load(url:string):Promise<void>, failed(error:unknown):void
 * }} Host
 */

/** @param {Host} host */
export function roadmapSession(host) {
  /** @type {Promise<{ok:boolean}> | null} */
  let opening=null;
  /** @type {string|null} */
  let returnUrl=null;
  let cancelled=false;

  async function enter() {
    if(host.current || opening || !host.enabled) return {ok:false};
    const entry=new URL(host.url());
    if(entry.origin!==host.origin() || !chapterForPath(entry.pathname)) return {ok:false};

    cancelled=false;
    opening=(async()=>{
      try {
        const practice=await host.open();
        host.current=practice;
        if(cancelled) {
          host.current=null;
          await practice.close();
          return {ok:false};
        }
        if(host.closed()) throw Error('practice_window_closed');
        returnUrl=entry.href;
        await host.load(practice.origin+entry.pathname+'?__roadmap_start=1');
        return {ok:true};
      } catch(error) {
        host.failed(error);
        const failed=host.current;
        host.current=null;
        returnUrl=null;
        await failed?.close();
        return {ok:false};
      }
    })();
    try {return await opening;} finally {opening=null;}
  }

  async function leave() {
    // A slow fixture build may still be running on the original page.
    if(opening && !host.current) {
      cancelled=true;
      return {ok:true};
    }
    if(!host.current || !returnUrl) return {ok:false};
    const leaving=host.current;
    host.returning=true;
    // Restore the exact entry URL, including filters and hash, before closing.
    try {await host.load(returnUrl);} finally {host.returning=false;}
    host.current=null;
    returnUrl=null;
    await leaving.close();
    return {ok:true};
  }

  function close() {
    return opening?.then(()=>host.current?.close()) ?? host.current?.close();
  }

  return {actions:{enter,leave},close};
}
