import {useState, type KeyboardEvent, type ReactNode} from 'react';
import {mountView} from './mount-rows';
import {RunMetrics, type Display, type HistoryItem, type Insight, type Job, type Observation, type Result} from './RunMetrics';

function groupObservations(ai: Insight | string | undefined, jobs: Job[]) {
  const known = new Set(jobs.map(job => job.id).filter(Boolean));
  const byJob = new Map<string, Observation[]>();
  const unassigned: Observation[] = [];
  const detail = typeof ai === 'string' ? undefined : ai;
  const items = Array.isArray(detail?.observations) ? detail.observations : [];
  for (const item of items) {
    const note = typeof item === 'string' ? {text: item} : item;
    if (!note || ![note.text, note.quote].some(value => typeof value === 'string' && value.trim())) continue;
    if (!note.jobId || !known.has(note.jobId)) {
      unassigned.push(note);
      continue;
    }
    const rows = byJob.get(note.jobId) ?? [];
    rows.push(note);
    byJob.set(note.jobId, rows);
  }
  const legacy = typeof ai === 'string' ? ai : detail?.summary ?? detail?.text ??
    (typeof detail?.observations === 'string' ? detail.observations : '');
  if (typeof legacy === 'string' && legacy.trim()) unassigned.push({text: legacy});
  return {byJob, unassigned};
}

function Notes({rows}: {rows: Observation[]}) {
  return <>{rows.map((item, index) => <div className="automation-job-observation" key={index}>
    {item.text && <p>{item.text}</p>}
    {item.quote && <small>{'依据：' + item.quote}</small>}
  </div>)}</>;
}

// Compact rows keep the button beside the job and the panel below the entire row.
function Disclosure({label, rows, heading}: {
  label: string; rows: Observation[]; heading?: (trigger: ReactNode) => ReactNode;
}) {
  const [id] = useState(() => 'summary-' + crypto.randomUUID());
  const [open, setOpen] = useState(false);
  const button = <button type="button" className="automation-title automation-summary-toggle"
    aria-label={label} aria-controls={id} aria-expanded={open}
    onClick={() => setOpen(value => !value)}>{heading ? undefined : label}</button>;
  return <>
    {heading ? heading(button) : button}
    <div id={id} className="automation-row-reveal" data-open={String(open)} inert={!open}>
      <div className="automation-reveal-clip"><Notes rows={rows}/></div>
    </div>
  </>;
}

interface Destination {
  href?: string;
  id?: string;
  applicationId?: string;
}
interface Description {
  name?: string;
  details: (string | undefined)[];
}

function ResultLink({item, action, name, details}: Description & {item: Destination; action: string}) {
  const href = item.href ?? (item.applicationId
    ? '/my-jobs?panel=records&application=' + encodeURIComponent(item.applicationId)
    : '/mailbox?mail=' + encodeURIComponent(String(item.id)));
  const metadata = details.filter(Boolean);
  return <>
    <a className="workbench-text-link" href={href} aria-label={name ? action + '：' + name : undefined}>{name || action}</a>
    {metadata.length > 0 && <div className="automation-result-metadata">
      {metadata.map((value, index) => <span key={index}>{value}</span>)}
    </div>}
  </>;
}

function Links<T extends Destination>({title, action, rows, describe}: {
  title: string; action: string; rows?: T[]; describe: (item: T) => Description;
}) {
  if (!rows?.length) return null;
  const group = (items: T[]) => <ul className="automation-result-items">
    {items.map((item, index) => <li key={index}><ResultLink item={item} action={action} {...describe(item)}/></li>)}
  </ul>;
  return <>
    <h4>{title}</h4>
    {group(rows.slice(0, 5))}
    {rows.length > 5 && <details><summary>查看更多</summary>{group(rows.slice(5))}</details>}
  </>;
}

function moveBetweenNotes(event: KeyboardEvent<HTMLUListElement>) {
  const {target, key} = event;
  if (!['ArrowDown','ArrowUp','Home','End'].includes(key) || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (!(target instanceof HTMLButtonElement) || !target.matches('.automation-summary-toggle')) return;
  const toggles = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('.automation-summary-toggle')];
  const next = key === 'Home' ? 0 : key === 'End' ? toggles.length - 1 :
    toggles.indexOf(target) + (key === 'ArrowDown' ? 1 : -1);
  event.preventDefault();
  toggles[Math.max(0, Math.min(toggles.length - 1, next))]?.focus();
}

function JobRow({job, rows, compact}: {job: Job; rows?: Observation[]; compact: boolean}) {
  const heading = (toggle?: ReactNode) => <div className="automation-job-row">
    <div><ResultLink item={job} action="查看岗位" name={job.title} details={[job.company,job.location]}/></div>
    {toggle}
  </div>;
  if (!compact || !rows) return <li>{heading()}{rows && <Notes rows={rows}/>}</li>;
  return <li><Disclosure label={[job.title, job.company, 'AI 汇总'].filter(Boolean).join(' · ')}
    rows={rows} heading={heading}/></li>;
}

type Paging = {
  page: number;
  totalPages: number;
  change: (target: number) => Promise<void>;
};

function PageControls({page, totalPages, change}: Paging) {
  return <nav className="automation-job-pager" aria-label="新增岗位分页">
    <button type="button" className="secondary small" disabled={page === 1}
      onClick={() => void change(page - 1)}>上一页</button>
    <span tabIndex={-1} aria-live="polite">{'第 ' + page + ' / ' + totalPages + ' 页'}</span>
    <button type="button" className="secondary small" disabled={page === totalPages}
      onClick={() => void change(page + 1)}>下一页</button>
  </nav>;
}

interface Page {
  paging?: Paging;
  jobs: Job[];
  total: number;
  ai?: Insight | string;
  caption: string;
}
function JobPage({jobs, total, ai, caption, paging}: Page) {
  const {byJob, unassigned} = groupObservations(ai, jobs);
  const partial = jobs.length === total && byJob.size > 0 && byJob.size < total && !unassigned.length;
  const compact = total > 5;
  return <>
    <h4 className="automation-job-count" hidden={caption === '匹配岗位'}>
      {caption}<span>{String(total)}</span>
      {partial && <span className="automation-count-secondary">{'已汇总 ' + byJob.size}</span>}
    </h4>
    {unassigned.length > 0 && <Disclosure label="AI 汇总" rows={unassigned}/>}
    <div className="automation-job-scroll" tabIndex={0} role="region" aria-label={caption + '列表'}>
      <ul className="automation-result-items automation-summary-jobs" aria-label={caption + '明细'}
        onKeyDown={compact ? moveBetweenNotes : undefined}>
        {jobs.map((job, index) => <JobRow key={index} job={job} rows={byJob.get(job.id)} compact={compact}/>)}
      </ul>
      {paging && <PageControls {...paging}/>}
    </div>
    {typeof ai === 'object' && ai?.skipped && <p>{ai.skipped}</p>}
  </>;
}

function RunContent({run, display}: {run: HistoryItem; display: Display}) {
  const v = run.result ?? {};
  const ai = run.type === 'summarize_jobs' && v.jobs?.length ? undefined : v.ai;
  const skipped = typeof ai === 'object' ? ai?.skipped : undefined;
  const noJobs = run.type === 'summarize_jobs' && v.counts?.newJobs === 0 && skipped === '没有新增岗位，未调用 AI';
  const {unassigned} = groupObservations(ai, []);
  return <>
    <RunMetrics run={run} display={display}/>
    {skipped && <p className="automation-run-note">{noJobs ? '未调用 AI 汇总' : skipped}</p>}
    {unassigned.length > 0 && <Disclosure label="AI 汇总" rows={unassigned}/>}
    <Links title="需要关注的邮件" action="查看邮件" rows={v.mail}
      describe={m => ({name:m.subject, details:[display.mailLabels[m.type] ?? '招聘通知']})}/>
    <Links title="日程安排" action="查看日程" rows={v.dueSoon}
      describe={t => ({name:t.title, details:[/^[0-9-]{10}$/.test(t.dueAt) ? t.dueAt : display.date(t.dueAt), t.overdue ? '已逾期' : '', t.jobTitle]})}/>
    <Links title="待跟进申请" action="查看申请" rows={v.staleApplications}
      describe={a => ({name:a.title, details:[a.company,'更新于' + display.date(a.updatedAt)]})}/>
    {!!v.jobs?.length && <section className="automation-job-results"/>}
    {Array.isArray(v.failedSources) && v.failedSources.length > 0 && <section className="automation-source-issues">
      <strong>{'未完成来源（' + v.failedSources.length + '）'}</strong>
      <ul>{v.failedSources.map((source, index) => <li key={index}>{source}</li>)}</ul>
      <p>已有岗位保留。</p>
    </section>}
  </>;
}

interface ResultPorts {
  display: Display;
  dialog: HTMLDialogElement;
  taskNames: Record<string, string>;
  readPage(id: string, page: number): Promise<Pick<Result, 'jobs' | 'counts'>>;
  pagerAtListEnd(port: HTMLElement, pager: HTMLElement, options: {
    refocus: boolean; allowTrailingPadding: boolean;
  }): void;
  afterSurfaceExit(dialog: HTMLDialogElement, release: () => void): void;
}

const missingResults: Record<string, string> = {
  failed:'任务未能完成，未记录具体原因。',
  partial:'只有部分步骤完成，未记录具体结果。',
  running:'正在执行，结果尚未生成。',
  cancelled:'任务已停止，没有保存结果。',
  interrupted:'运行中断，没有保存结果。',
  waiting_authorization:'运行时的 AI 配置不可用。',
  deduplicated:'本次触发已合并，没有单独的运行结果。',
  account_removed:'原邮箱已移除，没有可显示的同步结果。'
};

function absence(host: HTMLElement, text: string) {
  const line = document.createElement('p');
  line.className = 'automation-run-absence';
  line.textContent = text;
  host.append(line);
}

// Replace the list alone. An open mail disclosure outside this region must stay open.
function attachPages(region: HTMLElement, run: HistoryItem, ports: ResultPorts) {
  const result = run.result!;
  const jobs = result.jobs!;
  const summary = run.type === 'summarize_jobs';
  const size = 50;
  const remote = summary && result.conditions && result.displayLimit === size;
  let releasePage: (() => void) | undefined;

  function draw(items: Job[], page: number, total: number, refocus: boolean) {
    releasePage?.();
    region.replaceChildren();
    const totalPages = Math.ceil(total / size);
    region.classList.toggle('is-paged', totalPages > 1);
    releasePage = mountView(region, <JobPage jobs={items} total={total}
      ai={summary ? result.ai : undefined}
      caption={run.type === 'search_public_jobs' ? '匹配岗位' : '新增岗位'}
      paging={totalPages < 2 ? undefined : {page, totalPages, change}}/>);
    if (totalPages < 2) return;
    const port = region.querySelector<HTMLElement>('.automation-job-scroll')!;
    const pager = port.querySelector<HTMLElement>('.automation-job-pager')!;
    const [previous, next] = pager.querySelectorAll('button');
    ports.pagerAtListEnd(port, pager, {refocus, allowTrailingPadding:true});

    async function change(target: number) {
      if (pager.getAttribute('aria-busy') === 'true') return;
      pager.setAttribute('aria-busy', 'true');
      previous.disabled = next.disabled = true;
      try {
        const part = remote ? await ports.readPage(run.id, target) :
          {jobs: jobs.slice((target - 1) * size, target * size), counts:{newJobs:total}};
        if (!region.isConnected) return;
        const count = part.counts?.newJobs;
        if (!part.jobs?.length || !Number.isSafeInteger(count)) throw Error('岗位列表已变化，请重新打开运行记录。');
        draw(part.jobs, target, count!, true);
      } catch (e) {
        if (!region.isConnected) return;
        pager.removeAttribute('aria-busy');
        previous.disabled = page === 1;
        next.disabled = page === totalPages;
        let error = region.querySelector<HTMLElement>('[role=alert]');
        if (!error) {
          error = document.createElement('p');
          region.append(error);
          error.role = 'alert';
        }
        error.textContent = (e as Error).message;
      }
    }
  }
  draw(jobs.slice(0,size), 1, remote ? result.counts?.newJobs ?? jobs.length : jobs.length, false);
  return () => releasePage?.();
}

export function mountRunResult(parent: HTMLElement, run: HistoryItem, ports: ResultPorts) {
  const {taskNames, dialog, display} = ports;
  if (run.status === 'missed') {
    const task = Object.hasOwn(taskNames,run.type) ? taskNames[run.type] : '';
    const action = run.type === 'daily_overview' ? '生成每日求职概览' :
      run.type === 'check_followups' ? '检查待处理的求职事项' : task || '执行任务';
    absence(parent, '本次未' + action + '，没有运行结果。');
    return;
  }
  const summary = document.createElement('div');
  summary.className = 'automation-result';
  parent.append(summary);
  const releaseContent = mountView(summary, <RunContent run={run} display={display}/>);
  if (!summary.childElementCount) {
    releaseContent();
    summary.remove();
    if (!run.error) absence(parent, missingResults[String(run.status)] ?? '这条记录没有保存结果明细。');
    return;
  }
  const region = summary.querySelector<HTMLElement>('.automation-job-results');
  const releasePage = region && attachPages(region, run, ports);
  // An earlier queued close can arrive after another run has opened.
  function closed() {
    if (dialog.open && dialog.contains(summary)) return;
    dialog.removeEventListener('close', closed);
    ports.afterSurfaceExit(dialog, () => {
      releasePage?.();
      releaseContent();
    });
  }
  dialog.addEventListener('close', closed);
}
