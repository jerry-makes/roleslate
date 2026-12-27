// @ts-check
import {careerJob,editCareerItem,validateCareer,emptyCareer} from './career-management.mjs';
import {journeyPlan,journeyLabels} from './public/job-journey.mjs';
import {stageTime,sameJob} from './public/stage-time.mjs';
/**
 * @typedef {import('../ui/src/journey-contract.ts').Application} Application
 * @typedef {import('../ui/src/journey-contract.ts').StageTimeChange} Change
 * @typedef {import('./public/stage-time.mjs').Binding} Binding
 * @typedef {import('./public/stage-time.mjs').Todo & {
 *   type?:string, title:string, note?:string, sourceMailId?:string, stageTimeOnly?:boolean,
 *   timeHistory?:{from:string|null,to:string|null,changedAt:string,source?:string,mailId?:string}[]
 * }} Todo
 * @typedef {{todos:Todo[],stageTimeLinks?:Binding[]}} Career
 * @typedef {{applications:(Application & {id:string,job_workspace_id?:string})[],
 *   workspaces:{id:string,origin_opportunity_id?:string|null}[],
 *   jobOpportunities:{id:string,metadata?:{workspaceId?:string|null}}[],career?:Career}} State
 * @typedef {{id:string,applicationId?:string|null,todoId?:string,receivedAt:string}} Mail
 * @typedef {{source?:string,mail?:Mail|null,now?:string}} SaveOptions
 */
const invalid=()=>{throw Error('invalid_career_input');};
/** @param {string|null} value */
export function validMinute(value){if(value===null)return null;if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:(?:00)(?:\.000)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value.slice(0,10)+'T00:00Z').toISOString().slice(0,10)!==value.slice(0,10))invalid();return new Date(value).toISOString();}

// Keep the previous mail watermark when replaying the same time from an older
// message. A manual correction must also survive a replay of its source mail.
/**
 * @param {Binding | undefined} link
 * @param {Mail | null} mail
 * @param {string} jobKey
 * @param {string} stageId
 * @param {string} todoId
 * @param {string} source
 * @param {boolean} changed
 * @returns {Binding}
 */
function bindTime(link,mail,jobKey,stageId,todoId,source,changed){
 if(mail&&link&&!changed&&(Date.parse(mail.receivedAt)<Date.parse(link.lastReceivedAt??'')||
    link.lastSource==='manual'&&link.lastMailId===mail.id))return link;
 return {
  jobKey,stageId,todoId,lastSource:source,
  ...(link?.lastReceivedAt?{lastReceivedAt:link.lastReceivedAt,lastMailId:link.lastMailId}:{}),
  ...(mail?{lastReceivedAt:mail.receivedAt,lastMailId:mail.id}:{})
 };
}

/**
 * @param {import('./career-storage').State} state
 * @param {string} jobKey
 * @param {Change[]} changes
 * @param {SaveOptions} [options]
 * @returns {import('./career-storage').CareerRecords}
 */
export function saveStageTimes(state,jobKey,changes,{source='manual',mail=null,now=new Date().toISOString()}={}){
 if(!Array.isArray(changes)||changes.length>100||new Set(changes.map(c=>c?.stageId)).size!==changes.length)invalid();
 const row=careerJob(state,jobKey);
 const stages=journeyLabels(journeyPlan(row.application));
 /** @type {import('./career-storage').CareerRecords} */
 let career=state.career??emptyCareer();
 for(const c of changes){
  if(!c||Object.keys(c).some(k=>!['stageId','value','todoId','expectedVersion','expectedTodoRevision'].includes(k)))invalid();
  const stage=stages.find(n=>n.id===c.stageId);
  if(!stage||!['assessment','interview'].includes(stage.type))return invalid();
  const current=stageTime(career,row,stage.id);
  if(c.expectedVersion!==current.version)throw Error('career_revision_conflict');
  const value=validMinute(c.value);
  const previous=c.todoId?career.todos.find(t=>t.id===c.todoId):
   current.todoId?career.todos.find(t=>t.id===current.todoId):null;
  if(previous&&(!sameJob(previous,row)||previous.type!==stage.type||
    previous.stageId&&previous.stageId!==stage.id||previous.timePurpose==='deadline'))invalid();
  if(c.todoId&&previous&&!current.candidates.some(t=>t.id===previous.id)&&
    c.expectedTodoRevision!==previous.revision)throw Error('career_revision_conflict');
  if(c.todoId&&!previous||current.ambiguous&&!previous)invalid();
  const link=current.link;
  if(mail&&value!==current.value&&(
    link?.lastReceivedAt&&Date.parse(mail.receivedAt)<Date.parse(link.lastReceivedAt)||
    link?.lastSource==='manual'&&link.lastMailId===mail.id))throw Error('mail_time_stale');
  if(!previous&&value===null)continue;

  let changed=false;
  let item;
  if(!previous||previous.dueAt!==value||previous.stageId!==stage.id){
   changed=true;
   career=editCareerItem({...state,career},'todos',{
    operation:'save',...(previous?{id:previous.id,expectedRevision:previous.revision}:{}),
    title:previous?.title??stage.label+'时间',note:previous?.note??'',jobKey,
    type:stage.type,stageId:stage.id,dueAt:value
   },now);
   // editCareerItem either replaces this ID or appends one record, or throws.
   item=/** @type {import('./career-storage').Task} */ (previous?career.todos.find(t=>t.id===previous.id):career.todos.at(-1));
   item.timePurpose='start';
   item.stageTimeOnly=previous?.stageTimeOnly??!previous;
   item.timeHistory=[...(previous?.timeHistory??[]),{
    from:previous?.dueAt??null,to:value,changedAt:now,source,...(mail?{mailId:mail.id}:{})
   }];
   if(mail&&!item.sourceMailId)item.sourceMailId=mail.id;
  }else item=previous;
  const binding=bindTime(link,mail,jobKey,stage.id,item.id,source,changed);
  career={...career,stageTimeLinks:[
   ...(career.stageTimeLinks??[]).filter(l=>l.jobKey!==jobKey||l.stageId!==stage.id),binding
  ]};
 }
 return validateCareer(career);
}

/** @param {State} state @param {Pick<Mail,'applicationId'|'todoId'>} mail */
export function mailStages(state,mail){
 const app=state.applications.find(a=>a.id===mail.applicationId),w=state.workspaces.find(w=>w.id===app?.job_workspace_id);if(!app||!w)return{stages:[],linkedTodoRevision:null};
 const opportunity=state.jobOpportunities.find(job=>job.id===w.origin_opportunity_id||job.metadata?.workspaceId===w.id);
 // A linked email still owns its historical stage references after the job is removed from tracking.
 const jobKey=opportunity?'o:'+opportunity.id:'w:'+w.id,row={key:jobKey,opportunity,workspace:w};
 return{jobKey,linkedTodoRevision:state.career?.todos.find(t=>t.id===mail.todoId)?.revision??null,stages:journeyLabels(journeyPlan(app)).filter(n=>['assessment','interview'].includes(n.type)).map(n=>({...n,time:stageTime(state.career,row,n.id)}))};
}
/**
 * @param {import('./career-storage').State} state
 * @param {Mail} mail
 * @param {{stageId:string,type:string,timePurpose:string,dueAt:string,timeVersion:string,todoRevision?:number}} args
 */
export function saveMailStageTime(state,mail,args){
 const context=mailStages(state,mail),stage=context.stages.find(n=>n.id===args.stageId);if(!stage||stage.type!==args.type||args.timePurpose!=='start'||typeof args.dueAt!=='string'||!Number.isFinite(Date.parse(mail.receivedAt)))throw Error('assistant_invalid_input');
 const old=state.career?.todos.find(t=>t.id===mail.todoId),todoId=stage.time.todoId??old?.id??null;
 return saveStageTimes(state,/** @type {string} */ (context.jobKey),[{stageId:stage.id,value:args.dueAt,todoId,expectedVersion:args.timeVersion,expectedTodoRevision:args.todoRevision}],{source:'mail',mail});
}
