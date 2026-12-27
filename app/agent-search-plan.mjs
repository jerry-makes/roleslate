// @ts-check
/**
 * @typedef {{city:string;role:string;execution:string;time?:string;view?:string;lead?:string;
 *   window?:string;count?:string} & ({zoneText:string;zone:string}|{zoneText?:undefined;zone?:string})} SearchFrame
 */
import {canonicalCity,GEOGRAPHY_CITIES} from './geography-catalog.mjs';
import {dateKey,nextSchedule} from './public/automation-schedule.mjs';
import {publicDirectoryQuery} from './public-directory-search.mjs';
import {searchCityMentions} from './one-time-public-search.mjs';

export class Clarification extends Error {}
/** @param {string} [question] @returns {never} */
export function ask(question='你希望工作台执行什么操作，具体针对哪一项？'){throw new Clarification(question);}
/** @param {unknown} s */
export const compact=s=>String(s??'').normalize('NFKC').replace(/\s+/gu,'').toLowerCase();
/** @param {string} text @param {string|undefined} span */
export function quoted(text,span){
  if(!compact(span)||!compact(text).includes(compact(span)))ask('有一项条件无法与原话核对，请确认要采用的条件。');
  return compact(span);
}
const digits='零一二三四五六七八九';
/** @param {string} s */
export function number(s){
  s=s.replaceAll('两','二').replaceAll('〇','零');
  if(/^\d+$/.test(s))return Number(s);
  if(s.includes('十')){
    const [tens,units]=s.split('十');
    if(s.split('十').length===2&&tens.length<=1&&units.length<=1)return 10*(tens?digits.indexOf(tens):1)+(units?digits.indexOf(units):0);
  }
  return Number([...s].map(t=>digits.indexOf(t)).join(''));
}
const amount='[零〇一二两三四五六七八九十0-9]+';
const hours=new RegExp('('+amount+')(?:点|时(?!间)|:)(半|一刻|三刻|'+amount+')?','gu');
const windows=new RegExp('('+amount+')(小时|天|日)','gu');
const counts=new RegExp('('+amount+')(个|条|份|则)','gu');
/** @param {number} n */
const pad=n=>String(n).padStart(2,'0');
/** @type {()=>never} */
const missingTime=()=>ask('要在哪一天、几点开始搜索？请确定一个执行时间。');
/** @param {RegExpExecArray} match @param {string} source @param {string} [normalized] */
function clock(match,source,normalized){
  let h=number(match[1]);
  const m=(/** @type {Record<string,number>} */ ({'半':30,'一刻':15,'三刻':45}))[match[2]]??number(match[2]||'0');
  const before=source.slice(0,match.index);
  if(/(?:下午|傍晚|晚间|晚上|中午|明晚|今晚)$/.test(before)&&h<12)h+=12;
  if(/(?:凌晨|午夜)$/.test(before)&&h===12)h=0;
  if(h>23||m>59||h<0||m<0)missingTime();
  if(normalized){
    const [hour,minute]=normalized.split(':').map(Number);
    if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(normalized)||minute!==m||hour%12!==h%12)missingTime();
    if(hour!==h&&(h>12||!before||/(早|晨|上午|凌晨|晚|下午|夜)$/.test(before)))missingTime();
    h=hour;
  }
  return pad(h)+':'+pad(m);
}
/** @param {string} span @param {number} now @param {string} zone */
function executionDate(span,now,zone){
  const today=dateKey(now,zone);
  /** @type {Record<string,number>} */
  const offsets={今:0,明:1,后:2,大后:3};
  const relative=/^(大后|[今明后])(?:天|早|午|晚|日)/.exec(span);
  if(relative)return new Date(Date.parse(today+'T00:00Z')+offsets[relative[1]]*86400000).toISOString().slice(0,10);
  const d=span.match(/(?:(\d{4})[-/年])?(\d{1,2})[-/月](\d{1,2})[日号]?/);
  if(!d)missingTime();
  return (d[1]||today.slice(0,4))+'-'+pad(+d[2])+'-'+pad(+d[3]);
}
// Convert an explicit wall time with the scheduler's own DST and offset rules.
// A repeated or missing local hour cannot be chosen silently.
/** @param {string} date @param {string} time @param {string} zone @param {number} now */
function instant(date,time,zone,now){
  const wall=Date.parse(date+'T'+time+':00Z');
  if(!Number.isFinite(wall))missingTime();
  /** @type {import("./public/automation-schedule.mjs").Clock} */
  const task={time,timeZone:zone,timeZoneMode:'fixed'};
  let cursor=wall-16*3600000;
  for(let i=0;i<3;i++){
    const at=nextSchedule(cursor,task);
    if(!at)break;
    cursor=Date.parse(at);
    if(dateKey(at,zone)!==date)continue;
    if(cursor<=now)ask('这个执行时间已经过去，改到哪天几点？');
    const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
    for(const minutes of [30,60,90,120])if(fmt.format(cursor+minutes*60000)===time)missingTime();
    return at;
  }
  missingTime();
}
/** @param {string} scope @param {string} [span] @returns {number} */
function publication(scope,span){
  const periods=[...scope.matchAll(windows)].filter(m=>!(m[2]==='日'&&scope[m.index-1]==='月'));
  if(!span&&!periods.length)return 0;
  if(span){
    const part=quoted(scope,span);
    const [window,...rest]=part.matchAll(windows);
    if(window&&!rest.length&&periods.length===1&&window[0]===periods[0][0]){
      const days=number(window[1])/(window[2]==='小时'?24:1);
      if(Number.isSafeInteger(days)&&days>0)return days;
    }
  }
  ask('发布范围需要按整天筛选。要查最近几天发布的岗位？');
}
/** @param {string} scope @param {string} [span] @returns {number} */
function limit(scope,span){
  const mentions=[...scope.matchAll(counts)];
  if(!span&&!mentions.length)return 10;
  const count=span&&quoted(scope,span).match(new RegExp(amount))?.[0];
  const n=count&&number(count);
  if(!/** @type {(value:unknown)=>value is number} */ (Number.isSafeInteger)(n)||n<1||n>500000||mentions.length>1||mentions.length&&mentions[0][1]!==count)ask('这次最多查多少个岗位？');
  return n;
}
/** @param {SearchFrame} frame @param {string} text @param {{timeZone:string}} context @param {number} now */
export function compileSearch(frame,text,context,now){
  const scope=compact(text);
  const city=frame.city&&canonicalCity(quoted(scope,frame.city));
  if(!city||!GEOGRAPHY_CITIES.includes(city)||/** @type {string[]} */ (searchCityMentions(scope.replace(frame.zoneText?compact(frame.zoneText):'',''))).some(v=>canonicalCity(v)!==city))ask('要在哪个城市查找岗位？');
  const role=frame.role&&quoted(scope,frame.role);
  if(!role||!publicDirectoryQuery(role))ask('请确定一个公开目录可核对的岗位方向。');
  const query=/^(ai|人工智能)$/.test(role)?'AI':frame.role.trim();
  let timeZone=context.timeZone;
  if(frame.zoneText){
    const zoneText=quoted(scope,frame.zoneText);
    timeZone=frame.zone;
    try{
      const zoneCity=timeZone.split('/').at(-1);
      const label=new Intl.DateTimeFormat('zh-CN',{timeZone,timeZoneName:'longGeneric'}).formatToParts(now).find(x=>x.type==='timeZoneName')?.value;
      const example=new Intl.DateTimeFormat('zh-CN',{timeZone,timeZoneName:'longOffset'}).format(now);
      /** @type {Record<string,string>} */
      const alias={'北京时间':'Asia/Shanghai','中国时间':'Asia/Shanghai','东京时间':'Asia/Tokyo'};
      if(!(alias[zoneText]===timeZone||[timeZone,zoneCity,label].some(v=>v&&compact(v)===zoneText)||zoneText.startsWith('gmt')&&compact(example).endsWith(zoneText)))throw Error();
    }catch{ask('执行时间采用哪个时区？请提供明确的时区。');}
  }else if(frame.zone&&frame.zone!==timeZone)ask('请确认执行时间所在的时区。');
  if(!frame.execution)missingTime();
  // Day, execution clock and an optional observation clock can come
  // from different clauses, or from two consecutive user messages.
  const execution=compact(frame.execution);
  const dates=[...scope.matchAll(/(?:大后|[今明后])(?:天|早|午|晚|日)|(?:\d{4}[-/年])?\d{1,2}[-/月]\d{1,2}[日号]?/gu)].map(m=>m[0]);
  const uniqueDates=new Set(dates.map(d=>executionDate(d,now,timeZone)));
  if(uniqueDates.size!==1)missingTime();
  const [date]=uniqueDates;
  const clockText=scope.includes(execution)?execution:execution.replace(dates[0],'');
  quoted(scope,clockText);
  const [trigger,...more]=execution.matchAll(hours);
  if(!trigger||more.length)missingTime();
  const time=clock(trigger,execution,frame.time);
  // Keep evidence outside the clock token available to the scope checks,
  // even if the model quoted the whole sentence instead of a short span.
  let remainder=scope.replace(clockText,clockText.replace(trigger[0],''));
  if(frame.zoneText)remainder=remainder.replace(compact(frame.zoneText),'');
  if(frame.view){
    const view=quoted(remainder,frame.view),[read,...extra]=view.matchAll(hours);
    // Viewing is not another trigger. A non-numeric "later" cannot
    // schedule anything, and must not swallow any filter or quantity.
    if(extra.length||read&&clock(read,view)<=time)missingTime();
    if(read)remainder=remainder.replace(view,view.replace(read[0],''));
    if(frame.lead){
      const lead=quoted(remainder,frame.lead),[span,...others]=lead.matchAll(windows);
      /** @param {string} s */
      const minutes=s=>+s.slice(0,2)*60+(+s.slice(3));
      if(!read||!span||others.length||span[2]!=='小时'||
         number(span[1])*60!==minutes(clock(read,view))-minutes(time))missingTime();
      remainder=remainder.replace(lead,lead.replace(span[0],''));
    }
  }else if(frame.lead)missingTime();
  if([...remainder.matchAll(hours)].length)missingTime();
  const onceAt=instant(date,time,timeZone,now);
  for(const label of dates)remainder=remainder.replace(label,'');
  const conditions={query,recentDays:publication(remainder,frame.window),searchLimit:limit(remainder,frame.count),cities:[city]};
  return {name:'workbench_save_automation',onceAt,args:{type:'search_public_jobs',title:city+' · '+query+' 岗位搜索',enabled:true,time,timeZone,frequency:'once',conditions}};
}
