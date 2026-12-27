// @ts-check
import {randomUUID} from 'node:crypto';
import {nextSchedule} from './public/automation-schedule.mjs';
import {taskConditions,sameSummaryScope} from './automation-tasks.mjs';

/**
 * @typedef {import('./public/automation-schedule.mjs').Schedule} Schedule
 * @typedef {import('../ui/assistant-contract.ts').AssistantSnapshot['automations'][number]} Task
 * @typedef {Schedule & Pick<Task,'title'|'type'|'aiModelId'|'enabled'|'conditions'> & {
 *   accountId?:string,id?:string
 * }} PlanInput
 * @typedef {Pick<Task,'aiModelId'|'id'|'revision'|'summaryRetryFrom'|'summaryCompletedJobIds'|'type'|'conditions'> & {
 *   createdAt?:string,lastStatus?:string,lastRunAt?:string,lastCheckedAt?:string
 * }} Previous
 * @typedef {{nextRunAt:string|null,scheduleDestination?:string|null}} Check
 */

// Called only after prepareWorkAction rechecks the proposal under the store lock.
// Retain insertion order: legacy storage and receipt comparisons use serialized rows.
/** @param {Previous|undefined} old @param {PlanInput} args @param {Check} checked @param {number} now */
export function savedPlan(old,args,checked,now){
  const conditions=taskConditions(args.type,args.conditions);
  /** @type {Previous & Pick<Task,'time'|'dailyTime'|'weeklyTime'|'timeZone'|'timeZoneMode'|'frequency'|'weekdays'|'triggers'|'enabled'|'title'|'nextRunAt'> & {updatedAt:string,onceAt?:string,scheduleDestination?:string,accountId?:string|null}} */
  const row={
    id:old?.id??randomUUID(),
    revision:(old?.revision??0)+1,
    title:args.title,
    type:args.type,
    ...(args.aiModelId?{aiModelId:args.aiModelId}:{}),
    time:args.time,
    ...(args.dailyTime?{dailyTime:args.dailyTime}:{}),
    ...(args.weeklyTime?{weeklyTime:args.weeklyTime}:{}),
    timeZone:args.timeZone,
    timeZoneMode:args.timeZoneMode??'fixed',
    frequency:args.frequency??'daily',
    ...(args.frequency==='once'?{onceAt:args.onceAt}:{}),
    weekdays:args.weekdays??[],
    ...(args.triggers?{triggers:args.triggers}:{}),
    conditions,
    enabled:args.enabled,
    accountId:args.type==='sync_mail'||conditions.syncFirst?args.accountId:null,
    nextRunAt:checked.nextRunAt,
    createdAt:old?.createdAt??new Date(now).toISOString(),
    updatedAt:new Date(now).toISOString(),
    lastStatus:old?.lastStatus??'never',
    ...(old?.lastRunAt?{lastRunAt:old.lastRunAt}:{}),
    ...(old?.type===args.type&&old.lastCheckedAt&&JSON.stringify(old.conditions)===JSON.stringify(conditions)
      ?{lastCheckedAt:old.lastCheckedAt}:{})
  };
  if(checked.scheduleDestination)row.scheduleDestination=checked.scheduleDestination;
  if(old&&sameSummaryScope(old,row)){
    if(old.summaryRetryFrom)row.summaryRetryFrom=old.summaryRetryFrom;
    if(old.summaryCompletedJobIds)row.summaryCompletedJobIds=old.summaryCompletedJobIds;
  }
  return row;
}

/** @param {Task & {scheduleDestination?:string}} row @param {boolean} enabled
 * @param {Pick<Check,'scheduleDestination'>} checked @param {number} now */
export function togglePlan(row,enabled,checked,now){
  row.enabled=enabled;
  delete row.aiConsent;
  delete row.scheduleDestination;
  if(checked.scheduleDestination)row.scheduleDestination=checked.scheduleDestination;
  row.revision++;
  row.nextRunAt=nextSchedule(now,row);
}
