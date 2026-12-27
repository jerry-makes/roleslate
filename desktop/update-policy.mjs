// @ts-check
/** @typedef {import('../ui/update-contract').UpdateReply} Reply */
import {join} from 'node:path';
import {atomicJson, readJson} from './settings.mjs';

// This preference belongs to this installation's profile. It is intentionally
// outside portable backups and is never taken from the release or renderer.
/**
 * @param {{directory: string; service: import('../ui/update-contract').UpdateService; onChange?: ()=>void}} options
 */
export async function createUpdatePolicy({directory,service,onChange=()=>{}}){
  const preference=join(directory,'update-download-v1.json');
  // The loopback origin changes on restart. Keep Later scoped to the same
  // desktop profile as consent, independently of the download cache.
  const laterFile=join(directory,'update-later-v1.json');
  let deferred=await readJson(laterFile,null).catch(()=>null);
  const supported=service.status().available && typeof service.download==='function';
  // Only an explicit preference change writes this flag. A temporarily missing
  // channel or a new installed version must not reset the user's choice.
  let enabled=(await readJson(preference,false).catch(()=>false))===true;
  let started=false,closed=false,writing=false,applying=false;
  /** @type {Promise<unknown>|undefined} */
  let transfer;
  const status=()=>{
    const snapshot=service.status();
    return {...snapshot,canAutoDownload:supported,autoDownload:enabled,
      promptDeferred:snapshot.phase==='ready'&&!!snapshot.version&&snapshot.version===deferred};
  };
  const notify=()=>{if(!closed)onChange();};
  const mayStart=()=>supported && enabled && !closed && !writing;
  function prepare(){
    if(!mayStart()||transfer||service.status().phase!=='available')return;
    // A background job can stage bytes only. It never receives an install callback.
    transfer=service.download().finally(()=>{transfer=undefined;notify();});
  }
  async function check(){
    if(closed||['checking','downloading','installing','ready'].includes(service.status().phase))return status();
    await service.check();
    prepare();
    notify();
    return status();
  }
  function discover(){
    if(!mayStart())return;
    if(service.status().phase==='available')prepare();
    else if(['idle','offline','untrusted','download_failed','current'].includes(service.status().phase))void check();
  }
  /** @param {unknown} value @returns {Promise<Reply>} */
  async function setAutoDownload(value){
    if(closed||applying||writing||typeof value!=='boolean'||(!supported&&value))return {ok:false};
    if(value===enabled)return status();
    writing=true;
    try{
      await atomicJson(preference,value);
      enabled=value;
    }catch{
      return {ok:false};
    }finally{
      if(!enabled&&transfer){service.cancelDownload?.();await transfer;}
      writing=false;
      if(enabled&&value)discover();
      else prepare();
      notify();
    }
    return status();
  }
  /** @param {unknown} version */
  const matchesPrompt=version=>{
    const current=status();
    return typeof version==='string' && version.length>0 && version===current.version &&
      current.phase==='ready' && current.available && enabled && !current.promptDeferred;
  };
  /** @param {unknown} version @returns {Promise<Reply>} */
  async function defer(version){
    if(closed||writing||applying||!matchesPrompt(version))return {ok:false};
    writing=true;
    try{
      await atomicJson(laterFile,version);
      deferred=version;
      return status();
    }catch{return {ok:false};}
    finally{writing=false;notify();}
  }
  async function apply(){
    if(closed||applying||writing||transfer||!['available','ready'].includes(service.status().phase))return status();
    applying=true;
    try{await service.apply();return status();}
    finally{applying=false;notify();}
  }
  return {
    status,check,setAutoDownload,defer,apply,
    // A stale card may never install a replacement release. About retains the
    // original explicit manual action, including for a deferred version.
    /** @param {unknown} version @returns {Reply|Promise<Reply>} */
    installReady:version=>matchesPrompt(version)?apply():{ok:false},
    start(){if(!started){started=true;discover();}},
    async close(){
      closed=true;
      if(transfer){service.cancelDownload?.();await transfer;}
    },
  };
}
