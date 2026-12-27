// @ts-check
import {mountSelectOptions,mountProviderChoices} from './appearance-page.mjs';
import {installDateInputs} from './date-calendar.mjs';
import {dropdownChevron} from './ui-surfaces.mjs';
import {removeSurface,prepareSurfaceOpen} from './surface-motion.mjs';
// A select remains authoritative. Its popover never participates in page layout.
/**
 * @typedef {{panel:HTMLDivElement,trigger:HTMLButtonElement}} OpenControl
 * @typedef {OpenControl & {sync:()=>void,open:()=>boolean,observer:MutationObserver,originalTab:string|null,dispose:()=>void}} Control
 */
/** @type {WeakMap<HTMLSelectElement,Control>} */
const controls=new WeakMap();
/** @type {Set<HTMLSelectElement>} */
const known=new Set();
/** @type {OpenControl | null | undefined} */
let active;
let serial=0;

/** @param {HTMLElement} panel @param {string} [selector] */
function enabledRows(panel,selector='button:not(:disabled)'){
 return Array.from(/** @type {NodeListOf<HTMLButtonElement>} */(panel.querySelectorAll(selector)));
}

/** @param {HTMLButtonElement[]} rows @param {string} key */
function openingChoice(rows,key){
 if(key==='Home')return rows[0];
 if(key==='End'||key==='ArrowUp')return rows.at(-1);
 return rows.find(row=>row.getAttribute('aria-selected')==='true')??rows[0];
}

function close(focus=false){if(!active)return;const {panel,trigger}=active;active=null;if(panel.matches(':popover-open'))panel.hidePopover();panel.inert=true;panel.setAttribute('aria-hidden','true');trigger.setAttribute('aria-expanded','false');if(focus&&trigger.isConnected)trigger.focus({preventScroll:true});}
function position(){if(!active)return;const {panel,trigger}=active;if(!trigger.isConnected||!trigger.getClientRects().length){close();return;}const r=trigger.getBoundingClientRect(),bounds=panel.classList.contains('resume-target-options')&&matchMedia('(max-width:760px)').matches?trigger.closest('.ro-picker')?.getBoundingClientRect()??r:r,w=Math.min(Math.max(bounds.width,Number(trigger.dataset.menuMinWidth)||160),innerWidth-16),below=innerHeight-r.bottom-12,above=r.top-12,up=below<Math.min(240,panel.scrollHeight)&&above>below;panel.dataset.placement=up?'above':'below';panel.style.width=w+'px';panel.style.maxHeight=Math.max(40,Math.min(280,up?above:below))+'px';panel.style.left=Math.max(8,Math.min(bounds.left,innerWidth-w-8))+'px';panel.style.top=(up?Math.max(8,r.top-panel.offsetHeight-5):r.bottom+5)+'px';}
/** @param {HTMLSelectElement} select */
function enhance(select){
 if(controls.has(select)||select.multiple||select.size>1||select.hidden||select.dataset.native==='true'||!HTMLElement.prototype.showPopover)return;
 const hadFocus=document.activeElement===select;
 const originalLabel=select.getAttribute('aria-label')||[...select.labels??[]].map(l=>{const copy=/** @type {HTMLLabelElement} */(l.cloneNode(true));copy.querySelectorAll('select,button,input,textarea').forEach(n=>n.remove());return copy.textContent.trim();}).join(' ')||select.title||'选择';select.setAttribute('aria-label',originalLabel);
 const wrapper=document.createElement('span');wrapper.className='v3-select';select.before(wrapper);wrapper.append(select);
 const trigger=document.createElement('button');trigger.type='button';trigger.className='v3-select-trigger';trigger.role='combobox';if(select.dataset.menuMinWidth)trigger.dataset.menuMinWidth=select.dataset.menuMinWidth;trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-expanded','false');const value=document.createElement('span');trigger.append(value,dropdownChevron());wrapper.append(trigger);
 const cascade=select.dataset.cascade==='true';
 const searchable=select.dataset.searchable==='true',panel=document.createElement('div');panel.className='v3-select-panel'+(searchable?' v3-select-searchable':'');if(select.dataset.wideOptions==='true')panel.classList.add('resume-target-options');// A native scrollbar press focuses the nearest focusable owner. Keep it
 // inside the popover rather than moving focus out to the parent dialog.
 panel.tabIndex=-1;panel.popover='manual';panel.role=searchable?'dialog':'listbox';panel.id='v3-select-'+(++serial);trigger.setAttribute('aria-controls',panel.id);if(searchable)trigger.setAttribute('aria-haspopup','dialog');(select.closest('dialog,[role=dialog]')??document.body).append(panel);
 /** @type {HTMLInputElement|undefined} */ let queryInput;
 /** @type {HTMLParagraphElement|undefined} */ let empty;
 let optionRoot=panel;
 if(cascade){
  panel.classList.add('ai-provider-pool');panel.role='dialog';trigger.setAttribute('aria-haspopup','dialog');
 }
 function renderCascade(){
  providers??=mountProviderChoices(panel,select,choose,()=>{
   if(active?.trigger===trigger)position();
  },dropdownChevron);
  providers.render();
 }
 /** @param {KeyboardEvent} e */
 function cascadeKeys(e){
  const left=/** @type {HTMLElement} */(panel.firstElementChild),right=/** @type {HTMLElement} */(panel.lastElementChild);
  const inModels=right.contains(/** @type {Node} */(e.target));
  const rows=enabledRows(inModels?right:left,'button:enabled');
  const i=rows.indexOf(/** @type {HTMLButtonElement} */(document.activeElement));
  if(e.key==='Tab'){close(true);return;}
  if(!['ArrowDown','ArrowUp','ArrowRight','ArrowLeft','Home','End'].includes(e.key))return;
  e.preventDefault();e.stopPropagation();
  if(e.key==='ArrowRight'){if(!inModels)rows[i]?.click();return;}
  if(e.key==='ArrowLeft'){/** @type {HTMLElement|null} */(left.querySelector('[aria-selected=true]'))?.focus();return;}
  const idx=e.key==='Home'?0:e.key==='End'?rows.length-1:e.key==='ArrowDown'?i+1:i-1;
  rows[(idx+rows.length)%rows.length]?.focus();
 }
 if(searchable){const header=document.createElement('div');header.className='v3-select-search';header.dataset.transientControl='';queryInput=document.createElement('input');queryInput.type='search';queryInput.placeholder=select.dataset.searchPlaceholder||'搜索选项';queryInput.setAttribute('aria-label',select.dataset.searchLabel||'搜索'+originalLabel);header.append(queryInput);optionRoot=document.createElement('div');optionRoot.className='v3-select-options';optionRoot.role='listbox';optionRoot.id=panel.id+'-options';queryInput.setAttribute('aria-controls',optionRoot.id);empty=document.createElement('p');empty.className='v3-select-empty';empty.role='status';empty.hidden=true;panel.append(header,optionRoot,empty);queryInput.oninput=()=>{render();position();};}
 known.add(select);
 const originalTab=select.getAttribute('tabindex');select.tabIndex=-1;let invalidShown=false;
 const label=()=>select.getAttribute('aria-label')||[...select.labels??[]].map(l=>l.textContent.trim()).join(' ')||select.title||'选择';
 function sync(){const text=select.selectedOptions[0]?.dataset.triggerLabel||select.selectedOptions[0]?.textContent||'请选择';if(value.textContent!==text)value.textContent=text;trigger.disabled=select.disabled;trigger.setAttribute('aria-label',label()+'：'+value.textContent);if(cascade)trigger.title=select.closest('label')?.title||value.textContent;panel.setAttribute('aria-label',label()+'选项');if(select.required)trigger.setAttribute('aria-required','true');else trigger.removeAttribute('aria-required');const invalid=select.getAttribute('aria-invalid')||(invalidShown&&!select.validity.valid?'true':'');if(invalid)trigger.setAttribute('aria-invalid',invalid);else trigger.removeAttribute('aria-invalid');for(const attr of ['aria-describedby','aria-errormessage','aria-description']){const text=select.getAttribute(attr);if(text)trigger.setAttribute(attr,text);else trigger.removeAttribute(attr);}}
 /** @type {ReturnType<typeof mountSelectOptions>|undefined} */ let options;
 /** @type {ReturnType<typeof mountProviderChoices>|undefined} */ let providers;
 /** @param {HTMLOptionElement} option */
 function choose(option){
  if(select.disabled)return;
  if(cascade)select.selectedIndex=option.index;
  else select.value=option.value;
  select.dispatchEvent(new Event('input',{bubbles:true}));
  select.dispatchEvent(new Event('change',{bubbles:true}));
  sync();
  close(true);
 }
 function render(){
  if(cascade)return renderCascade();
  options??=mountSelectOptions(optionRoot,select,choose);
  const visible=options.render(queryInput?.value);
  if(empty){empty.hidden=visible;empty.textContent=visible?'':'没有匹配选项';}
  if(searchable)optionRoot.setAttribute('aria-label',label()+'选项');
 }
 function open(){if(trigger.disabled)return false;
  const prerequisite=select.dataset.requiresSelection&&/** @type {HTMLSelectElement|null} */(document.getElementById(select.dataset.requiresSelection));
  if(prerequisite&&!prerequisite.value){const parent=controls.get(prerequisite);if(parent){parent.trigger.focus({preventScroll:true});parent.open();}return false;}
  close();search='';if(queryInput)queryInput.value='';clearTimeout(searchTimer);sync();render();const owner=select.closest('dialog,[role=dialog]')??document.body;if(panel.parentElement!==owner)owner.append(panel);prepareSurfaceOpen(panel);active={panel,trigger};trigger.setAttribute('aria-expanded','true');panel.showPopover();position();queryInput?.focus({preventScroll:true});return true;}
 trigger.onclick=()=>active?.trigger===trigger?close():open();
 let search='';
 /** @type {ReturnType<typeof setTimeout>|undefined} */ let searchTimer;
 /** @param {KeyboardEvent} e */
 const typeAhead=e=>{if(e.isComposing||e.ctrlKey||e.metaKey||e.altKey||e.key.length!==1||e.key===' ')return false;clearTimeout(searchTimer);search+=e.key.toLocaleLowerCase();searchTimer=setTimeout(()=>search='',650);const rows=enabledRows(panel),match=rows.find(b=>b.textContent.trim().toLocaleLowerCase().startsWith(search));match?.focus();e.preventDefault();return true;};
 trigger.onkeydown=e=>{
  if(e.key==='Tab'&&active?.trigger===trigger){close();return;}
  if(['ArrowDown','ArrowUp','Home','End','Enter',' '].includes(e.key)||cascade&&e.key==='ArrowRight'){
   e.preventDefault();
   if(['Enter',' '].includes(e.key)&&active?.trigger===trigger){close(true);return;}
   if(!open()||(queryInput&&!['Home','End'].includes(e.key)))return;
   const rows=cascade
    ? Array.from(/** @type {HTMLCollectionOf<HTMLButtonElement>} */(/** @type {HTMLElement} */(panel.firstElementChild).children))
    : enabledRows(optionRoot);
   openingChoice(rows,e.key)?.focus();
  }else if(e.key.length===1&&!e.isComposing&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
   if(!open())return;
   if(queryInput){queryInput.value=e.key;render();e.preventDefault();}
   else typeAhead(e);
  }
 };
 panel.onkeydown=e=>{
  if(cascade)return cascadeKeys(e);
  const rows=enabledRows(optionRoot),i=rows.indexOf(/** @type {HTMLButtonElement} */(document.activeElement));
  if(e.target===queryInput){
   if(e.isComposing)return;
   if(e.key==='Enter'){e.preventDefault();rows[0]?.click();return;}
   if(!['ArrowDown','ArrowUp','Tab'].includes(e.key))return;
  }
  let next;
  if(e.key==='ArrowDown')next=rows[i+1]??rows[0];
  if(e.key==='ArrowUp')next=i>0?rows[i-1]:rows.at(-1);
  if(e.key==='Home')next=rows[0];
  if(e.key==='End')next=rows.at(-1);
  if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();next?.focus();}
  else if(e.key==='Tab')close(true);
  else typeAhead(e);
 };
 select.addEventListener('change',sync);select.addEventListener('input',sync);select.addEventListener('invalid',()=>{invalidShown=true;sync();trigger.focus();});select.addEventListener('focus',()=>trigger.focus());select.form?.addEventListener('reset',()=>{invalidShown=false;queueMicrotask(sync);});
 const observer=new MutationObserver(()=>{sync();if(active?.trigger===trigger){if(select.disabled)close(true);else{render();position();}}});observer.observe(select,{subtree:true,childList:true,attributes:true,characterData:true});controls.set(select,{sync,open,observer,originalTab,panel,trigger,dispose:()=>{options?.dispose();providers?.dispose();}});sync();if(hadFocus)trigger.focus({preventScroll:true});select.setAttribute('aria-hidden','true');
}
// Native details keep ownership of open/keyboard state. Custom menu and toolbar
// summaries keep their existing glyphs and handlers.
/** @param {Element} summary */
function enhanceDisclosure(summary){
 if(summary.parentElement?.tagName!=='DETAILS'||summary.matches('[role=button],[aria-haspopup]')||summary.parentElement.matches('.resume-module,.agent-session-menu,.v3-company-group,.career-more,.pool-phone-filters,.pool-read-details,#pool-more-filters')||summary.querySelector('svg,button,a,input,select'))return;
 summary.classList.add('ui-disclosure-summary');summary.append(dropdownChevron());
}
/** @param {Node} node */
function scan(node){
 if(node.nodeType!==1)return;
 const root=/** @type {Element} */(node);
 if(root.matches('select'))enhance(/** @type {HTMLSelectElement} */(root));root.querySelectorAll('select').forEach(enhance);if(root.matches('summary'))enhanceDisclosure(root);root.querySelectorAll('summary').forEach(enhanceDisclosure);}
installDateInputs();
scan(document.body);
const observer=new MutationObserver(records=>{
 for(const record of records){
  const target=/** @type {Element} */(record.target);
  if(record.type==='attributes')scan(target);
  if(target.tagName==='SUMMARY')enhanceDisclosure(target);
  for(const node of record.addedNodes)scan(node);
 }
 for(const select of known){
  const control=/** @type {Control} */(controls.get(select));
  if(select.isConnected){control.sync();continue;}
  control.observer.disconnect();
  if(active?.trigger===control.trigger)close();
  removeSurface(control.panel).then(removed=>{if(removed)control.dispose();});
  known.delete(select);
 }
 if(active&&!active.trigger.isConnected)close();
});
observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
/** @param {Event} e */
function closeOutside(e){
 const target=/** @type {Node} */(e.target);
 if(active&&!active.trigger.contains(target)&&!active.panel.contains(target))close();
}
document.addEventListener('pointerdown',closeOutside,true);
document.addEventListener('focusin',closeOutside,true);
document.addEventListener('keydown',e=>{if(active&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close(true);}},true);
document.addEventListener('close',e=>{
 const target=/** @type {Node} */(e.target);
 if(active&&(target.contains(active.trigger)||target.contains(active.panel)))close();
},true);
document.addEventListener('scroll',position,true);addEventListener('resize',position);addEventListener('pagehide',()=>{close();observer.disconnect();},{once:true});
