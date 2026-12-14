import {resumeHasDraft} from './resume-document-state.mjs';
import {journeyBlocked,journeyRecords,journeyProgressRecords} from './job-journey.mjs';
import {dayKey} from './calendar-client.mjs';
export const homeStages=[['following','关注'],['preparing','准备投递'],['applied','已投递'],['assessment','笔试'],['interview','面试'],['offer','Offer']];
export const homeLimits={jobs:6,events:4,mail:4,resumes:4,experiences:4};
export function managedJobUrl(row){return '/my-jobs?'+(row.opportunity?.id?'opportunity='+encodeURIComponent(row.opportunity.id):'job='+encodeURIComponent(row.workspace?.id??row.key?.slice(2)??''));}
const joined=(...parts)=>parts.filter(Boolean).join(' · ');
export function jobProgressSummary(row){
 const records=journeyProgressRecords(row.application),blocked=journeyBlocked(row.application);
 if(blocked){const record=records.findLast(event=>event.type==='journey'&&event.metadata?.outcome==='not_entered'&&event.metadata.stage_id===blocked.notEnteredFrom&&event.metadata.to_stage_id===blocked.id);return {text:'未进入'+blocked.label,record};}
 const record=records.at(-1);if(record)return {text:record.type==='start'?'进入准备投递':record.title||'已更新岗位进度',record};
 return {text:row.application?.next_action||row.plan?.nextAction||(journeyRecords(row.application).length?'—':'尚未记录进展'),record:null};
}
export const recentJobProgress=row=>jobProgressSummary(row).text;
export function scheduleDisplay(item,now=new Date()){
 if(!item.dueAt)return {time:'待定',date:'待安排'};
 const key=dayKey(item.dueAt),today=dayKey(now.toISOString()),tomorrow=new Date(now);tomorrow.setDate(tomorrow.getDate()+1);
 const localDate=new Date(key+'T00:00:00'),distance=Math.round((localDate-new Date(today+'T00:00:00'))/86400000);
 const date=key===today?'今天':key===dayKey(tomorrow.toISOString())?'明天':distance>1&&distance<7?'周'+['日','一','二','三','四','五','六'][localDate.getDay()]:Number(key.slice(5,7))+'月'+Number(key.slice(8));
 return {date,fullDate:key,time:item.dueAt.includes('T')?new Date(item.dueAt).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}):'全天'};
}
export function projectHome(values){
 const {career,profile,resumes,workbench}=values;
 const jobs=career?.jobs?.map(row=>{const summary=jobProgressSummary(row);return {...row,id:row.key,type:row.application?.status??'following',stage:({closed:'已结束',...Object.fromEntries(homeStages)})[row.application?.status??'following']??'未知进度',city:row.location||'地点未说明',next:summary.text,progressRecordedAt:summary.record?.occurred_at??null,blocked:!!journeyBlocked(row.application),href:managedJobUrl(row)};})??null;
 const events=career?.calendar?.filter(e=>!e.completed).toSorted((a,b)=>(a.dueAt?0:1)-(b.dueAt?0:1)||String(a.dueAt??'').localeCompare(String(b.dueAt??''))).map(e=>({...e,...scheduleDisplay(e),company:e.jobTitle||'',href:'/organizer?calendar='+encodeURIComponent(e.id)}))??null;
 let library=resumes?(resumes.library?.items??[]).map(r=>({...r,version:r.savedAt?'v'+r.revision:'草稿',status:resumeHasDraft(r)?'有未保存的修改':r.savedAt?'已保存版本':'待完善草稿',href:'/resume?resume='+encodeURIComponent(r.id)})):null;
 if(resumes&&!resumes.library&&resumes.legacyAvailable&&career){library=[];const general=career.career?.generalResume;if(general?.variant||general?.resumeEditorDraft)library.push({id:'legacy-general',name:'通用简历',version:'已有草稿',status:'原有简历资料',href:'/resume'});for(const row of jobs??[])if(row.workspace?.variant||row.workspace?.resumeEditorDraft)library.push({id:'legacy-'+row.workspace.id,name:row.title+'简历',version:'已有草稿',status:'原有岗位简历',href:'/resume?job='+encodeURIComponent(row.workspace.id)});if(!library.length)library=(resumes.history??[]).map(r=>({...r,version:'历史版本',status:'已保存的投递版本',href:'/resume'}));}
 const experiences=profile?.profile?.experiences?.map(x=>({...x,name:x.title||'未命名经历',detail:joined(x.resumeDetails?.institution??x.organization,x.resumeDetails?.role??x.role,[x.resumeDetails?.start,x.resumeDetails?.end].filter(Boolean).join(' — ')),facts:[...(x.facts??[]),...(profile.profile.evidence??[]).filter(f=>f.experienceId===x.id)],href:'/profile?panel=experience'}))??null;
 const mail=workbench?.messages?.filter(m=>m.relevant&&!m.ignored&&m.status==='pending').toSorted((a,b)=>String(b.receivedAt??b.syncedAt??'').localeCompare(String(a.receivedAt??a.syncedAt??''))).map(m=>({...m,title:m.subject||'无主题邮件',summary:m.bodyPreview||'',company:m.sender||'发件人未说明',displayStatus:'待确认',href:'/mailbox?mail='+encodeURIComponent(m.id)}))??null;
 return {jobs,events,resumes:library,experiences,mail,mailConnected:workbench?workbench.accounts?.some(a=>a.active!==false):null,closed:jobs?.filter(j=>j.type==='closed')??[]};
}
