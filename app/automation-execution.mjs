// @ts-check
import {taskConditions,localTaskResult} from './automation-tasks.mjs';
import {omitAcceptedJobs,summaryRequest} from './automation-summary.mjs';
import {effectiveZone,systemTimeZone} from './public/automation-schedule.mjs';
import {awaitMail as awaitOperation} from './operation-wait.mjs';
import {poolOutcome} from './notification-events.mjs';

/**
 * @typedef {import('./automation-scheduler.mjs').Task & {accountId?:string,lastCheckedAt?:string}} Task
 * @typedef {import('./automation-summary.mjs').Approval} Approval
 * @typedef {import('./automation-summary.mjs').Summary & {from:string,conditions?:Conditions,ai?:{skipped?:string}}} Summary
 * @typedef {ReturnType<typeof localTaskResult>} LocalResult
 * @typedef {import('./automation-runner.mjs').Invocation} Invocation
 * @typedef {import('./automation-outcomes.mjs').Value} Value
 * @typedef {{counts:{newJobs:number}}} DailyResult
 * @typedef {import('../ui/src/automation-conditions.ts').Conditions} Conditions
 * @typedef {import('../ui/src/local-results.ts').OverviewState} Snapshot
 * @typedef {import('../ui/src/notification-contract.ts').PoolResult} PoolResult
 * @typedef {NonNullable<PoolResult['sources']>[number] & {
 *   source?:{name?:string},name?:string,imported?:unknown[],updated?:unknown[]
 * }} Source
 * @typedef {Omit<PoolResult,'sources'|'imported'> & {
 *   sources?:Source[],imported?:unknown[],stopReason?:string
 * }} Refresh
 * @typedef {ReturnType<typeof summaryRequest>} SummaryCall
 * @typedef {{
 *   now():number,
 *   snapshot:(key:string,args:Task)=>Promise<Snapshot>,
 *   store:{
 *     readAssistantData(key:string):Promise<Snapshot['assistantData']>,
 *     automationJobSummary?:<T extends 'summarize_jobs'|'daily_overview'>(key:string,type:T,args:Task,stamp:number,zone:string)=>Promise<T extends 'summarize_jobs'?Summary:{newJobs:number}>
 *   },
 *   discovery:{refresh:(key:string,options:{force:true,signal?:AbortSignal,trigger:'scheduled',newJobLimit?:number})=>Promise<Refresh>},
 *   publicJobSearch?:(key:string,conditions:Conditions,signal?:AbortSignal)=>Promise<Value>,
 *   syncMail:(key:string,accountId:string,signal:AbortSignal|undefined,source:string,manual:false,limit?:number)=>Promise<Value>,
 *   checkAI:(key:string,task:Task,approval?:Approval)=>Promise<Approval>,
 *   aiModels:{request:(key:string,value:SummaryCall['request'])=>Promise<Parameters<SummaryCall['apply']>[1]>},
 *   edit:(key:string,change:(data:{automations:Task[]})=>void)=>Promise<unknown>
 * }} Host
 */

/** @param {Host['store']} store @returns {store is Required<Host['store']>} */
function supportsSummary(store) {
  return !!store.automationJobSummary;
}

/** @param {Refresh} result */
function collectionSummary(result) {
  const outcome=poolOutcome(result);
  const status=/** @type {string} */(outcome==='idle'?(result.status==='unsupported'?'disabled':result.status):outcome);
  const failedSources=result.sources?.filter(s=>s.status==='failed').map(s=>s.source?.name??s.name??'来源')??[];
  if ((status==='failed'||status==='partial') && (result.directory?.failed||result.directory?.failures?.length)) {
    failedSources.push('招聘目录');
  }
  const summary={
    status,...(result.stopReason?{stopReason:result.stopReason}:{}),
    found:outcome==='idle'&&result.cached?0:result.found,
    added:result.imported?.length??result.changeCounts?.imported??
      result.sources?.reduce((n,s)=>n+(s.imported?.length??0),0)??0,
    updated:Array.isArray(result.updated)?result.updated.length:result.updated??result.changeCounts?.updated??
      result.sources?.reduce((n,s)=>n+(s.updated?.length??0),0)??null,
    sourceCount:outcome==='idle'?0:result.sources?.length??null,
    requests:result.requests,unexecutedSources:result.unexecutedSources??[],failedSources,
  };
  if (['failed','interrupted','unsupported'].includes(status)||status==='stopped'&&result.stopReason!=='job_limit') {
    throw Object.assign(Error('automation_failed'),{result:summary});
  }
  return summary;
}

/** @param {Host} host */
export function createExecutor({now,store,snapshot,discovery,publicJobSearch,syncMail,checkAI,aiModels,edit}) {
  /** @param {string} key @param {string} type @param {Invocation} input @param {AbortSignal} [signal] @param {Approval} [initial] */
  return async function execute(key,type,input,signal,initial) {
    // Manual updates carry only title and type. Only stored tasks enter the other paths.
    let args=/** @type {Task} */ (input);
    if (type==='summarize_jobs' && args.aiModelId && !args.lastCheckedAt && args.summaryRetryFrom) {
      args={...args,lastCheckedAt:args.summaryRetryFrom};
    }
    if (type==='sync_mail') {
      return syncMail(key,/** @type {string} */(args.accountId),signal,'自动化任务：'+(args.title??'邮箱同步'),false,
        taskConditions(type,args.conditions).mailLimit);
    }
    if (['summarize_jobs','check_mail','check_calendar','check_applications','check_followups','daily_overview'].includes(type)) {
      const c=taskConditions(type,args.conditions);
      let sync;
      if (type==='check_mail'&&c.syncFirst) sync=await syncMail(key,/** @type {string} */(args.accountId),signal,'自动化任务：'+args.title,false,c.mailLimit);
      signal?.throwIfAborted();
      const zone=args.timeZone?effectiveZone(args):systemTimeZone();
      /** @type {LocalResult|Summary} */
      let result;
      if (type==='summarize_jobs' && supportsSummary(store)) {
        result=await awaitOperation(()=>store.automationJobSummary(key,type,{...args,conditions:c},now(),zone),signal);
      } else {
        /** @returns {Promise<Snapshot|import('../ui/src/local-results.ts').MailState>} */
        const read=()=>type==='check_mail'
          ?store.readAssistantData(key).then(assistantData=>({assistantData}))
          :snapshot(key,args);
        const state=await awaitOperation(read,signal);
        const stamp=now();
        result=localTaskResult(state,type,args,stamp,zone);
        if (type==='daily_overview' && supportsSummary(store)) {
          const summary=await awaitOperation(()=>store.automationJobSummary(key,type,{...args,conditions:c},stamp,zone),signal);
          /** @type {DailyResult} */(result).counts.newJobs=summary.newJobs;
        }
      }
      signal?.throwIfAborted();
      if (type==='summarize_jobs') {
        const summary=/** @type {Summary} */(result);
        summary.conditions=c;
        if (args.aiModelId) {
          const info=await checkAI(key,args,initial);
          omitAcceptedJobs(summary,args.summaryCompletedJobIds);
          if (summary.jobs.length) {
            // Keep the first lookback window across a failed request or restart.
            if (!args.lastCheckedAt) await edit(key,data=>{
              const current=data.automations.find(t=>t.id===args.id);
              if (current?.revision!==args.revision) throw Error('ai_configuration_changed');
              current.summaryRetryFrom=summary.from;
            });
            const {request,apply}=summaryRequest(summary.jobs,args.id,info,signal);
            const response=await aiModels.request(key,request);
            await checkAI(key,args,info);
            apply(summary,response);
          } else summary.ai={observations:[],skipped:'没有新增岗位，未调用 AI'};
        }
      }
      return {...result,...(sync?{sync}:{})};
    }
    if (type==='search_public_jobs') {
      if (!publicJobSearch) throw Error('automation_failed');
      return publicJobSearch(key,taskConditions(type,args.conditions),signal);
    }
    if (type==='update_jobs') {
      const c=taskConditions(type,input.conditions);
      let result;
      try {
        result=await discovery.refresh(key,{force:true,signal,trigger:'scheduled',
          ...(c.maxNewJobs===undefined?{}:{newJobLimit:c.maxNewJobs})});
      } catch (error) {
        if (/** @type {Error} */(error).message!=='discovery_subscription_disabled') throw error;
        result={status:'disabled',sources:[],requests:0,found:0};
      }
      return collectionSummary(result);
    }
    throw Error('assistant_invalid_input');
  };
}
