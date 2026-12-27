// @ts-check
import {salaryDisclosed} from './job-pool.mjs';
import {calendarEntries,managedJobs} from './career-management.mjs';
import {dateKey} from './public/automation-schedule.mjs';

/**
 * @typedef {import('../ui/src/local-results.ts').OverviewState} OverviewState
 * @typedef {import('../ui/src/local-results.ts').MailState} MailState
 * @typedef {import('../ui/src/local-results.ts').SummaryRange} SummaryRange
 * @typedef {import('../ui/src/local-results.ts').JobFilters} JobFilters
 * @typedef {import('../ui/src/local-results.ts').ReminderWindow} ReminderWindow
 * @typedef {import('../ui/src/local-results.ts').MailLink} MailLink
 * @typedef {import('../ui/src/local-results.ts').ScheduleLink} ScheduleLink
 * @typedef {import('../ui/src/local-results.ts').ApplicationLink} ApplicationLink
 */
const dayMs=86400000;
const displayLimit=50;
const plainDate=/^\d{4}-\d{2}-\d{2}$/;

/** @param {OverviewState} state @param {SummaryRange} args @param {JobFilters} filters @param {number} now */
export function jobSummary(state,args,filters,now){
  const from=args.lastCheckedAt??new Date(now-filters.lookbackDays*dayMs).toISOString();
  const jobs=state.jobOpportunities.filter(job=>
    job.status!=='ignored'&&Date.parse(job.discoveredAt)>Date.parse(from)&&Date.parse(job.discoveredAt)<=now&&
    (!filters.directions.length||filters.directions.some(term=>job.title.toLowerCase().includes(term.toLowerCase())))&&
    (!filters.cities.length||filters.cities.some(city=>job.location.includes(city)))&&
    (!filters.recruitmentType||job.employmentType.includes(filters.recruitmentType))&&
    (!filters.salaryDisclosure||salaryDisclosed(job)===(filters.salaryDisclosure==='disclosed'))
  );
  // The model receives the full selection. The run details read one page at a time.
  const all=args.aiModelId&&!args.resultPage;
  const page=args.resultPage??1;
  const rows=all?jobs:jobs.slice((page-1)*displayLimit,page*displayLimit);
  return {
    counts:{newJobs:jobs.length},from,to:new Date(now).toISOString(),
    jobs:rows.map(job=>({
      id:job.id,title:job.title,company:job.company,location:job.location,sourceName:job.sourceName??job.source,
      discoveredAt:job.discoveredAt,href:'/opportunities#opportunity='+encodeURIComponent(job.id)
    })),
    displayLimit:all?null:displayLimit
  };
}

/** @param {MailState} state @param {string[]} [mailTypes] */
function pendingMail(state,mailTypes){
  const messages=state.assistantData?.messages??[];
  const pending=messages.filter(m=>m.relevant&&!m.ignored&&m.status==='pending'&&(!mailTypes||mailTypes.includes(m.type)));
  /** @type {MailLink[]} */
  const mail=pending.slice(-displayLimit).reverse().map(m=>({
    id:m.id,subject:m.subject,type:m.type,href:'/mailbox?mail='+encodeURIComponent(m.id)
  }));
  return {messages,mail,count:pending.length};
}

/** @param {MailState} state @param {string[]} mailTypes */
export function mailSummary(state,mailTypes){
  const {count,mail}=pendingMail(state,mailTypes);
  return {counts:{mail:count},mail,mailTypes,displayLimit};
}

/**
 * Whole dates use the schedule's calendar. Timestamped events compare absolute instants.
 * @param {OverviewState} state @param {string} today @param {string} limitDate
 * @param {number} now @param {number} until
 * @returns {ScheduleLink[]}
 */
function dueItems(state,today,limitDate,now,until){
  /** @type {ScheduleLink[]} */
  const rows=[];
  for(const item of calendarEntries(state)){
    const {dueAt}=item;
    if(item.completed||!dueAt)continue;
    const byDay=plainDate.test(dueAt);
    if(!(byDay?dueAt<=limitDate:Date.parse(dueAt)<=until))continue;
    rows.push({
      id:item.id,title:item.title,dueAt,jobTitle:item.jobTitle??'',
      overdue:byDay?dueAt<today:Date.parse(dueAt)<now,
      href:'/organizer?calendar='+encodeURIComponent(item.id)
    });
  }
  return rows.sort((a,b)=>a.dueAt.localeCompare(b.dueAt));
}

/** @param {OverviewState} state @param {number} cutoff @returns {ApplicationLink[]} */
function pendingApplications(state,cutoff){
  /** @type {ApplicationLink[]} */
  const rows=[];
  if(!state.applications.length)return rows;
  for(const job of managedJobs(state)){
    const app=job.application;
    if(!app||app.status==='closed'||app.status==='offer'||!(Date.parse(app.updated_at)<cutoff))continue;
    rows.push({
      applicationId:app.id,title:job.title,company:job.company,updatedAt:app.updated_at,
      href:'/my-jobs?panel=records&application='+encodeURIComponent(app.id)
    });
  }
  return rows;
}

/**
 * @param {OverviewState} state @param {string} type @param {ReminderWindow} conditions
 * @param {number} now @param {string} timeZone
 */
export function reminderSummary(state,type,conditions,now,timeZone){
  const {messages,mail,count}=pendingMail(state);
  const today=dateKey(now,timeZone);
  const span=(conditions.reminderDays??7)*dayMs;
  const limitDate=new Date(Date.parse(today+'T00:00Z')+span).toISOString().slice(0,10);
  const due=type==='check_applications'?[]:dueItems(state,today,limitDate,now,now+span);
  const stale=type==='check_calendar'?[]:pendingApplications(state,now-(conditions.staleDays??7)*dayMs);
  const counts={dueSoon:due.length,overdue:due.filter(item=>item.overdue).length,mail:count,staleApplications:stale.length};
  const dueSoon=due.slice(0,displayLimit),staleApplications=stale.slice(0,displayLimit);
  if(type==='check_calendar'){
    return {counts:{dueSoon:counts.dueSoon,overdue:counts.overdue},dueSoon,reminderDays:conditions.reminderDays,displayLimit};
  }
  if(type==='check_applications'){
    return {counts:{staleApplications:counts.staleApplications},staleApplications,staleDays:conditions.staleDays,displayLimit};
  }
  const result={counts,dueSoon,mail,staleApplications,displayLimit};
  if(type==='daily_overview'){
    const newJobs=state.jobOpportunities.filter(job=>dateKey(Date.parse(job.discoveredAt),timeZone)===today).length;
    const newMail=messages.filter(m=>m.relevant&&!m.ignored&&m.syncedAt&&dateKey(Date.parse(m.syncedAt),timeZone)===today).length;
    return {...result,date:today,counts:{...counts,newJobs,newMail}};
  }
  return result;
}
