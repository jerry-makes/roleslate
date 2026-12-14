import {overflowTitle} from './text-overflow-title.mjs';
import {afterSurfaceExit,removeSurface} from './surface-motion.mjs';
import {showResultToast} from './ui-surfaces.mjs';
import {dialogCopy} from './dialog-copy.mjs';
import {watchActionFeedback} from './action-feedback.mjs';
// Presentation only: move existing controls without copying state or submissions.
export function drawerFormAction(drawer,form,submit){
  if(!form||!submit)return;
  drawer.primaryObserver?.disconnect();
  let primary=drawer.footer.querySelector('[data-form-primary]');
  if(!primary){primary=document.createElement('button');primary.type='button';primary.dataset.formPrimary='';drawer.footer.append(primary);drawer.dialog.addEventListener('close',()=>drawer.primaryObserver?.disconnect());}
  submit.hidden=true;
  const paint=()=>{primary.textContent=submit.textContent;primary.disabled=submit.disabled;};paint();
  primary.onclick=()=>{if(!submit.disabled)form.requestSubmit(submit);};
  drawer.primaryObserver=new MutationObserver(paint);drawer.primaryObserver.observe(submit,{attributes:true,attributeFilter:['disabled'],childList:true,subtree:true,characterData:true});
  const cancel=drawer.footer.querySelector('button:not([data-form-primary])');if(cancel)cancel.textContent='取消';
}
export function createDrawer(title, onClose = () => {}, feedback = null, options = {}) {
  // This argument is an operation channel; form guidance and data remain in the body.
  if(feedback)watchActionFeedback(feedback);
  const dialog = document.createElement('dialog');
  dialog.className = 'workbench-drawer'+(options.centered?' edit-modal':'');
  const heading = document.createElement('h2'); heading.textContent = title;
  heading.tabIndex=-1;heading.id = `drawer-${crypto.randomUUID()}`; dialog.setAttribute('aria-labelledby', heading.id);
  const close = document.createElement('button'); close.type = 'button';
  close.className = 'secondary drawer-close'; close.setAttribute('aria-label','关闭');close.title='关闭';close.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>';close.onclick = requestClose;
  const badge = document.createElement('p'); badge.className = 'drawer-object-context'; badge.id='drawer-context-'+crypto.randomUUID();badge.hidden = true;
  const header = document.createElement('div'); header.className = 'drawer-heading';const titleCopy=document.createElement('div');titleCopy.className='drawer-title-copy';titleCopy.append(heading,badge);header.append(titleCopy,close);
  const body = document.createElement('div'); body.className = 'drawer-body';
  // Native validation cannot focus a field inside a closed details group.
  // Reveal only the invalid field's ancestors; leave visible fields to the browser.
  let validationMessage;
  body.addEventListener('invalid',event=>{
    const control=event.target,groups=[];let parent=control.parentElement;
    while(parent&&parent!==body){if(parent.tagName==='DETAILS'&&!parent.open)groups.push(parent);parent=parent.parentElement;}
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
  if(options.centered||options.contextTools||options.footerClose===false){const slot=document.createElement('div');slot.dataset.agentSlot='';if(options.footerClose===false)header.insertBefore(slot,close);else footer.prepend(slot);}
  if (options.headerAction) { const action = document.createElement('button'); action.type = 'button'; action.className = 'secondary'; action.textContent = options.headerAction.label; action.onclick = options.headerAction.run; header.insertBefore(action, close); }
  dialog.append(header, body); if (options.footerClose !== false) dialog.append(footer); document.body.append(dialog);
  let anchor, panel, opener, originalHidden, feedbackAnchor, originalOverflow,originalScroll;
  let baseline = new Map();
  let userClose=false,opening=0;
  function finishClose() {
    if(!dialog.open)return;
    document.body.style.overflow=originalOverflow??'';
    dialog.close();
  }
  const valueOf = control => ['checkbox','radio'].includes(control.type) ? control.checked : control.tagName==='SELECT'&&control.multiple ? JSON.stringify([...control.selectedOptions].map(o=>o.value).sort()) : control.value;
  // Date-picker navigation is provisional until the user chooses a date.
  const controls = () => [...body.querySelectorAll('input, select, textarea')].filter(control=>!control.closest('.minute-picker,[data-transient-control]'));
  function changed() { return controls().filter(control => !control.disabled && baseline.has(control) && baseline.get(control) !== valueOf(control)); }
  const isDirty=()=>options.isDirty?.()??changed().length>0;
  body.addEventListener('workbench-controls-ready',()=>{for(const control of controls())if(!baseline.has(control))baseline.set(control,valueOf(control));});
  async function requestClose() {
    if(options.canClose?.()===false)return;
    if(options.beforeClose&&!await options.beforeClose())return;
    userClose = true;
    if (!isDirty()) { finishClose(); return; }
    const directSave=[...dialog.querySelectorAll('button')].find(b=>!b.disabled&&b.getClientRects().length&&/^保存/.test(b.textContent.trim())&&!b.closest('#ui-confirm-dialog'));
    const copyId=typeof options.unsavedCopyId==='function'?options.unsavedCopyId(panel):options.unsavedCopyId;
    const canSave=!!directSave||options.saveOnClose!==false,copy=dialogCopy(copyId);
    const noSaveCopy=['P101','P111','P119','P121','P123','P124','P144','P145'].includes(copyId);
    const subject=heading.textContent;
    const title=canSave?(!noSaveCopy&&copy?copy.title:'离开前保存「'+subject+'」的修改？'):
      noSaveCopy?copy.title:'放弃「'+subject+'」的修改？';
    const message=canSave||noSaveCopy?copy?.message:copyId==='P112'?'这封邮件原有的岗位关联会保留。':copyId==='P125'?'已保存的任务设置会保留。':'';
    const choice=await chooseAction({title,message,actions:[{label:'继续编辑',value:'continue'},...(canSave?[{label:'保存修改',value:'save',primary:true}]:[]),{label:'放弃并关闭',value:'discard',danger:true}]});
    if(choice==='save'){
      if(options.saveOnClose===false&&directSave){
        const finish=event=>{document.removeEventListener('profile-action-finished',finish);if(event.detail?.success&&dialog.open)finishClose();};
        document.addEventListener('profile-action-finished',finish,{once:true});directSave.click();let tries=0;const check=()=>{if(!dialog.open)return;if(!isDirty()){finishClose();return;}if(++tries<150)setTimeout(check,100);};setTimeout(check,100);setTimeout(()=>document.removeEventListener('profile-action-finished',finish),15000);return;
      }
      const targets = [...new Set(changed().map(control => control.closest('form') ?? control.closest('details') ?? control.parentElement))];
      for (const target of targets) {
        const submit = target.querySelector('button[type="submit"]') ?? [...target.querySelectorAll('button')].find(button => /^保存/.test(button.textContent));
        if (!submit || submit.disabled || (target.tagName === 'FORM' && !target.reportValidity())) return;
        const outcome = new Promise(resolve => document.addEventListener('profile-action-finished', event => resolve(event.detail.success), { once: true }));
        submit.click();
        if (!await outcome) return;
      }
      userClose = true; finishClose();
    }else if(choice==='discard'){options.onDiscard?.();for(const control of changed()){if(['checkbox','radio'].includes(control.type))control.checked=baseline.get(control);else if(control.multiple){const selected=JSON.parse(baseline.get(control));for(const option of control.options)option.selected=selected.includes(option.value);}else control.value=baseline.get(control);}finishClose();}
    else changed()[0]?.focus({preventScroll:true});
  }
  let allowUnload=false;
  const releaseNavigation=protectNavigation(()=>{
    if(allowUnload){allowUnload=false;return false;}
    return dialog.open&&(options.canClose?.()===false||isDirty());
  });
  dialog.addEventListener('cancel', event => { event.preventDefault(); requestClose(); });
  let backdropPress=false;
  if(options.settingsFeedback)dialog.addEventListener('pointercancel',()=>{backdropPress=false;});
  if(options.settingsFeedback)dialog.addEventListener('pointerdown',event=>{const r=dialog.getBoundingClientRect();backdropPress=event.target===dialog&&(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom);});
  dialog.addEventListener('click', event => { if (event.target !== dialog || (options.settingsFeedback&&!backdropPress)) return; const rect = dialog.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) requestClose(); });
  function restore() { if (panel&&options.restoreVisibility!==false) panel.hidden = originalHidden; if (anchor?.isConnected && panel) anchor.replaceWith(panel); if (feedbackAnchor?.isConnected) feedbackAnchor.replaceWith(feedback); feedbackAnchor = null; anchor = null; panel = null; }
  dialog.addEventListener('close', () => { if (dialog.open) return; document.body.style.overflow = originalOverflow ?? ''; const generation=opening;
    if(originalHidden&&panel)afterSurfaceExit(dialog,()=>{if(generation===opening&&!dialog.open)restore();});else restore();
    if (userClose) onClose(); const target=options.restoreFocus?.();if(target?.isConnected)target.focus({preventScroll:true});else if(opener?.isConnected)opener.focus({preventScroll:true});if(options.preserveScroll&&originalScroll)window.scrollTo(originalScroll); });
  return {
    dialog, body, header, footer,
    dismiss:finishClose,
    release: restore,
    isDirty,
    allowNextUnload(){allowUnload=true;},
    hasChangesOutside:form=>changed().some(control=>control.closest('form')!==form),
    markFormSaved(form){if(form)for(const control of controls())if(form.contains(control))baseline.set(control,valueOf(control));},
    open(element, label = title, typeLabel = '') {
      dialog.dataset.noteContext='drawer:'+title;
      const objectId=element.dataset.noteObject||element.closest('[data-experience-id]')?.dataset.experienceId||element.dataset.requirementId||element.id||title;
      element.dataset.noteObject=objectId;dialog.dataset.noteObject=objectId;
      userClose = false;
      opening++;
      if (panel !== element) { restore(); originalHidden = element.hidden; anchor = document.createComment('drawer origin'); element.before(anchor); panel = element; body.replaceChildren(element); if (feedback) { feedbackAnchor = document.createElement('div'); const style = getComputedStyle(feedback); feedbackAnchor.style.cssText = `height:${feedback.getBoundingClientRect().height}px;margin:${style.display==='none'?'0':style.margin};padding:0;`; feedbackAnchor.setAttribute('aria-hidden', 'true'); feedback.before(feedbackAnchor); body.prepend(feedback); } }
      heading.textContent = label; element.hidden = false;
      badge.textContent = typeLabel;overflowTitle(badge); badge.hidden = !typeLabel;overflowTitle(heading);if(typeLabel)dialog.setAttribute('aria-describedby',badge.id);else dialog.removeAttribute('aria-describedby');
      baseline = new Map(controls().map(control => [control, valueOf(control)]));
      if (!dialog.open) { opener = document.activeElement;originalScroll={left:scrollX,top:scrollY,behavior:'instant'}; originalOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden'; clearTransientResultFeedback();dialog.showModal();heading.focus({preventScroll:true}); body.scrollTop = 0;dialog.scrollTop=0; }
    },
    close() { userClose=false;if(dialog.open)finishClose();else if(!originalHidden)restore(); },
    destroy(){this.close();releaseNavigation();return removeSurface(dialog);},
    requestClose
  };
}
import {chooseAction,protectNavigation,clearTransientResultFeedback} from './ui-surfaces.mjs';
