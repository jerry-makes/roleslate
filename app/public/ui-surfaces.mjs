// @ts-check
import './surface-size.mjs';
import {removeSurface,reducedSurfaceMotion} from './surface-motion.mjs';
import {dialogCopy, labelActions, confirmationPrompt, unsavedPrompt} from './dialog-copy.mjs';
// Shared presentation only: callers retain their existing business operations.
if(typeof document!=='undefined'&&!document.body?.classList.contains('v3-native')&&!document.querySelector('link[href="/ui-surfaces.css"]')){const link=document.createElement('link');link.rel='stylesheet';link.href='/ui-surfaces.css';document.head.append(link);}
import {surfaceNode as node} from './surface-navigation.mjs';
export {node};
/** @template {keyof HTMLElementTagNameMap} K
 * @param {Element|null} parent @param {K} tag @param {string} [text] @param {string} [className] */
export function makeElement(parent, tag, text, className) {
  const child = node(tag, text);
  if (className) child.className = className;
  parent?.append(child);
  return child;
}
/** @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag @param {string|null} [value] @param {string} [className] */
export function detachedElement(tag, value, className) {
  return makeElement(null, tag, value ?? undefined, className);
}
/** @template {keyof HTMLElementTagNameMap} K
 * @param {Element} parent @param {K} tag @param {string} [text] @param {string} [className] */
export function appendElement(parent, tag, text, className) {
  const child = makeElement(null, tag, text, className);
  parent.append(child);
  return child;
}
/** @template {keyof HTMLElementTagNameMap} K
 * @param {Element} parent @param {K} tag @param {string} [text] */
export function appendTextElement(parent, tag, text) {
  return appendElement(parent, tag, text);
}
export {dialogTitleHelp,bindHoverHelp,installHistoryScroll,anchoredPopover,pagerAtListEnd} from './surface-navigation.mjs';
// Native snapshots include the complete old and new workspace across an in-document navigation.
/** @type {{transition:ViewTransition,commit:()=>void|Promise<void>}|null|undefined} */
let activeScreenChange;
/** @param {()=>void|Promise<void>} update */
export function changeWorkspacePage(update){
 let committed=false;
 function commit(){
  if(committed)return;
  committed=true;
  const result=update();
  document.dispatchEvent(new Event('workbench-screen-changed'));
  return result;
 }
 if(document.documentElement.hasAttribute('data-roadmap-pending')){
  // The roadmap already owns the curtain; a workspace snapshot can paint over it.
  if(activeScreenChange){activeScreenChange.transition.skipTransition();activeScreenChange.commit();}
  return commit();
 }
 if(!document.startViewTransition||reducedSurfaceMotion()||!document.querySelector('#main-scroll'))return commit();
 if(activeScreenChange){activeScreenChange.transition.skipTransition();activeScreenChange.commit();}
 const transition=document.startViewTransition({types:['workbench-screen'],update:commit});
 const change={transition,commit};activeScreenChange=change;
 transition.ready.catch(()=>{});
 const release=()=>{if(activeScreenChange===change)activeScreenChange=null;};
 transition.finished.then(release,release);
 return transition.updateCallbackDone;
}


// A preparation cue, not a gate: ordinary browsing and existing records stay available.
/** @param {Element|null} reference @param {()=>Promise<{profile?:{experiences?:unknown[]}}>} readProfile @param {string} message @param {InsertPosition} [position] */
export async function mountExperienceNudge(reference, readProfile, message, position='beforeend'){
 if(!reference)return;
 try{
  const result=await readProfile();
  if(!reference.isConnected||!Array.isArray(result?.profile?.experiences)||result.profile.experiences.length)return;
  const nudge=node('p',message);nudge.className='workbench-experience-nudge';
  const link=node('a','去填写经历',nudge);link.href='/profile';
  reference.insertAdjacentElement(position,nudge);
 }catch{/* Do not infer missing experience from an unavailable profile. */}
}

/** @param {string} title @param {string|null|undefined} text @param {HTMLElement|null} [opener] */
export function showBookSource(title,text,opener){
 const dialog=document.createElement('dialog');
 dialog.className='profile-a-dialog book-raw-dialog book-source-reader';
 if(opener?.closest('.experience-book:is([data-screen=sources],[data-screen=organizations])'))dialog.dataset.archiveSource='';
 dialog.setAttribute('aria-label',title);
 const header=node('header',undefined,dialog);header.className='dialog-head';const heading=node('h2',title,header);
 if(!dialog.hasAttribute('data-archive-source')){heading.tabIndex=-1;heading.autofocus=true;}
 const body=node('div',undefined,dialog);body.className='dialog-body';node('pre',text??'',body);
 const footer=node('footer',undefined,dialog);footer.className='dialog-footer';
 const close=node('button','关闭',footer);close.type='button';close.onclick=()=>dialog.close();
 dialog.onclose=()=>{removeSurface(dialog);if(opener?.isConnected)opener.focus({preventScroll:true});};
 document.body.append(dialog);dialog.showModal();
}

// Reflect keyboard presses without changing native activation or toggle state.
if(typeof document!=='undefined'){
 /** @type {HTMLButtonElement|null} */
 let held=null;
 const release=()=>{if(held){held.removeAttribute('data-action-key-down');held=null}};
 document.addEventListener('keydown',e=>{
  const b=/** @type {Element} */(e.target).closest?.('button');
  if(!e.repeat&&!e.isComposing&&[' ','Enter'].includes(e.key)&&b&&!b.disabled&&b.getAttribute('aria-busy')!=='true'){
   release();held=b;b.setAttribute('data-action-key-down','');
  }
 },true);
 document.addEventListener('keyup',e=>{if([' ','Enter'].includes(e.key))release()},true);
 document.addEventListener('focusout',e=>{if(e.target===held)release()},true);
 window.addEventListener('blur',release);
}
/** @param {HTMLButtonElement} control @param {string} [label] */
export function closeIcon(control,label=control.getAttribute('aria-label')||'关闭'){
 control.type='button';control.classList.add('ui-icon-close');control.setAttribute('aria-label',label);control.title=label;
 control.innerHTML='<svg class="ui-close-glyph" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg>';return control;
}
/** @template {HTMLElement} T @param {T} form @returns {T} */
export function fieldStack(form){
 form.classList.add('ui-field-stack');for(const label of form.querySelectorAll(':scope>label')){if(label.querySelector('input,select,textarea'))continue;const next=label.nextElementSibling;if(next?.matches('input:not([type=hidden]),select,textarea,.v3-select'))label.append(next);}return form;
}
let decisionOpen=false;
// Compare unwrapped text using the font actually used by this confirmation.
// The width budgets exclude the two borders, side padding, close control and gap.
/** @param {HTMLElement} dialog */
export function sizeConfirmation(dialog) {
  const title = /** @type {HTMLElement} */(dialog.querySelector('h2'));
  const body = /** @type {HTMLElement|null} */(dialog.querySelector('.confirmation-body, .resume-versions-body'));
  const buttons = [...dialog.querySelectorAll('footer button')];
  const canvas = /** @type {CanvasRenderingContext2D} */(document.createElement('canvas').getContext('2d'));
  /** @param {Element} element @param {string} text */
  function textWidth(element, text) {
    const style = getComputedStyle(element);
    canvas.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
    return canvas.measureText(text).width;
  }

  const titleWidth = textWidth(title, title.textContent);
  const message = body?.innerText.trim();
  const copy = body?.matches('p') ? body : body?.querySelector('p:not([role])');
  const widths = message ? message.split(/\n+/).map(line => textWidth(copy ?? /** @type {HTMLElement} */(body), line)) : [];
  // Some readers reserve a vertical scrollbar even for a short prompt.
  const inset = 42 + (body && getComputedStyle(body).scrollbarGutter.includes('stable') ? 17 : 0);
  const bodyLines = widths.reduce((lines, width) => lines + Math.ceil(width / (424 - inset)), 0);
  const fitsOneLine = widths.some(width => width > 424 - inset && width <= 492 - inset);
  // dialogCopy separates a target such as a résumé name with a blank line.
  // Keep the text intact and give each target its own compact, wrapping block.
  if (copy && !copy.children.length) {
    const [summary,...targets] = copy.textContent.split('\n\n');
    if (targets.length && targets.every(t => /^[^\n：]{1,20}：/.test(t))) {
      copy.textContent = summary;
      for (const text of targets) node('span', text, copy).className='confirmation-target';
    }
  }
  // A balanced block can still split a short sentence in the middle. Preserve
  // the original characters, whitespace and reading order, including in narrow dialogs.
  if (copy && dialog.id === 'ui-confirm-dialog' && !copy.children.length) {
    const raw = copy.textContent ?? '';
    const sentences = raw.match(/[^。！？]+[。！？]+[”’」』]?|[^。！？]+$/gu);
    if (!/[\r\n]/.test(raw) && sentences && sentences.length > 1 &&
        sentences.length <= 4 && sentences.join('') === raw &&
        sentences.every(s => textWidth(copy, s) <= 492 - inset)) {
      copy.replaceChildren(...sentences.map(text => {
        const phrase = document.createElement('span');
        phrase.className = 'confirmation-sentence';
        phrase.textContent = text;
        return phrase;
      }));
    }
  }
  const actionsWidth = buttons.reduce((width, button) =>
    width + Math.max(76, textWidth(button, button.textContent) + 30), 0) + 8 * (buttons.length - 1);

  let size = 'regular';
  if (dialog.querySelector('footer label') || buttons.length > 2 || titleWidth > 424 - 86 ||
      bodyLines > 2 || fitsOneLine || actionsWidth > 424 - 38) {
    size = 'extended';
  } else if (!message && titleWidth <= 288 - 86 && actionsWidth <= 288 - 38) {
    size = 'compact';
  }
  dialog.dataset.confirmationSize = size;
}

/**
 * @template Value
 * @param {{
 *   title?:string,message?:string,subject?:{title?:string,company?:string,status:string},
 *   revision?:{name:string,fields:string[][]},
 *   actions:{label:string,value:Value,primary?:boolean,danger?:boolean}[],
 *   opener?:Element|null|(()=>Element|null|undefined),parent?:HTMLElement,
 *   copyId?:string,copyValues?:import('./dialog-copy.mjs').DialogValues,signal?:AbortSignal,
 *   option?:Node,hideClose?:boolean
 * }} options
 * @returns {Promise<Value|null>}
 */
export function chooseAction({title='确认此操作',message,subject,revision,actions,opener=document.activeElement,parent=document.body,copyId,copyValues,signal,option,hideClose=false}){
 const copy=dialogCopy(copyId,copyValues);
 if(copy){
  title=copy.title;
  message=copy.message;
  actions=labelActions(actions,copy.buttons);
 }
 if(decisionOpen||signal?.aborted)return Promise.resolve(null);decisionOpen=true;
 return new Promise(resolve=>{
  const d=node('dialog');d.id='ui-confirm-dialog';d.className='ui-confirm confirmation-surface'+(parent.classList?.contains('pool-agent-sidebar')?' agent-local-confirm':'');d.tabIndex=-1;
  const head=node('header',undefined,d),h=node('h2',title,head);h.id='ui-confirm-title';d.setAttribute('aria-labelledby',h.id);
  const close=node('button','×',head);close.type='button';close.className='secondary ui-surface-close';closeIcon(close,'关闭确认');if(hideClose)close.remove();
  if(revision){
    d.dataset.confirmationSize='extended';
    const body=node('div',undefined,d);
    body.className='confirmation-body revision-compare';
    body.id='ui-confirm-description';
    d.setAttribute('aria-describedby',body.id);
    node('strong',revision.name,body);
    const fields=revision.fields.filter(([,mine,latest])=>mine!==latest);
    if(fields.length){
      const table=node('table',undefined,body);
      const columns=node('tr',undefined,node('thead',undefined,table));
      for(const name of ['项目','本次编辑','已保存的内容'])node('th',name,columns).scope='col';
      const rows=node('tbody',undefined,table);
      for(const [name,mine,latest] of fields){
        const tr=node('tr',undefined,rows);
        node('th',name,tr).scope='row';
        node('td',mine||'未填写',tr);
        node('td',latest||'未填写',tr);
      }
    }else node('p','内容与已保存的记录一致。',body);
    if(message)node('p',message,body);
  }else if(subject){
    d.classList.add('decision-with-subject');
    const body=node('div',undefined,d);body.className='confirmation-body decision-subject';body.id='ui-confirm-description';
    if(subject.title)node('strong',subject.title,body);
    if(subject.company)node('span',subject.company,body);
    node('p',subject.status,body);
    if(message){const error=node('p',message,body);error.className='decision-error';error.role='alert';}
    d.setAttribute('aria-describedby',body.id);
  }else if(message){
    const p=node('p',message,d);p.className='confirmation-body';p.id='ui-confirm-description';d.setAttribute('aria-describedby',p.id);
  }
  const footer=node('footer',undefined,d);
  let buttons=footer;
  if(option){
    footer.append(option);
    buttons=node('div',undefined,footer);buttons.className='confirmation-actions';
  }
  for(const action of actions){
    const b=node('button',action.label,buttons);b.type='button';
    b.className=action.danger?'ui-confirm-danger':action.primary?'primary':'secondary';
    b.onclick=()=>finish(action.value);
  }
  const abort=()=>finish(null);
  let done=false;
  /** @param {Value|null} value */
  function finish(value){if(done)return;done=true;signal?.removeEventListener('abort',abort);d.close();removeSurface(d);decisionOpen=false;const target=typeof opener==='function'?opener():opener;if(target?.isConnected)/** @type {HTMLElement} */(target).focus({preventScroll:true});resolve(value);}
  signal?.addEventListener('abort',abort,{once:true});
  close.onclick=()=>finish(null);d.addEventListener('cancel',e=>{e.preventDefault();finish(null);});parent.append(d);d.showModal();
  if (!subject && !revision) sizeConfirmation(d);
  d.focus({preventScroll:true});
 });
}
/** @typedef {import('./dialog-copy.mjs').ConfirmationOptions & {opener?:Element|null|(()=>Element|null|undefined),parent?:HTMLElement,signal?:AbortSignal,option?:Node}} ConfirmOptions */
/** @param {string} message @param {ConfirmOptions} [options] */
export async function confirmAction(message,options={}){
 return await chooseAction({
  ...confirmationPrompt(message,options),
  opener:options.opener??document.activeElement,
  parent:options.parent??document.body,
  signal:options.signal,
  option:options.option
 })===true;
}
/** @param {{parent?:HTMLElement,save?:()=>unknown,message?:string,copyId?:string,copyValues?:import('./dialog-copy.mjs').DialogValues}} [options] */
export async function unsavedChanges({parent=document.body,save,message='放弃会丢失本次未保存的修改。',copyId,copyValues}={}){
 const copy=dialogCopy(copyId,copyValues),scope=parent!==document.body?parent.querySelector('h2')?.textContent:null;
 const choice=await chooseAction({...unsavedPrompt(copy,scope,message),parent});
 if(choice==='save'){await /** @type {()=>unknown} */(save)();return false;}return choice==='discard';
}
/** @param {HTMLFormElement|HTMLElement} target @param {string} type @param {string} message @param {ConfirmOptions & {when?:()=>boolean}} [options] */
export function confirmationGuard(target,type,message,{when=()=>true,...options}={}){
 let approved=false,pending=false;target.addEventListener(type,event=>{if(approved||!when())return;event.preventDefault();event.stopImmediatePropagation();if(pending)return;pending=true;void confirmAction(message,options).then(ok=>{pending=false;if(!ok)return;approved=true;try{if(type==='submit')/** @type {HTMLFormElement} */(target).requestSubmit(/** @type {SubmitEvent} */(event).submitter);else target.click();}finally{approved=false;}});},true);
}
/** @param {()=>boolean} hasChanges */
export function protectNavigation(hasChanges){
 /** @param {BeforeUnloadEvent} event */
 const guard=event=>{if(hasChanges()){event.preventDefault();event.returnValue='';}};
 addEventListener('beforeunload',guard);return()=>removeEventListener('beforeunload',guard);
}
/** @type {Record<string,string>} */
const icons={connection:'<path d="M10 13a4.5 4.5 0 0 0 6.36 0l3.24-3.24a4.5 4.5 0 0 0-6.36-6.36L11.6 5.04M14 11a4.5 4.5 0 0 0-6.36 0L4.4 14.24a4.5 4.5 0 0 0 6.36 6.36l1.64-1.64"/>',
 resume:'<path d="M6 2.5h9l3 3V21H6zM14 3v4h4M9 11h6m-6 4h6"/>',job:'<rect x="4" y="7" width="16" height="13" rx="2"/><path d="M9 7V4h6v3M4 12h16M10 12v3h4v-3"/>',mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 6 9 7 9-7"/>',task:'<path d="m13 2-8 12h6l-1 8 9-13h-7l1-7Z"/>',calendar:'<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v4m8-4v4M4 10h16m-12 5h3"/>',profile:'<path d="M5 21v-3a7 7 0 0 1 14 0v3"/><circle cx="12" cy="7" r="4"/>',search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>'};
/**
 * @typedef {{label:string,href?:string,onClick?:(event:MouseEvent)=>void}} EmptyAction
 * @typedef {{title:string,description?:string,icon?:string,primary?:EmptyAction,secondary?:EmptyAction,heading?:keyof HTMLElementTagNameMap,compact?:boolean}} EmptyContent
 * @param {HTMLElement|null} parent
 * @param {EmptyContent} options
 * @returns {HTMLElement}
 */
export function emptyState(parent,{title,description,icon='search',primary,secondary,heading='h2',compact=false}){
 const box=node('section');box.className='ui-empty'+(compact?' ui-empty-compact':'');const mark=node('span',undefined,box);mark.className='ui-empty-icon';mark.setAttribute('aria-hidden','true');mark.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+(icons[icon]??icons.search)+'</svg>';
 node(heading,title,box);if(description)node('p',description,box);const actions=node('div',undefined,box);actions.className='ui-empty-actions';for(const a of [primary,secondary]){if(!a)continue;if(a.href){
  const link=node('a',a.label,actions);link.className='secondary';link.href=a.href;
 }else{
  const button=node('button',a.label,actions);button.className='secondary';button.type='button';button.onclick=/** @type {HTMLButtonElement['onclick']} */(a.onClick);
 }}
 parent?.append(box);return box;
}

export function dropdownChevron(){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.classList.add('ui-chevron');svg.setAttribute('viewBox','0 0 16 16');svg.setAttribute('aria-hidden','true');svg.innerHTML='<path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>';return svg;
}
/**
 * @typedef {()=>unknown} Retry
 * @typedef {{dismiss:()=>void}} Feedback
 * @typedef {HTMLDivElement & Feedback & {resultRetry?:Retry}} ResultToast
 * @typedef {{error?:boolean,status?:string,retry?:Retry,retryLabel?:string,persistent?:boolean,dismissible?:boolean,code?:string,trigger?:Element|null,renew?:boolean}} ToastOptions
 */
/** @type {HTMLDivElement|null|undefined} */ let toastStack;
/** @type {Element|null|undefined} */ let toastOwner;
/** @type {(()=>void)|null|undefined} */ let releaseToastOwner;
/** @type {WeakMap<HTMLElement,Feedback>} */
const buttonAcks=new WeakMap();

/** @param {HTMLElement|null|undefined} stack */
function messages(stack) {
 return /** @type {ResultToast[]} */([...stack?.children??[]]);
}

/** @param {HTMLElement|null|undefined} stack @param {string} [match] */
function dismissTransient(stack,match){
 for(const item of messages(stack)){
  if(item.dataset.persistent==='true')continue;
  if(match===undefined||item.querySelector('.result-toast-copy')?.textContent===match)item.dismiss?.();
 }
}

/** @param {HTMLElement} button */
export function clearButtonResultFeedback(button){buttonAcks.get(button)?.dismiss();}
export function clearTransientResultFeedback(){dismissTransient(toastStack);}
globalThis.document?.addEventListener?.('beforetoggle',event=>{if(/** @type {Element|null} */(event.target)?.tagName==='DIALOG'&&/** @type {ToggleEvent} */(event).newState==='open')clearTransientResultFeedback();},true);
/** @param {HTMLElement} button @param {string} text */
export function acknowledgeButton(button,text){
 if(/失败|无法|未能|未保存|未完成|出错|错误/.test(text))return null;
 const label=/已删除|删除成功/.test(text)?'已删除':/已清理/.test(text)?'已清理':/已复制|复制成功/.test(text)?'已复制':/已导出|导出成功/.test(text)?'已导出':/已保存|保存成功/.test(text)?'已保存':/取消/.test(text)?'已取消':/已完成|操作完成/.test(text)?'已完成':null;if(!label)return null;
 buttonAcks.get(button)?.dismiss();
 const token=crypto.randomUUID(),previous=button.getAttribute('aria-label'),name=previous||button.textContent.trim(),accessible=name+'：'+text;
 const originalPosition=button.style.position,positioned=getComputedStyle(button).position==='static';if(positioned)button.style.position='relative';
 const originalColor=button.style.getPropertyValue('color'),colorPriority=button.style.getPropertyPriority('color');button.style.setProperty('color','transparent','important');
 button.dataset.resultAck=token;button.dataset.actionResult=label;button.classList.add('action-result-ack');button.setAttribute('aria-label',accessible);
 const dismiss=()=>{if(button.dataset.resultAck!==token)return;delete button.dataset.resultAck;delete button.dataset.actionResult;button.classList.remove('action-result-ack');if(positioned&&button.style.position==='relative')button.style.position=originalPosition;if(button.style.getPropertyValue('color')==='transparent'&&button.style.getPropertyPriority('color')==='important'){if(originalColor)button.style.setProperty('color',originalColor,colorPriority);else button.style.removeProperty('color');}if(button.getAttribute('aria-label')===accessible){if(previous===null)button.removeAttribute('aria-label');else button.setAttribute('aria-label',previous);}buttonAcks.delete(button);};const handle={dismiss};buttonAcks.set(button,handle);setTimeout(dismiss,2000);return handle;
}
/** @template {string} Text
 * @overload
 * @param {Text} text
 * @param {ToastOptions & ({error:true} | {persistent:true})} options
 * @returns {'' extends Text ? ResultToast | undefined : ResultToast}
 */
/** @overload @param {string} text @param {ToastOptions} [options] @returns {Feedback | undefined} */
/** @param {string} text @param {ToastOptions} [options] @returns {Feedback | undefined} */
export function showResultToast(text,{error=false,status=error?'error':'success',retry,retryLabel='重试',persistent=error,dismissible=true,code,trigger,renew=false}={}){
 if(!text)return;
 const focused=trigger?.isConnected?trigger:null;if(!error&&!persistent&&focused?.tagName==='BUTTON'&&!/** @type {HTMLButtonElement} */(focused).disabled&&focused.closest('dialog[open]')&&status==='success'){const ack=acknowledgeButton(/** @type {HTMLButtonElement} */(focused),text);if(ack){dismissTransient(toastStack,text);return ack;}}
 if(!toastStack?.isConnected){toastStack=document.createElement('div');toastStack.id='shared-result-toast';toastStack.className='shared-result-toast-stack';toastStack.popover='manual';}
 const stack=toastStack,parent=[...document.querySelectorAll('dialog[open]')].filter(d=>!d.hasAttribute('data-closing')).at(-1)??document.body;
 if(toastOwner!==parent||!stack.isConnected){dismissTransient(stack);releaseToastOwner?.();if(stack.matches(':popover-open'))stack.hidePopover();parent.append(stack);toastStack=stack;toastOwner=parent;
  if(parent!==document.body){const retain=()=>{dismissTransient(stack);if(stack.children.length&&stack.parentElement===parent){document.body.append(stack);toastOwner=document.body;stack.showPopover();}};parent.addEventListener('close',retain,{once:true});releaseToastOwner=()=>parent.removeEventListener('close',retain);}
 }
 const effectiveStatus=['success','error','warning','info'].includes(status)?status:'info';const duplicate=messages(stack).find(n=>!n.inert&&n.querySelector('.result-toast-copy')?.textContent===text&&n.dataset.status===effectiveStatus&&(n.dataset.persistent==='true')===persistent&&n.resultRetry===retry);if(duplicate&&!renew)return duplicate;
 if(error)dispatchEvent(new CustomEvent('career-safe-operation-error',{detail:{code:typeof code==='string'&&/^[a-z][a-z0-9_]{0,79}$/i.test(code)?code:'ui_operation_failed'}}));
 const toast=/** @type {ResultToast} */(document.createElement('div'));toast.className='shared-result-toast';toast.dataset.status=effectiveStatus;toast.setAttribute('role',error?'alert':'status');
 const dot=document.createElement('span');dot.className='result-toast-dot';dot.setAttribute('aria-hidden','true');const copy=document.createElement('span');copy.className='result-toast-copy';copy.textContent=text;toast.append(dot,copy);
 if(retry){const again=document.createElement('button');again.type='button';again.dataset.toastRetry='';again.textContent=retryLabel;again.onclick=async()=>{again.disabled=true;again.setAttribute('aria-busy','true');try{await retry();}catch(e){showResultToast(/** @type {Error} */(e).message,{error:true,retry,retryLabel,persistent:true});}finally{again.disabled=false;again.removeAttribute('aria-busy');}};toast.append(again);}
 const returnTarget=/** @type {HTMLElement|null} */(focused??document.activeElement);
 const remove=()=>{
   toast.remove();
   if(stack.children.length||stack!==toastStack)return;
   releaseToastOwner?.();releaseToastOwner=null;
   if(stack.matches(':popover-open'))stack.hidePopover();
   stack.remove();toastStack=null;toastOwner=null;
 };
 /** @type {ReturnType<typeof setTimeout>|undefined} */
 let timer;
 const dismiss=()=>{
   if(toast.inert)return;
   clearTimeout(timer);
   if(toast.contains(document.activeElement)&&returnTarget?.isConnected&&!stack.contains(returnTarget))returnTarget.focus({preventScroll:true});
   toast.inert=true;
   toast.style.pointerEvents='none';
   if(!toast.isConnected||reducedSurfaceMotion()||!toast.animate){remove();return;}
   const style=getComputedStyle(toast),gap=parseFloat(getComputedStyle(stack).rowGap)||0;
   const motion=toast.animate([
     {opacity:style.opacity,transform:style.transform,marginBlockEnd:'0px'},
     {opacity:0,transform:'translateY(-4px)',marginBlockEnd:-(toast.offsetHeight+gap)+'px'}
   ],{duration:150,easing:'ease-out',fill:'forwards'});
   motion.finished.then(remove,remove);
 };
 toast.dismiss=dismiss;toast.resultRetry=retry;
 if(persistent){toast.dataset.persistent='true';if(dismissible){const close=document.createElement('button');close.type='button';close.textContent='×';close.setAttribute('aria-label',error?'关闭错误提示':'关闭提示');close.className='result-toast-dismiss';close.onclick=dismiss;toast.append(close);}}
 // The last toast can dispose of its stack synchronously with reduced motion.
 stack.append(toast);duplicate?.dismiss();if(!stack.matches(':popover-open'))stack.showPopover();
 if(!persistent)timer=setTimeout(dismiss,2000+(reducedSurfaceMotion()?0:320));
 return toast;
}
