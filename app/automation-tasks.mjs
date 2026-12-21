import {MAX_NEW_JOBS_PER_SYNC} from './discovery-preferences.mjs';
import {publicDirectoryQuery} from './public-directory-search.mjs';
import {salaryDisclosed} from './job-pool.mjs';
import {calendarEntries,managedJobs} from './career-management.mjs';
import {createHash} from 'node:crypto';
import {dateKey} from './public/automation-schedule.mjs';

const dayMs=86400000;
// Bind unattended runs to the destination shown when the schedule was enabled.
// No credential material or historical model permissions are copied.
export function scheduleDestination(model){
  if(!model)return null;
  return createHash('sha256').update(JSON.stringify([model.provider,model.baseUrl,model.protocol,model.connectionId??null,model.secretRef])).digest('hex');
}

// A recurring plan follows the connection. A pending user click is for one exact model.
export function taskConfirmation(model){
  if(!model)return null;
  return createHash('sha256').update(JSON.stringify([scheduleDestination(model),model.id,
    model.modelId,model.version,model.reasoningEffort??null])).digest('hex');
}

export function currentScheduleModel(settings){
  const model=settings?.models.find(m=>m.id===settings.defaultId);
  if(!model?.connectionId)return model;
  const owner=settings.connections?.find(c=>c.id===model.connectionId);
  if(!owner)return null;
  return {...model,provider:owner.provider,baseUrl:owner.baseUrl,protocol:owner.protocol,secretRef:owner.secretRef,ownerName:owner.name};
}
export const automationPlanSignature=t=>createHash('sha256').update(JSON.stringify([t.type,t.aiModelId??null,t.conditions??{},[...(t.triggers??[t.frequency??'daily'])].sort(),t.dailyTime??t.time,t.weeklyTime??t.time,[...(t.weekdays??[])].sort(),t.timeZone,t.timeZoneMode??'fixed'])).digest('hex');
export function sameSummaryScope(first, second) {
  return first.type === 'summarize_jobs' && second.type === first.type &&
    Boolean(first.aiModelId) && first.aiModelId === second.aiModelId &&
    JSON.stringify(first.conditions) === JSON.stringify(second.conditions);
}
export function conditionPreview(c){const labels={query:'岗位关键词',recentDays:'发布时间（天）',searchLimit:'入库岗位上限',salaryDisclosure:'薪资说明',maxNewJobs:'新增岗位上限',mailLimit:'同步邮件上限',directions:'岗位方向',cities:'城市',recruitmentType:'招聘类型',lookbackDays:'首次查看最近天数',mailTypes:'通知类型',syncFirst:'检查前同步邮箱',reminderDays:'提前查看天数',staleDays:'未跟进天数'},types={disclosed:'薪资已说明',undisclosed:'薪资未说明',interview:'面试',written_test:'笔试',assessment:'测评',offer:'Offer',screening:'简历筛选',applied:'投递通知',rejection:'拒信',recruitment:'招聘提醒'};return Object.entries(c).map(([key,value])=>labels[key]+'：'+(Array.isArray(value)?value.map(v=>types[v]??v).join('、')||'不限':typeof value==='boolean'?value?'是':'否':value===''?'不限':types[value]??value));}
export function taskConditions(type,value={}){
  const bad=()=>{throw Error('assistant_invalid_input');};
  if(!value||typeof value!=='object'||Array.isArray(value))bad();
  const allowed={search_public_jobs:['query','recentDays','searchLimit','cities'],update_jobs:['maxNewJobs'],sync_mail:['mailLimit'],summarize_jobs:['directions','cities','recruitmentType','lookbackDays','salaryDisclosure'],check_mail:['mailTypes','syncFirst','mailLimit'],check_calendar:['reminderDays'],check_applications:['staleDays'],check_followups:['reminderDays','staleDays'],daily_overview:['reminderDays','staleDays']}[type]??[];
  if(Object.keys(value).some(k=>!allowed.includes(k)))bad();const c={...value};
  for(const [field,defaultValue,min,max]of [['lookbackDays',7,1,90],['reminderDays',7,0,90],['staleDays',7,1,365]])if(allowed.includes(field)){c[field]??=defaultValue;if(!Number.isInteger(c[field])||c[field]<min||c[field]>max)bad();}
  for(const field of ['directions','cities'])if(allowed.includes(field)){c[field]??=[];if(!Array.isArray(c[field])||c[field].length>12||c[field].some(s=>typeof s!=='string'||!s.trim()||s.length>80))bad();c[field]=c[field].map(s=>s.trim());}
  if(c.salaryDisclosure!==undefined&&!['disclosed','undisclosed'].includes(c.salaryDisclosure))bad();
  if(allowed.includes('recruitmentType')){c.recruitmentType??='';if(typeof c.recruitmentType!=='string'||c.recruitmentType.length>80)bad();}
  for(const [name,max] of [['maxNewJobs',MAX_NEW_JOBS_PER_SYNC],['mailLimit',Number.MAX_SAFE_INTEGER]])if(c[name]!==undefined&&(!Number.isSafeInteger(c[name])||c[name]<1||c[name]>max))bad();
  if(type==='search_public_jobs'){
    c.query??='';c.recentDays??=0;c.searchLimit??=10;
    if(typeof c.query!=='string'||c.query.length>120||!Number.isSafeInteger(c.recentDays)||c.recentDays<0||!Number.isSafeInteger(c.searchLimit)||c.searchLimit<1||c.searchLimit>MAX_NEW_JOBS_PER_SYNC)bad();
    if(c.cities?.length>1)bad();if(!c.cities?.length)delete c.cities;
    c.query=c.query.trim();if(!publicDirectoryQuery(c.query))throw Error('automation_public_query_unsupported');
  }
  if(type==='check_mail'){c.mailTypes??=['interview','written_test','assessment','offer'];if(!Array.isArray(c.mailTypes)||!c.mailTypes.length||c.mailTypes.length>8||c.mailTypes.some(s=>!['interview','written_test','assessment','offer','screening','applied','rejection','recruitment'].includes(s)))bad();c.syncFirst??=false;if(typeof c.syncFirst!=='boolean'||!c.syncFirst&&c.mailLimit!==undefined)bad();}
  return c;
}
export function localTaskResult(state,type,args={},now=Date.now(),timeZone='Asia/Shanghai'){
  const c=taskConditions(type,args.conditions);
  if(type==='summarize_jobs'){
    const from=args.lastCheckedAt??new Date(now-c.lookbackDays*dayMs).toISOString(),jobs=state.jobOpportunities.filter(j=>j.status!=='ignored'&&Date.parse(j.discoveredAt)>Date.parse(from)&&Date.parse(j.discoveredAt)<=now&&(!c.directions.length||c.directions.some(s=>j.title.toLowerCase().includes(s.toLowerCase())))&&(!c.cities.length||c.cities.some(s=>j.location.includes(s)))&&(!c.recruitmentType||j.employmentType.includes(c.recruitmentType))&&(!c.salaryDisclosure||salaryDisclosed(j)===(c.salaryDisclosure==='disclosed')));
    return {counts:{newJobs:jobs.length},from,to:new Date(now).toISOString(),jobs:(args.aiModelId&&!args.resultPage?jobs:jobs.slice(((args.resultPage??1)-1)*50,(args.resultPage??1)*50)).map(j=>({id:j.id,title:j.title,company:j.company,location:j.location,sourceName:j.sourceName??j.source,discoveredAt:j.discoveredAt,href:'/opportunities#opportunity='+encodeURIComponent(j.id)})),displayLimit:args.aiModelId&&!args.resultPage?null:50};
  }
  const messages=state.assistantData?.messages??[];
  const pending=messages.filter(m=>m.relevant&&!m.ignored&&m.status==='pending'&&(type!=='check_mail'||c.mailTypes.includes(m.type)));
  const mail=pending.slice(-50).reverse().map(m=>({id:m.id,subject:m.subject,type:m.type,href:'/mailbox?mail='+encodeURIComponent(m.id)}));
  if(type==='check_mail')return {counts:{mail:pending.length},mail,mailTypes:c.mailTypes,displayLimit:50};
  const today=dateKey(now,timeZone);
  const limitDate=new Date(Date.parse(today+'T00:00Z')+(c.reminderDays??7)*dayMs).toISOString().slice(0,10);
  const due=type==='check_applications'?[]:calendarEntries(state).filter(t=>!t.completed&&t.dueAt&&(/^\d{4}-\d{2}-\d{2}$/.test(t.dueAt)?t.dueAt<=limitDate:Date.parse(t.dueAt)<=now+(c.reminderDays??7)*dayMs)).map(t=>({id:t.id,title:t.title,dueAt:t.dueAt,jobTitle:t.jobTitle??'',overdue:/^\d{4}-\d{2}-\d{2}$/.test(t.dueAt)?t.dueAt<today:Date.parse(t.dueAt)<now,href:'/organizer?calendar='+encodeURIComponent(t.id)})).sort((a,b)=>a.dueAt.localeCompare(b.dueAt));
  const stale=type==='check_calendar'||!state.applications.length?[]:managedJobs(state).filter(j=>j.application&&!['closed','offer'].includes(j.application.status)&&Date.parse(j.application.updated_at)<now-(c.staleDays??7)*dayMs).map(j=>({applicationId:j.application.id,title:j.title,company:j.company,updatedAt:j.application.updated_at,href:'/my-jobs?panel=records&application='+encodeURIComponent(j.application.id)}));
  const result={counts:{dueSoon:due.length,overdue:due.filter(t=>t.overdue).length,mail:pending.length,staleApplications:stale.length},dueSoon:due.slice(0,50),mail,staleApplications:stale.slice(0,50),displayLimit:50};
  if(type==='check_calendar')return {counts:{dueSoon:due.length,overdue:result.counts.overdue},dueSoon:result.dueSoon,reminderDays:c.reminderDays,displayLimit:50};
  if(type==='check_applications')return {counts:{staleApplications:stale.length},staleApplications:result.staleApplications,staleDays:c.staleDays,displayLimit:50};
  if(type==='daily_overview')Object.assign(result,{date:today,counts:{...result.counts,newJobs:state.jobOpportunities.filter(j=>dateKey(Date.parse(j.discoveredAt),timeZone)===today).length,newMail:messages.filter(m=>m.relevant&&!m.ignored&&m.syncedAt&&dateKey(Date.parse(m.syncedAt),timeZone)===today).length}});
  return result;
}
