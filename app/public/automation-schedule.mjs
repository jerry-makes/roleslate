// Shared by the local scheduler and its preview. No network, timers or credentials.
export const taskNames={search_public_jobs:'搜索公开岗位',update_jobs:'更新岗位池',summarize_jobs:'新增岗位筛选与汇总',sync_mail:'同步招聘邮箱',check_mail:'检查重要招聘邮件',check_calendar:'检查临近日程及截止日期',check_applications:'检查长期未跟进的申请',check_followups:'检查全部待处理求职事项',daily_overview:'每日求职概览'};
export const systemTimeZone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone;
export const effectiveZone=task=>task.timeZoneMode==='system'?systemTimeZone():task.timeZone;
const formatters=new Map();
export function dateKey(value,timeZone){const p=parts(value,timeZone);return `${p.year}-${p.month}-${p.day}`;}
function parts(value,timeZone){if(!formatters.has(timeZone)){if(formatters.size>=100)formatters.clear();formatters.set(timeZone,new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}));}return Object.fromEntries(formatters.get(timeZone).formatToParts(new Date(value)).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));}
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
    const date=new Date(start+day*86400000);if(weekly&&!task.weekdays.includes(date.getUTCDay()))continue;
    const key=date.toISOString().slice(0,10),wall=Date.parse(key+'T'+task.time+':00Z'),offsets=new Set();
    // Test nearby real offsets, including both sides of DST. Nonexistent wall
    // times are skipped; an autumn repeated time runs only at its first occurrence.
    for(let h=-36;h<=36;h+=6){const t=wall+h*3600000,p=parts(t,timeZone);offsets.add(Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`)-t);}
    const candidates=[...offsets].map(offset=>wall-offset).filter(t=>{const p=parts(t,timeZone);return `${p.year}-${p.month}-${p.day}`===key&&`${p.hour}:${p.minute}`===task.time;}).sort((a,b)=>a-b);
    if(candidates[0]>now)return new Date(candidates[0]).toISOString();
  }
  throw Error('assistant_invalid_input');
}
export const triggerSummary=t=>t.frequency==='once'?dateKey(t.onceAt,t.timeZone)+' '+t.time+' · 仅一次':(t.triggers??[t.frequency??'daily']).map(v=>v==='startup'?'每次启动应用':v==='daily'?'每天 '+(t.dailyTime??t.time):'每周 '+(t.weekdays??[]).map(d=>['日','一','二','三','四','五','六'][d]).join('、')+' '+(t.weeklyTime??t.time)).join('、');
export const scheduleSources=(task,at)=>!at?[]:task.frequency==='once'?['once']:(task.triggers??[task.frequency??'daily']).filter(t=>t!=='startup'&&nextSchedule(Date.parse(at)-1,{...task,triggers:[t]})===at);
