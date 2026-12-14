// Local user-authored management data. Never included in AI inputs.
import {TARGET_ROLE_LIMIT} from './public/profile-fields.mjs';
import {randomUUID,createHash} from 'node:crypto';
import {jobUserState} from './job-context.mjs';
import {availableResumeFacts,generationInput,variantFromSelection} from './resume-variant.mjs';
import {validateMatchHistory} from './job-match-history.mjs';
import {journeyPlan} from './public/job-journey.mjs';
export const digest=value=>createHash('sha256').update(value).digest('hex');
const fail=()=>{throw Error('invalid_career_input');};
const text=(value,max,required=false)=>{if(typeof value!=='string'||value.length>max||required&&!value.trim())fail();return value.trim();};
const linkedNote=value=>{text(value,10000);return value;};
const stamp=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
const due=value=>{if(!value)return null;if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{3})?)?(?:Z|[+-]\d{2}:\d{2})?)?$/.test(value)||!stamp(value)||new Date(value.slice(0,10)+'T00:00:00Z').toISOString().slice(0,10)!==value.slice(0,10))fail();return value;};
export const emptyCareer=()=>({todos:[],notes:[],resumes:[],resumeLinks:[]});
export const NOTE_ICONS=['triangle','leaf','star','heart','bookmark'];
export const SCHEDULE_TYPES=['todo','resume','followup','assessment','interview','other'];
export function noteAppearance(input={}){
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['name','icon','x','y','width','height','expanded','pinned','positionFixed','scope','owner'].includes(k)))fail();
  const value={icon:'leaf',x:.88,y:.62,expanded:false,pinned:false,positionFixed:false,scope:'global',...input};
  if(value.name!==undefined)value.name=text(value.name,160,true);
  if(!NOTE_ICONS.includes(value.icon)||!['global','job'].includes(value.scope)||['x','y'].some(k=>typeof value[k]!=='number'||!Number.isFinite(value[k])||value[k]<0||value[k]>1)||['expanded','pinned','positionFixed'].some(k=>typeof value[k]!=='boolean'))fail();
  for(const key of ['width','height'])if(value[key]!==undefined&&(!Number.isSafeInteger(value[key])||value[key]<1))fail();
  if(value.owner!==undefined){const o=value.owner;if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).some(k=>!['page','dialog','objectId'].includes(k))||typeof o.page!=='string'||o.page.length>160||!/^\/[a-zA-Z0-9/_-]*$/.test(o.page))fail();if(o.dialog!==undefined||o.objectId!==undefined){text(o.dialog,80,true);text(o.objectId,300,true);}}
  return value;
}
export function validateCareer(value){
  if(!value||Object.keys(value).some(key=>!['todos','notes','resumes','resumeLinks','calendarOverrides','generalResume','matchHistory','hiddenWorkspaceIds','stageTimeLinks','writeReceipts'].includes(key)))fail();
  if(value.writeReceipts!==undefined&&(!Array.isArray(value.writeReceipts)||value.writeReceipts.length>64||value.writeReceipts.some(r=>typeof r.id!=='string'||!/^[0-9a-f-]{36}$/i.test(r.id)||typeof r.hash!=='string'||!/^[0-9a-f]{64}$/.test(r.hash))))fail();
  if(value.stageTimeLinks!==undefined){if(!Array.isArray(value.stageTimeLinks)||value.stageTimeLinks.length>2000||new Set(value.stageTimeLinks.map(l=>l.jobKey+'|'+l.stageId)).size!==value.stageTimeLinks.length)fail();for(const l of value.stageTimeLinks){text(l.jobKey,110,true);text(l.stageId,100,true);text(l.todoId,100,true);if(l.lastReceivedAt!==undefined&&!stamp(l.lastReceivedAt))fail();}}
  if(value.hiddenWorkspaceIds!==undefined&&(!Array.isArray(value.hiddenWorkspaceIds)||value.hiddenWorkspaceIds.length>2000||new Set(value.hiddenWorkspaceIds).size!==value.hiddenWorkspaceIds.length||value.hiddenWorkspaceIds.some(id=>typeof id!=='string'||!id||id.length>100)))fail();
  if(value.matchHistory!==undefined)validateMatchHistory(value.matchHistory);
  if(value.generalResume){const g=value.generalResume;if(typeof g!=='object'||Array.isArray(g)||Object.keys(g).some(k=>!['variant','resumeEditorDraft','updatedAt'].includes(k)))fail();for(const v of [g.variant,g.resumeEditorDraft?.document].filter(Boolean))if(v.scope!=='general'||v.workspaceId!==null||v.schemaVersion!==1||!Array.isArray(v.experiences))fail();}
  for(const kind of ['todos','notes','resumes','resumeLinks'])if(!Array.isArray(value[kind])||value[kind].length>2000)fail();
  for(const kind of ['todos','notes','resumes']){
    if(new Set(value[kind].map(row=>row.id)).size!==value[kind].length)fail();
    for(const row of value[kind]){
      text(row.id,100,true);if(!Number.isSafeInteger(row.revision)||row.revision<1||!stamp(row.createdAt)||!stamp(row.updatedAt))fail();
      if(row.jobOpportunityId!==null)text(row.jobOpportunityId,100,true);if(row.workspaceId!==null)text(row.workspaceId,100,true);text(row.jobTitle,500);
      if(kind==='notes'){text(row.text,10000,true);if(row.appearance!==undefined){const a=noteAppearance(row.appearance);if(a.scope==='job'&&!row.jobOpportunityId&&!row.workspaceId)fail();}}
      if(kind==='todos'){text(row.title,200,true);text(row.note,row.sourceNoteId?10000:2000);due(row.dueAt);if(typeof row.completed!=='boolean'||row.type!==undefined&&!SCHEDULE_TYPES.includes(row.type))fail();for(const k of ['sourceNoteId','sourceResumeId','stageId'])if(row[k]!==undefined)text(row[k],100,true);if(row.stageTimeOnly!==undefined&&typeof row.stageTimeOnly!=='boolean'||row.timePurpose!==undefined&&!['start','deadline'].includes(row.timePurpose))fail();if(row.timeHistory!==undefined&&(!Array.isArray(row.timeHistory)||row.timeHistory.length>2000||row.timeHistory.some(h=>!stamp(h.changedAt)||h.from!==null&&!stamp(h.from)||h.to!==null&&!stamp(h.to))))fail();}
      if(kind==='resumes'){
        text(row.name,200,true);if(!row.content||!['zh','en'].includes(row.content.language)||!row.content.basics||!Array.isArray(row.content.experiences)||!Array.isArray(row.content.skills)||digest(JSON.stringify(row.content))!==row.contentHash)fail();
        if(!row.sourceVariantId||!Number.isSafeInteger(row.sourceVariantRevision))fail();
        if(row.scope==='general'){if(row.workspaceId!==null||row.jobOpportunityId!==null||row.jdHash!==null||row.jobText!==null)fail();}
        else{if(!row.jdHash)fail();if(row.jobText!==undefined&&(text(row.jobText,100000,true)!==row.jobText.trim()||digest(row.jobText)!==row.jdHash))fail();}
      }
    }
  }
  if(new Set(value.resumeLinks.map(row=>row.workspaceId)).size!==value.resumeLinks.length)fail();
  for(const row of value.resumeLinks)if(!value.resumes.some(resume=>resume.id===row.resumeId)||typeof row.workspaceId!=='string'||!row.jdHash)fail();
  if(value.calendarOverrides!==undefined){
    if(!Array.isArray(value.calendarOverrides)||value.calendarOverrides.length>2000||new Set(value.calendarOverrides.map(r=>r.id)).size!==value.calendarOverrides.length)fail();
    for(const row of value.calendarOverrides){text(row.id,300,true);text(row.sourceVersion,100,true);text(row.title,200,true);text(row.note,2000);due(row.dueAt);if(typeof row.completed!=='boolean'||typeof row.hidden!=='boolean'||!SCHEDULE_TYPES.includes(row.type))fail();}
  }
  const noteTodos=value.todos.filter(row=>row.sourceNoteId);if(new Set(noteTodos.map(row=>row.sourceNoteId)).size!==noteTodos.length)fail();
  return value;
}
function firstBy(rows,key){
 const map=new Map();
 for(const row of rows){const id=key(row);if(!map.has(id))map.set(id,row);}
 return map;
}
export function managedJobs(state,{includeRemoved=false}={}){
  const contexts=new Map(state.jobOpportunityContexts.map(row=>[row.jobOpportunityId,row]));
  const byWorkspace=firstBy(state.workspaces,row=>row.id);
  const hidden=new Set(state.career?.hiddenWorkspaceIds),removedLinks=new Set(),shownLinks=new Set(),rows=[];
  for(const opportunity of state.jobOpportunities){
    const ctx=contexts.get(opportunity.id),workspace=byWorkspace.get(opportunity.metadata.workspaceId)??null;
    if(!includeRemoved&&ctx?.inMyJobs===false){removedLinks.add(opportunity.metadata.workspaceId);continue;}
    if(!jobUserState(opportunity,ctx).inMyJobs&&!workspace)continue;
    if(workspace)shownLinks.add(workspace.id);
    // A converted workspace alone does not prove the user joined this pool record.
    const canRemoveFromPool=ctx?.inMyJobs===true
      && ['api','jsonld','html'].includes(opportunity.sourceType) && !!opportunity.source && opportunity.source!=='manual';
    rows.push({key:'o:'+opportunity.id,opportunity,workspace,canRemoveFromPool});
  }
  for(const workspace of state.workspaces){
    if(shownLinks.has(workspace.id)||!includeRemoved&&(hidden.has(workspace.id)||removedLinks.has(workspace.id)))continue;
    shownLinks.add(workspace.id);rows.push({key:'w:'+workspace.id,opportunity:null,workspace});
  }
  const applications=firstBy(state.applications,row=>row.job_workspace_id);
  const plans=firstBy(state.jobActionPlans,row=>row.jobOpportunityId);
  return rows.map(row=>({...row,workspace:row.workspace?{...row.workspace,jdHash:digest(row.workspace.confirmed_job_text)}:null,title:row.opportunity?.title??row.workspace?.title,company:row.opportunity?.company??row.workspace?.company,
    location:row.opportunity?.location??row.workspace?.location??'',sourceName:row.opportunity?.sourceName??'\u624b\u52a8\u6dfb\u52a0',sourceUrl:row.opportunity?.sourceUrl??row.workspace?.source_url??null,
    application:applications.get(row.workspace?.id)??null,
    plan:plans.get(row.opportunity?.id)??null,
    legacyNote:contexts.get(row.opportunity?.id)?.note??''}));
}
export function careerJob(state,key){let row=managedJobs(state).find(row=>row.key===key);if(!row&&typeof key==='string'&&key.startsWith('o:')){const opportunity=state.jobOpportunities.find(j=>j.id===key.slice(2));if(opportunity)row={key,opportunity,workspace:state.workspaces.find(w=>w.id===opportunity.metadata.workspaceId)??null,title:opportunity.title,company:opportunity.company};}if(!row)throw Error('career_job_not_found');return row;}
export function binding(row){return {jobOpportunityId:row?.opportunity?.id??null,workspaceId:row?.workspace?.id??null,jobTitle:row?[row.company,row.title].filter(Boolean).join(' · '):''};}
export const belongsTo=(record,row)=>record.jobOpportunityId&&record.jobOpportunityId===row.opportunity?.id||record.workspaceId&&record.workspaceId===row.workspace?.id;
export function editCareerItem(state,kind,input,now=new Date().toISOString()){
  if(!['notes','todos'].includes(kind)||!input||!['save','delete','appearance','to_todo'].includes(input.operation))fail();
  const data=structuredClone(state.career??emptyCareer()),old=data[kind].find(row=>row.id===input.id);
  if(input.id&&!old)throw Error('career_item_not_found');
  if(old&&input.expectedRevision!==old.revision)throw Error('career_revision_conflict');
  if(input.operation==='to_todo'){
    if(kind!=='notes'||!old)fail();if(data.todos.some(row=>row.sourceNoteId===old.id))return data;
    const linked=input.jobKey?binding(careerJob(state,input.jobKey)):input.jobKey===null?binding(null):{jobOpportunityId:old.jobOpportunityId,workspaceId:old.workspaceId,jobTitle:old.jobTitle};
    const originalTitle=old.text.split(/\r?\n/,1)[0].slice(0,100);
    const remainder=old.text.slice(originalTitle.length).replace(/^(?:\r\n|\n)/,'');
    const todo={id:randomUUID(),revision:1,...linked,title:text(input.title||originalTitle,200,true),note:Object.hasOwn(input,'note')?linkedNote(input.note??''):remainder,dueAt:due(input.dueAt),completed:false,type:input.type??'todo',sourceNoteId:old.id,createdAt:now,updatedAt:now};data.todos.push(todo);return validateCareer(data);
  }
  if(input.operation==='appearance'){
    if(kind!=='notes'||!old)fail();const appearance=noteAppearance({...noteAppearance(old.appearance),...input.appearance});
    data.notes=data.notes.map(row=>row.id===old.id?{...row,appearance,revision:row.revision+1,updatedAt:now}:row);return validateCareer(data);
  }
  if(input.operation==='delete'){if(!old)fail();data[kind]=data[kind].filter(row=>row.id!==old.id);return data;}
  // Preserve a historical association when its job has been removed; never reinterpret its ID.
  const linked=input.jobKey?binding(careerJob(state,input.jobKey)):input.jobKey===null?binding(null):old?binding({opportunity:old.jobOpportunityId?{id:old.jobOpportunityId}:null,workspace:old.workspaceId?{id:old.workspaceId}:null,title:old.jobTitle}):binding(null);
  const item={id:old?.id??randomUUID(),revision:(old?.revision??0)+1,...linked,createdAt:old?.createdAt??now,updatedAt:now};
  if(kind==='notes'){item.text=text(input.text,10000,true);const index=data.notes.length;const appearance=input.appearance??old?.appearance??{x:1-(Math.floor(index/8)%3)*.06,y:.15+(index%8)*.08};
    item.appearance=noteAppearance(old?.appearance?.name?{name:old.appearance.name,...appearance}:appearance);}
  else{item.title=text(input.title,200,true);item.note=old?.sourceNoteId?linkedNote(input.note??''):text(input.note??'',2000);item.dueAt=due(input.dueAt);item.completed=input.completed??old?.completed??false;item.type=input.type??old?.type??'todo';for(const k of ['sourceNoteId','sourceResumeId','sourceMailId'])if(old?.[k])item[k]=old[k];if(input.sourceResumeId){if(!data.resumes.some(r=>r.id===input.sourceResumeId))fail();item.sourceResumeId=input.sourceResumeId;}if(typeof item.completed!=='boolean')fail();}
  if(kind==='todos'){
    for(const key of ['stageTimeOnly','timePurpose','timeHistory'])if(old?.[key]!==undefined)item[key]=structuredClone(old[key]);
    if(old&&old.dueAt!==item.dueAt&&old.timeHistory){item.timeHistory=[...old.timeHistory,{from:old.dueAt,to:item.dueAt,changedAt:now,source:'calendar'}];if(data.stageTimeLinks)data.stageTimeLinks=data.stageTimeLinks.map(l=>l.todoId===old.id?{...l,lastSource:'manual'}:l);}
    let stageId=input.stageId??old?.stageId;
    if(input.stageId===undefined&&old&&(item.workspaceId!==old.workspaceId||item.jobOpportunityId!==old.jobOpportunityId||item.type!==old.type))stageId=null;
    if(stageId){const job=managedJobs(state,{includeRemoved:true}).find(row=>belongsTo(item,row)),app=job?.application,node=[...journeyPlan(app),...(app?.archived_stages??[])].find(n=>n.id===stageId);if(!job||!node||!['assessment','interview'].includes(node.type)||node.type!==item.type)fail();item.stageId=stageId;}
  }
  data[kind]=old?data[kind].map(row=>row.id===old.id?item:row):[...data[kind],item];return validateCareer(data);
}
// Read projections, not copies of Application progress. Calendar-only changes never rewrite its history.
export function calendarEntries(state){
  const career=state.career??emptyCareer(),jobs=state.applications.length?managedJobs(state,{includeRemoved:true}):[],rows=career.todos.filter(t=>!t.stageTimeOnly||t.dueAt).map(todo=>({...todo,id:'todo:'+todo.id,recordId:todo.id,origin:'todo',sourceVersion:String(todo.revision),type:todo.type??'todo'}));
  const add=(id,title,dueAt,type,job,note='',metadata={})=>{rows.push({id,title:title.slice(0,200),dueAt,type,note,completed:false,...binding(job),origin:'application',...metadata});};
  for(const job of jobs){const app=job.application;
    if(app?.next_action)add('next:'+app.id,app.next_action,app.next_action_due_at,'followup',job,'',{applicationId:app.id});
    for(const event of app?.events??[])if(['interview','assessment'].includes(event.type)){
      const scheduled=Object.hasOwn(event.metadata??{},'calendar_scheduled_at')?event.metadata.calendar_scheduled_at:event.metadata?.due_at??event.occurred_at;
      if(scheduled)add('event:'+app.id+':'+event.id,event.title,scheduled,event.type,job,event.note,{applicationId:app.id,eventId:event.id,...(event.metadata?.stage_id?{stageId:event.metadata.stage_id}:{})});
    }
  }
  const scheduledPlans=state.jobActionPlans.filter(plan=>plan.dueDate&&plan.nextAction!=='NONE');
  const opportunities=scheduledPlans.length?firstBy(state.jobOpportunities,row=>row.id):null;
  for(const plan of scheduledPlans){const opportunity=opportunities.get(plan.jobOpportunityId);if(!opportunity)continue;
    add('plan:'+plan.jobOpportunityId,({RESEARCH:'了解岗位',UPDATE_RESUME:'准备岗位简历',PREPARE_MATERIAL:'准备投递材料',APPLY_READY:'准备投递'})[plan.nextAction]??'岗位准备',plan.dueDate,plan.nextAction==='UPDATE_RESUME'?'resume':'todo',{opportunity,title:opportunity.title,company:opportunity.company});}
  return rows.flatMap(row=>{
    if(row.origin==='todo')return [row];const sourceVersion=digest(JSON.stringify([row.id,row.title,row.dueAt,row.type,row.note])),override=career.calendarOverrides?.find(o=>o.id===row.id&&o.sourceVersion===sourceVersion);
    return override?.hidden?[]:[{...row,...override,sourceSignature:sourceVersion,sourceVersion:digest(JSON.stringify({sourceVersion,override:override??null}))}];
  });
}
export function careerResources(state,key,stageId=null,mailId=null){
  const row=careerJob(state,key),app=row.application??state.applications.find(a=>a.job_workspace_id===row.workspace?.id),assistant=state.assistantData??{accounts:[],messages:[]};
  if(stageId!==null&&(typeof stageId!=='string'||!/^[-a-zA-Z0-9_]{1,100}$/.test(stageId)))fail();
  const stage=[...journeyPlan(app),...(app?.archived_stages??[])].find(n=>n.id===stageId);
  const messages=assistant.messages.filter(m=>app&&m.applicationId===app.id),selected=mailId?messages.find(m=>m.id===mailId):null;if(mailId&&!selected)fail();
  const accounts=assistant.accounts.filter(a=>a.active),connection=!accounts.length?'not_connected':accounts.some(a=>a.lastStatus==='connected'||a.lastStatus==='syncing')?'ready':'needs_attention';
  const entries=calendarEntries(state).filter(item=>belongsTo(item,row));
  return{jobKey:key,stageKnown:!!stage,stage:stage?{id:stage.id,type:stage.type}:null,mail:{connection,messages:messages.map(m=>({id:m.id,subject:m.subject,sender:m.sender??'',receivedAt:m.receivedAt??null,type:m.type,status:m.status})),...(selected?{selected:{id:selected.id,subject:selected.subject,sender:selected.sender??'',body:selected.body,receivedAt:selected.receivedAt??null}}:{})},schedules:stage?entries.filter(item=>item.stageId===stage.id):[],unassignedSchedules:stage?entries.filter(item=>!item.stageId&&item.type===stage.type):[]};
}
export function editCalendarEntry(state,input){
  const row=calendarEntries(state).find(r=>r.id===input.id);if(!row)throw Error('career_item_not_found');
  if(row.sourceVersion!==input.sourceVersion)throw Error('career_revision_conflict');
  if(!['save','delete'].includes(input.operation))fail();
  if(row.origin==='todo')return editCareerItem(state,'todos',{...input,id:row.recordId,expectedRevision:Number(row.sourceVersion)});
  const career=structuredClone(state.career??emptyCareer());
  const override={id:row.id,sourceVersion:row.sourceSignature,title:text(input.title??row.title,200,true),note:text(input.note??row.note,2000),dueAt:due(input.dueAt===undefined?row.dueAt:input.dueAt),type:input.type??row.type,completed:input.completed??row.completed,hidden:input.operation==='delete'};
  career.calendarOverrides=[...(career.calendarOverrides??[]).filter(o=>o.id!==row.id),override];return validateCareer(career);
}
export function resumeContent(variant){return structuredClone({language:variant.language,basics:variant.basics,targetRole:variant.targetRole,
  ...(variant.presentation?{presentation:variant.presentation}:{}),...(variant.summary?{summary:variant.summary}:{}),...(variant.editorVersion===2?{editorVersion:2,manualEntries:variant.manualEntries??[]}:{}),
  experiences:variant.experiences.filter(row=>!variant.presentation?.hiddenExperienceIds?.includes(row.experienceId)).map(row=>({title:row.title,kind:row.kind,resumeDetails:row.resumeDetails,bullets:row.bullets.map(b=>({text:b.text}))})),skills:variant.skills.filter(s=>!variant.presentation?.hiddenSkillIds?.includes(s.id)).map(s=>({name:s.name})),certificates:variant.certificates??[]});}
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
export function factualDraft(profile,workspace,options={}){
  const facts=availableResumeFacts(profile);if(!facts.length)throw Error('no_active_evidence');
  if(!options||Object.keys(options).some(k=>!['experienceIds','skillIds','targetRole'].includes(k)))fail();
  const input=generationInput(profile,[]);
  const select=(ids,allowed)=>{if(!Array.isArray(ids)||new Set(ids).size!==ids.length||ids.some(id=>!allowed.some(row=>row.id===id)))fail();return ids.map(id=>allowed.find(row=>row.id===id));};
  const experiences=options.experienceIds===undefined?facts:select(options.experienceIds,facts);if(!experiences.length)fail();
  const skills=options.skillIds===undefined?input.skills:select(options.skillIds,input.skills);
  const selection={experience_selections:experiences.map(row=>({experience_id:row.id,bullet_groups:row.evidence.map(fact=>({evidence_ids:[fact.id]}))})),skill_ids:skills.map(row=>row.id)};
  // Existing generator's factual rendering; no model and no invented analysis.
  const variant=variantFromSelection(profile,{jdText:workspace.confirmed_job_text,committedAnalysis:{analysisId:null}},selection,input);
  return {...variant,...(options.targetRole!==undefined?{targetRole:text(options.targetRole,TARGET_ROLE_LIMIT,true)}:{}),revision:(workspace.variant?.revision??0)+1};
}
