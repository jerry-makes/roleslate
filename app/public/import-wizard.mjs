// @ts-check
/** @import {ImportContext, ImportMode} from '../../ui/src/PoolImportSections' */
// A presentation controller over the existing forms and request handlers.
import {dialogTitleHelp} from './ui-surfaces.mjs';
/** @template {keyof HTMLElementTagNameMap} K @param {K} tag @param {string|undefined} text @param {HTMLElement|null} [parent] @param {string} [cls] */
const el=(tag,text,parent,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;parent?.append(n);return n;};
/** @param {HTMLElement} parent @param {string} text @param {()=>void} work */
const button=(parent,text,work,cls='')=>{const n=el('button',text,parent,cls);n.type='button';n.onclick=work;return n;};
/** @param {HTMLFormElement} form */
function validate(form){const invalid=/** @type {Array<Element&{validity?:ValidityState}>} */ ([...form.elements]).find(n=>n.validity&&!n.validity.valid);if(invalid){for(let n=invalid.parentElement;n&&n!==form;n=n.parentElement)if(n.tagName==='DETAILS')/** @type {HTMLDetailsElement} */(n).open=true;}return form.reportValidity();}
/** @param {ImportContext} context */
export function createImportWizard({createSections,task,importPanel,manualPanel,manualForm,sourceEntry,entryTabs,footer,manualSubmit,batchPanel,sourcePreview,sourceSave,sourceExisting,fallback,chooseMode}){
 const dialog=task.dialog;dialog.classList.add('import-a');let step=1;
 /** @type {ImportMode} */ let mode='link';
 /** @type {'batch'|'single'|null} */ let kind='batch';
 const help=dialogTitleHelp(/** @type {HTMLElement} */(dialog.querySelector('header h2')),'支持单个岗位链接，也可读取公开招聘页面中的多个岗位。',{id:'source-link-help'});
 const steps=el('nav',undefined,undefined,'import-a-steps');steps.setAttribute('aria-label','新增岗位步骤');/** @type {HTMLElement} */(dialog.querySelector('header')).after(steps);entryTabs.hidden=true;
 const choices=el('div',undefined,undefined,'import-a-choices');task.body.prepend(choices);
 const review=el('section',undefined,task.body,'import-a-review');review.setAttribute('aria-label','待保存岗位');const local=el('p','',task.body,'import-a-local-status');local.setAttribute('role','alert');
 const sections=createSections(steps,choices,review,value=>{mode=value;paint();});
 const sourceRead=el('div',undefined,undefined,'import-a-reading');for(const n of [...sourceEntry.children])if(n!==sourcePreview&&n!==batchPanel)sourceRead.append(n);sourceEntry.prepend(sourceRead);sourceRead.querySelector(':scope>h2')?.setAttribute('hidden','');
 const cancel=footer.querySelector(':scope>button:not([form])'),left=el('div',undefined,undefined,'import-a-footer-info'),caption=el('p','',left),right=el('div',undefined,undefined,'import-a-footer-actions');if(fallback)left.append(fallback);const back=button(right,'上一步',()=>{if(step===3){step=2;paint();focusContent();}else{step=1;paint();sections.focus(mode);}});if(cancel)right.append(cancel);const next=button(right,'继续',advance,'primary');footer.append(left,right);footer.classList.add('import-a-footer');manualSubmit.hidden=true;
 next.classList.add('import-a-next');
 const returnBatch=button(sourcePreview,'返回候选列表',()=>{sourcePreview.hidden=true;kind='batch';paint();batchPanel.scrollIntoView({block:'nearest'});},'import-a-return');
 function resultKind(){return !sourcePreview.hidden?'single':!batchPanel.hidden&&!batchPanel.hasAttribute('data-no-read')?'batch':null;}
 function isBusy(){return dialog.getAttribute('aria-busy')==='true';}
 function target(){return kind==='batch'?/** @type {HTMLButtonElement|null} */(batchPanel.querySelector('.source-batch-save')):sourceExisting.hidden?sourceSave.querySelector('button'):sourceExisting;}
 function focusContent(){const n=step===3?(mode==='manual'?review:kind==='batch'?batchPanel:sourcePreview):mode==='manual'?manualForm:sourceRead;/** @type {HTMLElement|null} */(n.querySelector('input:not([disabled]),textarea,button:not([disabled])'))?.focus({preventScroll:true});task.body.scrollTop=0;}
 function paint(){help.setVisible(step===2&&mode==='link');dialog.dataset.importStep=String(step);dialog.dataset.importMode=mode;dialog.dataset.importResult=String(kind);choices.hidden=step!==1;review.hidden=step!==3||mode!=='manual';local.textContent='';manualSubmit.hidden=true;sections.paint(step,mode);const hideReturn=kind!=='single'||batchPanel.hidden;if(returnBatch.hidden!==hideReturn)returnBatch.hidden=hideReturn;back.hidden=step===1;if(sourceRead.hidden!==(step!==2))sourceRead.hidden=step!==2;fallback.hidden=mode!=='link'||step!==2;
  const busy=isBusy(),has=resultKind();if(step===1){caption.textContent='';next.textContent='继续';next.disabled=busy;}
  else if(step===2){caption.textContent='';next.textContent=mode==='manual'?'核对岗位信息':'核对读取结果';next.disabled=busy||mode==='link'&&!has;}
  else if(mode==='manual'){caption.textContent='待保存 1 个岗位';next.textContent='保存岗位';next.disabled=busy;}
  else{const control=target(),checks=[...batchPanel.querySelectorAll('input[type=checkbox]:checked:not(:disabled)')];caption.textContent=kind==='batch'?'已选择 '+checks.length+' 个岗位':sourceExisting.hidden?'待保存 1 个岗位':'岗位已在岗位池';next.textContent=kind==='batch'?'保存所选':sourceExisting.hidden?'保存岗位':'查看已有岗位';next.disabled=busy||!control||control.disabled;}
  caption.hidden=!caption.textContent;back.disabled=busy;
  const selectedBatch=step===3&&mode==='link'&&kind==='batch';
  footer.toggleAttribute('data-batch-selection',selectedBatch);
  if(selectedBatch)caption.setAttribute('role','status');else caption.removeAttribute('role');
 }
 const name=/** @type {HTMLInputElement} */(manualForm.querySelector('#opportunity-title'));
 const hint=el('span','请填写岗位名称',name.parentElement);
 hint.id='manual-name-error';hint.className='form-error';hint.hidden=true;hint.role='alert';
 const described=name.getAttribute('aria-describedby');
 function clearNameError(){
  if(hint.hidden)return;
  hint.hidden=true;name.removeAttribute('aria-invalid');
  if(described)name.setAttribute('aria-describedby',described);else name.removeAttribute('aria-describedby');
 }
 name.addEventListener('input',clearNameError);
 manualForm.addEventListener('reset',clearNameError);
 task.dialog.addEventListener('close',clearNameError);
 function advance(){if(isBusy())return;
  if(step===2&&mode==='manual'&&!name.value.trim()){
    name.setAttribute('aria-invalid','true');
    name.setAttribute('aria-describedby',[described,hint.id].filter(Boolean).join(' '));
    hint.hidden=false;name.focus();return;
  }
  clearNameError();
  if(step===1){chooseMode(mode);return;}if(step===2){if(mode==='manual'){if(!validate(manualForm))return;sections.review(manualForm);}else{kind=resultKind();if(!kind)return;}step=3;paint();focusContent();return;}if(mode==='manual'){if(validate(manualForm))manualForm.requestSubmit(manualSubmit);return;}const control=target();if(!control||control.disabled)return;if(kind==='single'&&sourceExisting.hidden){const form=sourceSave;if(!validate(form))return;form.requestSubmit(control);}else control.click();}
 manualForm.addEventListener('submit',event=>{
  if(step===2){event.preventDefault();event.stopImmediatePropagation();advance();}
 },true);
 sourceEntry.addEventListener('change',paint);new MutationObserver(()=>{if(dialog.open)paint();}).observe(sourceEntry,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['hidden','disabled']});new MutationObserver(()=>{if(dialog.open)paint();}).observe(dialog,{attributes:true,attributeFilter:['aria-busy']});
 return{start(){step=1;task.show();paint();sections.focus(mode,{preventScroll:true});},
 /** @param {ImportMode} value */
 enter(value){mode=value;step=2;task.show();paint();focusContent();},resultsReady(){if(!dialog.open)return;mode='link';kind=resultKind()??'batch';step=3;paint();focusContent();},paint,get step(){return step;}};
}
