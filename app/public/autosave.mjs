// @ts-check
import {showResultToast,protectNavigation,chooseAction} from './ui-surfaces.mjs';
/** @param {string|null} profileKey @param {string} storageKey */
const draftKey=(profileKey,storageKey)=>'career-autosave:'+profileKey+':'+storageKey;
/** @param {string|null} profileKey @param {string} storageKey */
export function hasPausedDraft(profileKey,storageKey){
 try{return JSON.parse(/** @type {string} */(sessionStorage.getItem(draftKey(profileKey,storageKey))))?.paused===true;}catch{return false;}
}
// One writer per form. Failed snapshots stay ahead of newer input, so a retry
// repeats the exact request rather than duplicating an event or reordering edits.
/** @template T, Result, Extra
 * @param {import("../../ui/autosave-contract").FormWriter<T,Result,Extra>} options
 * @returns {import("../../ui/autosave-contract").Autosave} */
export function createAutosave({host,read,write,accept=()=>{},valid=()=>true,delay=500,onState=()=>{},profileKey=localStorage.getItem('career-profile-local-key'),storageKey,restore,capture=()=>null,forgetRequest=()=>{}}){
 const area=document.createElement('div');area.className='local-autosave';area.hidden=true;const label=document.createElement('span');label.role='status';label.setAttribute('aria-live','polite');const retry=document.createElement('button');retry.type='button';retry.className='secondary';retry.textContent='重试';retry.hidden=true;area.append(label,retry);host.append(area);
 let baseline=JSON.stringify(read());
 /** @type {import('../../ui/autosave-contract').Snapshot<T>|null} */
 let pending=null;
 /** @type {Promise<boolean>|null} */
 let running=null;
 /** @type {ReturnType<typeof setTimeout>|undefined} */
 let timer;
 let failed=false,disposed=false,conflict=false;
 const key=storageKey?draftKey(profileKey,storageKey):null;
 let parked=false,pausedDraft=false;
 /** @type {AbortController|undefined} */
 let controller;
 const checkpoint=(paused=pausedDraft)=>{
  if(!key||disposed)return false;
  try{
   if(dirty())sessionStorage.setItem(key,JSON.stringify({baseline,value:read(),pending,extra:capture(),paused}));
   else sessionStorage.removeItem(key);
   return true;
  }catch{return false;}
 };
 const dirty=()=>!disposed&&(!!pending||JSON.stringify(read())!==baseline);
 /** @type {ReturnType<typeof setTimeout>|undefined} */
 let savingIndicator;
 /** @param {import("../../ui/autosave-contract").SaveState} state */
 function paint(state,text=''){
  clearTimeout(savingIndicator);
  area.dataset.state=state;
  const visible=['error','invalid'].includes(state);
  area.hidden=!visible;label.textContent=visible?text:'';retry.hidden=state!=='error';
  // Don't displace the close target between pointerdown and click.
  if(state==='saving')savingIndicator=setTimeout(()=>{area.hidden=false;label.textContent=text;},350);
  onState(state,visible?text:'');
 }
 /** @returns {Promise<boolean>} */
 async function flush(){clearTimeout(timer);if(disposed||pausedDraft||navigating)return false;if(running)return running.then(ok=>ok&&dirty()?flush():ok);if(!dirty())return true;if(conflict){paint('error','资料已在其他页面更改，输入仍保留，请核对后再处理。');return false;}
  running=(async()=>{while(!navigating&&dirty()){
   // Edits may have arrived while a previous snapshot was in flight.
   if(!valid()){paint('invalid','请完成或检查当前字段');checkpoint();return false;}
   pending??={value:structuredClone(read()),id:crypto.randomUUID()};const submitted=pending;checkpoint();paint('saving','保存中');failed=false;
   controller=new AbortController();
   try{const result=await write(submitted.value,submitted.id,controller.signal);if(parked)return false;const accepted=await accept(result,submitted.value);baseline=JSON.stringify(accepted??submitted.value);pending=null;checkpoint();paint('saved','已自动保存');showResultToast('已保存');}
   catch(error){
     if(parked)return false;
     // Only an explicit rejection can retire a snapshot. A lost response must
     // be replayed with its original mutation ID, even after further edits.
     if((/** @type {{inputRejected?:boolean}} */(error)).inputRejected){
      pending=null;forgetRequest(submitted.id);
      if(JSON.stringify(submitted.value)!==JSON.stringify(read())){checkpoint();continue;}
     }
     failed=true;pausedDraft=!!pending;checkpoint();paint('error',(/** @type {Error} */(error)).message||'未保存，输入已保留');return false;
    }
  }return !dirty();})();const result=await running;running=null;return result;
 }
 function change(immediate=false){clearTimeout(timer);if(disposed)return;checkpoint();if(running)return;if(!dirty()){paint('idle','');return;}if(failed&&pending)return;failed=false;paint('pending','待保存');timer=setTimeout(()=>void flush(),immediate?0:delay);}
 function retrySave(){pausedDraft=false;return flush();}
 retry.onclick=retrySave;
 /** @param {Event} e */
 const input=e=>{if(!(/** @type {InputEvent} */(e)).isComposing)change(e.type==='change'&&(/** @type {Element} */(e.target)).matches('select,input[type=checkbox],input[type=radio]'));};
 host.addEventListener('input',input);host.addEventListener('change',input);host.addEventListener('compositionend',input);host.addEventListener('focusout',event=>{if((/** @type {Element|null} */(event.relatedTarget))?.closest?.('button[type=button]'))return;if(!disposed&&!closing&&dirty()&&!failed)void flush();});
 // Chromium can run the pending debounce between accepting a native exit
 // prompt and committing the destination. Suspend the writer immediately.
 let navigating=false;
 const stopNavigation=protectNavigation(()=>{
  if(!dirty())return false;
  navigating=true;clearTimeout(timer);return true;
 });
 function stay(){
  if(!navigating||disposed)return;
  navigating=false;
  if(!failed&&!running&&dirty())change();
 }
 const navigationEvents=new AbortController();
 const listeners={signal:navigationEvents.signal};
 addEventListener('career-navigation-stayed',stay,listeners);
 // Browsers lack the desktop prompt callback. Only a new edit may resume
 // on the old page. Cursor movements during a slow departure are not consent.
 if(!(/** @type {Window & {desktopAPI?:unknown}} */(window)).desktopAPI){
  window.navigation?.addEventListener('navigateerror',stay,listeners);
  host.addEventListener('input',stay,{...listeners,capture:true});
 }
 if(key&&restore){try{const saved=/** @type {import('../../ui/autosave-contract').PausedSession<T,Extra>|null} */(JSON.parse(/** @type {string} */(sessionStorage.getItem(key))));if(saved){const current=baseline;restore(saved.value,saved.extra);baseline=saved.baseline;pending=saved.pending;conflict=current!==baseline&&!pending;
  if(saved.paused){pausedDraft=true;failed=true;paint('error','已恢复未确认的草稿，请核对后重试。');}else change();}}catch{}}
 // A close intent never silently resubmits a failed mutation. A slow request
 // may have committed, so retain its exact ID and body until an explicit retry.
 let closing=false;
 async function requestClose(){
  if(closing)return false;
  if(disposed||!dirty())return true;
  closing=true;
  try{
   if(!failed||running){
    /** @type {ReturnType<typeof setTimeout>|undefined} */
    let timerId;
    const result=flush().catch(()=>false);
    const slow=new Promise(resolve=>{timerId=setTimeout(()=>resolve('slow'),1600);});
    const state=await Promise.race([result,slow]);clearTimeout(timerId);
    if(state===true)return true;
    if(state==='slow'){
     const decision=new AbortController();
     /** @type {boolean|undefined} */
     let settled;
     result.then(ok=>{settled=ok;decision.abort();});
     const choice=await chooseAction({title:'还在等待保存结果',message:'请求可能已送达。退出工作台前可重开草稿，核对后再重试。',signal:decision.signal,
      actions:[{label:'继续编辑',value:'stay'},{label:'保留草稿并关闭',value:'keep',primary:true}]});
     if(settled===true)return true;
     if(settled===undefined){
      if(choice!=='keep')return false;
      if(!checkpoint(true)){showResultToast('无法保留草稿，请继续编辑。',{error:true});return false;}
      parked=true;controller?.abort();dispose();return true;
     }
    }
   }
   if(!dirty())return true;
   const choice=await chooseAction({title:'还有修改未保存',message:(pending?'修改可能已保存。放弃只会清除本地输入。':'放弃将丢失未保存的修改。')+(key&&restore?'草稿仅保留到退出工作台时。':''),
     actions:[{label:'继续编辑',value:'stay'},...(key&&restore?[{label:'保留草稿并关闭',value:'keep',primary:true}]:[]),{label:'放弃并关闭',value:'discard',danger:true}]});
    if(choice==='keep'){
      // A second save can settle during the decision. Never clear a different snapshot.
      if(!dirty())return true;
      if(!checkpoint(true)){showResultToast('无法保留草稿，请继续编辑。',{error:true});return false;}
      parked=true;controller?.abort();dispose();return true;
    }
   if(choice==='discard'){discard();return true;}
   (/** @type {HTMLElement|null} */(host.querySelector('input:invalid,textarea:invalid,select:invalid')))?.focus({preventScroll:true});
   return false;
  }finally{closing=false;}
 }
 // A cancelled native prompt never reaches pagehide. Once navigation is
 // accepted, do not replay the local snapshot on Back or on a later visit.
 // Explicitly retained drafts have already detached this listener.
 /** @param {PageTransitionEvent} event */
 function leaving(event){
  if(!dirty())return;
  parked=true;controller?.abort();clearDraft();
  if(event.persisted)addEventListener('pageshow',()=>location.reload(),{once:true});
 }
 addEventListener('pagehide',leaving);
 function discard(){
  if(!running)clearDraft();
 }
 function clearDraft(){
  if(pending)forgetRequest(pending.id);
  if(key)try{sessionStorage.removeItem(key);}catch{}
  pending=null;dispose();
 }
 function dispose(){disposed=true;navigationEvents.abort();removeEventListener('pagehide',leaving);clearTimeout(timer);clearTimeout(savingIndicator);stopNavigation();}
 return{change,flush,retrySave,dirty,discard,requestClose,get disposed(){return disposed;},get failed(){return failed;},dispose,area};
}
