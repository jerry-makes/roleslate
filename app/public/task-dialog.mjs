// @ts-check
/**
 * @typedef {(HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement) & {checked?:boolean}} FormControl
 * @typedef {{id:string,title:string,nodes:Node[],parent?:HTMLElement,dirty?:()=>boolean,
 *   onDiscard?:()=>unknown,saveOnClose?:()=>HTMLElement|null|undefined,unsavedCopyId?:string}} TaskOptions
 */
// Small native task surface. Existing forms and event handlers are moved intact.
import {confirmAction,chooseAction,unsavedChanges,protectNavigation} from './ui-surfaces.mjs';
import {watchActionFeedback} from './action-feedback.mjs';
/** @param {TaskOptions} options */
export function taskDialog({id,title,nodes,parent=document.body,dirty=()=>false,onDiscard,saveOnClose,unsavedCopyId}){
 const dialog=document.createElement('dialog');dialog.id=id;dialog.className='pool-task-dialog';dialog.tabIndex=-1;
 const header=document.createElement('header'),heading=document.createElement('h2'),close=document.createElement('button'),body=document.createElement('div'),status=document.createElement('p');
 heading.id=id+'-title';heading.textContent=title;dialog.setAttribute('aria-labelledby',heading.id);header.className='drawer-heading';close.type='button';close.className='secondary drawer-close';close.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>';close.setAttribute('aria-label','关闭'+title);header.append(heading,close);body.className='pool-task-body';body.append(...nodes);status.role='status';status.className='pool-task-status action-feedback-live';dialog.append(header,status,body);parent.append(dialog);
 /** @type {HTMLElement|null|undefined} */
 let opener;
 let opened=false;
 /** @type {[FormControl,string,boolean|undefined][]} */
 let initialControls=[];protectNavigation(()=>opened&&dirty());
 watchActionFeedback(status);
 const hide=async(force=false)=>{
  if(!force&&dirty()){
   const save=saveOnClose?.();
   if(save){if(!await unsavedChanges({copyId:unsavedCopyId??"P100",parent:dialog,save:()=>{save.click();let tries=0;const check=()=>{if(!dialog.open)return;if(!dirty()){dialog.close();return;}if(++tries<150)setTimeout(check,100);};setTimeout(check,100);}}))return false;if(onDiscard)await onDiscard();else for(const [n,value,checked]of initialControls){if(n.isConnected&&n.type!=='file'){n.value=value;if(['checkbox','radio'].includes(n.type))n.checked=checked;}}dialog.close();return true;}
   if(onDiscard){const choice=await chooseAction({copyId:unsavedCopyId??"P077",title:'还有未保存的内容',message:'可以保留输入稍后继续，或放弃本次填写。',actions:[{label:'继续编辑',value:'continue'},{label:'关闭并保留',value:'keep'},{label:'放弃修改',value:'discard',danger:true}]});if(choice==='discard')await onDiscard();else if(choice!=='keep')return false;}
   else if(!await confirmAction('内容尚未保存。关闭后输入仍保留在本次页面中；刷新或离开页面可能丢失。',{copyId:unsavedCopyId??"P078",title:'关闭未保存的内容？',confirmLabel:'关闭并保留',cancelLabel:'继续编辑',danger:false}))return false;
  }
  dialog.close();return true;
 };
 close.onclick=()=>hide();dialog.addEventListener('cancel',e=>{e.preventDefault();hide();});dialog.addEventListener('close',()=>{if(!dialog.open&&opener?.isConnected)opener.focus({preventScroll:true});});
 return {dialog,body,status,show(){opened=true;if(!dialog.open){opener=/** @type {HTMLElement|null} */ (document.activeElement);initialControls=/** @type {FormControl[]} */ ([...body.querySelectorAll('input,textarea,select')]).map(n=>[n,n.value,n.checked]);dialog.showModal();dialog.focus({preventScroll:true});}},close:hide};
}
