// @ts-check
import {jobUserState} from './job-context.mjs';

/**
 * @typedef {import('../ui/src/career-contract.ts').CareerState} CareerState
 * @typedef {import('../ui/src/career-contract.ts').CareerIndex} CareerIndex
 * @typedef {import('../ui/src/career-contract.ts').JobBinding} JobBinding
 * @typedef {import('../ui/src/career-contract.ts').CalendarRow} CalendarRow
 * @typedef {(value:string)=>string} Digest
 */

/**
 * Applications and action plans use the first matching record.
 * Context rows below intentionally use the last matching record.
 * @template T
 * @param {T[]} rows
 * @param {(item:T)=>string} key
 */
function firstBy(rows,key){
  /** @type {Map<string|null|undefined,T>} */
  const map=new Map();
  for(const row of rows){
    const id=key(row);
    if(!map.has(id))map.set(id,row);
  }
  return map;
}

/**
 * @param {CareerState} state
 * @param {{includeRemoved?:boolean}} options
 * @param {Digest} digest
 */
export function projectManagedJobs(state,{includeRemoved=false},digest){
  /** @type {Map<string|undefined,CareerState['jobOpportunityContexts'][number]>} */
  const contexts=new Map(state.jobOpportunityContexts.map(row=>[row.jobOpportunityId,row]));
  const byWorkspace=firstBy(state.workspaces,row=>row.id);
  const hidden=new Set(state.career?.hiddenWorkspaceIds);
  const removedLinks=new Set(),shownLinks=new Set(),rows=[];
  for(const opportunity of state.jobOpportunities){
    const ctx=contexts.get(opportunity.id);
    const workspace=byWorkspace.get(opportunity.metadata.workspaceId)??null;
    if(!includeRemoved&&ctx?.inMyJobs===false){
      removedLinks.add(opportunity.metadata.workspaceId);
      continue;
    }
    if(!jobUserState(opportunity,ctx).inMyJobs&&!workspace)continue;
    if(workspace)shownLinks.add(workspace.id);
    // A converted workspace alone does not prove the user joined this pool record.
    const canRemoveFromPool=ctx?.inMyJobs===true
      && ['api','jsonld','html'].includes(opportunity.sourceType)
      && !!opportunity.source && opportunity.source!=='manual';
    rows.push({key:'o:'+opportunity.id,opportunity,workspace,canRemoveFromPool});
  }
  for(const workspace of state.workspaces){
    if(shownLinks.has(workspace.id)||!includeRemoved&&(hidden.has(workspace.id)||removedLinks.has(workspace.id)))continue;
    shownLinks.add(workspace.id);
    rows.push({key:'w:'+workspace.id,opportunity:null,workspace});
  }
  const applications=firstBy(state.applications,row=>row.job_workspace_id);
  const plans=firstBy(state.jobActionPlans,row=>row.jobOpportunityId);
  return rows.map(row=>({
    ...row,
    workspace:row.workspace?{...row.workspace,jdHash:digest(row.workspace.confirmed_job_text)}:null,
    title:row.opportunity?.title??row.workspace?.title,
    company:row.opportunity?.company??row.workspace?.company,
    location:row.opportunity?.location??row.workspace?.location??'',
    sourceName:row.opportunity?.sourceName??'手动添加',
    sourceUrl:row.opportunity?.sourceUrl??row.workspace?.source_url??null,
    application:applications.get(row.workspace?.id)??null,
    plan:plans.get(row.opportunity?.id)??null,
    legacyNote:contexts.get(row.opportunity?.id)?.note??''
  }));
}

/** @param {JobBinding|null|undefined} row */
export function binding(row){
  return {
    jobOpportunityId:row?.opportunity?.id??null,
    workspaceId:row?.workspace?.id??null,
    jobTitle:row?[row.company,row.title].filter(Boolean).join(' · '):''
  };
}

/** @type {Record<string,string>} */
const planTitles={RESEARCH:'了解岗位',UPDATE_RESUME:'准备岗位简历',PREPARE_MATERIAL:'准备投递材料',APPLY_READY:'准备投递'};

/**
 * @param {CareerState} state
 * @param {CareerIndex} career
 * @param {Digest} digest
 */
export function projectCalendar(state,career,digest){
  const jobs=state.applications.length?projectManagedJobs(state,{includeRemoved:true},digest):[];
  /** @type {CalendarRow[]} */
  const rows=career.todos.filter(t=>!t.stageTimeOnly||t.dueAt).map(todo=>({
    ...todo,id:'todo:'+todo.id,recordId:todo.id,origin:'todo',
    sourceVersion:String(todo.revision),type:todo.type??'todo'
  }));
  /**
   * @param {string} id
   * @param {string} title
   * @param {string|null|undefined} dueAt
   * @param {string} type
   * @param {JobBinding} job
   * @param {string|null} [note]
   * @param {Pick<CalendarRow,'applicationId'|'eventId'|'stageId'>} [metadata]
   */
  function add(id,title,dueAt,type,job,note='',metadata={}){
    rows.push({id,title:title.slice(0,200),dueAt,type,note,completed:false,...binding(job),origin:'application',...metadata});
  }
  for(const job of jobs){
    const app=job.application;
    if(!app)continue;
    if(app.next_action)add('next:'+app.id,app.next_action,app.next_action_due_at,'followup',job,'',{applicationId:app.id});
    for(const event of app.events??[]){
      if(!['interview','assessment'].includes(event.type))continue;
      // An explicit null unschedules the event, even when a legacy date exists.
      const scheduled=Object.hasOwn(event.metadata??{},'calendar_scheduled_at')
        ?event.metadata.calendar_scheduled_at:event.metadata?.due_at??event.occurred_at;
      if(scheduled)add('event:'+app.id+':'+event.id,event.title,scheduled,event.type,job,event.note,{
        applicationId:app.id,eventId:event.id,...(event.metadata?.stage_id?{stageId:event.metadata.stage_id}:{})
      });
    }
  }
  const scheduledPlans=state.jobActionPlans.filter(plan=>plan.dueDate&&plan.nextAction!=='NONE');
  if(scheduledPlans.length){
    const opportunities=firstBy(state.jobOpportunities,row=>row.id);
    for(const plan of scheduledPlans){
      const opportunity=opportunities.get(plan.jobOpportunityId);
      if(!opportunity)continue;
      add('plan:'+plan.jobOpportunityId,planTitles[plan.nextAction]??'岗位准备',plan.dueDate,
        plan.nextAction==='UPDATE_RESUME'?'resume':'todo',
        {opportunity,title:opportunity.title,company:opportunity.company});
    }
  }
  return rows.flatMap(row=>{
    if(row.origin==='todo')return [row];
    const sourceVersion=digest(JSON.stringify([row.id,row.title,row.dueAt,row.type,row.note]));
    const override=career.calendarOverrides?.find(o=>o.id===row.id&&o.sourceVersion===sourceVersion);
    if(override?.hidden)return [];
    return [{...row,...override,sourceSignature:sourceVersion,
      sourceVersion:digest(JSON.stringify({sourceVersion,override:override??null}))}];
  });
}
