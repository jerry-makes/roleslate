// @ts-check
import {incompleteBody} from './mail-content-status.mjs';
import {recognizeMail,currentMailText,withoutMailUrls} from './mail-events.mjs';

/**
 * @typedef {{zoneNeedsConfirmation:true,offsetMinutes:null} | {zoneNeedsConfirmation:false,offsetMinutes:number}} MailZone
 * @typedef {MailZone & {date:string, quote:string, time:string|null, purpose:'start'|'deadline'|'unknown'}} MailTime
 * @typedef {import('./mail-content-status.mjs').BodyStatus} BodyStatus
 */
/** @param {string|number} n */
const two=n=>String(n).padStart(2,'0');
const calendarTime=/\b(20\d\d)[年./-](\d{1,2})[月./-](\d{1,2})(?:日|号)?(?:[ \t]*(?:T|周[一二三四五六日天]|星期[一二三四五六日天])?[ \t]*(上午|下午|中午|晚上|早上)?[ \t]*(\d{1,2})(?::(\d\d)(?!\d)|点(?:(\d{1,2})分?)?)(?:\s*(am|pm)\b)?)?/gi;
/** @param {string} text @returns {MailZone} */
function zone(text){
 /** @type {MailZone} */
 const uncertain={zoneNeedsConfirmation:true,offsetMinutes:null};
 if(/美东|美西|纽约|洛杉矶|伦敦|东京|新加坡|德国|\b(?:[ECMP][SD]T|AEST|AWST|HST|KST|CET|CEST|BST|PT|ET|IST|CST|JST|local time)\b|[A-Za-z]+\/[A-Za-z_]+/i.test(text))return uncertain;
 const offsets=[];
 if(/北京时间|中国标准时间|北京时区/.test(text))offsets.push(480);
 for(const m of text.matchAll(/(?:UTC|GMT)(?:\s*([+-])\s*(\d{1,2})(?::?(\d\d))?)?/gi)){
   const h=Number(m[2]??0),minute=Number(m[3]??0);
   if(minute>=60||h>14||h===14&&minute||/^[\d:+-]/.test(text.slice(m.index+m[0].length)))return uncertain;
   offsets.push((m[1]==='-'?-1:1)*(h*60+minute));
 }
 if(new Set(offsets).size!==1)return uncertain;
 return {zoneNeedsConfirmation:false,offsetMinutes:offsets[0]};
}
/** @param {string} text @returns {MailTime|null} */
function timing(text){
 const dates=Array.from(text.matchAll(calendarTime));
 if(dates.length!==1||/任选|可选|选其一|任一时段|choose (?:a|one) (?:slot|time)|昨天|今天|明天|后天|下周|本周|另行通知|延后|原定|此前|原时间|旧时间|原安排|tomorrow|yesterday|previously|next (?:week|mon|tue|wed|thu|fri|sat|sun)/i.test(text))return null;
 const m=dates[0],day=m[1]+'-'+two(m[2])+'-'+two(m[3]);
 if(!Number.isFinite(Date.parse(day+'T00:00Z'))||new Date(day+'T00:00Z').toISOString().slice(0,10)!==day)return null;
 const rest=text.slice(0,m.index)+' '+text.slice(m.index+m[0].length);
 if(/\d{1,2}月\d{1,2}日|\d{1,2}:\d\d|\d{1,2}点|\d{1,2}\s*(?:am|pm)\b/i.test(rest.replace(/(?:UTC|GMT)\s*[+-]\s*\d\d?:?\d*/gi,''))||/^(?:[:\d]|半|一刻|三刻)/.test(text.slice(m.index+m[0].length)))return null;
 // Separate administrative dates from the actual event and its submission deadline.
 if(/回复|答复|确认出席|确认参加|反馈意向|提交材料|报名截止|发件日期|发送时间|申请日期|申请时间|投递时间|投递日期|报名日期|发出时间|application date|date of application|出生日期|报名时间|有效期|签到时间|签到截止|发信时间|另行告知|RSVP|reply by|confirm (?:by|your)|respond by|application deadline|sent on/i.test(text))return null;
 const deadline=/\b(?:complete|submit|finish|take)\b.{0,60}\bby\b|截止|截至|最晚|结束时间|之前完成|前完成|deadline|due by|complete by/i.test(text);
 const start=/开始时间|开考|面试时间|笔试时间|测评时间|安排时间|安排在|开始[:\s]|scheduled (?:for|on)|start(?:s| time)?\b/i.test(text);
 if(deadline&&start)return null;
 const result=readClock(m);
 if(!result)return null;
 return {date:day,quote:m[0],time:result.time,purpose:deadline?'deadline':start?'start':'unknown',...zone(text)};
}

// An absent clock is a date-only suggestion. Reject a malformed one entirely.
/** @param {RegExpMatchArray} m */
function readClock(m){
 let hour=Number(m[5]),minute=Number(m[6]??m[7]??0);
 const meridiem=m[4]||m[8];
 if(hour>23||minute>59||meridiem&&(hour<1||hour>12))return null;
 if(meridiem==='中午'){
  if(hour<11&&hour>2)return null;
  if(hour<=2)hour+=12;
 }else if(meridiem)hour=hour%12+(/下午|晚上|pm/i.test(meridiem)?12:0);
 return {time:m[5]?two(hour)+':'+two(minute):null};
}
/** @param {string} body */
function usefulLinks(body){
 /** @type {Set<string>} */
 const links=new Set();
 for(const line of body.split(/\n/)){
  if(/退订|取消订阅|取消预约|unsubscribe|opt.out|隐私政策|查看原文|在线查看/i.test(line))continue;
  for(const m of line.matchAll(/https?:\/\/[^\s<>"'）)\]，。；]+/ig)){
   const link=m[0].replace(/[.,;!?]+$/,'');
   try{
    const u=new URL(link);
    if(u.username||u.password||link.length>1200||/^(?:tracking|track|pixel|click|trk|links?)\./i.test(u.hostname)||/unsubscribe|\/pixel|\/tracking|optout/i.test(u.pathname))continue;
    if(/取消|改期|回复|反馈|unsubscribe|reschedule|cancel|privacy/i.test(link+' '+line))continue;
    if(/会议|入会|面试|笔试|考试|测评|参加|作答|答题|考场|meeting|join|test|interview|assessment|zoom\.us|meet\.google/i.test(line.replace(/https?:\/\/\S+/gi,''))||/^(?:[\w-]+\.)?(?:zoom\.us|meet\.google\.com)$/i.test(u.hostname))links.add(link);
   }catch{}
  }
 }
 return links.size===1?[...links]:[];
}
// A mail's received date and a quoted date do not determine whether it is due.
// Use the exact instant if known. For a date-only or unzoned time, do not
// exclude it until the date has certainly passed (last possible UTC offset).
/** @param {Partial<MailTime> | null | undefined} e @param {number} now */
export function mailTimeElapsed(e,now){
 if(!e?.date)return false;
 const offset=e.zoneNeedsConfirmation||typeof e.offsetMinutes!=='number'||!Number.isFinite(e.offsetMinutes)?-720:e.offsetMinutes;
 const minute=e.time||'23:59';
 const end=Date.parse(e.date+'T'+minute+':00Z')-offset*60000+(e.time?0:60000);
 return Number.isFinite(end)&&now>=end;
}

/**
 * @param {string} subject
 * @param {string} body
 * @param {BodyStatus} [meta]
 * @param {ReturnType<typeof recognizeMail>} [info]
 */
export function mailSuggestions(subject,body,meta={},info=recognizeMail({...meta,subject,body})){
 const current=currentMailText(body);
 const safe=['interview','written_test','assessment'].includes(info.event?.kind??'')&&!incompleteBody(meta);
 const text=withoutMailUrls(subject+'\n'+current).normalize('NFKC');
 return {...info,timeEvidence:safe?timing(text):null,timeNeedsConfirmation:true,links:safe?usefulLinks(current):[]};
}
