// @ts-check
/** @import {CurrentApplication, Options, Operation, EditorState, RecordPage, FormControl, EventRow} from '../../ui/application-record-editor.ts' */
/** @import {Autosave} from '../../ui/autosave-contract.ts' */
import {checkedProfileKey} from './request-json.mjs';
import {watchActionFeedback} from './action-feedback.mjs';
import {removeSurface} from './surface-motion.mjs';
import {closeIcon,confirmAction,unsavedChanges,showResultToast} from './ui-surfaces.mjs';import {minutePicker} from './minute-picker.mjs';
import {createAutosave,hasPausedDraft} from './autosave.mjs';
/** @template {keyof HTMLElementTagNameMap} T @param {HTMLElement} p @param {T} t @param {string} [text] */
const el=(p,t,text)=>{const n=document.createElement(t);if(text!==undefined)n.textContent=text;p.append(n);return n;};
/** @param {HTMLElement} p @param {string} text @param {()=>unknown} run */
const button=(p,text,run)=>{const n=el(p,'button',text);n.type='button';n.className='secondary';n.onclick=run;return n;};
/** @param {HTMLInputElement} input */
function validLink(input){
 if(!input.value)return true;
 try{const url=new URL(input.value);return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password;}catch{return false;}
}
/** @param {HTMLElement} parent @param {CurrentApplication} app @param {Options} [options] */
export function applicationRecordActions(parent,app,{edit,renderFields,guard=async()=>true,autosave=false,profileKey=localStorage.getItem('career-profile-local-key'),forgetRequest,onClose=()=>{},register=()=>{}}=/** @type {Options} */ ({})){
 /** @param {Operation} operation */
 const draftId=(operation,eventId='')=>app.id+':'+operation+':'+eventId;
 /** @param {string} title @param {RecordPage} page */
 async function form(title,page){
  if(!await guard())return;
  const mount=renderFields??(await import('./appearance-page.mjs')).mountRecordForm;
  const opener=document.activeElement,d=el(document.body,'dialog');d.className='managed-record-editor';d.dataset.recordKind=title==='结束跟进'?'closure':title==='添加记录'||title==='编辑记录'?'event':'details';d.setAttribute('aria-label',title);const h=el(d,'header');el(h,'h2',title);const close=button(h,'×',cancel);closeIcon(close,'关闭'+title);const f=el(d,'form'),body=el(f,'div');body.className='record-edit-body career-fields';const error=el(f,'p');error.role='alert';watchActionFeedback(error);const footer=el(f,'footer');button(footer,'取消',cancel);const save=el(footer,'button','保存');save.type='submit';save.className='primary';const state=/** @type {EditorState} */ ({time:null,pickers:[]}),read=mount(body,page,app,state,autosave,minutePicker),signature=()=>JSON.stringify([...[...f.elements].filter(e=>e.matches('input,textarea,select')&&!e.closest('.minute-picker')).map(e=>/** @type {FormControl} */ (e).value),state.time]),initial=signature();let saving=false;
  /** @type {Autosave} */
  let automatic;if(autosave){save.remove();/** @type {Element} */ (footer.firstElementChild).textContent='关闭';
   /** @type {string|null} */
   let eventId=null;
   /** @type {string|null} */
   let eventTime=null;
   automatic=createAutosave({host:f,profileKey,forgetRequest,storageKey:draftId(read().operation,read().data.event_id),capture:()=>({eventId,eventTime}),restore:(value,extra)=>{eventId=extra?.eventId??null;eventTime=extra?.eventTime??null;const values=value.data;for(const [name,key]of /** @type {const} */ ([['投递链接','application_url'],['申请备注','notes'],['下一步行动','text'],['记录标题','title'],['记录备注','note'],['记录链接','url'],['记录类型','type'],['结束原因','closed_reason']])){const input=/** @type {FormControl|null} */ (body.querySelector(':is(input,textarea,select)[aria-label="'+name+'"]'));if(input&&values[key]!==undefined)input.value=values[key];}state.time=Object.hasOwn(values,'due_at')?/** @type {string|null} */ (values.due_at):values.occurred_at??null;for(const picker of state.pickers)picker.setValue(state.time);state.validate?.();},read:()=>read(),valid:()=>!(state.mustKeepTime&&!state.time)&&f.checkValidity()&&[.../** @type {NodeListOf<HTMLInputElement>} */ (f.querySelectorAll('input[required]'))].every(n=>n.value.trim())&&[.../** @type {NodeListOf<HTMLInputElement>} */ (f.querySelectorAll('input[type=url]'))].every(validLink),write:async(value,id,signal)=>{const operation=value.operation==='add_event'&&eventId?'edit_event':value.operation,data=operation==='edit_event'&&value.operation==='add_event'?{...value.data,event_id:/** @type {string} */ (eventId),occurred_at:value.data.occurred_at??eventTime}:value.data;const result=await edit(operation,data,id,signal);if(value.operation==='add_event'){const event=result.events.find(e=>e.id===result.saved_event_id);if(!event)throw Error('投递记录已变更，输入仍保留，请核对后再编辑。');eventId=event.id;eventTime=event.occurred_at;}return result;}});
   footer.prepend(automatic.area);
   register(automatic);
  }
  async function cancel(){if(autosave){if(await automatic.requestClose()&&d.open)d.close();return;}if(saving)return;if(signature()!==initial&&!await unsavedChanges({copyId:"P086",parent:d,save:saveForm}))return;d.close();}
  async function saveForm(){if(saving||!f.reportValidity())return false;if(signature()===initial&&!state.force){d.close();return true;}saving=true;const controls=[close,.../** @type {NodeListOf<FormControl>} */ (f.querySelectorAll('button,input,textarea,select'))].map(n=>/** @type {const} */ ([n,n.disabled]));for(const [n]of controls)n.disabled=true;save.textContent='保存中';error.textContent='';d.setAttribute('aria-busy','true');try{const {operation,data}=read();await edit(operation,data);d.close();return true;}catch(e){error.textContent=/** @type {Error} */ (e).message;return false;}finally{saving=false;for(const [n,disabled]of controls)n.disabled=disabled;save.textContent='保存';d.removeAttribute('aria-busy');}}
  d.addEventListener('cancel',e=>{if(e.target!==d)return;e.preventDefault();void cancel();});d.addEventListener('close',()=>{automatic?.dispose();for(const p of state.pickers)p.close();void removeSurface(d).then(removed=>{if(removed)state.dispose?.();});onClose();/** @type {HTMLElement|null} */ (opener?.isConnected?opener:document.querySelector('.my-jobs-a .mj-tabs button[aria-pressed=true]')??document.querySelector('#career-management-dialog[open] h2'))?.focus({preventScroll:true});},{once:true});
  f.onsubmit=e=>{e.preventDefault();void(autosave?automatic.flush():saveForm());};d.showModal();/** @type {HTMLElement} */ (body.querySelector('input,textarea,select,button')??close).focus();
 }
 const actions=el(parent,'div');actions.className='actions managed-record-actions';

 button(actions,'投递信息与备注',()=>form('投递信息与备注',{kind:'details'}));
 button(actions,'下一步安排',()=>form('下一步安排',{kind:'next'}));
 /** @param {EventRow|null} item */
 function eventForm(item){return form(item?'编辑记录':'添加记录',{kind:'event',item});}
 button(actions,'添加记录',()=>eventForm(null));
 const closed=app.status==='closed';
 if(!closed||autosave&&hasPausedDraft(profileKey,draftId('status')))
   button(actions,closed?'恢复结束草稿':'结束跟进',()=>form('结束跟进',{kind:'closure'}));
 if(app.submitted_resume_snapshot)button(actions,'查看投递时简历',async()=>{const opener=document.activeElement;try{const r=await fetch('/api/profile/applications/print?id='+encodeURIComponent(app.id),{headers:{'x-profile-key':checkedProfileKey(profileKey)}});if(!r.ok)throw Error('投递时简历暂时无法读取。');const d=el(document.body,'dialog');d.className='managed-record-editor managed-submitted-preview';d.setAttribute('aria-label','投递时简历');const h=el(d,'header');el(h,'h2','投递时简历');button(h,'关闭',()=>d.close());const frame=el(d,'iframe');frame.title='投递时简历只读预览';frame.srcdoc=await r.text();const footer=el(d,'footer');const print=button(footer,'打印 / 保存为 PDF',()=>/** @type {Window} */ (frame.contentWindow).print());print.disabled=true;
  /** @type {MutationObserver|undefined} */
  let observer;
  frame.addEventListener('load',()=>{const doc=/** @type {Document} */ (frame.contentDocument),style=doc.createElement('style');style.textContent='.resume-output-actions{display:none!important}';doc.head.append(style);doc.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();d.close();}});const output=doc.getElementById('resume-output'),ready=()=>{if(output?.dataset.ready==='true'){print.disabled=false;observer?.disconnect();}};observer=new MutationObserver(ready);if(output)observer.observe(output,{attributes:true,attributeFilter:['data-ready']});ready();});button(footer,'关闭',()=>d.close());d.addEventListener('close',()=>{observer?.disconnect();removeSurface(d);/** @type {HTMLElement|null} */ (opener)?.focus({preventScroll:true});},{once:true});d.showModal();}catch(e){showResultToast(/** @type {Error} */ (e).message,{error:true});}});
 return{
  /** @param {EventRow} item @param {HTMLElement} container */
  event(item,container){const group=el(container,'div');group.className='actions';button(group,'编辑记录',()=>eventForm(item));if(!['start','status','stage_result','journey'].includes(item.type)&&!Object.hasOwn(item.metadata,'applied_at'))button(group,'删除记录',async()=>{if(!await guard()||!await confirmAction('仅删除此事项，岗位、简历及其他进展保留。',{copyId:"P011",title:'删除记录？',confirmLabel:'删除记录'}))return;try{await edit('delete_event',{event_id:item.id});}catch(e){showResultToast(/** @type {Error} */ (e).message,{error:true});}});}};
}
