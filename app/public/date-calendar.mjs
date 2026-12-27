// @ts-check
/**
 * @typedef {import('../../ui/date-calendar').View} View
 * @typedef {import('../../ui/date-calendar').Kind} Kind
 * @typedef {import('../../ui/date-calendar').Field} Field
 * @typedef {HTMLButtonElement & {dataset: DOMStringMap & {calKey:string}}} Cell
 */
import {anchoredPopover} from './ui-surfaces.mjs';
import {removeSurface,reducedSurfaceMotion} from './surface-motion.mjs';

const labels={year:'年',month:'月',day:'日'};
/** @param {number} n */
const pad=n=>String(n).padStart(2,'0');
/** @param {number} n */
const yearText=n=>String(n).padStart(4,'0');
/** @param {number} year @param {number} month */
const ym=(year,month)=>yearText(year)+'-'+pad(month);
/** @param {Date} d */
const iso=d=>ym(d.getUTCFullYear(),d.getUTCMonth()+1)+'-'+pad(d.getUTCDate());
// Civil calendar arithmetic must not depend on DST or the Date constructor's 1900 offset.
/** @param {number} year @param {number} month @param {number} day */
function dateAt(year,month,day){
 const d=new Date(0);d.setUTCFullYear(year,month-1,day);return d;
}
/** @param {string} value */
function historicDate(value){
 const parts=value.trim().replace(/\s*([年月日./-])\s*/g,'$1').match(/^(\d{4})(?:\s*[-./年]\s*(\d{1,2})(?:\s*[-./月]\s*(\d{1,2})日?)?月?)?(?:$|T)/);
 if(!parts||+parts[1]<1)return {};
 const [,y,m,d]=parts;if(!m||+m<1||+m>12)return {year:y};
 const month=ym(+y,+m),day=d&&iso(dateAt(+y,+m,+d))===month+'-'+pad(+d)?month+'-'+pad(+d):'';
 return {year:y,month,day};
}
/** @template {keyof HTMLElementTagNameMap} K
 * @param {Element} parent @param {K} tag @param {string} [cls] @param {string} [text] */
function node(parent,tag,cls,text){
 const el=document.createElement(tag);
 if(cls)el.className=cls;
 if(text!==undefined)el.textContent=text;
 parent.append(el);return el;
}
/** @param {Element} parent @param {string} text @param {()=>void} click @param {string} [cls] */
function button(parent,text,click,cls){
 const el=node(parent,'button',cls,text);el.type='button';el.addEventListener('click',click);return el;
}
/** @type {import('../../ui/date-calendar').ActivePicker | null | undefined} */
let active;
function loadStyle(){
 if(document.querySelector('link[href="/date-calendar.css"]'))return;
 const link=document.createElement('link');link.rel='stylesheet';link.href='/date-calendar.css';document.head.append(link);
}
/** @param {import('../../ui/date-calendar').Anchor} anchor
 * @param {import('../../ui/date-calendar').CalendarOptions} options */
export function openDateCalendar(anchor,options){
 loadStyle();
 if(!anchor.isConnected||anchor.disabled||anchor.readOnly)return;
 if(active){const previous=active.anchor;active.close(false);if(previous===anchor)return;}
 const {kind,value='',label,canClear=true,ongoing=false,onCommit,valid=()=>true,min='',max=''}=options;
 const timed=kind==='datetime-local',monthly=kind==='month';
 /** @type {View[]} */
 const views=monthly?['year','month']:['year','month','day'];
 const now=new Date(),today=ym(now.getFullYear(),now.getMonth()+1)+'-'+pad(now.getDate());
 const historical=historicDate(value),savedMonth=historical.month;
 let base=savedMonth||(historical.year?historical.year+'-01':today.slice(0,7));
 if(min&&base<min.slice(0,7))base=min.slice(0,7);
 if(max&&base>max.slice(0,7))base=max.slice(0,7);
 let year=Number(base.slice(0,4))||now.getFullYear(),month=Number(base.slice(5,7));
 /** @type {View} */
 let view=monthly?(savedMonth?'month':'year'):'day';
 let day=historical.day||'';
 const time=value.match(/T(\d\d):(\d\d)(.*)$/);
 let focusedKey='',yearStart=block(year),disposed=false;
 /** @param {number} y */
 function block(y){return Math.floor((y-1)/12)*12+1;}
 const host=anchor.closest('dialog,[role=dialog],[popover]:popover-open')||document.body;
 const panel=node(host,'div','wb-calendar');panel.dataset.transientControl='';panel.setAttribute('role','dialog');panel.setAttribute('aria-label','选择'+label);
 const pop=anchoredPopover(anchor,panel,{width:336,above:false});
 const head=node(panel,'div','wb-cal-head');node(head,'strong','',label);
 const tabs=node(head,'div','wb-cal-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','选择精度');
 for(const key of views){
  const tab=button(tabs,labels[key],()=>switchView(key,true));tab.dataset.view=key;tab.setAttribute('role','tab');
  tab.id=panel.id+'-'+key;tab.setAttribute('aria-controls',panel.id+'-stage');
 }
 const nav=node(panel,'div','wb-cal-period');
 const prev=button(nav,'‹',()=>page(-1));const caption=node(nav,'strong');const next=button(nav,'›',()=>page(1));
 const stage=node(panel,'div','wb-cal-stage');stage.id=panel.id+'-stage';stage.setAttribute('role','tabpanel');
 // timestamp() is used only for the datetime-local panel.
 /** @type {HTMLSelectElement} */
 let hour;
 /** @type {HTMLSelectElement} */
 let minute;
 /** @type {HTMLButtonElement|undefined} */
 let apply;
 if(timed){
  const clock=node(panel,'div','wb-cal-clock');
  /** @param {string} text @param {number} count @param {string} [v] */
  const selectTime=(text,count,v)=>{
   const l=node(clock,'label','',text),s=node(l,'select');s.dataset.native='true';s.setAttribute('aria-label',text);s.add(new Option('请选择',''));
   for(let i=0;i<count;i++)s.add(new Option(pad(i),pad(i)));
   s.value=v||'';s.onchange=sync;return s;
  };
  hour=selectTime('小时',24,time?.[1]);minute=selectTime('分钟',60,time?.[2]);
 }
 const error=node(panel,'div','wb-cal-error');error.role='status';
 const foot=node(panel,'div','wb-cal-foot');
 if(canClear)button(foot,options.clearLabel||'清空',()=>commit(''));
 if(ongoing)button(foot,'至今',()=>commit('至今'));
 button(foot,'取消',()=>close(true),'wb-cal-cancel');
 if(timed)apply=button(foot,'选择',()=>commit(timestamp()),'wb-cal-apply');
 function timestamp(){return day&&hour.value&&minute.value?day+'T'+hour.value+':'+minute.value+(time?.[3]||''):'';}
 function sync(){if(apply)apply.disabled=!timestamp()||!valid(timestamp());error.textContent='';}
 /** @param {string} v */
 function commit(v){
  if(!anchor.isConnected||anchor.disabled||anchor.readOnly){close(false);return;}
  if(v&&v!=='至今'&&!valid(v))return;
  try{onCommit(v);close(true);}catch(e){error.textContent=(/** @type {Error} */(e)).message;}
 }
 /** @param {boolean} focus */
 function close(focus){
  if(disposed)return;
  pop.hide();dispose();if(focus&&anchor.isConnected&&!anchor.disabled)anchor.focus({preventScroll:true});
 }
 function dispose(){
  if(disposed)return;disposed=true;observer.disconnect();if(active?.panel===panel)active=null;
  anchor.setAttribute('aria-expanded','false');if(anchor.getAttribute('aria-controls')===panel.id)anchor.removeAttribute('aria-controls');
  void removeSurface(panel);
 }
 /** @param {string} from @param {string} to */
 function allowedRange(from,to){
  return (!min||to>=min.slice(0,to.length))&&(!max||from<=max.slice(0,from.length));
 }
 /** @param {number} step */
 function possible(step){
  if(view==='year')return step<0?yearStart>1:yearStart+12<=9999;
  if(view==='month')return year+step>=1&&year+step<=9999;
  const yy=dateAt(year,month+step,1).getUTCFullYear();return yy>=1&&yy<=9999;
 }
 /** @param {number} step */
 function page(step){
  if(!possible(step))return;
  if(view==='year')yearStart+=step*12;
  else if(view==='month')year+=step;
  else{const d=dateAt(year,month+step,1);year=d.getUTCFullYear();month=d.getUTCMonth()+1;}
  focusedKey='';render();
 }
 /** @param {View} key @param {boolean} focus */
 function switchView(key,focus){
  const changed=view!==key;view=key;focusedKey='';if(key==='year')yearStart=block(year);
  render(focus,changed);
 }
 /** @param {HTMLElement} grid @param {string} key @param {string} text
  * @param {boolean} disabled @param {boolean} selected @param {()=>void} select */
 function cell(grid,key,text,disabled,selected,select){
  const b=button(grid,text,select);b.dataset.calKey=key;b.setAttribute('aria-label',key);b.disabled=disabled;b.setAttribute('aria-pressed',String(selected));b.tabIndex=-1;return b;
 }
 function render(focus=false,animate=false){
  for(const tab of /** @type {HTMLCollectionOf<HTMLButtonElement>} */(tabs.children)){const chosen=tab.dataset.view===view;tab.setAttribute('aria-selected',String(chosen));tab.tabIndex=chosen?0:-1;}
  stage.setAttribute('aria-labelledby',panel.id+'-'+view);
  const period=view==='year'?'组年份':view==='month'?'年':'个月';prev.setAttribute('aria-label','上一'+period);next.setAttribute('aria-label','下一'+period);
  prev.disabled=!possible(-1);next.disabled=!possible(1);
  caption.textContent=view==='year'?yearStart+' – '+Math.min(9999,yearStart+11):year+'年'+(view==='day'?' '+month+'月':'');
  stage.replaceChildren();const grid=node(stage,'div','wb-cal-grid wb-cal-'+view);
  if(view==='year'){
   for(let y=yearStart;y<yearStart+12&&y<=9999;y++)cell(grid,yearText(y),String(y),!allowedRange(yearText(y),yearText(y)),(day?day.slice(0,4):historical.year)===yearText(y),()=>{year=y;switchView('month',true);});
  }else if(view==='month'){
   for(let m=1;m<=12;m++){const k=ym(year,m);cell(grid,k,m+'月',!allowedRange(k,k)||(monthly&&!valid(k)),(day.slice(0,7)||savedMonth)===k,()=>{month=m;if(monthly)commit(k);else switchView('day',true);});}
  }else{
   for(const w of ['一','二','三','四','五','六','日'])node(grid,'span','wb-cal-week',w);
   const offset=(dateAt(year,month,1).getUTCDay()+6)%7;
   for(let i=0;i<42;i++){
    const d=dateAt(year,month,1+i-offset),k=iso(d),y=d.getUTCFullYear(),m=d.getUTCMonth()+1;
    const b=cell(grid,k,String(d.getUTCDate()),y<1||y>9999||!allowedRange(k,k)||(!timed&&!valid(k)),day===k,()=>{
     if(!timed){commit(k);return;}
     day=k;year=y;month=m;focusedKey=k;render(true);
    });
    if(m!==month)b.classList.add('wb-cal-outside');if(k===today)b.setAttribute('aria-current','date');
   }
  }
  const keys=[.../** @type {NodeListOf<HTMLButtonElement>} */(grid.querySelectorAll('button:not(:disabled)'))];
  const preferred=focusedKey||(view==='year'?yearText(year):view==='month'?ym(year,month):(day||today));
  const target=keys.find(b=>b.dataset.calKey===preferred)||keys.find(b=>b.classList.contains('wb-cal-outside')===false)||keys[0];
  if(target){target.tabIndex=0;if(focus)target.focus({preventScroll:true});}
  else if(focus)(/** @type {HTMLButtonElement} */(tabs.querySelector('[aria-selected=true]'))).focus({preventScroll:true});
  if(animate&&!reducedSurfaceMotion())grid.animate([{opacity:.45,transform:'translateY(3px)'},{opacity:1,transform:'none'}],{duration:150,easing:'ease-out'});
  sync();pop.position();
 }
 /** @param {Cell} target @param {string} key */
 function moveCell(target,key){
  const options=[...stage.querySelectorAll('button')],i=options.indexOf(target);if(i<0)return;
  const cols=view==='day'?7:3;
  if(key==='PageUp'||key==='PageDown'){page(key==='PageUp'?-1:1);(/** @type {HTMLButtonElement|null} */(stage.querySelector('[tabindex="0"]')))?.focus({preventScroll:true});return;}
  /** @type {Record<string,number>} */
  const dx={ArrowRight:1,ArrowLeft:-1,ArrowDown:cols,ArrowUp:-cols};
  const delta=dx[key];let ix=key==='Home'?i-i%cols:key==='End'?Math.min(options.length-1,i+cols-1-i%cols):i+delta;
  if(ix<0||ix>=options.length){
   if(!delta)return;
   if(view==='day'){const d=dateAt(.../** @type {[number,number,number]} */(target.dataset.calKey.split('-').map(Number)));d.setUTCDate(d.getUTCDate()+delta);const y=d.getUTCFullYear(),k=iso(d);if(y<1||y>9999||!allowedRange(k,k))return;year=y;month=d.getUTCMonth()+1;focusedKey=k;render(true);return;}
   const number=Number(view==='year'?target.dataset.calKey:target.dataset.calKey.slice(5))+delta;
   if(view==='year'){if(number<1||number>9999)return;yearStart=block(number);focusedKey=yearText(number);}
   else{const d=dateAt(year,number,1);if(d.getUTCFullYear()<1||d.getUTCFullYear()>9999)return;year=d.getUTCFullYear();focusedKey=ym(year,d.getUTCMonth()+1);}
   render(true);return;
  }
  while(delta&&options[ix]?.disabled)ix+=delta;
  const b=options[ix];if(b&&!b.disabled){target.tabIndex=-1;b.tabIndex=0;b.focus({preventScroll:true});}
 }
 panel.addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);return;}
  if(e.key==='Enter'&&e.target instanceof HTMLButtonElement){e.preventDefault();e.stopPropagation();e.target.click();return;}
  const tab=(/** @type {Element} */(e.target)).closest('[data-view]');if(tab&&['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
   e.preventDefault();const i=views.indexOf(view);switchView(views[e.key==='Home'?0:e.key==='End'?views.length-1:(i+(e.key==='ArrowLeft'?-1:1)+views.length)%views.length],false);(/** @type {HTMLButtonElement} */(tabs.querySelector('[aria-selected=true]'))).focus();return;
  }
  if((/** @type {HTMLElement} */(e.target)).dataset.calKey&&['ArrowRight','ArrowLeft','ArrowDown','ArrowUp','Home','End','PageUp','PageDown'].includes(e.key)){e.preventDefault();moveCell(/** @type {Cell} */(e.target),e.key);}
 });
 panel.addEventListener('toggle',e=>{if((/** @type {ToggleEvent} */(e)).newState==='closed'&&!panel.matches(':popover-open'))dispose();});
 panel.addEventListener('focusout',()=>queueMicrotask(()=>{if(!disposed&&document.activeElement!==document.body&&!panel.contains(document.activeElement)&&document.activeElement!==anchor)close(false);}));
 const observer=new MutationObserver(()=>{if(!anchor.isConnected||!panel.isConnected)close(false);});observer.observe(document.body,{childList:true,subtree:true});
 active={anchor,panel,close};render();pop.show();(/** @type {HTMLButtonElement|null} */(stage.querySelector('[tabindex="0"]')))?.focus({preventScroll:true});
 return {close:()=>close(false)};
}

const selector='input[type=month],input[type=date],input[type=datetime-local],input[data-calendar-kind]';
/** @param {Field} field */
function openField(field){
 const kind=/** @type {Kind} */(field.dataset.calendarKind||field.type);
 const label=field.getAttribute('aria-label')||[...field.labels||[]].map(l=>[...l.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join('').trim()).find(Boolean)||({month:'年月',date:'日期','datetime-local':'日期与时间'}[kind]);
 // The actual input remains the form control, including native constraints and existing save handlers.
 const test=/** @type {HTMLInputElement} */(field.cloneNode(false));
 openDateCalendar(field,{label,kind,value:field.value,min:field.min,max:field.max,canClear:!field.required&&(field.calendarCanClear?.()??true),valid:v=>{
  test.value=v;return test.value===v&&test.validity.valid;
 },onCommit:v=>{
  if(field.value===v)return;field.value=v;field.dispatchEvent(new Event('input',{bubbles:true}));field.dispatchEvent(new Event('change',{bubbles:true}));
 }});
}
export function installDateInputs(){
 loadStyle();
 document.addEventListener('focusin',e=>{
  if((/** @type {Element} */(e.target)).matches?.(selector)){(/** @type {Element} */(e.target)).setAttribute('aria-haspopup','dialog');(/** @type {Element} */(e.target)).setAttribute('aria-keyshortcuts','Alt+ArrowDown F4');}
 });
 document.addEventListener('click',e=>{
  const field=/** @type {Field|null} */((/** @type {Element} */(e.target)).closest?.(selector));if(!field||field.disabled||field.readOnly)return;
  // Imported free-form dates can still be edited directly. Only the calendar end of these inputs opens the picker.
  if(field.type==='text'&&e.detail&&e.clientX<field.getBoundingClientRect().right-34)return;
  e.preventDefault();openField(field);
 },true);
 document.addEventListener('keydown',e=>{
  const field=/** @type {Field|null} */((/** @type {Element} */(e.target)).closest?.(selector));if(!field||field.disabled||field.readOnly||e.defaultPrevented)return;
  if(e.key==='Enter'||e.key==='F4'||(e.key==='ArrowDown'&&e.altKey)){
   e.preventDefault();e.stopPropagation();openField(field);
  }
 },true);
}
