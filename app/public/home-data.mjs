// @ts-check
import {resumeHasDraft} from './resume-document-state.mjs';
import {journeyBlocked,journeyRecords,journeyProgressRecords} from './job-journey.mjs';
import {dayKey} from './stage-time.mjs';
/** @typedef {import('../../ui/src/home-contract.ts').HomeSources} HomeSources */
/** @typedef {import('../../ui/src/home-contract.ts').FollowedJob} FollowedJob */
/** @typedef {import('../../ui/src/home-contract.ts').HomeEvent} HomeEvent */
/** @typedef {import('../../ui/src/home-contract.ts').ResumeCard} ResumeCard */
/** @type {[string,string][]} */
export const homeStages=[['following','关注'],['preparing','准备投递'],['applied','已投递'],['assessment','笔试'],['interview','面试'],['offer','Offer']];
export const homeLimits={jobs:6,events:4,mail:4,resumes:4,experiences:4};
/** @param {FollowedJob} row */
export function managedJobUrl(row){return '/my-jobs?'+(row.opportunity?.id?'opportunity='+encodeURIComponent(row.opportunity.id):'job='+encodeURIComponent(row.workspace?.id??row.key?.slice(2)??''));}
/** @param {...(string|undefined)} parts */
const joined=(...parts)=>parts.filter(Boolean).join(' · ');
/** @param {FollowedJob} row */
export function jobProgressSummary(row){
 const records=journeyProgressRecords(row.application),blocked=journeyBlocked(row.application);
 if(blocked){const record=records.findLast(event=>event.type==='journey'&&event.metadata?.outcome==='not_entered'&&event.metadata.stage_id===blocked.notEnteredFrom&&event.metadata.to_stage_id===blocked.id);return {text:'未进入'+blocked.label,record};}
 const record=records.at(-1);if(record)return {text:record.type==='start'?'进入准备投递':record.title||'已更新岗位进度',record};
 return {text:row.application?.next_action||row.plan?.nextAction||(journeyRecords(row.application).length?'—':'尚未记录进展'),record:null};
}
/** @param {FollowedJob} row */
export const recentJobProgress=row=>jobProgressSummary(row).text;
/** @param {HomeEvent} item */
export function scheduleDisplay(item,now=new Date()){
 if(!item.dueAt)return {time:'待定',date:'待安排'};
 const key=dayKey(item.dueAt),today=dayKey(now.toISOString()),tomorrow=new Date(now);tomorrow.setDate(tomorrow.getDate()+1);
 const localDate=new Date(key+'T00:00:00'),distance=Math.round((localDate.getTime()-new Date(today+'T00:00:00').getTime())/86400000);
 const date=key===today?'今天':key===dayKey(tomorrow.toISOString())?'明天':distance>1&&distance<7?'周'+['日','一','二','三','四','五','六'][localDate.getDay()]:Number(key.slice(5,7))+'月'+Number(key.slice(8));
 return {date,fullDate:key,time:item.dueAt.includes('T')?new Date(item.dueAt).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}):'全天'};
}

/** @param {FollowedJob} row */
function jobView(row){
 const summary=jobProgressSummary(row);
 const type=row.application?.status??'following';
 /** @type {Record<string,string>} */
 const labels={closed:'已结束',...Object.fromEntries(homeStages)};
 return {
  ...row,id:row.key,type,stage:labels[type]??'未知进度',city:row.location||'地点未说明',
  next:summary.text,progressRecordedAt:summary.record?.occurred_at??null,
  blocked:!!journeyBlocked(row.application),href:managedJobUrl(row)
 };
}

/** @param {HomeSources['career']} career */
function appointments(career){
 return career?.calendar?.filter(item=>!item.completed)
  .toSorted((a,b)=>(a.dueAt?0:1)-(b.dueAt?0:1)||String(a.dueAt??'').localeCompare(String(b.dueAt??'')))
  .map(item=>({...item,...scheduleDisplay(item),company:item.jobTitle||'',
   href:'/organizer?calendar='+encodeURIComponent(item.id)}))??null;
}

// A present, empty library must not resurrect former application copies.
/**
 * @param {HomeSources['resumes']} resumes
 * @param {HomeSources['career']} career
 * @param {ReturnType<typeof jobView>[]|null} jobs
 * @returns {ResumeCard[]|null}
 */
function resumeCards(resumes,career,jobs){
 if(!resumes)return null;
 if(resumes.library||!resumes.legacyAvailable||!career){
  // A saved version can have a newer draft. Keep that card, omit draft-only entries.
  return (resumes.library?.items??[]).filter(item=>item.savedAt).map(item=>({
   ...item,version:'v'+item.revision,
   status:resumeHasDraft(item)?'有未保存的修改':'已保存版本',
   href:'/resume?resume='+encodeURIComponent(item.id)
  }));
 }
 /** @type {ResumeCard[]} */
 const cards=[];
 const general=career.career?.generalResume;
 if(general?.variant||general?.resumeEditorDraft){
  cards.push({id:'legacy-general',name:'通用简历',version:'已有草稿',status:'原有简历资料',href:'/resume'});
 }
 for(const row of jobs??[]){
  const workspace=row.workspace;
  if(workspace?.variant||workspace?.resumeEditorDraft){
   cards.push({id:'legacy-'+workspace.id,name:row.title+'简历',version:'已有草稿',
    status:'原有岗位简历',href:'/resume?job='+encodeURIComponent(workspace.id)});
  }
 }
 if(cards.length)return cards;
 return (resumes.history??[]).map(item=>({...item,version:'历史版本',status:'已保存的投递版本',href:'/resume'}));
}

/** @param {HomeSources['profile']} source */
function experienceCards(source){
 const profile=source?.profile;
 return profile?.experiences?.map(item=>{
  const resume=item.resumeDetails;
  const period=[resume?.start,resume?.end].filter(Boolean).join(' — ');
  return {
   ...item,name:item.title||'未命名经历',
   detail:joined(resume?.institution??item.organization,resume?.role??item.role,period),
   facts:[...(item.facts??[]),...(profile.evidence??[]).filter(f=>f.experienceId===item.id)],
   href:'/profile?panel=experience'
  };
 })??null;
}

/** @param {HomeSources['workbench']} workbench */
function pendingMail(workbench){
 return workbench?.messages?.filter(item=>item.relevant&&!item.ignored&&item.status==='pending')
  .toSorted((a,b)=>String(b.receivedAt??b.syncedAt??'').localeCompare(String(a.receivedAt??a.syncedAt??'')))
  .map(item=>({...item,title:item.subject||'无主题邮件',summary:item.bodyPreview||'',
   company:item.sender||'发件人未说明',displayStatus:'待确认',href:'/mailbox?mail='+encodeURIComponent(item.id)}))??null;
}

/** @param {HomeSources} values */
export function projectHome({career,profile,resumes,workbench}){
 const jobs=career?.jobs?.map(jobView)??null;
 return {
  jobs,events:appointments(career),resumes:resumeCards(resumes,career,jobs),
  experiences:experienceCards(profile),mail:pendingMail(workbench),
  mailConnected:workbench?workbench.accounts?.some(a=>a.active!==false):null,
  closed:jobs?.filter(job=>job.type==='closed')??[]
 };
}
