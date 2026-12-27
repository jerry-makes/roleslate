// @ts-check
/**
 * @typedef {import('./application-write').StoredApplication} Stored
 * @typedef {import('./application-write').History} Entry
 * @typedef {import('./application-write').Workspace} Workspace
 * @typedef {import('./resume-variant-contract').Profile} Profile
 */
import {journeyPlan,journeyLabels,journeyCurrent,journeyPrevious,journeyRemovalSteps,journeyFlow,journeyBlocked,journeyResultToUndo,validateJourneyPlan} from './public/job-journey.mjs';
import { randomUUID, createHash } from 'node:crypto';
import { variantIsStale } from './resume-variant.mjs';

export const applicationStatuses = { following:'关注', preparing:'准备申请', applied:'已投递', assessment:'笔试 / 测评', interview:'面试中', offer:'Offer', closed:'已结束' };
export const closedReasons = { rejected:'被拒绝', withdrawn:'主动放弃', position_closed:'岗位关闭 / 招聘结束', no_response:'长期无反馈', offer_accepted:'已接受 Offer', offer_declined:'拒绝 Offer', other:'其他' };
export const applicationChannels = ['官网','招聘平台','内推','邮箱','线下','其他'];
/** @param {string} value */
const hash = value => createHash('sha256').update(value).digest('hex');
/** @param {unknown} value */
const text = (value, max=2000) => { if(typeof value!=='string'||value.length>max) throw new Error('invalid_application_input'); return value.trim(); };
/**
 * @overload
 * @param {unknown} value
 * @param {false} optional
 * @returns {string}
 */
/**
 * @overload
 * @param {unknown} value
 * @param {true} [optional]
 * @returns {string|null}
 */
/** @param {unknown} value @param {boolean} [optional] */
const date = (value, optional=true) => { if(optional && (value===''||value==null)) return null;
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(value)||!Number.isFinite(Date.parse(value))||
    new Date(value.slice(0,10)+'T00:00:00Z').toISOString().slice(0,10)!==value.slice(0,10)) throw new Error('invalid_application_date'); return new Date(value).toISOString(); };
/** @param {unknown} value */
export function applicationURL(value) { if(!value) return null; let url; try { url=new URL(text(value,2000)); } catch { throw new Error('invalid_application_url'); }
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password) throw new Error('invalid_application_url'); return url.href; }
/** @param {{id:string}} app @param {string} type @param {string} title @param {string} occurred_at @param {string} [note] @param {Entry["metadata"]} [metadata] @returns {Entry} */
const event = (app,type,title,occurred_at,note='',metadata={}) => ({id:randomUUID(),application_id:app.id,type,title,occurred_at,note,metadata,created_at:new Date().toISOString(),updated_at:new Date().toISOString()});

/** @param {Pick<Workspace,"id"|"confirmed_job_text">} workspace @returns {Stored} */
export function startApplication(workspace, now=new Date().toISOString(), initialStage='preparing') {
  /** @type {Stored} */
  const app={id:randomUUID(),job_workspace_id:workspace.id,revision:1,status:initialStage,started_at:now,applied_at:null,
    application_channel:null,application_url:null,next_action:'',next_action_due_at:null,notes:'',submitted_resume_snapshot:null,
    created_at:now,updated_at:now,closed_at:null,closed_reason:null,confirmed_job_text_hash:hash(workspace.confirmed_job_text),events:[]};
  app.events.push(event(app,'start',initialStage==='following'?'关注岗位':'开始申请',now,'',{stage:initialStage})); return app;
}

/** @param {Workspace} workspace @param {Profile} profile @param {string} now @returns {import('./application-write').Submission} */
function snapshot(workspace, profile, now) {
  const variant=workspace.variant;
  if(!variant||variant.status!=='reviewed'||variantIsStale(variant,profile,{jdText:workspace.confirmed_job_text})||
    workspace.job?.session?.committedAnalysis?.stale) throw new Error('current_reviewed_resume_required');
  // Copy only displayed content, never model reasoning, Requirements or Candidate Evidence.
  const content=structuredClone({language:variant.language,basics:variant.basics,targetRole:variant.targetRole,
    ...(variant.presentation?{presentation:variant.presentation}:{}),...(variant.summary?{summary:variant.summary}:{}),
    experiences:variant.experiences.filter(item=>!variant.presentation?.hiddenExperienceIds?.includes(item.experienceId)).map(item=>({title:item.title,kind:item.kind,resumeDetails:item.resumeDetails,
      bullets:item.bullets.map(bullet=>({text:bullet.text}))})),skills:variant.skills.filter(item=>!variant.presentation?.hiddenSkillIds?.includes(item.id)).map(item=>({name:item.name})),certificates:variant.certificates??[]});
  return {id:randomUUID(),source_resume_variant_id:variant.id,source_resume_variant_revision:variant.revision,captured_at:now,
    content,content_hash:hash(JSON.stringify(content))};
}

/** @param {Stored} current @param {Workspace} workspace @param {Profile} profile @param {import('./application-write').Request} input @param {string} [now] @param {import('./application-write').SavedResume|null} [savedResume] @returns {Stored} */
export function editApplication(current, workspace, profile, input, now=new Date().toISOString(),savedResume=null) {
  if(input.application_id!==current.id||input.job_workspace_id!==current.job_workspace_id||workspace.id!==current.job_workspace_id) throw new Error('application_workspace_conflict');
  if(input.expected_revision!==current.revision || input.expected_workspace_updated_at!==workspace.updated_at) throw new Error('application_revision_conflict');
  if(input.operation==='progress_plan'){
    const changes=input.data;
    if(!changes||typeof changes!=='object'||Array.isArray(changes)||!Object.keys(changes).length||Object.keys(changes).some(k=>!['progress','next_action','stage_result'].includes(k)))throw Error('invalid_application_input');
    let draft=current;
    for(const [field,operation,allowed]of /** @type {import('./application-write').Step[]} */ ([['progress','status',['status','occurred_at','applied_at','channel','closed_reason','resume_choice','saved_resume_id']],['stage_result','stage_result',['stage','result','occurred_at']],['next_action','next_action',['text','due_at']]])){
      if(!Object.hasOwn(changes,field))continue;const data=changes[field];
      if(!data||typeof data!=='object'||Array.isArray(data)||!Object.keys(data).length||Object.keys(data).some(k=>!allowed.includes(k)))throw Error('invalid_application_input');
      draft=editApplication(draft,workspace,profile,{...input,expected_revision:draft.revision,operation,data},now,savedResume);
    }
    // Both pure edits have validated before profile-store performs its single atomic write.
    return {...draft,revision:current.revision+1};
  }
  const next=structuredClone(current), data=input.data??{};
  switch(input.operation) {
    case 'status': {
      if(data.status!=='closed'&&data.status!==next.status&&journeyBlocked(next)){const plan=journeyPlan(next),index=plan.findIndex(n=>n.id===journeyCurrent(next));if(plan.some((n,i)=>i>index&&n.type===data.status)||['following','preparing','applied','assessment','interview','offer'].indexOf(/** @type {string} */ (data.status))>['following','preparing','applied','assessment','interview','offer'].indexOf(next.status))throw Error('invalid_application_input');}

      if(!Object.hasOwn(applicationStatuses,/** @type {string} */ (data.status))) throw new Error('invalid_application_input');
      const occurred=date(data.occurred_at??now,false);
      if(data.status==='closed'&&data.closed_reason&&!Object.hasOwn(closedReasons,data.closed_reason)) throw new Error('invalid_application_input');
      if(data.channel && !applicationChannels.includes(data.channel)) throw new Error('invalid_application_input');
      if(data.application_url!==undefined) next.application_url=applicationURL(data.application_url);
      if(data.channel!==undefined) next.application_channel=data.channel||null;
      if(data.status==='applied') {
        next.applied_at=Object.hasOwn(data,'applied_at')?date(data.applied_at):date(occurred,false);
        if(data.resume_choice==='current') { if(next.submitted_resume_snapshot) throw new Error('submitted_snapshot_immutable'); next.submitted_resume_snapshot=snapshot(workspace,profile,now); }
        else if(data.resume_choice==='saved') {
          if(next.submitted_resume_snapshot)throw Error('submitted_snapshot_immutable');
          if(!savedResume||savedResume.id!==data.saved_resume_id)throw Error('current_reviewed_resume_required');
          next.submitted_resume_snapshot={id:randomUUID(),source_resume_variant_id:savedResume.sourceVariantId,source_resume_variant_revision:savedResume.sourceVariantRevision,
            captured_at:now,content:structuredClone(savedResume.content),content_hash:savedResume.contentHash};
        }
        else if(data.resume_choice && !['other','unrecorded'].includes(data.resume_choice)) throw new Error('invalid_application_input');
      }
      const effectiveTime=data.status==='applied'?(next.applied_at??occurred):occurred;
      if(next.status!==data.status) next.events.push(event(next,'status',applicationStatuses[/** @type {keyof typeof applicationStatuses} */ (data.status)],effectiveTime,text(data.note??''),{from:next.status,to:data.status,closed_reason:data.status==='closed'?(data.closed_reason||null):null,confirmed_job_text_hash:hash(workspace.confirmed_job_text)}));
      else if(['applied','closed'].includes(data.status)) {
        const latest=next.events.findLast(e=>e.type==='status'&&e.metadata.to===data.status);
        if(latest) { latest.occurred_at=effectiveTime; if(data.note!==undefined)latest.note=text(data.note); latest.updated_at=now; latest.metadata.closed_reason=data.status==='closed'?(data.closed_reason||null):null; }
      }
      next.status=/** @type {string} */ (data.status); next.closed_at=data.status==='closed'?occurred:null; next.closed_reason=data.status==='closed'?(data.closed_reason||null):null; break;
    }
    case 'journey': {
      if(!data||Object.keys(data).some(k=>!['stages','decisions','channel','resume_choice','saved_resume_id','applied_at'].includes(k))||!Array.isArray(data.decisions))throw Error('invalid_application_input');
      const hasAppliedTime=Object.hasOwn(data,'applied_at'),appliedTime=hasAppliedTime?date(data.applied_at):undefined;
      if(hasAppliedTime&&appliedTime!==null&&data.applied_at!==next.applied_at&&!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00(?:\.000)?(?:Z|[+-]\d{2}:\d{2})$/.test(/** @type {string} */ (data.applied_at)))throw Error('invalid_application_date');
      const previous=journeyPlan(next),stages=validateJourneyPlan(/** @type {Parameters<typeof validateJourneyPlan>[0]} */ (data.stages),previous),labels=journeyLabels(stages),initialId=journeyCurrent(next);let currentId=initialId;
      const removed=previous.filter(old=>!stages.some(n=>n.id===old.id));if(stages.some(n=>next.archived_stages?.some(old=>old.id===n.id)))throw Error('invalid_application_input');
      // Each removal step points into the previous plan; labels preserve all IDs.
      for(const step of journeyRemovalSteps(next,stages)){const oldLabels=journeyLabels(previous),from=/** @type {typeof oldLabels[number]} */ (oldLabels.find(n=>n.id===step.from.id)),
        to=/** @type {typeof oldLabels[number]} */ (oldLabels.find(n=>n.id===step.to.id));next.events.push(event(next,'journey',from.label+' · 删除轮次，已撤回至 '+to.label,now,'',{stage_id:from.id,stage_type:from.type,stage_label:from.label,outcome:'reverted',to_stage_id:to.id,to_stage_label:to.label,reason:'round_removed'}));next.status=to.type;next.closed_at=null;next.closed_reason=null;currentId=to.id;}
      if(removed.length)next.archived_stages=[...(next.archived_stages??[]),...structuredClone(removed)];
      const statusFor=/** @param {keyof typeof applicationStatuses} status @param {import('./application-write').Payload} [extra] */ (status,extra={})=>{const changed=editApplication(next,workspace,profile,{...input,expected_revision:next.revision,operation:'status',data:{status,occurred_at:now,...extra}},now,savedResume);Object.assign(next,changed);};
      if(data.channel!==undefined&&!applicationChannels.includes(data.channel)&&data.channel!=='')throw Error('invalid_application_input');
      for(const decision of data.decisions){
        if(!decision||Object.keys(decision).some(k=>!['stageId','action','targetId'].includes(k))||decision.targetId!==undefined&&!['advance_to','not_entered','cancel_not_entered','cancel_result'].includes(decision.action)||next.status==='closed'&&!['retreat','cancel_not_entered','cancel_result'].includes(decision.action))throw Error('invalid_application_input');
        if(decision.action==='identify'&&currentId===null&&stages.find(n=>n.id===decision.stageId)?.type===next.status){currentId=decision.stageId;const label=/** @type {typeof labels[number]} */ (labels.find(n=>n.id===currentId));next.events.push(event(next,'journey','确认当前阶段 · '+label.label,now,'',{stage_id:label.id,stage_type:label.type,stage_label:label.label,outcome:'identified'}));continue;}
        if(decision.stageId!==currentId)throw Error('invalid_application_input');
        const index=stages.findIndex(n=>n.id===currentId),node=labels[index];if(!node)throw Error('invalid_application_input');
        /** @type {'advanced'|'reverted'|'failed'|'accepted'|'declined'} */ let outcome;
        let to=null;
        /** @type {string[]} */
        let skipped=[];
        let pairedStatusId=null;
        if(['advance','advance_to'].includes(decision.action)){
          if(journeyBlocked({...next,stage_plan:stages,current_stage_id:currentId}))throw Error('invalid_application_input');
          const target=decision.action==='advance'?index+1:labels.findIndex(n=>n.id===decision.targetId);
          if(decision.action==='advance_to'&&(target<=index+1||stages.slice(index+1,target).some(n=>!['assessment','interview'].includes(n.type))))throw Error('invalid_application_input');
          to=labels[target];if(!to)throw Error('invalid_application_input');outcome='advanced';skipped=labels.slice(index+1,target).map(n=>n.id);
          const priorAppliedEvents=to.type==='applied'&&(next.applied_at||next.events.some(e=>e.type==='status'&&e.metadata.to==='applied'))?next.events:null;
          const eventCount=next.events.length;
          statusFor(/** @type {keyof typeof applicationStatuses} */ (to.type),to.type==='applied'?{applied_at:hasAppliedTime?appliedTime:priorAppliedEvents?next.applied_at:next.applied_at??now,channel:data.channel??next.application_channel??'',resume_choice:next.submitted_resume_snapshot?'unrecorded':data.resume_choice??'unrecorded',...(data.saved_resume_id?{saved_resume_id:data.saved_resume_id}:{})}:{});
          if(priorAppliedEvents)next.events=priorAppliedEvents;
          const statusEvent=next.events.at(-1);
          if(!priorAppliedEvents&&next.events.length>eventCount&&statusEvent?.type==='status'){
            pairedStatusId=statusEvent.id;
            if(statusEvent.occurred_at===now)statusEvent.metadata.stage_id=to.id;
          }
        }else if(decision.action==='not_entered'){
          const target=labels.find(n=>n.id===decision.targetId);if(!target||!['assessment','interview'].includes(target.type)||labels.indexOf(target)<=index||journeyFlow({...next,stage_plan:stages,current_stage_id:currentId}).find(n=>n.id===target.id)?.state==='not_entered')throw Error('invalid_application_input');
          next.events.push(event(next,'journey','未进入 '+target.label,now,'',{stage_id:node.id,stage_type:node.type,stage_label:node.label,outcome:'not_entered',to_stage_id:target.id,to_stage_label:target.label}));continue;
        }else if(decision.action==='cancel_not_entered'){
          const target=labels.find(n=>n.id===decision.targetId),marked=journeyFlow({...next,stage_plan:stages,current_stage_id:currentId}).find(n=>n.id===target?.id);if(!target||marked?.state!=='not_entered'||marked.notEnteredFrom!==currentId)throw Error('invalid_application_input');
          next.events.push(event(next,'journey','撤销未进入 '+target.label,now,'',{stage_id:node.id,stage_type:node.type,stage_label:node.label,outcome:'not_entered_cancelled',to_stage_id:target.id,to_stage_label:target.label}));continue;
        }else if(decision.action==='cancel_result'){
          const target=journeyResultToUndo({...next,stage_plan:stages,current_stage_id:currentId});if(!target||target.id!==decision.targetId)throw Error('invalid_application_input');
          if(['accepted','declined'].includes(/** @type {string} */ (target.metadata?.outcome))){next.status=node.type;next.closed_at=null;next.closed_reason=null;}
          next.events.push(event(next,'journey','撤销 '+node.label+'结果',now,'',{stage_id:node.id,stage_type:node.type,stage_label:node.label,outcome:'result_cancelled',cancelled_event_id:target.id}));continue;
        }else if(decision.action==='retreat'){
          const previousId=journeyPrevious({...next,stage_plan:stages,current_stage_id:currentId});to=labels.find(n=>n.id===previousId);if(!to)throw Error('invalid_application_input');outcome='reverted';next.status=to.type;next.closed_at=null;next.closed_reason=null;
        }else if(decision.action==='fail'&&['applied','assessment','interview','offer'].includes(node.type)){if(journeyFlow({...next,stage_plan:stages}).find(n=>n.id===node.id)?.state==='failed')throw Error('invalid_application_input');outcome='failed';}
        else if(['accept','decline'].includes(decision.action)&&node.type==='offer'){outcome=decision.action==='accept'?'accepted':'declined';statusFor('closed',{closed_reason:decision.action==='accept'?'offer_accepted':'offer_declined'});}
        else throw Error('invalid_application_input');
        next.events.push(event(next,'journey',node.label+' · '+({advanced:(skipped.length?'跳过未经历阶段，':'')+'已推进至 '+to?.label,reverted:'已撤回至 '+to?.label,failed:'未通过',accepted:'已接受 Offer',declined:'未接受 Offer'})[outcome],now,'',{stage_id:node.id,stage_type:node.type,stage_label:node.label,outcome,...(to?{to_stage_id:to.id,to_stage_label:to.label}:{}),...(pairedStatusId?{status_event_id:pairedStatusId}:{}),...(skipped.length?{skipped_stage_ids:skipped}:{})}));
        if(to)currentId=to.id;
      }
      const enteredApplied=data.decisions.some(d=>{const index=stages.findIndex(n=>n.id===d.stageId);return d.action==='advance'&&stages[index+1]?.type==='applied';});
      if(!enteredApplied&&(data.channel!==undefined||data.resume_choice&&data.resume_choice!=='unrecorded')){
        if(!next.applied_at&&!next.events.some(e=>e.type==='status'&&e.metadata.to==='applied'))throw Error('invalid_application_input');
        if(data.channel!==undefined)next.application_channel=data.channel||null;
        if(data.resume_choice&&data.resume_choice!=='unrecorded'){const captured=editApplication({...next,status:'applied'},workspace,profile,{...input,expected_revision:next.revision,operation:'status',data:{status:'applied',applied_at:next.applied_at,occurred_at:now,channel:next.application_channel??'',resume_choice:data.resume_choice,saved_resume_id:data.saved_resume_id}},now,savedResume);next.submitted_resume_snapshot=captured.submitted_resume_snapshot;}
      }
      if(hasAppliedTime&&next.applied_at!==appliedTime){if(!next.events.some(e=>e.type==='status'&&e.metadata.to==='applied'))throw Error('invalid_application_input');next.events.push(event(next,'note',appliedTime?'已修改投递时间':'已清除投递时间',now,'',{previous_applied_at:next.applied_at,applied_at:appliedTime}));next.applied_at=/** @type {string|null} */ (appliedTime);}
      next.stage_plan=structuredClone(stages);next.current_stage_id=currentId;
      next.revision=current.revision;break;
    }
    case 'stage_result': {
      if(!['following','preparing','applied','assessment','interview','offer'].includes(/** @type {string} */ (data.stage))||!['ongoing','passed','failed','unrecorded'].includes(/** @type {string} */ (data.result)))throw Error('invalid_application_input');
      const latest=next.events.findLast(e=>e.type==='stage_result'&&e.metadata.stage===data.stage),occurred=date(data.occurred_at??now,false);
      if(!latest||latest.metadata.result!==data.result||latest.occurred_at!==occurred)next.events.push(event(next,'stage_result',applicationStatuses[/** @type {keyof typeof applicationStatuses} */ (data.stage)]+' · '+({ongoing:'进行中',passed:'已通过',failed:'未通过',unrecorded:'未记录'})[/** @type {NonNullable<typeof data.result>} */ (data.result)],occurred,'',{stage:data.stage,result:data.result}));
      break;
    }
    case 'next_action': next.next_action=text(data.text??'',500); next.next_action_due_at=next.next_action?date(data.due_at):null; break;
    case 'notes': next.notes=text(data.text??'',10000); break;
    case 'record_details': if(Object.keys(data).some(k=>!['notes','application_url'].includes(k)))throw Error('invalid_application_input');next.notes=text(data.notes??next.notes,10000);next.application_url=applicationURL(data.application_url??next.application_url);break;
    case 'snapshot':
      if((!next.applied_at&&!next.events.some(e=>e.type==='status'&&e.metadata.to==='applied'))||next.submitted_resume_snapshot) throw new Error('submitted_snapshot_immutable');
      next.submitted_resume_snapshot=snapshot(workspace,profile,now); break;
    case 'add_event': {
      if(!['note','assessment','interview','offer'].includes(/** @type {string} */ (data.type))) throw new Error('invalid_application_input');
      const scheduled=data.due_at??data.occurred_at??null;
      const metadata={due_at:date(data.due_at),url:applicationURL(data.url),format:text(data.format??'',100),location:text(data.location??'',300),
        calendar_scheduled_at:scheduled?(/^\d{4}-\d{2}-\d{2}$/.test(scheduled)?(date(scheduled,false),scheduled):date(scheduled,false)):null};
      next.events.push(event(next,/** @type {string} */ (data.type),text(data.title??'',200)||({note:'重要记录',assessment:'笔试 / 测评',interview:'面试',offer:'收到 Offer'})[/** @type {NonNullable<typeof data.type>} */ (data.type)],date(data.occurred_at??now,false),text(data.note??''),metadata)); break;
    }
    case 'edit_event': {
      const item=next.events.find(e=>e.id===data.event_id); if(!item) throw new Error('application_event_not_found');
      item.occurred_at=date(data.occurred_at,false); item.note=text(data.note??''); item.updated_at=now;
      if(['start','status','stage_result','journey'].includes(item.type)) { if(item.type==='status' && item.metadata.to==='applied' && next.events.findLast(e=>e.type==='status'&&e.metadata.to==='applied')===item) next.applied_at=item.occurred_at; if(item.type==='start') next.started_at=item.occurred_at;
        if(item.metadata.to==='closed'&&next.status==='closed'&&next.events.findLast(e=>e.type==='status'&&e.metadata.to==='closed')===item) next.closed_at=item.occurred_at; }
      else { if(data.type!==undefined){if(!['note','assessment','interview','offer'].includes(data.type))throw Error('invalid_application_input');item.type=data.type;}const scheduled=Object.hasOwn(data,'due_at')?data.due_at:data.occurred_at;item.title=text(data.title??item.title,200); item.metadata={...item.metadata,due_at:date(data.due_at),url:applicationURL(data.url??item.metadata.url),format:text(data.format??item.metadata.format??'',100),location:text(data.location??item.metadata.location??'',300),calendar_scheduled_at:scheduled?(/^\d{4}-\d{2}-\d{2}$/.test(scheduled)?(date(scheduled,false),scheduled):date(scheduled,false)):null}; } break;
    }
    case 'delete_event': {
      const item=next.events.find(e=>e.id===data.event_id); if(!item) throw new Error('application_event_not_found');
      if(['start','status','stage_result','journey'].includes(item.type)) throw new Error('application_key_event_required');
      next.events=next.events.filter(e=>e.id!==item.id); break;
    }
    default: throw new Error('invalid_application_operation');
  }
  if(next.events.length>500) throw new Error('application_event_limit');
  next.revision++; next.updated_at=now; return next;
}

/** @param {Stored|null|undefined} app */
export function poolApplicationState(app) {
  const applied=Boolean(app&&(app.applied_at||app.submitted_resume_snapshot||
    ['applied','assessment','interview','offer'].includes(app.status)||app.events.some(event=>event.type==='status'&&event.metadata.to==='applied')));
  return {applied,appliedAt:app?.applied_at??null,channel:app?.application_channel??null,
    undoRevision:app?.events.at(-1)?.metadata?.quick_apply?.revision===app?.revision&&app?.status==='applied'?app.revision:null,
    canMark:!applied&&(!app||['following','preparing'].includes(app.status))&&!journeyBlocked(app)};
}

/** @param {Stored|null} app @param {Workspace} workspace @param {Profile} profile @param {import('./application-write').PoolAction} options */
export function editPoolApplication(app,workspace,profile,{operation,channel,url,expectedRevision},now=new Date().toISOString()) {
  if(operation==='undo_pool_application') {
    // A matching undoRevision requires an applied record with the last quick_apply marker.
    const state=poolApplicationState(app),
      last=/** @type {Entry & {metadata:{from:string,quick_apply:NonNullable<Entry["metadata"]["quick_apply"]>}}} */ (app?.events.at(-1));
    if(!state.undoRevision||expectedRevision!==state.undoRevision)throw Error('application_revision_conflict');
    return {.../** @type {Stored} */ (app),status:last.metadata.from,applied_at:null,application_channel:last.metadata.quick_apply.previousChannel,
      application_url:last.metadata.quick_apply.previousUrl,events:/** @type {Stored} */ (app).events.slice(0,-1),revision:/** @type {Stored} */ (app).revision+1,updated_at:now};
  }
  if(poolApplicationState(app).applied)return app;
  if(!poolApplicationState(app).canMark)throw Error('application_revision_conflict');
  const current=app??startApplication(workspace,now,'following');
  const next=editApplication(current,workspace,profile,{application_id:current.id,job_workspace_id:workspace.id,
    expected_revision:current.revision,expected_workspace_updated_at:workspace.updated_at,operation:'status',
    data:{status:'applied',channel,application_url:url,resume_choice:'unrecorded'}},now);
  // canMark excludes applied records, so the status edit appended an event.
  /** @type {Entry} */ (next.events.at(-1)).metadata.quick_apply={revision:next.revision,previousChannel:current.application_channel,previousUrl:current.application_url};
  return next;
}

/** @param {Stored[]} items @param {{id:string}[]} workspaces */
export function validateApplications(items, workspaces) {
  if(!Array.isArray(items)||new Set(items.map(a=>a.id)).size!==items.length||new Set(items.map(a=>a.job_workspace_id)).size!==items.length) throw new Error('invalid_applications');
  for(const app of items) {
    if(typeof app.id!=='string'||!app.id||!workspaces.some(w=>w.id===app.job_workspace_id)||!Object.hasOwn(applicationStatuses,app.status)||!Number.isSafeInteger(app.revision)||app.revision<1||!Array.isArray(app.events)||app.events.length>500||
      new Set(app.events.map(e=>e.id)).size!==app.events.length||app.events.filter(e=>e.type==='start').length!==1||
      app.events.some(e=>!e.id||e.application_id!==app.id||!['start','status','note','assessment','interview','offer','stage_result','journey'].includes(e.type)||typeof e.title!=='string'||typeof e.note!=='string'||!e.metadata||!Number.isFinite(Date.parse(e.occurred_at))||e.type==='status'&&!Object.hasOwn(applicationStatuses,/** @type {string} */ (e.metadata.to))||e.type==='stage_result'&&(!['following','preparing','applied','assessment','interview','offer'].includes(/** @type {string} */ (e.metadata.stage))||!['ongoing','passed','failed','unrecorded'].includes(/** @type {string} */ (e.metadata.result))))||
      typeof app.next_action!=='string'||typeof app.notes!=='string'||app.closed_reason&&!Object.hasOwn(closedReasons,app.closed_reason)||
      [app.started_at,app.created_at,app.updated_at].some(d=>!Number.isFinite(Date.parse(d)))||
      [app.applied_at,app.closed_at,app.next_action_due_at].some(d=>d!==null&&!Number.isFinite(Date.parse(d)))) throw new Error('invalid_applications');
    if(app.stage_plan!==undefined){validateJourneyPlan(app.stage_plan);if(app.current_stage_id!==null&&(typeof app.current_stage_id!=='string'||!app.stage_plan.some(n=>n.id===app.current_stage_id)))throw Error('invalid_applications');}
    if(app.archived_stages!==undefined){if(!Array.isArray(app.archived_stages)||app.archived_stages.some(n=>!['assessment','interview'].includes(n?.type)||app.stage_plan?.some(active=>active.id===n.id)))throw Error('invalid_applications');validateJourneyPlan([...journeyPlan(null).slice(0,3),...app.archived_stages,/** @type {typeof app.archived_stages[number]} */ (journeyPlan(null).at(-1))]);}
    const historicalStages=[...(app.stage_plan??[]),...(app.archived_stages??[])],cancelledResults=new Set();for(const [index,e]of app.events.entries())if(e.type==='journey'){
      if(!historicalStages.some(n=>n.id===e.metadata.stage_id&&n.type===e.metadata.stage_type)||!['advanced','failed','accepted','declined','identified','reverted','not_entered','not_entered_cancelled','result_cancelled'].includes(/** @type {string} */ (e.metadata.outcome))||e.metadata.to_stage_id&&!historicalStages.some(n=>n.id===e.metadata.to_stage_id))throw Error('invalid_applications');
      if(e.metadata.outcome==='result_cancelled'){const id=e.metadata.cancelled_event_id,target=app.events.slice(0,index).find(record=>record.id===id);if(typeof id!=='string'||cancelledResults.has(id)||!target||(target.metadata?.stage_id??target.metadata?.stage)!==e.metadata.stage_id||!(target.type==='stage_result'&&target.metadata.result==='failed'||target.type==='journey'&&['failed','accepted','declined'].includes(/** @type {string} */ (target.metadata.outcome))))throw Error('invalid_applications');cancelledResults.add(id);}
    }
    if(app.submitted_resume_snapshot) { const saved=app.submitted_resume_snapshot;
      if(!saved.id||!saved.source_resume_variant_id||!Number.isSafeInteger(saved.source_resume_variant_revision)||!Number.isFinite(Date.parse(saved.captured_at))||
        !saved.content||!['zh','en'].includes(saved.content.language)||!Array.isArray(saved.content.experiences)||!Array.isArray(saved.content.skills)||
        hash(JSON.stringify(saved.content))!==saved.content_hash) throw new Error('invalid_applications');
    }
  } return items;
}

/** @param {{status?:string,job_workspace_id:string,updated_at:string}[]} items @param {{id:string,title:string,company?:string}[]} workspaces */
export function applicationOverview(items,workspaces,{status='',query=''}={}) {
  const rows=items.map(app=>({...app,workspace:/** @type {typeof workspaces[number]} */ (workspaces.find(w=>w.id===app.job_workspace_id))}));
  const counts={active:items.filter(a=>a.status!=='closed').length,interview:items.filter(a=>a.status==='interview').length,offer:items.filter(a=>a.status==='offer').length,closed:items.filter(a=>a.status==='closed').length};
  return {counts,items:rows.filter(a=>(!status||a.status===status)&&(!query||`${a.workspace.company} ${a.workspace.title}`.toLowerCase().includes(query.toLowerCase()))).sort((a,b)=>b.updated_at.localeCompare(a.updated_at))};
}

/** @param {Pick<Stored,"next_action"|"next_action_due_at">} app */
export function actionDueLabel(app,now=Date.now()) { if(!app.next_action||!app.next_action_due_at) return ''; const due=new Date(app.next_action_due_at);
  if(due.getTime()<now) return '已到期'; const today=new Date(now); const tomorrow=new Date(now);tomorrow.setDate(today.getDate()+1);
  if(due.toDateString()===today.toDateString()) return '今天'; if(due.toDateString()===tomorrow.toDateString()) return '明天'; return `${due.getMonth()+1}月${due.getDate()}日`; }
