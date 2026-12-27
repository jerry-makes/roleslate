import {createPoolClocks,poolTimestamp} from './PoolClocks.ts';
import {installProgressPanelDrag} from './ProgressPanelDrag.ts';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import type {
  Counter, Progress, poolElapsedText, poolProgressStage, poolProgressMetricLabels, poolProgressMetricText, poolProgressValues
} from '../../app/pool-progress.mjs';

interface Formatters {
  stage: typeof poolProgressStage;
  elapsed: typeof poolElapsedText;
  labels: typeof poolProgressMetricLabels;
  values: typeof poolProgressValues;
  text: typeof poolProgressMetricText;
}

function description(key: Counter, cached?: boolean) {
  if (key === 'found') return cached
    ? '沿用上次从来源读取的条数，不是本轮结果'
    : '本轮从来源读取的条数，不是岗位池总数';
  if (key === 'failed') return '含部分读取失败的来源';
}

function Receipt({value,format,link}: {value: Progress, format: Formatters, link?:string}) {
  const labels = format.labels(value), counts = format.values(value);
  return (Object.keys(labels) as Counter[]).map(key => {
    const text = format.text(value,key,counts[key]);
    return <div key={key} data-progress-metric={key} title={description(key,value.cacheReused)}>
      <dt>{labels[key]}</dt>
      <dd>{key==='failed' && link
        ? <a href={link} title="查看本轮失败来源" aria-label={'查看本轮失败来源（'+text+'）'}>{text}</a>
        : text}</dd>
    </div>;
  });
}

type Entry = Progress & {
  runId?:string; source?:string; executedSources?:number; resultStatus?:string;
  resumedSourceNames?:string[]; cacheCheckedAt?:string;
  cacheCoverage?:{total:number; missing:number};
};
interface Run { runId:string; failures:unknown[] }
interface Channels {
  progressRow:HTMLElement;
  feedback:HTMLElement;
  stop:HTMLButtonElement;
  onRetry(scope?:'failed',id?:string):void;
  onRestart?:(event:MouseEvent)=>void;
}

function failureRoute(run:Run) {
  return '/crawler?failureRun=' + encodeURIComponent(run.runId);
}

function receiptActions(current:Entry|null, runs:Run[], active:boolean, format:Formatters) {
  const status = current?.resultStatus ?? current?.status;
  const stopped = status === 'stopped' && current?.stopReason === 'stop_requested';
  const own = runs.find(x=>x.runId === current?.runId);
  const batch = own ?? (stopped ? runs[0] : undefined);
  const hasFailures = !active && (format.values(current ?? {}).failed ?? 0) > 0;
  // With two failures, the count opens this run and the footer opens the previous one.
  const earlier = own && hasFailures ? runs[runs.indexOf(own)+1] : undefined;
  const linked = earlier ?? batch ?? (!active ? runs[0] : undefined);
  const prior = linked && linked.runId !== current?.runId;
  const label = status === 'idle' ? '获取岗位' :
    status === 'completed' && !current?.remainingSources && !current?.stopReason ? '再次更新' : '继续更新';
  return {
    batch, stopped, label,
    link: earlier && own ? failureRoute(own) : undefined,
    source: linked ? failureRoute(linked) : '/crawler',
    sourceLabel: !linked ? '查看来源' : prior ? '查看上次失败来源（'+linked.failures.length+'）' : '查看失败来源',
    retryLabel: earlier ? '重试本轮失败' : '重试失败来源',
    retryHidden: active || (!batch && !hasFailures),
    restartHidden: active || current?.scope === 'failed' || (status !== 'stopped' && status !== 'interrupted')
  };
}

function createDateFormat() {
  return new Intl.DateTimeFormat('zh-CN',{
    year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'
  });
}

export function createProgressPanel({progressRow,feedback,stop,onRetry,onRestart}:Channels,format:Formatters) {
  const panel = document.createElement('section');
  panel.className = 'task-progress-floating task-progress-card pool-sync-floating';
  panel.id = 'pool-sync-panel';
  panel.hidden = true;
  panel.tabIndex = -1;
  panel.setAttribute('aria-label','岗位池更新详情');
  document.body.append(panel);
  const root = createRoot(panel);
  const dateFormat = createDateFormat();
  const compact = matchMedia('(max-height: 800px), (max-width: 760px)');
  let current:Entry|null = null, runs:Run[] = [];
  // Starting a run changes its title and actions but retains the preceding receipt
  // until the first actual progress event.
  let receipt:Entry|undefined;
  let batch:Run|undefined;
  let expanded = true, dismissed = true, preserveExpansion = false;
  let opener:(HTMLElement & {disabled?:boolean}) | null = null;
  let namesKey = '', namesOpen = false;
  const active = () => isPoolRunning(current?.status);
  function stageLabel(value:Entry) {
    return format.stage(value) + (typeof value.source === 'string' && value.source.trim() ? '：'+value.source.trim() : '');
  }
  function content(initial=false) {
    const busy = active();
    const actions = receiptActions(current,runs,busy,format);
    batch = actions.batch;
    const stage = !receipt ? '' :
      receipt.stopReason === 'stop_requested' && Number.isSafeInteger(receipt.executedSources)
      ? '已取消 · 已执行 '+receipt.executedSources+' 个来源' : stageLabel(receipt);
    const title = expanded ? '岗位池更新' : current?.status === 'disabled' ? '本轮同步无可用来源' : stageLabel(current ?? {});
    const resumed = current?.resumedSourceCount ?? 0;
    const showResume = !actions.stopped && Number.isSafeInteger(resumed) && resumed>0;
    const names = Array.isArray(current?.resumedSourceNames)
      ? current.resumedSourceNames.filter(n=>typeof n === 'string' && n.trim()) : [];
    const key = JSON.stringify(names);
    if (!initial && key !== namesKey) {
      namesKey = key;
      namesOpen = false;
    }
    const coverage = receipt?.cacheCoverage;
    const checked = receipt?.cacheReused ? poolTimestamp(receipt.cacheCheckedAt) : null;
    const hideCoverage = !coverage || !(coverage.missing > 0);
    const toggleLabel = expanded ? (busy ? '收起岗位更新详情' : '关闭岗位更新详情') : '展开岗位更新详情';
    return <>
      <header>
        <strong>{title}</strong>
        <button type="button" className="secondary" aria-controls="pool-live-progress"
          aria-expanded={initial ? undefined : expanded} aria-label={initial ? undefined : toggleLabel}>
          {initial ? '收起' : expanded ? (busy ? '收起' : '关闭') : '查看进度'}
        </button>
      </header>
      <div className="task-card-content" id="pool-live-progress" inert={!expanded}>
        <div className="task-card-body">
          <div className="task-card-status-line">
            <p className="task-progress-stage"><span className="pool-progress-stage-label" title={receipt ? stage : undefined}>{stage}</span></p>
            <div className="task-card-clocks"/>
          </div>
          <dl className="task-progress-stats"><Receipt value={receipt ?? {}} format={format} link={actions.link}/></dl>
          <div className="pool-result-summary">
            <p className="task-progress-note" data-pool-cache-note="" hidden={checked === null}>
              最近一次实际检查：<time dateTime={checked === null ? undefined : receipt?.cacheCheckedAt}>{checked === null ? '' : dateFormat.format(checked)}</time>
            </p>
            <p className="task-progress-note" data-pool-cache-coverage="" hidden={hideCoverage}>
              {hideCoverage ? '' : coverage.total+' 个来源中有 '+coverage.missing+' 个缺少统计。'}
            </p>
            <p className="task-progress-note" data-pool-resume-note="" hidden={!showResume}>
              {showResume ? '跳过 '+resumed+' 个此前已读完的招聘来源' : ''}
            </p>
            <button className="pool-resume-names-toggle" type="button" hidden={!(resumed>0 && names.length===resumed)}
              aria-controls="pool-resumed-source-names" aria-expanded={namesOpen}>{namesOpen ? '收起名单' : '查看名单'}</button>
            <ul className="pool-resume-names" id="pool-resumed-source-names" hidden={!namesOpen}>
              {names.map((name,index)=><li key={index}>{name}</li>)}
            </ul>
          </div>
        </div>
        <footer className="task-progress-actions">
          <div className="pool-progress-source-controls">
            <a className="ui-action-link secondary" href={actions.source}>{actions.sourceLabel}</a>
            <button className="secondary" type="button" id="pool-retry-failed" hidden={actions.retryHidden}>{actions.retryLabel}</button>
          </div>
          <div className="pool-progress-footer-controls">
            {onRestart && <button className="secondary" type="button" id="pool-restart-fetch" hidden={actions.restartHidden}
              title="重新读取启用的来源，保留已保存岗位">从头获取</button>}
            <button className="secondary" type="button" hidden={busy}>{actions.label}</button>
          </div>
        </footer>
      </div>
    </>;
  }
  const render = (initial=false) => flushSync(()=>root.render(content(initial)));
  render(true);
  const header = panel.querySelector('header')!;
  const toggle = header.querySelector('button')!;
  const summary = panel.querySelector<HTMLElement>('.pool-result-summary')!;
  const showNames = summary.querySelector('button')!;
  const retryFailed = panel.querySelector<HTMLButtonElement>('#pool-retry-failed')!;
  const restart = panel.querySelector<HTMLButtonElement>('#pool-restart-fetch');
  const retry = panel.querySelector<HTMLButtonElement>('.pool-progress-footer-controls > button:last-child')!;
  // These three nodes have bindings owned by the collection controller.
  progressRow.hidden = false;
  summary.before(progressRow);
  feedback.classList.add('task-progress-note');
  showNames.before(feedback);
  retry.before(stop);
  installProgressPanelDrag(panel,header);
  const group = panel.querySelector<HTMLElement>('.task-card-clocks')!;
  const clocks = createPoolClocks(group,format.elapsed,()=>({current,visible:!panel.hidden && expanded}));

  function paint() {
    panel.hidden = !current || dismissed;
    panel.dataset.active = String(active());
    panel.dataset.expanded = String(expanded);
    stop.hidden = !active();
    render();
    clocks.paintClocks();
  }
  function open(focus=false) {
    if (!panel.contains(document.activeElement)) opener = document.activeElement as HTMLElement|null;
    dismissed = false;
    expanded = true;
    paint();
    if (focus) panel.focus({preventScroll:true});
  }
  showNames.onclick = () => {
    namesOpen = !namesOpen;
    render();
  };
  retryFailed.disabled = true;
  retryFailed.onclick = () => onRetry('failed',batch?.runId);
  if (restart && onRestart) restart.onclick = onRestart;
  retry.onclick = () => onRetry();
  toggle.onclick = () => {
    if (!expanded) expanded = true;
    else if (active()) expanded = false;
    else {
      dismissed = true;
      clocks.resetClocks();
    }
    paint();
    if (dismissed) {
      const target = opener?.isConnected && !opener.disabled ? opener : document.getElementById('discovery-refresh');
      target?.focus({preventScroll:true});
    }
  };
  compact.addEventListener('change',()=>{
    if (compact.matches && active() && !dismissed && expanded && !preserveExpansion) {
      expanded = false;
      paint();
    }
  });
  panel.addEventListener('keydown',event=>{
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    toggle.click();
    if (!panel.hidden) toggle.focus();
  });
  return {
    element:panel,open,setRuntime:clocks.setRuntime,
    setRuns(value?:Run[]|null) { runs = value ?? []; paint(); },
    setRetryDisabled(disabled:boolean) {
      retry.disabled = retryFailed.disabled = disabled;
      if (restart) restart.disabled = disabled;
    },
    begin(startedAt?:string,scope?:string,{reattach=false,expandOnStart=false}={}) {
      preserveExpansion = expandOnStart;
      const keepExpanded = scope === 'failed' && !panel.hidden && expanded;
      clocks.beginClock(startedAt,scope,reattach);
      current = {status:'starting',scope};
      open();
      if (compact.matches && !keepExpanded && !expandOnStart) {
        expanded = false;
        paint();
      }
    },
    setProgress(value:Entry,{historical=false}={}) {
      const wasActive = active(), previous = current;
      current = receipt = value;
      clocks.receiveClock(value,previous,active(),wasActive,historical);
      panel.dataset.status = String(value.status);
      paint();
    }
  };
}

export function isPoolRunning(status?:string) {
  return status === 'starting' || status === 'running' || status === 'stopping';
}
