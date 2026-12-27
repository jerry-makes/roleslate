// @ts-check
import { taskLabel } from "/task-actions.mjs";
/**
 * @template T
 * @param {import('../task-contract').TaskView<T>} task
 * @param {(url:string)=>Promise<import('../task-contract').TaskResponse<T>>} request
 * @param {(label:string, stage:string|null)=>void} [onStatus]
 * @param {{waitForAnalysis?:boolean}} [options]
 */
export async function waitForTask(task, request, onStatus = () => {}, {waitForAnalysis = false} = {}) {
  while (["pending", "running"].includes(task.status)) {
    onStatus(taskLabel(task.task_type),task.analysisStage??null);
    if(!waitForAnalysis)await new Promise((done) => setTimeout(done, 250));
    const path=waitForAnalysis?'/api/profile/tasks?waitForAnalysis='+encodeURIComponent(task.task_id)+'&stage='+encodeURIComponent(task.analysisStage??''):'/api/profile/tasks?id='+encodeURIComponent(task.task_id);
    const next = (await request(path)).task;
    if (!next || next.task_id !== task.task_id) throw new Error("superseded_request");
    task = next;
  }
  if (task.status !== "completed") {
    /** @type {Error & {body?:T|null, task?:import('../task-contract').TaskView<T>}} */
    const error = new Error(task.error ?? "task_execution_failed");
    error.body = task.result; error.task = task;
    throw error;
  }
  return task.result;
}
