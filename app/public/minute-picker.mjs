// @ts-check
import {openDateCalendar} from './date-calendar.mjs';
import {localMinute,minuteISO} from './stage-time.mjs';

/** @param {HTMLElement} parent @param {import('../../ui/date-calendar').MinuteOptions} options */
export function minutePicker(parent,{label,value,onChange}){
 const root=document.createElement('div');root.className='minute-field';parent.append(root);
 const text=document.createElement('span');text.textContent=label;
 const trigger=document.createElement('button');trigger.type='button';trigger.className='secondary minute-trigger';
 trigger.setAttribute('aria-label',label);trigger.setAttribute('aria-haspopup','dialog');root.append(text,trigger);
 let current=value;
 /** @type {ReturnType<typeof openDateCalendar>} */
 let picker;
 const display=()=>{trigger.textContent=current?(current.includes('T')?localMinute(current).replace('T',' '):current+' · 时间未说明'):'选择时间';};
 trigger.onclick=()=>{
  const original=current?.includes('T')?localMinute(current):current||'';
  picker=openDateCalendar(trigger,{label,kind:'datetime-local',value:original,clearLabel:'清除',onCommit:v=>{
   const instant=v?(v===original?/** @type {string} */(current):minuteISO(v.slice(0,10),v.slice(11,13),v.slice(14,16))):null;
   current=instant;display();onChange(instant);
  }});
 };
 display();return {close:()=>picker?.close(),setValue:/** @param {string|null} v */ v=>{current=v;display();}};
}
