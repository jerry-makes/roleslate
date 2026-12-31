// @ts-check
/** @import {AccountKey,Arguments,Message,Proposal,Receipt,Records,Snapshot,VersionTask,StartTime,ValidatedPlan,Stage,Plan} from '../ui/work-action-contract.ts' */
import {mailJobEvidence,removedMailJobs} from './mail-job-matching.mjs';
import {mailSuggestions} from './mail-suggestions.mjs';
import {corrections} from './mail-events.mjs';
import {randomUUID,createHash} from 'node:crypto';
import {emptyCareer,editCareerItem,calendarEntries} from './career-management.mjs';
import {taskNames,nextSchedule,triggerSummary} from './public/automation-schedule.mjs';
import {taskConditions,conditionPreview,currentScheduleModel,scheduleDestination,taskConfirmation} from './automation-tasks.mjs';
import {savedPlan,togglePlan} from './automation-edits.mjs';
import {mailStages,saveMailStageTime} from './stage-times.mjs';
import {emptyAssistantData,AUTOMATION_TYPES,fail,text} from './assistant-schema.mjs';
export {emptyAssistantData,MAIL_TYPES,AUTOMATION_TYPES,validateAssistantData,accountConfig} from './assistant-schema.mjs';

/** @param {number} now @param {string} time @param {string} timeZone */
export function nextDaily(now,time,timeZone){
  return nextSchedule(now,{time,timeZone});
}
/** @param {Pick<Snapshot,'applications'|'workspaces'|'career'|'jobOpportunities'|'jobOpportunityContexts'>} state @param {{body:string,subject?:string}} mail */
export function mailCandidates(state,mail,removed=removedMailJobs(state)){
 return state.applications.flatMap(a=>{const w=state.workspaces.find(w=>w.id===a.job_workspace_id);if(!w||removed.workspaceIds.has(w.id))return [];const evidence=mailJobEvidence(mail,w);return evidence?[{applicationId:a.id,workspaceId:w.id,title:w.title,company:w.company,evidence,confidence:'suggested'}]:[];}).slice(0,12);
}
export {mailSuggestions};
// Keep the legacy numeric precondition for old clients. New confirmations
// compare the actual record and referenced resources again under the write lock.
/** @param {unknown} value */
const digest=value=>createHash('sha256').update(JSON.stringify(value,(_,v)=>
  v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)).digest('hex');
/** @template {object} T @param {T & {readAt?:string|null}} record */
export function mailVersion({readAt,...mail}){
  // A read receipt is monotone and cannot replace a human correction.
  return digest(mail);
}
/** @param {AccountKey|undefined} a */
const accountIdentity=a=>a&&[a.id,a.provider,a.host,a.port,a.email,a.active];
/** @param {VersionTask} t @param {AccountKey[]} accounts */
export function automationVersion(t,accounts){
  const {lastRunAt,lastStatus,lastCheckedAt,nextRunAt,summaryRetryFrom,summaryCompletedJobIds,...definition}=t;
  return digest([definition,accountIdentity(accounts.find(a=>a.id===t.accountId))]);
}
/** @param {Snapshot} state @param {Records} d @param {Message|null|undefined} m @param {Proposal} input @param {Record<string,unknown>} preview */
function scopedAction(state,d,m,input,preview){
  const {action,args}=input;
  let dependencies;
  if(m){
    input.targetVersion=mailVersion(m);
    if(['mail_todo','link_mail','bind_mail_job'].includes(action)){
      const appId=action==='link_mail'?args.applicationId:m.applicationId;
      const application=state.applications.find(a=>a.id===appId);
      const opportunity=state.jobOpportunities?.find(j=>j.id===args.opportunityId);
      const workspaceId=action==='bind_mail_job'?args.workspaceId??m.createdWorkspaceId:application?.job_workspace_id;
      const w=state.workspaces.find(w=>opportunity?w.origin_opportunity_id===opportunity.id:w.id===workspaceId);
      const linked=action==='bind_mail_job'&&w?state.applications.find(a=>a.job_workspace_id===w.id):application;
      dependencies=[linked?.id,linked?.revision,linked?.job_workspace_id,w?.id,w?.title,w?.company,w?.updated_at,
        opportunity?.contentVersion,opportunity?.contentHash,opportunity?.title,opportunity?.company,
        input.todo,preview,action==='mail_todo'&&m.todoId?state.career?.todos?.find(t=>t.id===m.todoId)?.revision:null];
    }
  }else if(['toggle_automation','delete_automation','save_automation'].includes(action)){
    const t=d.automations.find(a=>a.id===args.id);
    if(t)input.targetVersion=automationVersion(t,d.accounts);
    // A second submit of the same create must not produce two plans.
    const existing=t?null:d.automations.filter(a=>a.title===args.title&&a.type===args.type).map(a=>a.id).sort();
    dependencies=[existing,accountIdentity(d.accounts.find(a=>a.id===args.accountId)),input.scheduleDestination,input.scheduleConfirmation];
  }else if(action==='delete_run')dependencies=d.runs.find(r=>r.id===args.id);
  else return {input,preview};
  input.expectedRevision=digest([action,args,input.targetVersion,dependencies]);
  return {input,preview};
}
/** @param {Snapshot & import('./career-storage').State} state @param {string} action @param {Arguments} args */
export function prepareWorkAction(state,action,args,now=Date.now()){
  const d=state.assistantData??/** @type {Records} */(emptyAssistantData());
  /** @type {Proposal} */
  let input={action,args,expectedRevision:d.revision};
  /** @type {Record<string,unknown>} */
  let preview;
  const m=args.mailId?d.messages.find(m=>m.id===args.mailId):null;
  if(action==='read_mail'){if(!m)fail();preview={操作:'标为已读',邮件:m.subject};
  }else if(action==='bind_mail_job'){
    if(!m||args.workspaceId&&args.opportunityId)fail();
    const w=args.workspaceId?state.workspaces.find(row=>row.id===args.workspaceId):null;
    const j=args.opportunityId?state.jobOpportunities.find(row=>row.id===args.opportunityId):null;
    if((args.workspaceId&&!w)||(args.opportunityId&&!j)||(!w&&!j&&(!text(args.title)||!text(args.body,30000)||typeof args.company!=='string'||args.company.length>200)))fail();
    const removed=removedMailJobs(state),workspaceId=w?.id??(!j?m.createdWorkspaceId:null);
    if(removed.workspaceIds.has(/** @type {string} */(workspaceId))||removed.opportunityIds.has(/** @type {string} */(j?.id)))throw Error('mail_job_removed');
    preview={操作:'绑定岗位',岗位:w?.title??j?.title??args.title};
  }else if(action==='link_mail'){
    const a=state.applications.find(row=>row.id===args.applicationId),w=state.workspaces.find(row=>row.id===a?.job_workspace_id);
    if(!m||!a||!w)fail();
    const removed=removedMailJobs(state);
    if(removed.workspaceIds.has(w.id))throw Error('mail_job_removed');
    preview={操作:'关联招聘邮件',邮件:m.subject,申请:w.company+' · '+w.title,依据:mailCandidates(state,m,removed).find(x=>x.applicationId===a.id)?.evidence??['用户手动选择，请核实对应关系'],状态:'仅保存关联，不修改申请进度'};
  }else if(action==='unlink_mail'){if(!m)fail();preview={操作:'暂不关联申请',邮件:m.subject,状态:'保留邮件及日程，不创建申请，不改变处理标记'};
  }else if(action==='ignore_mail'){if(!m||typeof args.ignored!=='boolean')fail();preview={操作:args.ignored?'忽略此邮件':'恢复此邮件',邮件:m.subject,影响:'保留邮件、岗位关联和日程'};
  }else if(action==='correct_mail'){
    if(!m||!corrections.includes(/** @type {string} */(args.kind)))fail();
    preview={操作:'更正邮件分类',邮件:m.subject};
  }else if(action==='handle_mail'){if(!m||typeof args.handled!=='boolean')fail();preview={操作:args.handled?'标记已处理':'标记待处理',邮件:m.subject};
  }else if(action==='mail_todo'){
    if(!m||!text(args.title)||!['todo','interview','assessment','followup','other'].includes(/** @type {string} */(args.type)))fail();
    if(args.dueAt!=null&&(!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{3})?)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(args.dueAt)||!Number.isFinite(Date.parse(args.dueAt))))fail();
    if(args.stageId&&args.timePurpose==='start'){
      saveMailStageTime(state,m,/** @type {StartTime} */(args));const stage=/** @type {Stage} */(mailStages(state,m).stages.find(n=>n.id===args.stageId));
      preview={操作:'同步本轮开始时间',邮件:m.subject,轮次:stage.label,原时间:stage.time.value??'未设置',新时间:args.dueAt,提示:'确认后岗位进度与同一条日程同步；不会推进阶段'};return scopedAction(state,d,m,input,preview);
    }
    if(args.stageId){const stage=mailStages(state,m).stages.find(n=>n.id===args.stageId);if(!stage||stage.type!==args.type||args.timePurpose!=='deadline')fail();}
    if(m.todoId){const existing=calendarEntries(state).find(t=>t.id===m.todoId||t.recordId===m.todoId);if(existing)throw Error('mail_calendar_exists');}
    const a=state.applications.find(a=>a.id===m.applicationId),w=state.workspaces.find(w=>w.id===a?.job_workspace_id);
    const userNote=args.note??'',prefix='来源邮件：';
    if(typeof userNote!=='string'||userNote.length>2000-prefix.length-2)fail();
    // The linked message keeps its full subject. Never truncate the user's note.
    const room=2000-prefix.length-1-userNote.length;
    const subject=m.subject.length<=room?m.subject:m.subject.slice(0,room-1).replace(/[\uD800-\uDBFF]$/u,'')+'…';
    const note=prefix+subject+'\n'+userNote,jobKey=w?(state.jobOpportunities.some(j=>j.id===w.origin_opportunity_id)?'o:'+w.origin_opportunity_id:'w:'+w.id):null;
    editCareerItem(state,'todos',{operation:'save',title:args.title,type:args.type,dueAt:args.dueAt??null,note,jobKey});
    input={...input,todo:{operation:'save',title:/** @type {string} */(args.title),type:/** @type {string} */(args.type),dueAt:args.dueAt??null,note,jobKey,...(args.stageId?{stageId:args.stageId}:{})}};preview={操作:'从邮件创建日程',邮件:m.subject,标题:args.title,时间:args.dueAt??'未设置日期',岗位:w?.title??'不关联岗位',...(args.timePurpose==='deadline'?{用途:'截止时间，不作为本轮开始时间'}:{}),提示:'时间及关联需人工核对；不会修改申请进度'};
  }else if(action==='save_automation'){
    if(!text(args.title)||!AUTOMATION_TYPES.includes(/** @type {string} */(args.type))||typeof args.enabled!=='boolean'||!text(args.timeZone,80))fail();
    const conditions=taskConditions(/** @type {string} */(args.type),args.conditions);
    if(args.aiModelId!==undefined&&(args.type!=='summarize_jobs'||!text(args.aiModelId,100)||!state.aiSettings?.models.some(m=>m.id===args.aiModelId)))fail();
    if(args.id&&!d.automations.some(a=>a.id===args.id))fail();if((args.type==='sync_mail'||conditions.syncFirst)&&(!args.accountId||!d.accounts.some(a=>a.id===args.accountId&&a.active)))throw Error('mail_account_required');
    if(args.timeZoneMode!==undefined&&!['system','fixed'].includes(args.timeZoneMode))fail();
    const nextRunAt=nextSchedule(now,/** @type {ValidatedPlan} */(args));if(args.frequency==='once'&&(!nextRunAt||args.id||conditions.cities?.length!==1||!args.enabled)||args.id&&d.automations.some(a=>a.id===args.id&&a.frequency==='once'))fail();input={...input,nextRunAt};preview={操作:args.id?'修改自动化任务':'创建自动化任务',名称:args.title,...(args.accountId?{邮箱:d.accounts.find(a=>a.id===args.accountId)?.email}:{}),任务:taskNames[/** @type {keyof typeof taskNames} */(args.type)],频率:triggerSummary(/** @type {ValidatedPlan} */(args)),时间:args.time,时区:args.timeZoneMode==='system'?'系统时区（'+args.timeZone+'）':args.timeZone,下次执行:nextRunAt?new Date(nextRunAt).toLocaleString('zh-CN',{timeZone:args.timeZone}):'下次启动应用',条件:conditionPreview(conditions),启用:args.enabled?'是':'否',费用:args.aiModelId?'使用当前模型汇总，发送岗位编号、标题、公司与城市，可能产生费用':'不调用AI',运行条件:'应用运行时按计划执行，错过的任务不会自动补跑。'};
  }else if(action==='delete_run'){
    const run=d.runs.find(r=>r.id===args.id);if(!run||run.status==='running')fail();preview={操作:'删除执行记录',任务:run.title,状态:run.status};
  }else if(action==='delete_missed_runs'){
    const ids=d.runs.filter(r=>r.status==='missed').map(r=>r.id).sort();if(!ids.length||(Array.isArray(args.ids)?JSON.stringify([...args.ids].sort())!==JSON.stringify(ids):args.revision!==d.revision||args.count!==ids.length))throw Error('assistant_revision_conflict');preview={操作:'删除所有已错过记录',数量:ids.length};
  }else if(['delete_automation','toggle_automation'].includes(action)){
    if(action==='delete_automation'&&d.runs.some(r=>r.taskId===args.id&&r.status==='running'))throw Error('automation_busy');
    const a=d.automations.find(a=>a.id===args.id);if(!a||action==='toggle_automation'&&(typeof args.enabled!=='boolean'||a.frequency==='once'&&!nextSchedule(now,a)))fail();preview={操作:action==='delete_automation'?'删除任务':args.enabled?'启用任务':'暂停任务',任务:a.title,...(action==='delete_automation'?{影响:'删除任务和计划，已有运行记录、邮件、岗位和日程保留。'}:{原状态:a.enabled?'已启用':'已暂停',计划:triggerSummary(a)})};
  }else fail();
  const enabling=action==='save_automation'?args:action==='toggle_automation'?d.automations.find(t=>t.id===args.id):null;
  if(args.enabled&&enabling?.aiModelId){
    const m=currentScheduleModel(state.aiSettings);
    if(!m||action==='save_automation'&&m.id!==args.aiModelId)throw Error('ai_configuration_changed');
    input.scheduleDestination=scheduleDestination(m);
    input.scheduleConfirmation=taskConfirmation(m);
    preview.汇总模型=(/** @type {{ownerName?:string}} */(m).ownerName??m.provider)+' · '+m.modelId;
    preview.费用='按计划发送岗位编号、标题、公司和城市，可能产生费用。';
  }
  return scopedAction(state,d,m,input,preview);
}
/** @param {Snapshot & import('./career-storage').State} state @param {Proposal} input */
export function applyWorkAction(state,input,now=Date.now()){
  const d=structuredClone(state.assistantData??/** @type {Records} */(emptyAssistantData()));if(typeof input.expectedRevision!=='string'&&input.expectedRevision!==d.revision)throw Error('assistant_revision_conflict');const {action,args}=input,m=/** @type {Message} */(d.messages.find(m=>m.id===args.mailId));
  /** @type {Receipt} */
  let result={saved:true};
  // Mail branches use the located message only after the guard below.
  // Revalidate on the write lock; no model-supplied arbitrary database mutations.
  const checked=prepareWorkAction(state,action,args,now).input;
  if(typeof input.expectedRevision==='string'&&checked.expectedRevision!==input.expectedRevision)throw Error('assistant_revision_conflict');
  if(m&&action!=='read_mail')m.actionRevision=(m.actionRevision??0)+1;
  if(checked.scheduleDestination!==input.scheduleDestination||checked.scheduleConfirmation!==input.scheduleConfirmation)throw Error('ai_configuration_changed');
  if(action==='link_mail'){m.applicationId=args.applicationId;m.status='handled';}
  if(action==='read_mail'){m.readAt??=new Date(now).toISOString();result={saved:true,readAt:m.readAt};}
  if(action==='bind_mail_job'){
    let w=args.workspaceId?state.workspaces.find(w=>w.id===args.workspaceId):null;const j=args.opportunityId?state.jobOpportunities.find(j=>j.id===args.opportunityId):null;
    if(j)w=state.workspaces.find(w=>w.origin_opportunity_id===j.id)??w;
    if(!w&&!j&&m.createdWorkspaceId)w=state.workspaces.find(w=>w.id===m.createdWorkspaceId);
    if(!w){const stamp=new Date(now).toISOString(),body=j?.normalizedContent||j?.description||args.body||j?.title;w={id:randomUUID(),jdText:body,confirmed_job_text:body,title:/** @type {string} */(j?.title??args.title).trim(),company:/** @type {string} */(j?.company??args.company).trim(),location:j?.location??'',source_url:j?.sourceUrl??null,job:null,variant:null,task:null,created_at:stamp,updated_at:stamp,...(j?{origin_opportunity_id:j.id,origin_opportunity_version:j.contentVersion,origin_opportunity_hash:j.contentHash}:{})};state.workspaces.push(w);if(!j)m.createdWorkspaceId=w.id;}
    let app=state.applications.find(a=>a.job_workspace_id===w.id);if(!app){app=startApplication(/** @type {typeof w & {confirmed_job_text:string}} */ (w),new Date(now).toISOString(),'following');state.applications.push(app);}m.applicationId=app.id;result={saved:true,applicationId:app.id};
  }
  if(action==='unlink_mail')m.applicationId=null;
  if(action==='ignore_mail'){m.ignored=args.ignored;result.targetVersion=mailVersion(m);}
  if(action==='correct_mail'){
    if(args.kind==='auto')delete m.correctedKind;else m.correctedKind=args.kind;
    Object.assign(m,mailSuggestions(m.subject,m.body,m));
  }
  if(action==='handle_mail')m.status=args.handled?'handled':'pending';
  if(action==='mail_todo'){
    if(args.stageId&&args.timePurpose==='start'){state.career=saveMailStageTime(state,m,/** @type {StartTime} */(args));m.todoId=/** @type {import('./public/stage-time.mjs').Binding} */(/** @type {import('./public/stage-time.mjs').Binding[]} */(state.career.stageTimeLinks).find(l=>l.jobKey===mailStages(state,m).jobKey&&l.stageId===args.stageId)).todoId;}
    else{const career=editCareerItem(state,'todos',/** @type {NonNullable<typeof checked.todo>} */ (checked.todo));/** @type {import('./career-storage').Task} */ (career.todos.at(-1)).sourceMailId=m.id;if(args.timePurpose==='deadline')/** @type {import('./career-storage').Task} */ (career.todos.at(-1)).timePurpose='deadline';state.career=career;m.todoId=/** @type {import('./career-storage').Task} */ (career.todos.at(-1)).id;}
    m.status='handled';result={saved:true,todoId:m.todoId};
  }
  if(action==='save_automation'){
    const old=d.automations.find(a=>a.id===args.id);
    const row=/** @type {Plan} */(savedPlan(old,/** @type {ValidatedPlan} */(args),/** @type {import('./automation-edits.mjs').Check} */(checked),now));
    d.automations=old?d.automations.map(a=>a.id===old.id?row:a):[...d.automations,row];
    result={saved:true,automationId:row.id};
  }
  if(action==='delete_run')d.runs=d.runs.filter(r=>r.id!==args.id);
  if(action==='delete_missed_runs')d.runs=d.runs.filter(r=>r.status!=='missed');
  if(action==='delete_automation')d.automations=d.automations.filter(a=>a.id!==args.id);
  if(action==='toggle_automation'){
    const a=d.automations.find(a=>a.id===args.id);
    togglePlan(/** @type {Plan} */(a),/** @type {boolean} */(args.enabled),checked,now);
  }
  state.assistantData={...d,revision:d.revision+1};return {state,result};
}
import {startApplication} from './applications.mjs';
