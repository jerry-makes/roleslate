import {showResultToast} from './ui-surfaces.mjs';
import {protectNavigation} from './ui-surfaces.mjs';
// One writer per form. Failed snapshots stay ahead of newer input, so a retry
// repeats the exact request rather than duplicating an event or reordering edits.
export function createAutosave({host,read,write,accept=()=>{},valid=()=>true,delay=500,onState=()=>{},storageKey,restore,capture=()=>null,forgetRequest=()=>{}}){
 const area=document.createElement('div');area.className='local-autosave';area.hidden=true;const label=document.createElement('span');label.role='status';label.setAttribute('aria-live','polite');const retry=document.createElement('button');retry.type='button';retry.className='secondary';retry.textContent='重试';retry.hidden=true;area.append(label,retry);host.append(area);
 let baseline=JSON.stringify(read()),pending=null,running=null,timer,failed=false,disposed=false,conflict=false;
 const key=storageKey?'career-autosave:'+localStorage.getItem('career-profile-local-key')+':'+storageKey:null;
 const checkpoint=()=>{if(!key)return;try{if(dirty())sessionStorage.setItem(key,JSON.stringify({baseline,value:read(),pending,extra:capture()}));else sessionStorage.removeItem(key);}catch{}};
 const dirty=()=>!!pending||JSON.stringify(read())!==baseline;
 function paint(state,text=''){area.dataset.state=state;const visible=['error','invalid'].includes(state);area.hidden=!visible;label.textContent=visible?text:'';retry.hidden=state!=='error';onState(state,visible?text:'');}
 async function flush(){clearTimeout(timer);if(running)return running.then(ok=>ok&&dirty()?flush():ok);if(!dirty())return true;if(conflict){paint('error','资料已在其他页面更改，输入仍保留，请核对后再处理。');return false;}
  running=(async()=>{while(dirty()){
   // Edits may have arrived while a previous snapshot was in flight.
   if(!valid()){paint('invalid','请完成或检查当前字段');checkpoint();return false;}
   pending??={value:structuredClone(read()),id:crypto.randomUUID()};const submitted=pending;checkpoint();paint('saving','保存中');failed=false;
   try{const result=await write(submitted.value,submitted.id);const accepted=await accept(result,submitted.value);baseline=JSON.stringify(accepted??submitted.value);pending=null;checkpoint();paint('saved','已自动保存');showResultToast('已保存');}
   catch(error){
     // Only an explicit rejection can retire a snapshot. A lost response must
     // be replayed with its original mutation ID, even after further edits.
     if(error.inputRejected){
      pending=null;forgetRequest(submitted.id);
      if(JSON.stringify(submitted.value)!==JSON.stringify(read())){checkpoint();continue;}
     }
     failed=true;checkpoint();paint('error',error.message||'未保存，输入已保留');return false;
    }
  }return true;})();const result=await running;running=null;return result;
 }
 function change(immediate=false){clearTimeout(timer);if(disposed)return;checkpoint();if(running)return;if(!dirty()){paint('idle','');return;}if(failed&&pending)return;failed=false;paint('pending','待保存');timer=setTimeout(()=>void flush(),immediate?0:delay);}
 retry.onclick=()=>void flush();const input=e=>{if(!e.isComposing)change(e.type==='change'&&e.target.matches('select,input[type=checkbox],input[type=radio]'));};
 host.addEventListener('input',input);host.addEventListener('change',input);host.addEventListener('compositionend',input);host.addEventListener('focusout',()=>{if(dirty()&&!failed)void flush();});
 const stopNavigation=protectNavigation(()=>!disposed&&dirty());
 if(key&&restore){try{const saved=JSON.parse(sessionStorage.getItem(key));if(saved){const current=baseline;restore(saved.value,saved.extra);baseline=saved.baseline;pending=saved.pending;conflict=current!==baseline&&!pending;change();}}catch{}}
 function discard(){
  if(running)return;
  if(pending)forgetRequest(pending.id);
  if(key)try{sessionStorage.removeItem(key);}catch{}
  pending=null;dispose();
 }
 function dispose(){disposed=true;clearTimeout(timer);stopNavigation();}
 return{change,flush,dirty,discard,get failed(){return failed;},dispose,area};
}
