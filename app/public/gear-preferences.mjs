import {requestJson} from '/request-json.mjs';
export function gearPreferences(key) {
 const path='/api/profile/gear-preferences',headers={'x-profile-key':key};
 let pending=Promise.resolve();
 return {
  async read(){await pending.catch(()=>{});return requestJson(path,{headers});},
  save(patch){
   pending=pending.catch(()=>{}).then(()=>requestJson(path,{method:'PATCH',keepalive:true,
    headers:{...headers,'content-type':'application/json'},body:JSON.stringify(patch)}));
   return pending;
  }
 };
}

// Validate and save changed values, serializing writes so the latest edit wins.
export function autoSaveSetting(read,write,onError){
 let saved,requested,tail=Promise.resolve();
 return {
  current(fallback){if(requested===undefined)saved=requested=fallback;return requested;},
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
