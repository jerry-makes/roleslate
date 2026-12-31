// @ts-check
/** @import {PublicModel, PublicAccount} from '../ui/src/configuration-contract.ts' */
/** @import {OverviewState, MailState, SummaryRange, JobFilters} from '../ui/src/local-results.ts' */
/**
 * @typedef {import('../ui/assistant-contract.ts').AssistantSnapshot['automations'][number]} Task
 * @typedef {Pick<Task,'type'|'aiModelId'|'conditions'>} Scope
 * @typedef {Scope & Pick<Task,'triggers'|'frequency'|'dailyTime'|'time'|'weeklyTime'|'weekdays'|'timeZone'|'timeZoneMode'>} Plan
 */
import {taskConditions} from './automation-conditions.mjs';
export {conditionPreview,taskConditions} from './automation-conditions.mjs';
import {jobSummary,mailSummary,reminderSummary} from './automation-local-results.mjs';
import {createHash} from 'node:crypto';

// Local checks use the same missed-run policy as other scheduled work.
/** @param {string} type @param {boolean} [syncFirst] */
export function localCheck(type,syncFirst=false){
  return !syncFirst&&['check_mail','check_calendar','check_applications','check_followups','daily_overview'].includes(type);
}

// Bind unattended runs to the destination shown when the schedule was enabled.
// No credential material or historical model permissions are copied.
/** @param {PublicModel|null|undefined} model */
export function scheduleDestination(model){
  if(!model)return null;
  return createHash('sha256').update(JSON.stringify([model.provider,model.baseUrl,model.protocol,model.connectionId??null,model.secretRef])).digest('hex');
}

// A recurring plan follows the connection. A pending user click is for one exact model.
/** @param {PublicModel|null|undefined} model */
export function taskConfirmation(model){
  if(!model)return null;
  return createHash('sha256').update(JSON.stringify([scheduleDestination(model),model.id,
    model.modelId,model.version,model.reasoningEffort??null])).digest('hex');
}

/** @param {{models:PublicModel[],defaultId?:string|null,connections?:PublicAccount[]}|null|undefined} settings */
export function currentScheduleModel(settings){
  const model=settings?.models.find(m=>m.id===settings.defaultId);
  if(!model?.connectionId)return model;
  const owner=/** @type {NonNullable<typeof settings>} */(settings).connections?.find(c=>c.id===model.connectionId);
  if(!owner)return null;
  return {...model,provider:owner.provider,baseUrl:owner.baseUrl,protocol:owner.protocol,secretRef:owner.secretRef,ownerName:owner.name};
}
/** @param {Plan} t */
export const automationPlanSignature=t=>createHash('sha256').update(JSON.stringify([t.type,t.aiModelId??null,t.conditions??{},[...(t.triggers??[t.frequency??'daily'])].sort(),t.dailyTime??t.time,t.weeklyTime??t.time,[...(t.weekdays??[])].sort(),t.timeZone,t.timeZoneMode??'fixed'])).digest('hex');
/** @param {Scope} first @param {Scope} second */
export function sameSummaryScope(first, second) {
  return first.type === 'summarize_jobs' && second.type === first.type &&
    Boolean(first.aiModelId) && first.aiModelId === second.aiModelId &&
    JSON.stringify(first.conditions) === JSON.stringify(second.conditions);
}
/** @param {OverviewState|MailState} state @param {string} type
 * @param {SummaryRange & {conditions?:unknown}} args @param {number} now @param {string} timeZone */
export function localTaskResult(state,type,args={},now=Date.now(),timeZone='Asia/Shanghai'){
  // Only check_mail reads a partial snapshot in createExecutor.
  // taskConditions validates the runtime discriminator before supplying
  // job filters for summarize_jobs and a non-empty list for check_mail.
  const conditions=taskConditions(type,args.conditions);
  if(type==='summarize_jobs')return jobSummary(/** @type {OverviewState} */(state),args,/** @type {JobFilters} */(conditions),now);
  if(type==='check_mail')return mailSummary(state,/** @type {string[]} */(conditions.mailTypes));
  return reminderSummary(/** @type {OverviewState} */(state),type,conditions,now,timeZone);
}
