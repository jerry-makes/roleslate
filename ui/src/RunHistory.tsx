import {mountView} from './mount-rows';
import type {Run} from './workbench-contract';

interface HistoryProps<R extends Run> {
  runs: readonly R[];
  labels: Record<string, string>;
  summary: (run: R) => string;
  zone: (run: R) => string | undefined;
  fullTime: (date: Date, run: R) => string;
  open: (run: R) => void;
}

type DayGroup<R> = {day: string; rows: {run: R; clock: string}[]};

function groupDays<R extends Run>({runs, zone, fullTime}: HistoryProps<R>) {
  const formatDay = (timeZone?: string) => new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric', month: 'long', day: 'numeric', timeZone
  });
  const calendar = formatDay();
  const localZone = calendar.resolvedOptions().timeZone;
  const clocks = new Map<string, {day: Intl.DateTimeFormat; clock: Intl.DateTimeFormat}>();

  function display(start: Date | null, run: R, day: string) {
    if (!start || !Number.isFinite(start.getTime())) return '—';
    const timeZone = zone(run) || localZone;
    try {
      let format = clocks.get(timeZone);
      if (!format) {
        format = {
          day: formatDay(timeZone),
          clock: new Intl.DateTimeFormat('zh-CN', {hour:'2-digit', minute:'2-digit', hour12:false, timeZone})
        };
        clocks.set(timeZone, format);
      }
      // Filters use the local day. Include the date when a task's zone crosses midnight.
      return format.day.format(start) === day ? format.clock.format(start) : fullTime(start, run);
    } catch {
      return fullTime(start, run);
    }
  }

  const groups: DayGroup<R>[] = [];
  for (const run of runs) {
    const start = run.startedAt ? new Date(run.startedAt) : null;
    const day = start && Number.isFinite(start.getTime()) ? calendar.format(start) : '时间未记录';
    let group = groups.at(-1);
    if (group?.day !== day) {
      group = {day, rows: []};
      groups.push(group);
    }
    group.rows.push({run, clock: display(start, run, day)});
  }
  return groups;
}

function RunHistory<R extends Run>(props: HistoryProps<R>) {
  const {labels, summary, open} = props;
  return <table className="automation-history-table" aria-label="运行记录">
    <thead><tr>
      {['任务 / 本次结果','状态','执行时间','操作'].map(name => <th key={name} scope="col">{name}</th>)}
    </tr></thead>
    {groupDays(props).map(({day, rows}, index) => <tbody key={index}>
      <tr className="automation-run-day"><th colSpan={4} scope="rowgroup">{day}</th></tr>
      {rows.map(({run, clock}) => <tr key={run.id} data-run-id={run.id}>
        <td><strong>{run.title}</strong><p>{summary(run)}</p></td>
        <td><span className="automation-status" data-status={run.status ?? 'never'}>
          {labels[run.status ?? 'never'] ?? run.status ?? '尚未运行'}
        </span></td>
        <td>{clock}</td>
        <td><button type="button" className="secondary automation-run-detail" onClick={() => open(run)}>明细</button></td>
      </tr>)}
    </tbody>)}
  </table>;
}

export function mountRunHistory<R extends Run>(panel: HTMLElement, props: HistoryProps<R>) {
  return mountView(panel, <RunHistory {...props} />);
}
