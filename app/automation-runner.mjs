// @ts-check
import {randomUUID} from 'node:crypto';
import {automationPlanSignature} from './automation-tasks.mjs';
import {recordStart,recordCompletion,recordFailure} from './automation-outcomes.mjs';

/**
 * @typedef {import('./automation-outcomes.mjs').Task} Task
 * @typedef {import('./automation-outcomes.mjs').Data} Data
 * @typedef {import('./automation-outcomes.mjs').RunError} RunError
 * @typedef {import('./automation-outcomes.mjs').Value} Value
 * @typedef {import('./workbench-activity.mjs').Run} Run
 * @typedef {ReturnType<typeof import('./workbench-activity.mjs').createWorkActivity>} Activity
 * @typedef {import('./automation-summary.mjs').Approval} Approval
 * @typedef {Approval & {
 *   ready?:boolean,needsStructured?:boolean,confirmation?:unknown,destination?:string,error?:unknown
 * }} Decision
 * @typedef {Pick<Task,'type'|'title'> & Partial<Task>} Invocation
 * @typedef {{localOnly?:boolean,confirmedRevision?:number,confirmedDestination?:unknown}} Confirmation
 * @typedef {Confirmation & {
 *   scheduled?:boolean,oneShot?:string|null,triggerSources?:string[],onStarted?:()=>void,
 *   expected?:{revision:number,at?:string,startup?:boolean}
 * }} Options
 * @typedef {Pick<Activity,'runs'|'blocked'|'lane'|'activeFor'> & {
 *   store:{readAssistantData(key:string):Promise<Pick<Data,'automations'>>},
 *   edit(key:string,change:(data:Data)=>void):Promise<unknown>,
 *   checkAI:(key:string,task:Task)=>Promise<Decision>,
 *   execute(key:string,type:string,task:Invocation,signal:AbortSignal,initial?:Decision):Promise<Value>,
 *   autoEnabled(task:Task,destination?:string|null):boolean,
 *   currentDestination(key:string,data:Pick<Data,'automations'>):Promise<string|null|undefined>,
 *   now():number,stopped():boolean,manualCollectionBusy(key:string):boolean,
 *   graceFor(task:Invocation):number,workbenchError(error:RunError):string
 * }} Host
 */

/** @param {{automationInfo:(key:string,id:string)=>Promise<Decision>}|undefined} aiModels */
export function createApprovalCheck(aiModels) {
  /** @param {string} key @param {Task} task @param {Approval} [initial] */
  return async function checkAI(key,task,initial) {
    if(!aiModels)throw Error('ai_automation_not_ready');
    const info=await aiModels.automationInfo(key,task.id);
    if(info.needsStructured)throw Error('ai_capability_required');
    if(!info.ready)throw Error('ai_automation_not_ready');
    /** @type {Array<keyof Approval>} */
    const fields=['configurationSignature','consentGeneration','planSignature','revision'];
    if(info.planSignature&&info.planSignature!==automationPlanSignature(task)||
      info.revision!==undefined&&info.revision!==task.revision||
      initial&&fields.some(k=>initial[k]!==info[k]))throw Error('ai_configuration_changed');
    return info;
  };
}

/** @param {Host} host */
export function createTaskRunner(host) {
  const {store,edit,now,stopped,activeFor,manualCollectionBusy,blocked,lane,runs,
    autoEnabled,currentDestination,checkAI,graceFor,execute,workbenchError}=host;

  /** @param {string} key @param {string|null} id @param {Options} [options] */
  async function runTask(key,id,{
    scheduled=false,expected,confirmedRevision,confirmedDestination,oneShot=null,
    triggerSources=[],localOnly=false,onStarted
  }={}) {
    if(stopped()||activeFor(key).some(r=>r.id===id))throw Error('automation_busy');
    const runId=randomUUID(),controller=new AbortController();
    /** @type {Run} */
    const run={key,runId,id,controller,type:oneShot};
    if(oneShot) {
      if(oneShot==='update_jobs'&&manualCollectionBusy(key))throw Error('automation_collection_busy');
      if(blocked(key,{type:oneShot}))throw Error('automation_busy');
      run.resource=lane({type:oneShot});
    }
    runs.set(runId,run);
    const context={runId,id,now};
    let started=false;
    /** @type {number|undefined} */ let checkedRevision;
    try {
      /** @type {Decision|undefined} */ let initial;
      if(!oneShot) {
        const original=(await store.readAssistantData(key)).automations.find(t=>t.id===id);
        controller.signal.throwIfAborted();
        if(!original)throw Error('assistant_invalid_input');
        run.type=original.type;
        run.resource=lane(original);
        checkedRevision=original.revision;
        if(original.type==='update_jobs'&&manualCollectionBusy(key))throw Error('automation_collection_busy');
        if(blocked(key,original,run))throw Error('automation_busy');
        if(original.aiModelId) {
          if(scheduled&&!autoEnabled(original,await currentDestination(key,{automations:[original]})))
            throw Error('automation_confirmation_required');
          if(localOnly)throw Error('automation_confirmation_required');
          try {
            initial=await checkAI(key,original);
          } catch(error) {
            if(!scheduled)throw error;
            // Record a blocked occurrence once. A later configuration change must not replay it.
            initial={error};
          }
        }
      }

      // Check the current plan again inside the write, after waiting for storage.
      /** @type {Invocation|undefined} */ let captured;
      await edit(key,data=>{
        /** @type {Invocation|undefined} */
        const plan=oneShot==='update_jobs'?{type:oneShot,title:'手动更新岗位池'}:data.automations.find(t=>t.id===id);
        controller.signal.throwIfAborted();
        if(!oneShot&&checkedRevision!==plan?.revision)throw Error('assistant_revision_conflict');
        if(scheduled&&plan?.aiModelId&&(!plan.scheduleDestination||
          initial?.destination!==plan.scheduleDestination&&!initial?.error))throw Error('automation_confirmation_required');
        if(!scheduled&&plan?.aiModelId&&(!confirmedDestination||
          confirmedDestination!==initial?.confirmation||confirmedRevision!==plan.revision))throw Error('ai_configuration_changed');
        if(!plan||scheduled&&!plan.enabled)throw Error('assistant_invalid_input');
        if(blocked(key,plan,run))throw Error('automation_busy');
        const missedLookup=!scheduled&&localOnly&&confirmedRevision===plan.revision&&
          plan.type==='search_public_jobs'&&!plan.aiModelId&&plan.lastStatus==='missed'&&
          !plan.enabled&&!plan.nextRunAt&&!!id&&data.runs.some(row=>row.taskId===id&&row.status==='missed');
        if(plan.frequency==='once'&&!missedLookup&&(!scheduled||!expected||expected.startup))throw Error('assistant_invalid_input');
        if(expected&&(plan.revision!==expected.revision||(expected.startup
          ?!plan.triggers?.includes('startup')
          :plan.nextRunAt!==expected.at||!plan.nextRunAt||Date.parse(plan.nextRunAt)>now())))throw Error('assistant_invalid_input');
        if(scheduled&&expected?.at&&now()-Date.parse(expected.at)>graceFor(plan))
          throw Error('assistant_invalid_input');
        if(confirmedRevision!==undefined&&plan.revision!==confirmedRevision)throw Error('ai_configuration_changed');
        if(initial?.revision!==undefined&&initial.revision!==plan.revision)throw Error('ai_configuration_changed');
        if(localOnly&&plan.aiModelId)throw Error('automation_confirmation_required');
        if(!!plan.aiModelId!==!!initial)throw Error('ai_configuration_changed');
        captured=recordStart(data,context,plan,scheduled,triggerSources,oneShot);
      });
      started=true;
      onStarted?.();
      if(initial?.error)throw initial.error;
      controller.signal.throwIfAborted();
      // edit resolves only after the storage callback commits its snapshot.
      const task=/** @type {Invocation} */(captured);
      const value=await execute(key,task.type,task,task.type==='sync_mail'||task.conditions?.syncFirst
        ?controller.signal:AbortSignal.any([controller.signal,AbortSignal.timeout(180000)]),initial);
      controller.signal.throwIfAborted();
      await edit(key,data=>recordCompletion(data,context,task,value));
      return {runId};
    } catch(error) {
      if(started)await edit(key,data=>recordFailure(data,context,controller.signal,
        /** @type {RunError} */(error),workbenchError)).catch(()=>{});
      throw error;
    } finally {
      runs.delete(runId);
    }
  }

  /** @param {string} key @param {string} id @param {Confirmation} [options] */
  const startTask=async(key,id,{localOnly=false,confirmedRevision,confirmedDestination}={})=>{
    return new Promise((resolve,reject)=>{
      const p=runTask(key,id,{localOnly,confirmedRevision,confirmedDestination,onStarted:()=>resolve({started:true})});
      p.catch(reject);
    });
  };
  return {runTask,startTask};
}
