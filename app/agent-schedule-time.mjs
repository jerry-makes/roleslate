// @ts-check
import {reminderClock as clock,reminderDates as dates} from './public/agent-navigation.mjs';

/** @param {number|string} n */
const pad=n=>String(n).padStart(2,'0');
/** @param {number} instant @param {string} timeZone */
export const dayAt=(instant,timeZone)=>new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(instant);
/** @param {number} instant @param {string} timeZone */
export const clockAt=(instant,timeZone)=>new Intl.DateTimeFormat('en-GB',{timeZone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(instant);
/** @param {string|null|undefined} a @param {string|null|undefined} b */
export const sameWhen=(a,b)=>a===b||a?.includes('T')&&b?.includes('T')&&Date.parse(a)===Date.parse(b);
/** @param {string} s @returns {number} */
const digits=s=>/^\d+$/.test(s)?Number(s):s==='两'?2:s.includes('十')?10*(digits(s.split('十')[0]||'一'))+digits(s.split('十')[1]||'0'):'零一二三四五六七八九'.indexOf(s);

// Resolve a local wall time, rejecting both gaps and repeated hours at DST transitions.
/** @param {string} day @param {string|null|undefined} time @param {string} zone @param {number|null|undefined} offset */
export function resolveTime(day,time,zone,offset){
 if(!time)return day;
 const utc=Date.parse(day+'T'+time+':00Z');
 if(!Number.isFinite(utc))return;
 if(offset!=null&&Number.isFinite(offset))return new Date(utc-offset*60000).toISOString();
 const candidates=new Set();
 for(const t of [utc-86400000,utc,utc+86400000]){
   const local=Date.parse(dayAt(t,zone)+'T'+clockAt(t,zone)+':00Z');
   const at=utc-(local-t);
   if(dayAt(at,zone)===day&&clockAt(at,zone)===time)candidates.add(at);
 }
 if(candidates.size===1)return new Date([...candidates][0]).toISOString();
}

/** @param {string} text @param {string} today */
export function parseDate(text,today){
 const matches=[...text.matchAll(dates)];
 if(matches.length!==1)return;
 const [[d,y,month,day]]=matches;
 if(month){
   let year=Number(y||today.slice(0,4));
   let date=year+'-'+pad(month)+'-'+pad(day);
   if(!y&&date<today)date=(year+1)+date.slice(4);
   if(Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date)return date;
   return;
 }
 const base=new Date(today+'T00:00Z');
 let delta=['今天','明天','后天','大后天'].indexOf(d);
 if(delta<0){
   const weekday='一二三四五六日'.indexOf(d.slice(-1).replace('天','日'));
   delta=weekday-(base.getUTCDay()+6)%7;
   if(d.startsWith('下'))delta+=d.startsWith('下下')?14:7;
   else if(delta<0&&!/^[本这]/.test(d))delta+=7;
 }
 return new Date(+base+delta*86400000).toISOString().slice(0,10);
}
/** @param {string} text @returns {string|null} */
export function parseClock(text){
 const times=[...text.matchAll(clock)];
 if(!times.length)return /早上|下午|中午|上午|晚上|傍晚|几点|\d+:\d+/.test(text)?null:'';
 if(times.length!==1||/全天/.test(text))return null;
 const [[,ampm,h,m,sub]]=times;
 let hour=digits(h);
 const minute=m?Number(m):/** @type {Record<string,number>} */({半:30,一刻:15,三刻:45})[sub]??digits(sub||'0');
 if(hour<0||hour>23||minute<0||minute>59||ampm&&hour>12)return null;
 if(ampm)hour=hour%12+(/下午|晚上|傍晚/.test(ampm)||ampm==='中午'&&(hour===12||hour<6)?12:0);
 return pad(hour)+':'+pad(minute);
}
