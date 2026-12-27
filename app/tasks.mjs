// @ts-check
/** @import {TaskRecord, LiveRun, RunnerPorts, TaskRunner} from './task-contract.ts' */
import { isDeepStrictEqual } from "node:util";
import { randomUUID } from "node:crypto";
import { TASK_ACTIONS } from "./task-actions.mjs";
import { taskDeadline } from "./ai-timing.mjs";
export { TASK_ACTIONS } from "./task-actions.mjs";

// One runner per independent scope or job. Creation is serialized within that scope.
/** @param {RunnerPorts} ports @returns {TaskRunner} */
export function createTaskRunner({ store, execute, invalidate, log = () => {}, timeoutMs = taskDeadline(), timeoutForTask = () => timeoutMs, jobWorkspaceId = null, allowedActions = TASK_ACTIONS, governanceLifecycle }) {
  const owner = randomUUID(), active = /** @type {Map<string,Promise<void>>} */ (new Map()),
    controllers=/** @type {Map<string,LiveRun>} */ (new Map()),
    locks = /** @type {Map<string,Promise<unknown>>} */ (new Map()),
    terminal = /** @type {Map<string,TaskRecord>} */ (new Map());
  /** @param {TaskRecord} task @param {string} name */
  const event = (task, name) => log({ event: name, taskId: task.task_id,
    action: task.task_type, status: task.status,
    elapsedMs: Math.max(0, Date.parse(task.finished_at ?? new Date().toISOString()) -
      Date.parse(task.started_at ?? task.created_at)) });
  /** @template T @param {string} key @param {()=>Promise<T>} work @returns {Promise<T>} */
  const serial = (key, work) => {
    const next = (locks.get(key) ?? Promise.resolve()).then(work);
    locks.set(key, next.catch(() => {}));
    return next;
  };
  /** @param {string} key @returns {Promise<TaskRecord | null>} */
  const read = async (key) => {
    let task = await store.readTask(key);
    if (task && terminal.get(key)?.task_id === task.task_id) return /** @type {TaskRecord} */ (terminal.get(key));
    if (task && ["pending", "running"].includes(task.status) && task.owner !== owner) {
      task = { ...task, status: "interrupted", finished_at: new Date().toISOString(),
        error: "task_interrupted", result: null };
      await store.saveTask(key, task, task.task_id);
      governanceLifecycle?.observeInterruptedTask(task);
      event(task, "task_interrupted");
    }
    const run=controllers.get(key);
    if (run?.id===task?.task_id && run?.stage &&
        /** @type {TaskRecord} */ (task).status==='running')
      return {.../** @type {TaskRecord} */ (task), analysisStage:run.stage};
    return task;
  };
  /** @param {string} key @param {TaskRecord} task */
  async function run(key, task) {
    const controller=new AbortController();
    const reportable=['/api/profile/analyze','/api/profile/answer','/api/profile/proactive'].includes(task.task_type);
    /** @type {LiveRun} */
    const runState={id:task.task_id,controller,stage:null,changed:reportable?new AbortController():null};
    controllers.set(key,runState);
    /** @type {NodeJS.Timeout | undefined} */
    let timer;
    let timedOut=false;
    const progress=()=>{if(!controller.signal.aborted)timer?.refresh();};
    /** @param {string} stage */
    const reportStage=stage=>{
      if(!runState.changed||controller.signal.aborted||controllers.get(key)!==runState||runState.stage===stage)return;
      progress();
      runState.stage=stage;
      runState.changed.abort();
      runState.changed=new AbortController();
    };
    try {
      governanceLifecycle?.assertRunnable(task);
      task = { ...task, status: "running", started_at: new Date().toISOString() };
      await store.saveTask(key, task, task.task_id);
      if(controller.signal.aborted)throw Error('task_cancelled');
      event(task, "task_started");
      const result = await Promise.race([
        execute(key, task,{signal:controller.signal,reportStage,progress}),
        new Promise((_,reject)=>controller.signal.addEventListener('abort',()=>reject(Error('task_cancelled')),{once:true})),
        new Promise((_, reject) => { timer = setTimeout(() => {
          try {governanceLifecycle?.interruptTask(task.task_id);}catch { /* Never permit late business commits after interruption. */ }
          timedOut=true;invalidate(key);controller.abort(); reject(new Error("task_timeout"));
        }, timeoutForTask(task)); }),
      ]);
      task = { ...task, result: result.body,
        status: result.status >= 200 && result.status < 300 ? "completed" : "failed",
        error: result.status >= 200 && result.status < 300 ? null : result.body.error ?? "task_failed",
        resource_id: result.body.analysisId ?? result.body.variant?.id ??
          (result.body.profile ? "current-profile" : "current-job") };
    } catch (error) {
      try {governanceLifecycle?.taskFailed(task);}catch { /* Preserve ledger holds on persistence failure. */ }
      task = { ...task, status: "failed", error: timedOut ? "task_timeout" : /** @type {Error} */ (error).message === "task_cancelled" ? "task_cancelled" : /** @type {Error} */ (error).message === "task_timeout" ?
        "task_timeout" : "task_execution_failed", result: null };
    } finally {
      clearTimeout(timer);
      task = { ...task, finished_at: new Date().toISOString() };
      try { await store.saveTask(key, task, task.task_id); event(task, "task_" + task.status); }
      catch { log({ event: "task_result_not_saved", taskId: task.task_id, action: task.task_type }); }
      terminal.set(key, task);
      active.delete(key);controllers.delete(key);runState.changed?.abort();
    }
  }
  return {
    hasActiveWork:key=>key===undefined?active.size>0:active.has(key),
    read:key=>serial(key,()=>read(key)),
    async waitForAnalysis(key,id,disconnect,seenStage){
      const current=controllers.get(key);
      if(current?.id===id&&current.changed&&(seenStage===undefined||current.stage===(seenStage||null))){
        const wake=AbortSignal.any([current.changed.signal,disconnect,AbortSignal.timeout(15000)]);
        if(!wake.aborted)await new Promise(resolve=>wake.addEventListener('abort',resolve,{once:true}));
      }
      return disconnect.aborted?null:read(key);
    },
    stop(key,id){return serial(key,async()=>{const task=await read(key),run=controllers.get(key);if(!task||task.task_id!==id)throw Error('task_changed');if(!['pending','running'].includes(task.status))return task;if(!run||run.id!==id)throw Error('task_not_owned');invalidate(key);governanceLifecycle?.interruptTask(task.task_id);run.controller.abort();await active.get(key);return read(key);});},
    start(key, action, input, authorize = () => true, admission) {
      return serial(key, async () => {
        if (!allowedActions.has(action) || !input || typeof input !== "object" || Array.isArray(input))
          throw new Error("invalid_task_action");
        const previous = await read(key);
        if (previous && ["pending", "running"].includes(previous.status)) {
          if (previous.task_type !== action || !isDeepStrictEqual(previous.input,input))
            throw new Error("task_in_progress");
          return previous;
        }
        if (!authorize()) throw new Error("beta_rate_limit");
        /** @type {TaskRecord} */
        const task = { task_id: randomUUID(), task_type: action, owner, status: "pending",
          job_workspace_id: jobWorkspaceId,
          created_at: new Date().toISOString(), started_at: null, finished_at: null,
          error: null, resource_id: null, input, result: null };
        if(governanceLifecycle)task.governance=await governanceLifecycle.bindTask(admission,task);
        try {await store.saveTask(key, task, previous?.task_id ?? null);}
        catch(error){governanceLifecycle?.taskFailed(task);throw error;}
        terminal.delete(key);
        event(task, "task_created");
        // Hold the execution promise on the server, independent of the response/browser.
        active.set(key, run(key, task));
        return task;
      });
    },
  };
}
