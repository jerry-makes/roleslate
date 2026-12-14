import {careerJob,editCareerItem,validateCareer,emptyCareer} from './career-management.mjs';
import {journeyPlan,journeyLabels} from './public/job-journey.mjs';
import {stageTime,sameJob} from './public/stage-time.mjs';
const invalid=()=>{throw Error('invalid_career_input');};
export function validMinute(value){if(value===null)return null;if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:(?:00)(?:\.000)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value.slice(0,10)+'T00:00Z').toISOString().slice(0,10)!==value.slice(0,10))invalid();return new Date(value).toISOString();}
export function saveStageTimes(state,jobKey,changes,{source='manual',mail=null,now=new Date().toISOString()}={}){
 if(!Array.isArray(changes)||changes.length>100||new Set(changes.map(c=>c?.stageId)).size!==changes.length)invalid();
 const row=careerJob(state,jobKey),stages=journeyLabels(journeyPlan(row.application));let career=state.career??emptyCareer();
 for(const c of changes){
  if(!c||Object.keys(c).some(k=>!['stageId','value','todoId','expectedVersion','expectedTodoRevision'].includes(k)))invalid();
  const stage=stages.find(n=>n.id===c.stageId);if(!stage||!['assessment','interview'].includes(stage.type))invalid();
  const current=stageTime(career,row,stage.id);if(c.expectedVersion!==current.version)throw Error('career_revision_conflict');const value=validMinute(c.value);
  let old=c.todoId?career.todos.find(t=>t.id===c.todoId):current.todoId?career.todos.find(t=>t.id===current.todoId):null;
  if(old&&(!sameJob(old,row)||old.type!==stage.type||old.stageId&&old.stageId!==stage.id||old.timePurpose==='deadline'))invalid();
  if(c.todoId&&old&&!current.candidates.some(t=>t.id===old.id)&&c.expectedTodoRevision!==old.revision)throw Error('career_revision_conflict');
  if(c.todoId&&!old||current.ambiguous&&!old)invalid();
  const link=current.link;if(mail&&value!==current.value&&(link?.lastReceivedAt&&Date.parse(mail.receivedAt)<Date.parse(link.lastReceivedAt)||link?.lastSource==='manual'&&link.lastMailId===mail.id))throw Error('mail_time_stale');
  if(!old&&value===null)continue;
  const changed=!old||old.dueAt!==value||old.stageId!==stage.id;
  if(changed){career=editCareerItem({...state,career},'todos',{operation:'save',...(old?{id:old.id,expectedRevision:old.revision}:{}),title:old?.title??stage.label+'时间',note:old?.note??'',jobKey,type:stage.type,stageId:stage.id,dueAt:value},now);
   const item=old?career.todos.find(t=>t.id===old.id):career.todos.at(-1);item.timePurpose='start';item.stageTimeOnly=old?.stageTimeOnly??!old;item.timeHistory=[...(old?.timeHistory??[]),{from:old?.dueAt??null,to:value,changedAt:now,source,...(mail?{mailId:mail.id}:{})}];if(mail&&!item.sourceMailId)item.sourceMailId=mail.id;old=item;
  }
  const preserveMailEvidence=mail&&link&&!changed&&(Date.parse(mail.receivedAt)<Date.parse(link.lastReceivedAt??'')||link.lastSource==='manual'&&link.lastMailId===mail.id);
  const binding=preserveMailEvidence?link:{jobKey,stageId:stage.id,todoId:old.id,lastSource:source,...(link?.lastReceivedAt?{lastReceivedAt:link.lastReceivedAt,lastMailId:link.lastMailId}:{}),...(mail?{lastReceivedAt:mail.receivedAt,lastMailId:mail.id}:{})};
  career={...career,stageTimeLinks:[...(career.stageTimeLinks??[]).filter(l=>l.jobKey!==jobKey||l.stageId!==stage.id),binding]};
 }
 return validateCareer(career);
}
export function mailStages(state,mail){
 const app=state.applications.find(a=>a.id===mail.applicationId),w=state.workspaces.find(w=>w.id===app?.job_workspace_id);if(!app||!w)return{stages:[],linkedTodoRevision:null};
 const opportunity=state.jobOpportunities.find(job=>job.id===w.origin_opportunity_id||job.metadata?.workspaceId===w.id);
 // A linked email still owns its historical stage references after the job is removed from tracking.
 const jobKey=opportunity?'o:'+opportunity.id:'w:'+w.id,row={key:jobKey,opportunity,workspace:w};
 return{jobKey,linkedTodoRevision:state.career?.todos.find(t=>t.id===mail.todoId)?.revision??null,stages:journeyLabels(journeyPlan(app)).filter(n=>['assessment','interview'].includes(n.type)).map(n=>({...n,time:stageTime(state.career,row,n.id)}))};
}
export function saveMailStageTime(state,mail,args){
 const context=mailStages(state,mail),stage=context.stages.find(n=>n.id===args.stageId);if(!stage||stage.type!==args.type||args.timePurpose!=='start'||typeof args.dueAt!=='string'||!Number.isFinite(Date.parse(mail.receivedAt)))throw Error('assistant_invalid_input');
 const old=state.career?.todos.find(t=>t.id===mail.todoId),todoId=stage.time.todoId??old?.id??null;
 return saveStageTimes(state,context.jobKey,[{stageId:stage.id,value:args.dueAt,todoId,expectedVersion:args.timeVersion,expectedTodoRevision:args.todoRevision}],{source:'mail',mail});
}
