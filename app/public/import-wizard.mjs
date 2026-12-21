// A presentation controller over the existing forms and request handlers.
import {dialogTitleHelp} from './ui-surfaces.mjs';
const el=(tag,text,parent,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;parent?.append(n);return n;};
const glyph=(kind)=>{const n=document.createElementNS('http://www.w3.org/2000/svg','svg');n.setAttribute('viewBox','0 0 24 24');n.setAttribute('aria-hidden','true');n.innerHTML='<path d="'+(kind==='link'?'M10 13a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.7-5.7l-1.8 1.8M14 11a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 5.7 5.7l1.8-1.8':'M5 3h10l4 4v14H5zM14 3v5h5M8 12h8M8 16h6')+'"/>';return n;};
const button=(parent,text,work,cls='')=>{const n=el('button',text,parent,cls);n.type='button';n.onclick=work;return n;};
function validate(form){const invalid=[...form.elements].find(n=>n.validity&&!n.validity.valid);if(invalid){for(let n=invalid.parentElement;n&&n!==form;n=n.parentElement)if(n.tagName==='DETAILS')n.open=true;}return form.reportValidity();}
export function createImportWizard({task,importPanel,manualPanel,manualForm,sourceEntry,entryTabs,footer,manualSubmit,batchPanel,sourcePreview,sourceSave,sourceExisting,fallback,chooseMode}){
 const dialog=task.dialog;dialog.classList.add('import-a');let step=1,mode='link',kind='batch';
 const help=dialogTitleHelp(dialog.querySelector('header h2'),'支持单个岗位链接，也可读取公开招聘页面中的多个岗位。',{id:'source-link-help'});
 const steps=el('nav',undefined,undefined,'import-a-steps');steps.setAttribute('aria-label','新增岗位步骤');const markers=['选择方式','读取与填写','确认保存'].map((text,i)=>{const item=el('span',undefined,steps);el('b',String(i+1),item);el('span',text,item);return item;});dialog.querySelector('header').after(steps);entryTabs.hidden=true;
 const choices=el('div',undefined,undefined,'import-a-choices');task.body.prepend(choices);const choicesButtons=[];
 for(const [value,title,copy]of [['link','读取公开链接','单个岗位或包含多岗位的招聘页面'],['manual','手动填写岗位']]){const b=button(choices,'',()=>{mode=value;paint();},'import-a-choice');b.append(glyph(value));el('strong',title,b);if(copy)el('small',copy,b);choicesButtons.push([b,value]);}
 const review=el('section',undefined,task.body,'import-a-review');review.setAttribute('aria-label','待保存岗位');const local=el('p','',task.body,'import-a-local-status');local.setAttribute('role','alert');
 const sourceRead=el('div',undefined,undefined,'import-a-reading');for(const n of [...sourceEntry.children])if(n!==sourcePreview&&n!==batchPanel)sourceRead.append(n);sourceEntry.prepend(sourceRead);sourceRead.querySelector(':scope>h2')?.setAttribute('hidden','');
 const cancel=footer.querySelector(':scope>button:not([form])'),left=el('div',undefined,undefined,'import-a-footer-info'),caption=el('p','',left),right=el('div',undefined,undefined,'import-a-footer-actions');if(fallback)left.append(fallback);const back=button(right,'上一步',()=>{if(step===3){step=2;paint();focusContent();}else{step=1;paint();choicesButtons.find(([,m])=>m===mode)[0].focus();}});if(cancel)right.append(cancel);const next=button(right,'继续',advance,'primary');footer.append(left,right);footer.classList.add('import-a-footer');manualSubmit.hidden=true;
 next.classList.add('import-a-next');
 const returnBatch=button(sourcePreview,'返回候选列表',()=>{sourcePreview.hidden=true;kind='batch';paint();batchPanel.scrollIntoView({block:'nearest'});},'import-a-return');
 function resultKind(){return !sourcePreview.hidden?'single':!batchPanel.hidden&&!batchPanel.hasAttribute('data-no-read')?'batch':null;}
 function isBusy(){return dialog.getAttribute('aria-busy')==='true';}
 function target(){return kind==='batch'?batchPanel.querySelector('.source-batch-save'):sourceExisting.hidden?sourceSave.querySelector('button'):sourceExisting;}
 function fillReview(){review.replaceChildren();const title=manualForm.querySelector('#opportunity-title').value,company=manualForm.querySelector('#opportunity-company').value;el('h2',title,review);el('p',company,review,'import-a-review-company');const facts=el('dl',undefined,review,'import-a-review-facts');for(const [id,label]of [['location','地点'],['salary','薪资'],['education','学历'],['experience','经验'],['type','招聘类型'],['source-name','来源'],['url','招聘链接'],['published','发布时间']]){const value=manualForm.querySelector('#opportunity-'+id)?.value;if(value){const cell=el('div',undefined,facts);el('dt',label,cell);el('dd',value,cell);}}facts.hidden=!facts.children.length;for(const [id,label]of [['description','岗位原文'],['requirements','任职要求']]){const value=manualForm.querySelector('#opportunity-'+id)?.value;if(value){const section=el('section',undefined,review);el('h3',label,section);el('p',value,section,'import-a-original');}}}
 function focusContent(){const n=step===3?(mode==='manual'?review:kind==='batch'?batchPanel:sourcePreview):mode==='manual'?manualForm:sourceRead;n.querySelector('input:not([disabled]),textarea,button:not([disabled])')?.focus({preventScroll:true});task.body.scrollTop=0;}
 function paint(){help.setVisible(step===2&&mode==='link');dialog.dataset.importStep=String(step);dialog.dataset.importMode=mode;dialog.dataset.importResult=kind;choices.hidden=step!==1;review.hidden=step!==3||mode!=='manual';local.textContent='';manualSubmit.hidden=true;for(const [b,value]of choicesButtons)b.setAttribute('aria-pressed',String(value===mode));markers.forEach((n,i)=>{n.classList.toggle('current',step===i+1);if(step===i+1)n.setAttribute('aria-current','step');else n.removeAttribute('aria-current');});const hideReturn=kind!=='single'||batchPanel.hidden;if(returnBatch.hidden!==hideReturn)returnBatch.hidden=hideReturn;back.hidden=step===1;if(sourceRead.hidden!==(step!==2))sourceRead.hidden=step!==2;fallback.hidden=mode!=='link'||step!==2;
  const busy=isBusy(),has=resultKind();if(step===1){caption.textContent='';next.textContent='继续';next.disabled=busy;}
  else if(step===2){caption.textContent='';next.textContent=mode==='manual'?'核对岗位信息':'核对读取结果';next.disabled=busy||mode==='link'&&!has;}
  else if(mode==='manual'){caption.textContent='待保存 1 个岗位';next.textContent='保存岗位';next.disabled=busy;}
  else{const control=target(),checks=[...batchPanel.querySelectorAll('input[type=checkbox]:checked:not(:disabled)')];caption.textContent=kind==='batch'?'已选择 '+checks.length+' 个岗位':sourceExisting.hidden?'待保存 1 个岗位':'岗位已在岗位池';next.textContent=kind==='batch'?'保存所选':sourceExisting.hidden?'保存岗位':'查看已有岗位';next.disabled=busy||!control||control.disabled;}
  caption.hidden=!caption.textContent;back.disabled=busy;
  const selectedBatch=step===3&&mode==='link'&&kind==='batch';
  footer.toggleAttribute('data-batch-selection',selectedBatch);
  if(selectedBatch)caption.setAttribute('role','status');else caption.removeAttribute('role');
 }
 const name=manualForm.querySelector('#opportunity-title');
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
  if(step===1){chooseMode(mode);return;}if(step===2){if(mode==='manual'){if(!validate(manualForm))return;fillReview();}else{kind=resultKind();if(!kind)return;}step=3;paint();focusContent();return;}if(mode==='manual'){if(validate(manualForm))manualForm.requestSubmit(manualSubmit);return;}const control=target();if(!control||control.disabled)return;if(kind==='single'&&sourceExisting.hidden){const form=sourceSave;if(!validate(form))return;form.requestSubmit(control);}else control.click();}
 manualForm.addEventListener('submit',event=>{
  if(step===2){event.preventDefault();event.stopImmediatePropagation();advance();}
 },true);
 sourceEntry.addEventListener('change',paint);new MutationObserver(()=>{if(dialog.open)paint();}).observe(sourceEntry,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['hidden','disabled']});new MutationObserver(()=>{if(dialog.open)paint();}).observe(dialog,{attributes:true,attributeFilter:['aria-busy']});
 return{start(){step=1;task.show();paint();choicesButtons.find(([,m])=>m===mode)?.[0].focus({preventScroll:true});},enter(value){mode=value;step=2;task.show();paint();focusContent();},resultsReady(){if(!dialog.open)return;mode='link';kind=resultKind()??'batch';step=3;paint();focusContent();},paint,get step(){return step;}};
}
