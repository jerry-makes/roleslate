import {installAnalysisRunProgress} from './analysis-run-progress.mjs';
import {waitForTask} from './task-client.mjs';

const phases = {
  organizing: ['正在整理经历', 0, .92],
  reviewing: ['正在读取整理结果', .92, .95],
};
const cancelled = 'task_cancelled';

export function organizationRun(parent, api, confirmLegacySend) {
  parent.querySelectorAll(':scope > .analysis-run-progress').forEach(old => old.remove());
  const authorization = new AbortController();
  const progress = installAnalysisRunProgress(null, {parent, phases, completeLabel:'整理已完成'});
  let task, stopped = false;
  function check() { if (stopped) throw Error(cancelled); }
  async function stop() {
    stopped = true;
    authorization.abort();
    progress.reset();
    if (task) await api('/api/profile/tasks/cancel', {taskId:task.task_id});
  }
  async function extract(input) {
    const response = await api('/api/profile/tasks', {action:'/api/profile/organization/extract', input}, {
      confirmLegacySend, authorizationSignal:authorization.signal,
      fetchRequest(path, options) {
        check();
        progress.set('organizing');
        return fetch(path, options);
      },
    }).catch(error => { check(); throw error; });
    task = response.task;
    if (stopped) { await stop(); check(); }
    const result = await waitForTask(task, api).catch(error => { check(); throw error; });
    check();
    progress.set('reviewing');
    return result;
  }
  return {extract, stop, check, reset:progress.reset, complete(host) {
    if(host.closest('.book-organizer')){
      const completion=document.createElement('span');
      completion.className='book-organizer-completion';
      completion.append(progress.element);host.prepend(completion);
    }else host.prepend(progress.element);
    progress.complete();
  }};
}
