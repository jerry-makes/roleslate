import {mountView} from './mount-rows';

import type {CalendarRow as Schedule} from './career-contract';

type Category = 'interview' | 'assessment' | 'todo';
interface Month {
  month: string;
  selected: string;
  today: string;
  items: Schedule[];
  dayKey(value: string | Date | null | undefined): string;
  sorted(items: Schedule[]): Schedule[];
  category(item: Schedule): Category;
  categoryName: Record<Category, string>;
  open(date: string, firstHiddenId?: string): void;
  overflowTitle(control: HTMLElement, label: HTMLElement, text: string): void;
}

function Day({date, view, items}: {date: Date; view: Month; items: Schedule[]}) {
  const key = view.dayKey(date);
  const day = <button type="button" className="calendar-a-day" data-date={key}
    data-adjacent={String(key.slice(0, 7) !== view.month)} aria-label={key + '，' + items.length + ' 项安排'}
    aria-pressed={key === view.selected} aria-current={key === view.today ? 'date' : undefined}
    onClick={() => view.open(key)}>
    <strong>{date.getDate()}</strong>
    {items.length > 0 && <span className="calendar-day-count">{items.length + ' 项'}</span>}
    {items.slice(0, 2).map((item, index) => {
      const kind = view.category(item);
      return <span key={index} className="calendar-a-chip" data-kind={kind}
        data-completed={String(!!item.completed)}
        ref={chip => { if (chip) view.overflowTitle(chip, chip, item.title); }}>
        {view.categoryName[kind] + '：' + item.title}
      </span>;
    })}
  </button>;

  if (items.length <= 2) return day;
  const extra = items.length - 2;
  return <div className="calendar-overflow-cell">
    {day}
    <button type="button" className="calendar-more-events" onClick={() => view.open(key, items[2].id)}
      aria-label={key + '，查看其余 ' + extra + ' 项安排'}>{'＋' + extra + ' 项'}</button>
  </div>;
}

export function mountMonthGrid(grid: HTMLElement, view: Month) {
  const [year, month] = view.month.split('-').map(Number);
  const offset = (new Date(year, month - 1, 1).getDay() + 6) % 7;
  const weeks = Math.ceil((new Date(year, month, 0).getDate() + offset) / 7);
  grid.style.setProperty('--calendar-a-weeks', String(weeks));

  // Index by the same local calendar day used by the editor and detail pane.
  const groups = new Map<string, Schedule[]>();
  for (const item of view.items) {
    const key = view.dayKey(item.dueAt);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return mountView(grid, <>
    {Array.from('一二三四五六日', label => <span key={label} className="calendar-a-weekday">{label}</span>)}
    {Array.from({length: weeks * 7}, (_, index) => {
      const date = new Date(year, month - 1, index - offset + 1);
      const key = view.dayKey(date);
      return <Day key={key} date={date} view={view} items={view.sorted(groups.get(key) ?? [])}/>;
    })}
  </>);
}
