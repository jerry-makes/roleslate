import {createPortal} from 'react-dom';
import {mountView} from './mount-rows';
import {mountRunResult} from './RunContent';
import type {HistoryItem} from './RunMetrics';
import {bindTaskButton, type Task} from './TaskRows';

type Run = HistoryItem & {
  triggerSources?: string[];
  scheduled?: boolean;
  failure?: { nextAction?: string };
};
type Controls = Parameters<typeof mountRunResult>[2] & {
  header: HTMLElement;
  footer: HTMLElement;
  labels: Record<string, string>;
  task?: Task;
  running?: string | null;
  runningIds?: string[];
  retry(button: HTMLButtonElement, task: Task): void;
  edit(task: Task): void;
  remove(button: HTMLButtonElement): void;
};

const triggers: Record<string,string> = {
  once:'仅一次', startup:'启动应用', schedule:'定时计划', daily:'每天', weekly:'每周'
};

function Status({run, options}: {run: Run; options: Controls}) {
  const mode = run.triggerSources?.length ?
    run.triggerSources.map(key => triggers[key] ?? '未记录').join('、') :
    run.scheduled === false ? '手动运行' : run.scheduled === true ? '自动触发' : '';
  const date = run.startedAt && Number.isFinite(Date.parse(run.startedAt))
    ? options.display.date(run.startedAt) : '';
  const label = run.status === 'failed' ? '运行失败' :
    options.labels[String(run.status)] ?? run.status ?? '状态未记录';
  return <>
    <span className="automation-status" data-status={String(run.status)}>{label}</span>
    {(date || mode) && <time>{[date,mode].filter(Boolean).join(' · ')}</time>}
  </>;
}

function Failure({run, retry}: {run: Run; retry: boolean}) {
  const message = run.status === 'waiting_authorization' ? '本次未执行，运行时的 AI 配置不可用。' :
    retry ? run.error : String(run.error).replace('，可手动重试。','。').replace('后手动重试。','。');
  const next = String(run.failure?.nextAction ?? '');
  const hint = retry ? next : next.replace('后，手动重试；已有记录不会删除。','。');
  return <><p>{message}</p>{hint && hint !== message && <p>{hint}</p>}</>;
}

// A drawer reuses its native title and footer. Keep the previous tree alive
// through the exit animation and release it before reusing those slots.
const releases = new WeakMap<HTMLElement, () => void>();

export function mountRunDetails(parent: HTMLElement, run: Run, options: Controls) {
  const {footer, header, task, running, runningIds} = options;
  releases.get(header)?.();
  const title = header.querySelector<HTMLElement>('.drawer-title-copy')!;
  const content = document.createElement('div');
  content.className = 'automation-run-content';
  parent.append(content);
  title.querySelector('.automation-run-meta')?.remove();
  const meta = document.createElement('div');
  meta.className = 'automation-run-meta';
  title.append(meta);

  const blocked = task?.runBlocked ?? !!running;
  const eligible = task && task.frequency !== 'once' && run.status !== 'running';
  const retry = !!(eligible && !blocked && (!task.aiModelId || task.aiReady));
  const error = run.error ? document.createElement('div') : null;
  if (error) {
    error.className = 'automation-run-error';
    content.append(error);
  }

  footer.querySelector('.automation-recovery-actions')?.remove();
  footer.querySelector('[data-delete-run]')?.remove();
  const close = footer.lastElementChild;
  const recovery = eligible ? document.createElement('div') : null;
  if (recovery) {
    recovery.className = 'automation-recovery-actions';
    footer.insertBefore(recovery,close);
  }
  const release = mountView(meta, <>
    <Status run={run} options={options}/>
    {error && createPortal(<Failure run={run} retry={retry}/>, error)}
    {task && recovery && createPortal(<>
      <button type="button" className="primary small" disabled={!retry}
        title={retry ? undefined : blocked ? '已有任务正在运行' : '请前往 AI 配置检查当前模型'}
        ref={bindTaskButton(button => options.retry(button, task))}>重新运行</button>
      <button type="button" className="small" ref={bindTaskButton(() => options.edit(task))}>修改任务</button>
    </>, recovery)}
  </>);
  releases.set(header, release);
  mountRunResult(content,run,options);

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'danger';
  remove.textContent = '删除这条记录';
  remove.disabled = run.status === 'running' || (runningIds ?? [running]).includes(run.id);
  remove.dataset.deleteRun = '';
  remove.onclick = () => options.remove(remove);
  footer.insertBefore(remove, close);
}
