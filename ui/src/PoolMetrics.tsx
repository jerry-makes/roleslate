import {createPortal, flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import type {Metric, Metrics, comparePoolAnnouncements, comparePoolMetrics} from '../../app/pool-update-statistics.mjs';

type Key = Metric | 'announcements';
interface Summary {
  counts: Partial<Metrics> | null;
  announcementCount: number | null;
  metric: Key;
  filtered: boolean;
  change: ReturnType<typeof comparePoolMetrics>;
  announcements: ReturnType<typeof comparePoolAnnouncements>;
}

const format = new Intl.NumberFormat('zh-CN');
const isCount = (value: unknown): value is number => Number.isSafeInteger(value);

function deltaLabel(delta: number | undefined, baseline: string | null | undefined, filtered: boolean) {
  if (!isCount(delta)) {
    const title = filtered ? '没有相同筛选条件的记录' : '还没有可对照的数据';
    return {title, accessible:title, text:'–', style:''};
  }
  const title = '对比时间：'+new Date(baseline ?? '').toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'});
  const value = format.format(delta);
  return {
    title, accessible:title+'，变化 '+value,
    text: delta > 0 ? '↑ +'+value : delta < 0 ? '↓ '+value : '–',
    style: delta > 0 ? ' up' : delta < 0 ? ' down' : ' flat'
  };
}

interface Cell {
  name: Key;
  label: string;
  id?: string;
}
function Counter({cell:{name, label, id}, summary}: {cell:Cell, summary:Summary}) {
  const {counts, announcementCount, change, announcements, filtered} = summary;
  const notice = name === 'announcements';
  const value = notice ? announcementCount : counts?.[name];
  const delta = deltaLabel(
    notice ? announcements?.delta : change.deltas[name],
    notice ? announcements?.baseline : change.baseline,
    !notice && filtered
  );
  return <>
    <span>{label}</span>
    <strong id={id}>{isCount(value) ? format.format(value) : '−'}</strong>
    <small className={'pool-update-delta'+delta.style} title={delta.title} aria-label={delta.accessible}>{delta.text}</small>
  </>;
}

// The gallery has already bound each button. Keep those focusable nodes and
// their form-independent click handlers while updating all counters together.
export function mountPoolMetrics(scope: HTMLElement, metrics: HTMLElement) {
  const root = createRoot(scope);
  const cells = Array.from(metrics.querySelectorAll<HTMLButtonElement>('[data-pool-metric]'), button => {
    const cell: Cell = {
      name: button.dataset.poolMetric as Key,
      label: button.querySelector('span')!.textContent ?? '',
      id: button.querySelector('strong')!.id || undefined
    };
    button.classList.add('pool-update-metric');
    button.replaceChildren();
    return {cell,button};
  });
  return (summary: Summary) => {
    const {metric, filtered} = summary;
    const caption = metric === 'deadline' ? '只计明确截止日期'
      : filtered && metric !== 'announcements' ? '当前筛选' : '';
    scope.hidden = !caption;
    const values = cells.map(({cell,button}) => {
      button.setAttribute('aria-pressed',String(metric === cell.name));
      return createPortal(<Counter cell={cell} summary={summary}/>, button, cell.name);
    });
    flushSync(() => root.render(<>{caption}{values}</>));
  };
}
