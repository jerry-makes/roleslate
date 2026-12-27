// @ts-check
/** @typedef {import('../../ui/src/gear-contract').GearPatch} GearPatch */
import {requestJson} from './request-json.mjs';
/** @param {string} key */
export function gearPreferences(key) {
 const path='/api/profile/gear-preferences',headers={'x-profile-key':key};
 /** @type {Promise<unknown>} */
 let pending=Promise.resolve();
 return {
  async read(){await pending.catch(()=>{});return requestJson(path,{headers});},
  /** @param {GearPatch} patch */
  save(patch){
   pending=pending.catch(()=>{}).then(()=>requestJson(path,{method:'PATCH',keepalive:true,
    headers:{...headers,'content-type':'application/json'},body:JSON.stringify(patch)}));
   return pending;
  }
 };
}

// Validate and save changed values, serializing writes so the latest edit wins.
/**
 * @template {string|number|null} T
 * @param {()=>T|undefined} read
 * @param {(value:T)=>unknown} write
 * @param {(error:unknown)=>void} onError
 */
export function autoSaveSetting(read,write,onError){
 /** @type {T|undefined} */
 let saved;
 /** @type {T|undefined} */
 let requested;
 let tail=Promise.resolve();
 return {
  /** @param {T} fallback */
  current(fallback){if(requested===undefined)saved=requested=fallback;return requested;},
  /** @param {T|undefined} value */
  reset(value){saved=requested=value;},
  commit(){
   const value=read();
   if(value===undefined||value===requested)return tail;
   requested=value;
   tail=tail.catch(()=>{}).then(async()=>{if(value!==saved){await write(value);saved=value;}}).catch(error=>{
    if(requested===value)requested=saved;
    onError(error);throw error;
   });
   void tail.catch(()=>{});return tail;
  }
 };
}
