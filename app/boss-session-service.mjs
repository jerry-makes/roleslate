import {randomUUID} from 'node:crypto';
import {createBossBrowserDriver} from './boss-browser.mjs';
const validKey=key=>{if(!/^[A-Za-z0-9_-]{43}$/.test(key))throw Error('profile_key_required');};
const allowedStatus=new Set(['connected','expired','verification_required','rate_limited']);
export function createBossSessionService({vault,driver=createBossBrowserDriver(),now=Date.now,loginMs=10*60000}={}){
 const records=new Map(),logins=new Map(),leases=new Map(),loginErrors=new Map(),guestGeneration=randomUUID();let suspended=false;
 const load=async key=>{validKey(key);if(records.has(key))return records.get(key);let row=null;try{row=await vault?.read(key);}catch(error){if(error.message!=='source_login_required')throw error;}
  if(row&&(row.version!==1||!allowedStatus.has(row.status)||typeof row.generation!=='string'||!row.storageState||!(Array.isArray(row.storageState.cookies)&&Array.isArray(row.storageState.origins)||driver.validState?.(row.storageState))))row=null;
  records.set(key,row);return row;};
 const save=async(key,row)=>{try{if(vault)await vault.save(key,row);records.set(key,row);}catch(error){if(error.message==='source_encryption_unavailable')throw error;throw Error('source_session_save_failed');}};
 const closeLogin=async key=>{const login=logins.get(key);if(!login)return;logins.delete(key);clearTimeout(login.timer);await login.handle.close();};
 const terminalLoginErrors=new Set(['source_login_blank_page','source_login_navigation_failed','source_login_redirect_loop','source_login_window_closed','source_login_environment_rejected']);
 const status=async key=>{
  const row=await load(key),pending=logins.get(key);
  if(pending&&!pending.finishing){const closed=await pending.handle.isClosed?.();if(logins.get(key)===pending){
   if(closed){const error=pending.handle.failure?.();loginErrors.set(key,terminalLoginErrors.has(error)?error:'source_login_window_closed');await closeLogin(key);}else{const error=pending.handle.failure?.();if(terminalLoginErrors.has(error)){loginErrors.set(key,error);await closeLogin(key);}}
  }}
  const login=logins.get(key),info=driver.sessionInfo?.(row?.storageState,{pending:!!login})??{},error=login?.handle.failure?.()??loginErrors.get(key)??(!login?info.connectionError:null);
  return {status:login?'login_pending':leases.has(key)?'busy':info.status??(info.available===false&&row&&row.status==='connected'?'expired':row?.status??'not_connected'),persistent:info.persistent??!!vault,secure:!vault||vault.available(),connectedAt:row?.connectedAt??null,loginWindowOpen:!!login,...(info.transport?{transport:info.transport}:{}),...(error?{loginError:error}:{} )};
 };

 return {
  status,
  async beginLogin(key){validKey(key);if(suspended||leases.has(key))throw Error('source_session_busy');if(vault&&!vault.available())throw Error('source_encryption_unavailable');await status(key);if(logins.has(key))return status(key);loginErrors.delete(key);
   // Reserve before awaiting browser launch so concurrent clicks cannot create two windows.
   const loading={handle:{close:async()=>{}},timer:null};logins.set(key,loading);
   try{loading.handle=await driver.openLogin({profileKey:key});if(logins.get(key)!==loading){await loading.handle.close();throw Error('source_login_window_closed');}loading.timer=setTimeout(()=>void closeLogin(key),loginMs);loading.timer.unref?.();return status(key);}catch(error){if(logins.get(key)===loading)logins.delete(key);if(terminalLoginErrors.has(error.message))loginErrors.set(key,error.message);throw error;}
  },
  async finishLogin(key){validKey(key);await status(key);const login=logins.get(key);if(!login||typeof login.handle.verify!=='function')throw Error(loginErrors.get(key)??'source_login_window_closed');if(login.finishing)throw Error('source_session_busy');login.finishing=true;try{const storageState=await login.handle.verify();if(logins.get(key)!==login)throw Error('source_login_window_closed');const previous=await load(key),generation=previous&&driver.canResumeCollection?.(previous.storageState,storageState)?previous.generation:randomUUID();const row={version:1,status:'connected',generation,connectedAt:new Date(now()).toISOString(),storageState};await save(key,row);await login.handle.commit?.();loginErrors.delete(key);await closeLogin(key);return status(key);}catch(error){if(terminalLoginErrors.has(error.message)&&logins.get(key)===login){loginErrors.set(key,error.message);await closeLogin(key);}else if(error.message==='source_login_window_closed'&&logins.get(key)===login)await closeLogin(key);throw error;}finally{login.finishing=false;}},
  async cancelLogin(key){validKey(key);if(logins.get(key)?.finishing)throw Error('source_session_busy');await closeLogin(key);loginErrors.delete(key);return status(key);},
  async disconnect(key){validKey(key);if(leases.has(key)||logins.get(key)?.finishing)throw Error('source_session_busy');await closeLogin(key);const row=await load(key);await driver.disconnect?.(key,row?.storageState);await vault?.remove(key);records.delete(key);loginErrors.delete(key);return status(key);},
  async collect(key,options,work){
   validKey(key);if(suspended||logins.has(key)||leases.has(key))throw Error('source_session_busy');const reservation={control:new AbortController(),handle:null};leases.set(key,reservation);
   let row,guest=false;const signal=AbortSignal.any([reservation.control.signal,...(options.signal?[options.signal]:[])]);
   try{
    row=await load(key);guest=!!row?.guestBlocked;if(!row&&options.allowGuest){guest=true;row={version:1,status:'connected',generation:guestGeneration,connectedAt:null,storageState:{cookies:[],origins:[]}};}if(!row||row.status==='expired')throw Error('source_login_required');if(row.status==='verification_required')throw Error('source_verification_required');if(row.status==='rate_limited'&&now()-(row.limitedAt??0)<15*60000)throw Error('source_rate_limited');
    signal.throwIfAborted();reservation.handle=await driver.openCollection(structuredClone(row.storageState),{...options,profileKey:key,signal});signal.throwIfAborted();
    const result=await work(reservation.handle,{generation:row.generation,signal});signal.throwIfAborted();if(!guest){const storageState=await reservation.handle.snapshot();await save(key,{...row,status:'connected',storageState});}else records.set(key,null);return result;
   }catch(error){
    if(row&&guest&&['source_login_required','source_verification_required','source_rate_limited'].includes(error.message)&&!signal.aborted)records.set(key,{...row,status:error.message==='source_login_required'?'expired':error.message==='source_verification_required'?'verification_required':'rate_limited',limitedAt:now(),guestBlocked:true});
    if(row&&!guest&&['source_login_required','source_verification_required','source_rate_limited','source_browser_window_closed','source_browser_connection_lost','source_browser_bridge_unavailable'].includes(error.message)&&!signal.aborted){await save(key,{...row,status:{source_login_required:'expired',source_verification_required:'verification_required',source_rate_limited:'rate_limited'}[error.message]??'expired',...(error.message==='source_rate_limited'?{limitedAt:now()}:{} )});}
    if(signal.aborted)throw signal.reason;throw error;
   }finally{await reservation.handle?.close();if(leases.get(key)===reservation)leases.delete(key);}
  },
  async suspend(){suspended=true;for(const lease of leases.values())lease.control.abort(Error('discovery_task_interrupted'));await Promise.all([...leases.values()].map(lease=>lease.handle?.close()));await Promise.all([...logins.keys()].map(closeLogin));},
  resume(){suspended=false;},
  async close(){await this.suspend();await driver.dispose?.();records.clear();loginErrors.clear();}
 };
}
