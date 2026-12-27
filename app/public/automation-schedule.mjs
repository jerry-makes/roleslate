// @ts-check
// Shared by the local scheduler and its preview. No network, timers or credentials.
/**
 * @typedef {'startup'|'daily'|'weekly'} Trigger
 * @typedef {{time: string, timeZone: string, timeZoneMode?: 'system'|'fixed', type?: string,
 *   weekdays?: number[], dailyTime?: string, weeklyTime?: string}} Clock
 * @typedef {Clock & ({frequency:'once', onceAt:string, triggers?:never} |
 *   {frequency?:'daily'|'weekly', triggers?:Trigger[]})} Schedule
 */
export const taskNames={search_public_jobs:'搜索公开岗位',update_jobs:'更新岗位池',summarize_jobs:'新增岗位筛选与汇总',sync_mail:'同步招聘邮箱',check_mail:'检查重要招聘邮件',check_calendar:'检查临近日程及截止日期',check_applications:'检查长期未跟进的申请',check_followups:'检查全部待处理求职事项',daily_overview:'每日求职概览'};
export const systemTimeZone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone;
/** @param {Pick<Clock,'timeZone'|'timeZoneMode'> | {timeZoneMode:'system'}} task */
export const effectiveZone=task=>task.timeZoneMode==='system'?systemTimeZone():task.timeZone;

/** @type {Map<string, Intl.DateTimeFormat>} */
const formatters=new Map();
/** @param {number|string} value @param {string} timeZone */
function parts(value,timeZone) {
  let formatter=formatters.get(timeZone);
  if (!formatter) {
    if (formatters.size>=100) formatters.clear();
    formatter=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',
      hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
    formatters.set(timeZone,formatter);
  }
  return Object.fromEntries(formatter.formatToParts(new Date(value)).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));
}
/** @param {number|string} value @param {string} timeZone */
export function dateKey(value,timeZone){
  const p=parts(value,timeZone);
  return `${p.year}-${p.month}-${p.day}`;
}

// Look either side of a DST transition. Return only the first occurrence of a
// repeated clock time. A missing time must never fall forward to another hour.
/** @param {string} key @param {string} time @param {string} zone */
function firstOccurrence(key,time,zone) {
  const wall=Date.parse(key+'T'+time+':00Z');
  /** @type {Set<number>} */
  const offsets=new Set();
  for(let h=-36;h<=36;h+=6) {
    const t=wall+h*3600000,p=parts(t,zone);
    offsets.add(Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`)-t);
  }
  return [...offsets].map(offset=>wall-offset).filter(t=>{
    const p=parts(t,zone);
    return `${p.year}-${p.month}-${p.day}`===key && `${p.hour}:${p.minute}`===time;
  }).sort((a,b)=>a-b)[0];
}

/** @param {number} now @param {Schedule} task @returns {string|null} */
export function nextSchedule(now,task){
  if(task.frequency==='once'){
    const at=Date.parse(task.onceAt);
    if(task.type!=='search_public_jobs'||task.triggers||!Number.isFinite(at)||new Date(at).toISOString()!==task.onceAt||
       task.timeZoneMode!=='fixed'||nextSchedule(at-1,{time:task.time,timeZone:task.timeZone})!==task.onceAt)throw Error('assistant_invalid_input');
    return at>now?task.onceAt:null;
  }
  if(task.triggers!==undefined){
    const triggers=task.triggers;
    if(!Array.isArray(triggers)||!triggers.length||new Set(triggers).size!==triggers.length||triggers.some(t=>!['startup','daily','weekly'].includes(t)))throw Error('assistant_invalid_input');
    const dates=triggers.filter(t=>t!=='startup').map(frequency=>nextSchedule(now,{...task,triggers:undefined,frequency,time:frequency==='daily'?(task.dailyTime??task.time):(task.weeklyTime??task.time)}));
    return dates.sort()[0]??null;
  }
  if(!Number.isFinite(now)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(task.time)||!['daily','weekly'].includes(task.frequency??'daily'))throw Error('assistant_invalid_input');
  const timeZone=effectiveZone(task),start=Date.parse(dateKey(now,timeZone)+'T00:00Z'),weekly=task.frequency==='weekly';
  if(weekly&&(!Array.isArray(task.weekdays)||!task.weekdays.length||task.weekdays.some(d=>!Number.isInteger(d)||d<0||d>6)))throw Error('assistant_invalid_input');
  for(let day=0;day<15;day++){
    const date=new Date(start+day*86400000);
    if(weekly&&!task.weekdays?.includes(date.getUTCDay())) continue;
    const candidate=firstOccurrence(date.toISOString().slice(0,10),task.time,timeZone);
    if(candidate>now)return new Date(candidate).toISOString();
  }
  throw Error('assistant_invalid_input');
}

/** @param {Schedule} t */
export function triggerSummary(t) {
  if (t.frequency==='once') return dateKey(t.onceAt,t.timeZone)+' '+t.time+' · 仅一次';
  return (t.triggers??[t.frequency??'daily']).map(v=>{
    if(v==='startup')return '每次启动应用';
    if(v==='daily')return '每天 '+(t.dailyTime??t.time);
    const days=(t.weekdays??[]).map(d=>['日','一','二','三','四','五','六'][d]).join('、');
    return '每周 '+days+' '+(t.weeklyTime??t.time);
  }).join('、');
}

/** @param {Schedule} task @param {string|null|undefined} at */
export function scheduleSources(task,at) {
  if(!at)return [];
  if(task.frequency==='once')return ['once'];
  return (task.triggers??[task.frequency??'daily']).filter(t=>
    t!=='startup' && nextSchedule(Date.parse(at)-1,{...task,triggers:[t]})===at);
}
