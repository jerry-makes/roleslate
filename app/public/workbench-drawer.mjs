// @ts-check
/** @typedef {import('../../ui/drawer-contract.ts').Field} Field */
/** @typedef {import('../../ui/drawer-contract.ts').SaveResult} SaveResult */
/** @typedef {import('../../ui/drawer-contract.ts').Feedback} Feedback */
import {mountDrawerHeading} from './appearance-page.mjs';
import {overflowTitle} from './text-overflow-title.mjs';
import {afterSurfaceExit,removeSurface} from './surface-motion.mjs';
import {showResultToast} from './ui-surfaces.mjs';
import {dialogCopy} from './dialog-copy.mjs';
import {watchActionFeedback} from './action-feedback.mjs';
// Presentation only: move existing controls without copying state or submissions.
/**
 * @param {import('../../ui/drawer-contract.ts').DrawerFormHost} drawer
 * @param {HTMLFormElement|null} form
 * @param {HTMLButtonElement|null} submit
 */
export function drawerFormAction(drawer,form,submit){
  if(!form||!submit)return;
  drawer.primaryObserver?.disconnect();
  let primary=/** @type {HTMLButtonElement|null} */(drawer.footer.querySelector('[data-form-primary]'));
  if(!primary){primary=document.createElement('button');primary.type='button';primary.dataset.formPrimary='';drawer.footer.append(primary);drawer.dialog.addEventListener('close',()=>drawer.primaryObserver?.disconnect());}
  submit.hidden=true;
  const paint=()=>{primary.textContent=submit.textContent;primary.disabled=submit.disabled;};paint();
  primary.onclick=()=>{if(!submit.disabled)form.requestSubmit(submit);};
  drawer.primaryObserver=new MutationObserver(paint);drawer.primaryObserver.observe(submit,{attributes:true,attributeFilter:['disabled'],childList:true,subtree:true,characterData:true});
  const cancel=drawer.footer.querySelector('button:not([data-form-primary])');if(cancel)cancel.textContent='取消';
}
/**
 * @param {string} title
 * @param {()=>void} [onClose]
 * @param {HTMLElement|null} [feedback]
 * @param {import('../../ui/drawer-contract.ts').DrawerOptions} [options]
 */
export function createDrawer(title, onClose = () => {}, feedback = null, options = {}) {
  // This argument is an operation channel; form guidance and data remain in the body.
  if(feedback)watchActionFeedback(feedback);
  const dialog = document.createElement('dialog');
  dialog.className = 'workbench-drawer'+(options.centered?' edit-modal':'');
  const header=document.createElement('div');
  header.className='drawer-heading';
  const {heading,badge,actionsStart,unmount}=mountDrawerHeading(header,title,options.headerAction,requestClose);
  dialog.setAttribute('aria-labelledby',heading.id);
  const body = document.createElement('div'); body.className = 'drawer-body';
  // Native validation cannot focus a field inside a closed details group.
  // Reveal only the invalid field's ancestors; leave visible fields to the browser.
  /** @type {Feedback|undefined} */
  let validationMessage;
  body.addEventListener('invalid',event=>{
    const control=/** @type {Field} */(event.target),groups=[];let parent=control.parentElement;
    while(parent&&parent!==body){if(parent.tagName==='DETAILS'&&!/** @type {HTMLDetailsElement} */(parent).open)groups.push(/** @type {HTMLDetailsElement} */(parent));parent=parent.parentElement;}
    if(!groups.length)return;
    event.preventDefault();for(const group of groups)group.open=true;
    if(!validationMessage){validationMessage=document.createElement('p');validationMessage.role='alert';validationMessage.className='drawer-validation';}
    if(!validationMessage.isConnected)body.prepend(validationMessage);
    const label=control.getAttribute('aria-label')||control.labels?.[0]?.textContent?.trim();
    validationMessage?.dismiss?.();validationMessage=showResultToast(label?'请检查'+label+'。':'请填写必填内容。',{error:true,persistent:true});
    requestAnimationFrame(()=>control.focus({preventScroll:false}));
  },true);
  body.addEventListener('input',()=>validationMessage?.dismiss?.());
  const footer = document.createElement('footer'); footer.className = 'drawer-footer';
  const bottomClose = document.createElement('button'); bottomClose.type = 'button'; bottomClose.className = 'secondary'; bottomClose.textContent = '关闭'; bottomClose.onclick = requestClose; footer.append(bottomClose);
  if(options.centered||options.contextTools||options.footerClose===false){const slot=document.createElement('div');slot.dataset.agentSlot='';if(options.footerClose===false)header.insertBefore(slot,actionsStart);else footer.prepend(slot);}
  dialog.append(header, body); if (options.footerClose !== false) dialog.append(footer); document.body.append(dialog);
  /** @type {Comment|null|undefined} */
  let anchor;
  /** @type {HTMLElement|null|undefined} */
  let panel;
  /** @type {HTMLElement|null|undefined} */
  let opener;
  /** @type {boolean|undefined} */
  let originalHidden;
  /** @type {HTMLDivElement|null|undefined} */
  let feedbackAnchor;
  /** @type {string|undefined} */
  let originalOverflow;
  /** @type {ScrollToOptions|undefined} */
  let originalScroll;
  let userClose=false,opening=0;
  function finishClose() {
    if(!dialog.open)return;
    document.body.style.overflow=originalOverflow??'';
    dialog.close();
  }
  const {changed,reset,markFormSaved,discard}=drawerFields(body);
  const isDirty=()=>options.isDirty?.()??changed().length>0;
  async function requestClose() {
    if(options.canClose?.()===false)return;
    if(options.beforeClose&&!await options.beforeClose())return;
    userClose = true;
    if (!isDirty()) { finishClose(); return; }
    const directSave=[...dialog.querySelectorAll('button')].find(b=>!b.disabled&&b.getClientRects().length&&/^保存/.test(b.textContent.trim())&&!b.closest('#ui-confirm-dialog'));
    const copyId=typeof options.unsavedCopyId==='function'?options.unsavedCopyId(panel):options.unsavedCopyId;
    const canSave=!!directSave||options.saveOnClose!==false,copy=dialogCopy(copyId);
    const noSaveCopy=['P101','P111','P119','P121','P123','P124','P144','P145'].includes(copyId??'');
    const subject=heading.textContent;
    const title=canSave?(!noSaveCopy&&copy?copy.title:'离开前保存「'+subject+'」的修改？'):
      noSaveCopy?/** @type {NonNullable<typeof copy>} */(copy).title:'放弃「'+subject+'」的修改？';
    const message=canSave||noSaveCopy?copy?.message:copyId==='P112'?'这封邮件原有的岗位关联会保留。':copyId==='P125'?'已保存的任务设置会保留。':'';
    const choice=await chooseAction({title,message,actions:[{label:'继续编辑',value:'continue'},...(canSave?[{label:'保存修改',value:'save',primary:true}]:[]),{label:'放弃并关闭',value:'discard',danger:true}]});
    if(choice==='save'){
      if(options.saveOnClose===false&&directSave){
        /** @param {Event} event */
        const finish=event=>{document.removeEventListener('profile-action-finished',finish);if(/** @type {SaveResult} */(event).detail?.success&&dialog.open)finishClose();};
        document.addEventListener('profile-action-finished',finish,{once:true});directSave.click();let tries=0;const check=()=>{if(!dialog.open)return;if(!isDirty()){finishClose();return;}if(++tries<150)setTimeout(check,100);};setTimeout(check,100);setTimeout(()=>document.removeEventListener('profile-action-finished',finish),15000);return;
      }
      const targets = [...new Set(changed().map(control => control.closest('form') ?? control.closest('details') ?? /** @type {HTMLElement} */(control.parentElement)))];
      for (const target of targets) {
        const submit = /** @type {HTMLButtonElement|null} */(target.querySelector('button[type="submit"]')) ?? [...target.querySelectorAll('button')].find(button => /^保存/.test(button.textContent));
        if (!submit || submit.disabled || (target.tagName === 'FORM' && !/** @type {HTMLFormElement} */(target).reportValidity())) return;
        const outcome = new Promise(resolve => document.addEventListener('profile-action-finished', event => resolve(/** @type {SaveResult} */(event).detail.success), { once: true }));
        submit.click();
        if (!await outcome) return;
      }
      userClose = true; finishClose();
    }else if(choice==='discard'){options.onDiscard?.();discard();finishClose();}
    else changed()[0]?.focus({preventScroll:true});
  }
  let allowUnload=false;
  const releaseNavigation=protectNavigation(()=>{
    if(allowUnload){allowUnload=false;return false;}
    return dialog.open&&(options.canClose?.()===false||isDirty());
  });
  dialog.addEventListener('cancel', event => { event.preventDefault(); requestClose(); });
  // A drag from inside to the backdrop can deliver a click to the dialog itself.
  /** @param {MouseEvent} event */
  const onBackdrop=event=>{
    if(event.target!==dialog)return false;
    const r=dialog.getBoundingClientRect();
    return event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom;
  };
  let backdropPress=false;
  dialog.addEventListener('pointercancel',()=>{backdropPress=false;});
  dialog.addEventListener('pointerdown',event=>{backdropPress=onBackdrop(event);},true);
  dialog.addEventListener('click',event=>{
    const close=backdropPress&&onBackdrop(event);
    backdropPress=false;
    if(close)requestClose();
  });
  function restore() { if (panel&&options.restoreVisibility!==false) panel.hidden = /** @type {boolean} */(originalHidden); if (anchor?.isConnected && panel) anchor.replaceWith(panel); if (feedbackAnchor?.isConnected && feedback) feedbackAnchor.replaceWith(feedback); feedbackAnchor = null; anchor = null; panel = null; }
  dialog.addEventListener('close', () => { if (dialog.open) return; document.body.style.overflow = originalOverflow ?? ''; const generation=opening;
    if(originalHidden&&panel)afterSurfaceExit(dialog,()=>{if(generation===opening&&!dialog.open)restore();});else restore();
    if (userClose) onClose(); const target=options.restoreFocus?.();if(target?.isConnected)target.focus({preventScroll:true});else if(opener?.isConnected)opener.focus({preventScroll:true});if(options.preserveScroll&&originalScroll)window.scrollTo(originalScroll); });
  return {
    dialog, body, header, footer,
    dismiss:finishClose,
    release: restore,
    isDirty,
    allowNextUnload(){allowUnload=true;},
    /** @param {HTMLFormElement} form */
    hasChangesOutside:form=>changed().some(control=>control.closest('form')!==form),
    markFormSaved,
    /** @param {HTMLElement} element */
    open(element, label = title, typeLabel = '') {
      dialog.dataset.noteContext='drawer:'+title;
      const objectId=element.dataset.noteObject||/** @type {HTMLElement|null} */(element.closest('[data-experience-id]'))?.dataset.experienceId||element.dataset.requirementId||element.id||title;
      element.dataset.noteObject=objectId;dialog.dataset.noteObject=objectId;
      userClose = false;
      opening++;
      if (panel !== element) { restore(); originalHidden = element.hidden; anchor = document.createComment('drawer origin'); element.before(anchor); panel = element; body.replaceChildren(element); if (feedback) { feedbackAnchor = document.createElement('div'); const style = getComputedStyle(feedback); feedbackAnchor.style.cssText = `height:${feedback.getBoundingClientRect().height}px;margin:${style.display==='none'?'0':style.margin};padding:0;`; feedbackAnchor.setAttribute('aria-hidden', 'true'); feedback.before(feedbackAnchor); body.prepend(feedback); } }
      heading.textContent = label; element.hidden = false;
      badge.textContent = typeLabel;overflowTitle(badge); badge.hidden = !typeLabel;overflowTitle(heading);if(typeLabel)dialog.setAttribute('aria-describedby',badge.id);else dialog.removeAttribute('aria-describedby');
      reset();
      if (!dialog.open) { opener = /** @type {HTMLElement|null} */(document.activeElement);originalScroll={left:scrollX,top:scrollY,behavior:'instant'}; originalOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden'; clearTransientResultFeedback();dialog.showModal();heading.focus({preventScroll:true}); body.scrollTop = 0;dialog.scrollTop=0; }
    },
    close() { userClose=false;if(dialog.open)finishClose();else if(!originalHidden)restore(); },
    destroy(){
      this.close();
      releaseNavigation();
      const removed=removeSurface(dialog);
      removed.then(done=>{if(done)unmount()});
      return removed;
    },
    requestClose
  };
}
import {chooseAction,protectNavigation,clearTransientResultFeedback} from './ui-surfaces.mjs';

/**
 * Keep the actual form nodes as keys. Replaced controls get a baseline only
 * after their owning panel announces readiness, never during an input event.
 * @param {HTMLElement} body
 */
function drawerFields(body){
  /** @type {Map<Field,string|boolean>} */
  let baseline=new Map();

  /** @param {Field} control */
  function valueOf(control){
    if(control.type==='checkbox'||control.type==='radio'){
      return /** @type {HTMLInputElement} */(control).checked;
    }
    if(control.tagName==='SELECT'){
      const list=/** @type {HTMLSelectElement} */(control);
      if(list.multiple)return JSON.stringify([...list.selectedOptions].map(o=>o.value).sort());
    }
    return control.value;
  }
  // Date-picker navigation is provisional until the user chooses a date.
  function controls(){
    const fields=/** @type {NodeListOf<Field>} */(body.querySelectorAll('input, select, textarea'));
    return [...fields].filter(control=>!control.closest('.minute-picker,[data-transient-control]'));
  }
  function changed(){
    return controls().filter(control=>!control.disabled&&baseline.has(control)&&baseline.get(control)!==valueOf(control));
  }
  function reset(){baseline=new Map(controls().map(control=>[control,valueOf(control)]))}
  /** @param {Element|null} form */
  function markFormSaved(form){
    if(form)for(const control of controls())if(form.contains(control))baseline.set(control,valueOf(control));
  }
  function discard(){
    for(const control of changed()){
      if(control.type==='checkbox'||control.type==='radio'){
        const input=/** @type {HTMLInputElement} */(control);
        input.checked=/** @type {boolean} */(baseline.get(input));
      }else{
        const value=/** @type {string} */(baseline.get(control));
        const list=/** @type {HTMLSelectElement} */(control);
        if(list.multiple){
          const selected=JSON.parse(value);
          for(const option of list.options)option.selected=selected.includes(option.value);
        }else control.value=value;
      }
    }
  }
  body.addEventListener('workbench-controls-ready',()=>{
    for(const control of controls())if(!baseline.has(control))baseline.set(control,valueOf(control));
  });
  return {changed,reset,markFormSaved,discard};
}
