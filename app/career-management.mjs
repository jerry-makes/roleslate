// @ts-check
/**
 * @typedef {import('./career-storage').CareerRecords} Records
 * @typedef {import('./career-storage').State} State
 * @typedef {import('./career-storage').ItemEdit} Edit
 * @typedef {import('./career-storage').LinkedJob} Job
 * @typedef {import('./career-storage').Task} Task
 * @typedef {import('./career-storage').Note} Note
 * @typedef {import('../ui/src/career-contract').CareerState} Projection
 * @typedef {import('./resume-editor-contract').EditableVariant} Variant
 */
// Local user-authored management data. Never included in AI inputs.
import {notePosition,NOTE_TEXT_LIMIT} from './note-contract.mjs';
import {fail,text,due,noteAppearance} from './career-fields.mjs';
import {TARGET_ROLE_LIMIT} from './public/profile-fields.mjs';
import {randomUUID} from 'node:crypto';
import {binding,projectManagedJobs,projectCalendar} from './career-read-model.mjs';
import {availableResumeFacts,generationInput,variantFromSelection} from './resume-variant.mjs';
import {digest, SCHEDULE_TYPES, validateCareer} from './career-records.mjs';
export {digest, SCHEDULE_TYPES, validateCareer};
import {journeyPlan} from './public/job-journey.mjs';
/** @param {string} value */
const linkedNote=value=>{text(value,NOTE_TEXT_LIMIT);return value;};
/** @returns {Records} */
export const emptyCareer=()=>({todos:[],notes:[],resumes:[],resumeLinks:[]});
export {NOTE_ICONS} from './note-contract.mjs';
export {noteAppearance};
/** @param {Projection} state @param {{includeRemoved?:boolean}} [options] */
export function managedJobs(state,options={}){
  return projectManagedJobs(state,options,digest);
}
/** @param {Projection} state @param {string} key */
export function careerJob(state,key){
  /** @type {Job|undefined} */
  let row=managedJobs(state).find(row=>row.key===key);if(!row&&typeof key==='string'&&key.startsWith('o:')){const opportunity=state.jobOpportunities.find(j=>j.id===key.slice(2));if(opportunity)row={key,opportunity,workspace:state.workspaces.find(w=>w.id===opportunity.metadata.workspaceId)??null,title:opportunity.title,company:opportunity.company};}if(!row)throw Error('career_job_not_found');return row;}
export {binding};
/** @param {{jobOpportunityId?:string|null, workspaceId?:string|null}} record @param {Job} row */
export const belongsTo=(record,row)=>record.jobOpportunityId&&record.jobOpportunityId===row.opportunity?.id||record.workspaceId&&record.workspaceId===row.workspace?.id;
/** @param {State} state @param {"notes"|"todos"} kind @param {Edit} input */
export function editCareerItem(state,kind,input,now=new Date().toISOString()){
  if(!['notes','todos'].includes(kind)||!input||!['save','delete','appearance','to_todo'].includes(input.operation))fail();
  const data=structuredClone(state.career??emptyCareer());
  /** @type {import('./career-storage').DraftItem|undefined} */
  const old=data[kind].find(row=>row.id===input.id);
  if(input.id&&!old)throw Error('career_item_not_found');
  if(old&&input.expectedRevision!==old.revision)throw Error('career_revision_conflict');
  if(input.operation==='to_todo'){
    if(kind!=='notes'||!old)fail();if(data.todos.some(row=>row.sourceNoteId===old.id))return data;
    const linked=input.jobKey?binding(careerJob(state,input.jobKey)):input.jobKey===null?binding(null):{jobOpportunityId:old.jobOpportunityId,workspaceId:old.workspaceId,jobTitle:old.jobTitle};
    const originalTitle=/** @type {Note} */ (old).text.split(/\r?\n/,1)[0].slice(0,100);
    const remainder=/** @type {Note} */ (old).text.slice(originalTitle.length).replace(/^(?:\r\n|\n)/,'');
    const todo={id:randomUUID(),revision:1,...linked,title:text(input.title||originalTitle,200,true),note:Object.hasOwn(input,'note')?linkedNote(input.note??''):remainder,dueAt:due(input.dueAt),completed:false,type:input.type??'todo',sourceNoteId:old.id,createdAt:now,updatedAt:now};data.todos.push(todo);return validateCareer(data);
  }
  if(input.operation==='appearance'){
    if(kind!=='notes'||!old)fail();const appearance=noteAppearance({...noteAppearance(old.appearance),...input.appearance});
    data.notes=data.notes.map(row=>row.id===old.id?{...row,appearance,revision:row.revision+1,updatedAt:now}:row);return validateCareer(data);
  }
  if(input.operation==='delete'){if(!old)fail();/** @type {Record<'notes'|'todos',(Note|Task)[]>} */ (data)[kind]=data[kind].filter(row=>row.id!==old.id);return data;}
  // Preserve a historical association when its job has been removed; never reinterpret its ID.
  const linked=input.jobKey?binding(careerJob(state,input.jobKey)):input.jobKey===null?binding(null):old?binding({opportunity:old.jobOpportunityId?{id:old.jobOpportunityId}:null,workspace:old.workspaceId?{id:old.workspaceId}:null,title:old.jobTitle}):binding(null);
  /** @type {import("./career-storage").DraftItem} */
  const item={id:old?.id??randomUUID(),revision:(old?.revision??0)+1,...linked,createdAt:old?.createdAt??now,updatedAt:now};
  if(kind==='notes'){item.text=text(input.text,NOTE_TEXT_LIMIT,true);const index=data.notes.length;const appearance=input.appearance??old?.appearance??notePosition(index);
    item.appearance=noteAppearance(old?.appearance?.name?{name:old.appearance.name,...appearance}:appearance);}
  else{item.title=text(input.title,200,true);item.note=old?.sourceNoteId?linkedNote(input.note??''):text(input.note??'',2000);item.dueAt=due(input.dueAt);item.completed=input.completed??old?.completed??false;item.type=input.type??old?.type??'todo';for(const k of /** @type {const} */ (['sourceNoteId','sourceResumeId','sourceMailId']))if(old?.[k])item[k]=old[k];if(input.sourceResumeId){if(!data.resumes.some(r=>r.id===input.sourceResumeId))fail();item.sourceResumeId=input.sourceResumeId;}if(typeof item.completed!=='boolean')fail();}
  if(kind==='todos'){
    for(const key of /** @type {const} */ (['stageTimeOnly','timePurpose','timeHistory']))if(old?.[key]!==undefined)/** @type {Record<typeof key,typeof old[typeof key]>} */ (item)[key]=structuredClone(old[key]);
    if(old&&old.dueAt!==item.dueAt&&old.timeHistory){item.timeHistory=[...old.timeHistory,{from:/** @type {Task} */ (old).dueAt,to:/** @type {Task} */ (item).dueAt,changedAt:now,source:'calendar'}];if(data.stageTimeLinks)data.stageTimeLinks=data.stageTimeLinks.map(l=>l.todoId===old.id?{...l,lastSource:'manual'}:l);}
    /** @type {string|null|undefined} */ let stageId=input.stageId??old?.stageId;
    if(input.stageId===undefined&&old&&(item.workspaceId!==old.workspaceId||item.jobOpportunityId!==old.jobOpportunityId||item.type!==old.type))stageId=null;
    if(stageId){const job=managedJobs(state,{includeRemoved:true}).find(row=>belongsTo(item,row)),app=job?.application,node=[...journeyPlan(app),...(app?.archived_stages??[])].find(n=>n.id===stageId);if(!job||!node||!['assessment','interview'].includes(node.type)||node.type!==item.type)fail();item.stageId=stageId;}
  }
  // The selected branch filled either the note or the task above. The
  // persistent validator checks the completed row before returning it.
  /** @type {Record<'notes'|'todos',import('./career-storage').DraftItem[]>} */ (data)[kind]=old?data[kind].map(row=>row.id===old.id?item:row):[...data[kind],item];return validateCareer(data);
}
// Read projections, not copies of Application progress. Calendar-only changes never rewrite its history.
/** @param {Projection} state */
export function calendarEntries(state){
  return projectCalendar(state,state.career??emptyCareer(),digest);
}
/** @param {import("./career-storage").ResourceState} state @param {string} key @param {string|null} [stageId] @param {string|null} [mailId] */
export function careerResources(state,key,stageId=null,mailId=null){
  const row=careerJob(state,key),app=row.application??state.applications.find(a=>a.job_workspace_id===row.workspace?.id),assistant=state.assistantData??{accounts:[],messages:[]};
  if(stageId!==null&&(typeof stageId!=='string'||!/^[-a-zA-Z0-9_]{1,100}$/.test(stageId)))fail();
  const stage=[...journeyPlan(app),...(app?.archived_stages??[])].find(n=>n.id===stageId);
  const messages=assistant.messages.filter(m=>app&&m.applicationId===app.id),selected=mailId?messages.find(m=>m.id===mailId):null;if(mailId&&!selected)fail();
  const accounts=assistant.accounts.filter(a=>a.active),connection=!accounts.length?'not_connected':accounts.some(a=>a.lastStatus==='connected'||a.lastStatus==='syncing')?'ready':'needs_attention';
  const entries=calendarEntries(state).filter(item=>belongsTo(item,row));
  return{jobKey:key,stageKnown:!!stage,stage:stage?{id:stage.id,type:stage.type}:null,mail:{connection,messages:messages.map(m=>({id:m.id,subject:m.subject,sender:m.sender??'',receivedAt:m.receivedAt??null,type:m.type,status:m.status})),...(selected?{selected:{id:selected.id,subject:selected.subject,sender:selected.sender??'',body:selected.body,receivedAt:selected.receivedAt??null}}:{})},schedules:stage?entries.filter(item=>item.stageId===stage.id):[],unassignedSchedules:stage?entries.filter(item=>!item.stageId&&item.type===stage.type):[]};
}
/** @param {State} state @param {Edit} input */
export function editCalendarEntry(state,input){
  const row=calendarEntries(state).find(r=>r.id===input.id);if(!row)throw Error('career_item_not_found');
  if(row.sourceVersion!==input.sourceVersion)throw Error('career_revision_conflict');
  if(!['save','delete'].includes(input.operation))fail();
  if(row.origin==='todo')return editCareerItem(state,'todos',{...input,id:row.recordId,expectedRevision:Number(row.sourceVersion)});
  const career=structuredClone(state.career??emptyCareer());
  const override={id:row.id,sourceVersion:/** @type {string} */ (row.sourceSignature),title:text(input.title??row.title,200,true),note:text(input.note??row.note,2000),dueAt:due(input.dueAt===undefined?row.dueAt:input.dueAt),type:input.type??row.type,completed:input.completed??row.completed,hidden:input.operation==='delete'};
  career.calendarOverrides=[...(career.calendarOverrides??[]).filter(o=>o.id!==row.id),override];return validateCareer(career);
}
/** @param {Variant} variant */
export function resumeContent(variant){return structuredClone({language:variant.language,basics:variant.basics,targetRole:variant.targetRole,
  ...(variant.presentation?{presentation:variant.presentation}:{}),...(variant.summary?{summary:variant.summary}:{}),...(variant.editorVersion===2?{editorVersion:2,manualEntries:variant.manualEntries??[]}:{}),
  experiences:variant.experiences.filter(row=>!variant.presentation?.hiddenExperienceIds?.includes(row.experienceId)).map(row=>({title:row.title,kind:row.kind,resumeDetails:row.resumeDetails,bullets:row.bullets.map(b=>({text:b.text}))})),skills:variant.skills.filter(s=>!variant.presentation?.hiddenSkillIds?.includes(s.id)).map(s=>({name:s.name})),certificates:variant.certificates??[]});}
/** @param {{career?:Pick<Records,"resumes">,jobOpportunities:{id:string}[]}} state @param {{id:string,confirmed_job_text:string,company?:string,title?:string,origin_opportunity_id?:string|null,scope?:string,variant?:Variant|null,origin_opportunity_version?:number|null}} workspace @param {string} [name] */
export function archiveResume(state,workspace,name){
  const variant=workspace.variant;if(!variant)throw Error('variant_required');
  const content=resumeContent(variant),contentHash=digest(JSON.stringify(content));
  const general=workspace.scope==='general',jdHash=general?null:digest(workspace.confirmed_job_text);
  const existing=(state.career??emptyCareer()).resumes.find(row=>row.workspaceId===workspace.id&&row.sourceVariantId===variant.id&&row.sourceVariantRevision===variant.revision&&row.contentHash===contentHash&&row.jdHash===jdHash);
  if(existing)return existing;
  const now=new Date().toISOString();return {id:randomUUID(),revision:1,...(general?{scope:'general',workspaceId:null,jobOpportunityId:null,jobTitle:''}:binding({workspace,opportunity:state.jobOpportunities.find(row=>row.id===workspace.origin_opportunity_id),title:workspace.title,company:workspace.company})),name:text(name||(general?'通用简历':workspace.title+' · 简历'),200,true),content,contentHash,
    sourceVariantId:variant.id,sourceVariantRevision:variant.revision,variantSnapshot:structuredClone(variant),opportunityVersion:workspace.origin_opportunity_version??null,
    jdHash,jobText:general?null:workspace.confirmed_job_text,analysisId:variant.analysisId??null,createdAt:now,updatedAt:now};
}
/** @param {import("./resume-variant-contract").Profile} profile @param {{confirmed_job_text:string,variant?:{revision:number}}} workspace @param {{targetRole?:string,experienceIds?:string[],skillIds?:string[]}} [options] */
export function factualDraft(profile,workspace,options={}){
  const facts=availableResumeFacts(profile);if(!facts.length)throw Error('no_active_evidence');
  if(!options||Object.keys(options).some(k=>!['experienceIds','skillIds','targetRole'].includes(k)))fail();
  const input=generationInput(profile,[]);
  const select=/** @template {{id:string}} T @param {string[]} ids @param {T[]} allowed @returns {T[]} */ (ids,allowed)=>{if(!Array.isArray(ids)||new Set(ids).size!==ids.length||ids.some(id=>!allowed.some(row=>row.id===id)))fail();return ids.map(id=>/** @type {T} */ (allowed.find(row=>row.id===id)));};
  const experiences=options.experienceIds===undefined?facts:select(options.experienceIds,facts);if(!experiences.length)fail();
  const skills=options.skillIds===undefined?input.skills:select(options.skillIds,input.skills);
  const selection={experience_selections:experiences.map(row=>({experience_id:row.id,bullet_groups:row.evidence.map(fact=>({evidence_ids:[fact.id]}))})),skill_ids:skills.map(row=>row.id)};
  // Existing generator's factual rendering; no model and no invented analysis.
  const variant=variantFromSelection(profile,{jdText:workspace.confirmed_job_text,committedAnalysis:{analysisId:null}},selection,input);
  return {...variant,...(options.targetRole!==undefined?{targetRole:text(options.targetRole,TARGET_ROLE_LIMIT,true)}:{}),revision:(workspace.variant?.revision??0)+1};
}
