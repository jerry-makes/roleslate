// @ts-check
/**
 * @import {TaskBody, TaskView, TaskResponse} from '../task-contract.ts'
 * @typedef {{verifyLegacyRecipient: boolean, authorizationSignal: AbortSignal,
 *   fetchRequest(path:string, options:RequestInit):Promise<Response>}} OrganizationOptions
 * @typedef {(url:string, input?:object, options?:OrganizationOptions)=>Promise<TaskResponse<TaskBody>>} TaskAPI
 */
import {installAnalysisRunProgress} from './analysis-run-progress.mjs';
import {waitForTask} from './task-client.mjs';

/** @type {import('../../ui/src/RunProgress.tsx').Bands} */
const phases = {
  organizing: ['正在整理经历', 0, .92],
  reviewing: ['正在读取整理结果', .92, .95],
};
const cancelled = 'task_cancelled';
export const emptyMaterialMessage = '未提取到可记录的经历，请补充你实际做过的事。';

/** @param {HTMLElement} parent @param {TaskAPI} api */
export function organizationRun(parent, api) {
  parent.querySelectorAll(':scope > .analysis-run-progress').forEach(old => old.remove());
  const authorization = new AbortController();
  const progress = installAnalysisRunProgress(null, {parent, phases, completeLabel:'整理已完成'});
  /** @type {TaskView<TaskBody> | undefined} */
  let task;
  let stopped = false;
  function check() { if (stopped) throw Error(cancelled); }
  async function stop() {
    stopped = true;
    authorization.abort();
    progress.reset();
    if (task) await api('/api/profile/tasks/cancel', {taskId:task.task_id});
  }
  /** @param {object} input */
  async function extract(input) {
    const response = await api('/api/profile/tasks', {action:'/api/profile/organization/extract', input}, {
      verifyLegacyRecipient:true, authorizationSignal:authorization.signal,
      fetchRequest(path, options) {
        check();
        return fetch(path, options);
      },
    }).catch(error => { check(); throw error; });
    task = response.task;
    if (stopped) { await stop(); check(); }
    progress.set('organizing');
    const result = await waitForTask(task, api).catch(error => { check(); throw error; });
    check();
    if(!result?.empty)progress.set('reviewing');
    return result;
  }
  return {
    extract, stop, check, reset:progress.reset,
    /** @param {HTMLElement} host */
    complete(host) {
      if(host.closest('.book-organizer')){
        const completion=document.createElement('span');
        completion.className='book-organizer-completion';
        completion.append(progress.element);
        host.prepend(completion);
      }else host.prepend(progress.element);
      progress.complete();
    }
  };
}
