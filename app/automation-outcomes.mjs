// @ts-check
import {sameSummaryScope} from './automation-tasks.mjs';
import {nextSchedule} from './public/automation-schedule.mjs';

/**
 * @typedef {import('./automation-scheduler.mjs').Task & {lastRunAt?:string,lastCheckedAt?:string}} Task
 * @typedef {{type:string,title:string}} SingleRun
 * @typedef {{stage?:string,message?:string,nextAction?:string}} Failure
 * @typedef {{status?:string,to?:string,added?:number,counts?:Record<string,number|undefined>,ai?:{observations:{jobId:string}[]}}} Value
 * @typedef {{message:string,cancelled?:boolean,result?:Value,failure?:Failure}} RunError
 * @typedef {Omit<import('./automation-scheduler.mjs').History,'taskId'> & {
 *   taskId?:string|null,scheduled?:boolean,result?:Value,failure?:Failure
 * }} RecordRow
 * @typedef {{runs:RecordRow[],automations:Task[]}} Data
 * @typedef {{runId:string,id:string|null,now:()=>number}} Context
 */

/** @type {Record<string,string>} */
const summaryErrors = {
  ai_rate_limited: 'AI 服务请求过于频繁，请稍后重试。',
  ai_balance_insufficient: '服务商余额不足，请检查账户余额。',
  ai_auth_failed: '服务商拒绝认证，请检查 AI 服务连接。',
  ai_key_required: '请在 AI 服务配置中重新保存此连接的 API Key。',
  ai_network_failed: '无法连接 AI 服务商，请检查网络后重试。',
  ai_provider_failed: 'AI 服务商未完成请求，请稍后重试。',
  ai_invalid_response: 'AI 汇总结果未通过校验，请重新运行。',
  ai_busy: '已有 AI 请求正在处理，请稍后重试。'
};

// Called inside the same edit that has just rechecked the captured revision.
// The task handed to execution must not alias later changes to the stored plan.
/**
 * @param {Data} data
 * @param {Context} context
 * @param {Task|SingleRun} task
 * @param {boolean} scheduled
 * @param {string[]} triggerSources
 * @param {string|null} oneShot
 */
export function recordStart(data,{runId,id,now},task,scheduled,triggerSources,oneShot) {
  const stamp=new Date(now()).toISOString();
  if (!oneShot) {
    const plan=/** @type {Task} */(task);
    plan.nextRunAt=nextSchedule(now(),plan);
    if (plan.frequency==='once') {
      plan.enabled=false;
      plan.revision++;
    }
    plan.lastStatus='running';
  }
  const snapshot=structuredClone(task);
  data.runs.push({
    id:runId,taskId:id,title:snapshot.title,type:snapshot.type,
    status:'running',startedAt:stamp,scheduled,triggerSources,
  });
  return snapshot;
}

/** @param {Data} data @param {Context} context @param {Pick<Task,"title"|"type"> & Partial<Task>} task @param {Value} value */
export function recordCompletion(data,{runId,id,now},task,value) {
  const run=/** @type {RecordRow} */(data.runs.find(row=>row.id===runId));
  run.status=value.status==='partial'?'partial':'completed';
  run.result=value;
  run.finishedAt=new Date(now()).toISOString();
  const current=data.automations.find(plan=>plan.id===id);
  if (!current) return;
  current.lastStatus=run.status;
  current.lastRunAt=run.finishedAt;
  if (!value.to || (current.revision!==task.revision && !sameSummaryScope(current,task))) return;
  if (value.ai && run.status==='partial') {
    const completed=new Set(current.summaryCompletedJobIds);
    for (const item of value.ai.observations) completed.add(item.jobId);
    current.summaryCompletedJobIds=[...completed];
  } else {
    current.lastCheckedAt=value.to;
    delete current.summaryRetryFrom;
    delete current.summaryCompletedJobIds;
  }
}

/** @param {string|undefined} type */
function failureStage(type) {
  if (type==='update_jobs'||type==='search_public_jobs') return '获取岗位';
  return type==='sync_mail'?'同步邮箱':'读取本地数据';
}

/**
 * @param {Data} data @param {Context} context @param {AbortSignal} signal
 * @param {RunError} error @param {(error:RunError)=>string} describe
 */
export function recordFailure(data,{runId,id,now},signal,error,describe) {
  const row=data.runs.find(item=>item.id===runId);
  if (!row) return;
  row.status=signal.aborted||error.cancelled||error.message==='ai_cancelled'?'cancelled':'failed';
  const aiSummaryFailure=row.type==='summarize_jobs' && error.message?.startsWith('ai_');
  row.error=row.status==='cancelled'?'任务已停止，已保存结果保留。':
    (aiSummaryFailure && summaryErrors[error.message]) || describe(error);
  row.failure=aiSummaryFailure?{stage:'AI 汇总'}:{
    stage:error.failure?.stage??failureStage(row.type),
    nextAction:error.failure?.nextAction??'检查来源、邮箱连接或任务设置后，手动重试；已有记录不会删除。',
  };
  if (error.result) row.result=error.result;
  row.finishedAt=new Date(now()).toISOString();
  const current=data.automations.find(plan=>plan.id===id);
  if (current) current.lastStatus=row.status;
}
