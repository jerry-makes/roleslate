import {dropdownChevron} from './ui-surfaces.mjs';
let active,internalPointer,serial=0;
const close=()=>{if(!active)return;const {panel,trigger}=active;if(panel.matches(':popover-open'))panel.hidePopover();trigger.setAttribute('aria-expanded','false');active=null;internalPointer=undefined;};
function position(){
 if(!active)return;const {trigger,panel}=active;if(!trigger.isConnected){close();return;}
 const r=trigger.getBoundingClientRect(),dialog=trigger.closest('dialog'),body=trigger.closest('.round2-match-body'),viewport=visualViewport;
 const top=viewport?.offsetTop??0,bottom=top+(viewport?.height??innerHeight),left=viewport?.offsetLeft??0,right=left+(viewport?.width??innerWidth),bounds=(body??dialog)?.getBoundingClientRect();
 const safe={top:Math.max(top+8,bounds?.top??0),bottom:Math.min(bottom-8,bounds?.bottom??bottom),left:Math.max(left+8,dialog?.getBoundingClientRect().left??left),right:Math.min(right-8,dialog?.getBoundingClientRect().right??right)};
 if(r.bottom<=safe.top||r.top>=safe.bottom||dialog&&!dialog.open){close();return;}
 const below=Math.max(0,safe.bottom-r.bottom-6),above=Math.max(0,r.top-safe.top-6),up=below<Math.min(240,panel.scrollHeight)&&above>below,space=Math.min(240,up?above:below);
 panel.style.width=Math.min(r.width,safe.right-safe.left)+'px';panel.style.maxHeight=Math.floor(space)+'px';panel.style.left=Math.max(safe.left,Math.min(r.left,safe.right-r.width))+'px';panel.style.top=(up?Math.max(safe.top,r.top-6-Math.min(panel.scrollHeight,space)):r.bottom+6)+'px';panel.dataset.direction=up?'up':'down';
}
function closeOutside(e){if(active&&!active.panel.contains(e.target)&&!active.trigger.contains(e.target))close();}
document.addEventListener('pointerdown',e=>{
 internalPointer=active?.panel.contains(e.target)?e.pointerId:undefined;
 closeOutside(e);
},true);
for(const type of ['pointerup','pointercancel'])document.addEventListener(type,e=>{if(internalPointer===e.pointerId)internalPointer=undefined;},true);
document.addEventListener('focusin',e=>{if(internalPointer===undefined)closeOutside(e);},true);
document.addEventListener('focusout',e=>{if(active&&internalPointer===undefined&&!e.relatedTarget&&(active.trigger.contains(e.target)||active.panel.contains(e.target)))close();},true);
document.addEventListener('keydown',e=>{if(active&&e.key==='Escape'&&!e.isComposing&&e.keyCode!==229&&!active.composing?.()){e.preventDefault();e.stopImmediatePropagation();const t=active.trigger;close();t.focus({preventScroll:true});}},true);
document.addEventListener('scroll',position,true);addEventListener('resize',position);visualViewport?.addEventListener('resize',position);visualViewport?.addEventListener('scroll',position);
document.addEventListener('close',e=>{if(active&&e.target.contains(active.trigger))close();},true);
new MutationObserver(()=>{if(active&&!active.trigger.isConnected)close();}).observe(document.documentElement,{childList:true,subtree:true});
export function choiceMenu(parent,{label,options,selected=[],multiple=false,groups,backLabel='返回省份',onChange,typeahead}){
 if(!document.body.classList.contains('v3-native')&&!document.querySelector('link[data-choice-menu]')){const css=document.createElement('link');css.rel='stylesheet';css.href='/choice-menu.css';css.dataset.choiceMenu='';document.head.append(css);}
 const node=(p,t,text)=>{const n=document.createElement(t);if(text!==undefined)n.textContent=text;p.append(n);return n;};
 const field=node(parent,'div');field.className='match-multiselect-field choice-field';node(field,'span',label);
 const trigger=node(field,'button');trigger.type='button';trigger.className='choice-trigger';trigger.setAttribute('aria-label',label);trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-expanded','false');
 const value=node(trigger,'span');trigger.append(dropdownChevron());
 const panel=node(field,'div');panel.className='choice-options';panel.tabIndex=-1;panel.popover='manual';panel.role='listbox';panel.id='choice-'+(++serial);panel.setAttribute('aria-label',label+'选项');trigger.setAttribute('aria-controls',panel.id);if(multiple)panel.setAttribute('aria-multiselectable','true');
 const picks=new Set(selected.map(String)),items=[];
 let group=null,receiver=null,pointed=null,composing=false,prefix='',lastTyped=0;
 function locate(text){
  if(!text)return;
  const now=performance.now(),typed=text.toLocaleLowerCase();
  prefix=(now-lastTyped>700?'':prefix)+typed;lastTyped=now;
  const match=word=>items.find(({key,option})=>key!==undefined&&
   [option.getAttribute('aria-label'),...(typeahead[key]??'').split(' ')].some(s=>s?.toLocaleLowerCase().startsWith(word)));
  let target=match(prefix);
  if(!target){prefix=typed;target=match(prefix);}
  if(target)focusOption(target);
 }
 const update=()=>{value.textContent=options.filter(([v])=>picks.has(String(v))).map(([,text])=>text).join('、')||(multiple?'不限':'请选择');for(const {option,key,input}of items){if(key!==undefined)option.setAttribute('aria-selected',String(picks.has(key)));if(input)input.checked=picks.has(key);}};
 function draw(){
  if(panel.contains(document.activeElement))panel.focus({preventScroll:true});
  items.length=0;
  panel.replaceChildren();
  if(groups&&!group){
   for(const entry of groups){
    const option=node(panel,'button',entry.label);
    option.type='button';option.role='option';
    option.onclick=()=>{group=entry;draw();position();focusOption(items[1]??items[0]);};
    items.push({option,control:option});
   }
   update();return;
  }
  if(group){
   const back=node(panel,'button','‹ '+backLabel);back.type='button';back.setAttribute('aria-label',backLabel);
   back.onclick=()=>{const previous=group;group=null;draw();position();focusOption(items[groups.indexOf(previous)]);};
   items.push({option:back,control:back});
  }
  for(const [raw,text]of (group?group.options:options)){const key=String(raw),option=node(panel,multiple?'label':'button');option.role='option';option.setAttribute('aria-label',text);if(!multiple)option.type='button';let input;if(multiple){input=node(option,'input');input.type='checkbox';input.value=key;input.setAttribute('aria-label',text);}node(option,'span',text);const control=input??option;items.push({option,key,input,control});
  control.addEventListener(multiple?'change':'click',()=>{if(receiver)focusOption(items.find(item=>item.control===control));if(multiple){input.checked?picks.add(key):picks.delete(key);}else{picks.clear();picks.add(key);}update();onChange?.();trigger.dispatchEvent(new Event('change',{bubbles:true}));if(!multiple){close();trigger.focus({preventScroll:true});}});
 }
  update();
 }
  const focusOption=item=>{if(!item)return;
    if(receiver){
     pointed?.option.removeAttribute('data-pointed');pointed=item;
     item.option.dataset.pointed='';item.option.id=panel.id+'-option-'+items.indexOf(item);
     receiver.style.top=item.option.offsetTop+'px';
     receiver.setAttribute('aria-activedescendant',item.option.id);
     receiver.focus({preventScroll:true});
    }else item.control.focus({preventScroll:true});const bounds=panel.getBoundingClientRect(),row=item.option.getBoundingClientRect();if(row.top<bounds.top+4)panel.scrollTop-=bounds.top+4-row.top;else if(row.bottom>bounds.bottom-4)panel.scrollTop+=row.bottom-bounds.bottom+4;};
  const open=()=>{
   close();group=null;pointed=null;receiver=null;prefix='';composing=false;draw();
   if(typeahead){
    receiver=node(panel,'input');receiver.className='visually-hidden';receiver.type='text';
    receiver.setAttribute('role','combobox');receiver.setAttribute('aria-label',label);
    receiver.setAttribute('aria-controls',panel.id);receiver.setAttribute('aria-expanded','true');
    receiver.autocomplete='off';receiver.spellcheck=false;
    receiver.addEventListener('compositionstart',()=>{composing=true;});
    receiver.addEventListener('compositionend',event=>{composing=false;locate(receiver.value||event.data);receiver.value='';});
    receiver.oninput=e=>{if(!composing&&!e.isComposing){locate(receiver.value);receiver.value='';}};
    for(const item of items)item.control.tabIndex=-1;
   }
   active={panel,trigger,composing:()=>composing};trigger.setAttribute('aria-expanded','true');panel.showPopover();position();
   if(receiver)focusOption(items.find(i=>picks.has(i.key))??items[0]);
  };
 trigger.onclick=()=>active?.trigger===trigger?close():open();
  trigger.onkeydown=e=>{if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();open();focusOption(e.key==='End'||e.key==='ArrowUp'?items.at(-1):e.key==='Home'?items[0]:items.find(i=>picks.has(i.key))??items[0]);}};
  panel.onkeydown=e=>{
    if(e.isComposing||composing||e.keyCode===229)return;
    if(receiver&&e.target===receiver&&e.key===' '){
     e.preventDefault();if(!e.repeat)pointed?.control.click();return;
    }
    const index=receiver&&e.target===receiver?items.indexOf(pointed):items.findIndex(i=>i.control===document.activeElement);let next;if(e.key==='ArrowDown')next=(index+1)%items.length;if(e.key==='ArrowUp')next=(index-1+items.length)%items.length;if(e.key==='Home')next=0;if(e.key==='End')next=items.length-1;if(next!==undefined){e.preventDefault();focusOption(items[next]);}};
 update();return {get value(){return [...picks][0]??'';},read:()=>options.map(([v])=>String(v)).filter(v=>picks.has(v)),box:field,trigger,panel};
}
