import {Fragment} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';

interface Match {
  id: string;
  name?: string;
  status?: string;
  nameOrigin?: string;
  criteria?: Record<string, unknown>;
}

interface Summary {
  extra: number;
  conditions: {field: string; value: string; title: string}[];
}

interface Actions<T extends Match> {
  label: (record: T) => string;
  date: (record: T) => string;
  status: (record: T) => string;
  summary: (criteria?: T['criteria']) => Summary;
  open: (id: string, scope: string) => void;
  menu: (row: HTMLElement, record: T, remove: () => void) => void;
  onRemoved: (id: string, empty: boolean) => void;
  highlight: (field: HTMLElement | null, text: string, term: string) => void;
}

interface Entry {
  key: number;
  id: string;
  scope: string;
  name: string;
  time: string;
  status?: string;
  state?: string;
  searchable: string;
  caption?: string;
  fields: Map<string, string[]>;
}

function describe<T extends Match>(record: T, legacy: boolean, key: number, actions: Actions<T>): Entry {
  const name = legacy ? (record.name ?? '历史初筛') : actions.label(record);
  const time = actions.date(record);
  const summary = legacy ? null : actions.summary(record.criteria);
  const fields = new Map<string, string[]>();
  const keywords: string[] = [];
  for (const {field, value, title} of summary?.conditions ?? []) {
    const values = fields.get(field) ?? [];
    values.push(value);
    fields.set(field, values);
    keywords.push(field, value, title);
  }
  return {
    key, id: record.id, scope: (legacy ? 'legacy:' : 'match:') + record.id,
    name, time, status: legacy ? undefined : actions.status(record), state: record.status,
    searchable: [name, time, record.name, ...keywords].join(' ').normalize('NFKC').toLocaleLowerCase(),
    caption: summary && summary.extra > 0 && record.nameOrigin !== 'manual'
      ? '另有 ' + summary.extra + ' 项条件' : '查看筛选条件',
    fields
  };
}

function HistoryEntry({entry, open}: {entry: Entry; open: Actions<Match>['open']}) {
  return <article className="resume-history-item">
    <span className="resume-library-info" onClick={event => {
      event.currentTarget.parentElement?.querySelector<HTMLButtonElement>('[data-history-id]')?.click();
    }}>
      <strong>{entry.name}</strong>
      {entry.status && <small className="match-history-status" data-state={String(entry.state)}>{entry.status}</small>}
      {entry.time && <small className="match-history-date">{entry.time}</small>}
      {entry.fields.size > 0 && <details className="match-history-criteria" onClick={event => event.stopPropagation()}>
        <summary>{entry.caption}</summary>
        <dl>{Array.from(entry.fields, ([field, values]) => <Fragment key={field}>
          <dt>{field}</dt><dd>{values.join('、')}</dd>
        </Fragment>)}</dl>
      </details>}
    </span>
    <button type="button" className="secondary small" data-history-id={String(entry.id)}
      aria-label={'查看 ' + entry.name} onClick={() => open(entry.id, entry.scope)}>
      <span className="analysis-history-action">查看</span>
    </button>
  </article>;
}

// The two generations can share an id. Their own order and action permissions are independent.
// Keep row nodes stable across searches so native disclosures and anchored menus retain state.
export function mountMatchHistory<T extends Match>(
  list: HTMLElement, search: HTMLInputElement, noHits: HTMLElement,
  modern: T[], legacy: T[], actions: Actions<T>
) {
  const root = createRoot(list);
  const records = [...modern].reverse().concat([...legacy].reverse());
  const rows = records.map((entry, index) => describe(entry, index >= modern.length, index, actions));
  const paint = () => flushSync(() => root.render(rows.map(entry =>
    <HistoryEntry key={entry.key} entry={entry} open={actions.open}/>)));
  paint();
  const entries = rows.map((entry, index) => {
    const row = list.children[index] as HTMLElement;
    const info = row.querySelector<HTMLElement>('.resume-library-info')!;
    return {entry, row, title:info.querySelector('strong'), stamp:info.querySelector<HTMLElement>('.match-history-date') ?? info.querySelector<HTMLElement>('.match-history-status')};
  });
  const filter = () => {
    const term = search.value.trim().normalize('NFKC').toLocaleLowerCase();
    for (const {row, entry, title, stamp} of entries) {
      row.hidden = !entry.searchable.includes(term);
      if (!row.hidden) {
        actions.highlight(title, entry.name, term);
        actions.highlight(stamp, entry.time, term);
      }
    }
    const anyVisible = entries.some(item => !item.row.hidden);
    list.hidden = !anyVisible;
    noHits.hidden = anyVisible;
  };
  entries.slice(0, modern.length).forEach((current, position) => {
    actions.menu(current.row, records[position], () => {
      const index = entries.indexOf(current);
      if (index < 0) return;
      entries.splice(index, 1);
      rows.splice(index, 1);
      paint();
      if (entries.length) {
        filter();
        const visible = entries.filter(item => !item.row.hidden);
        const next = entries.slice(index).find(item => !item.row.hidden) ?? visible.at(-1);
        (next?.row.querySelector<HTMLElement>('[data-history-id]') ?? search).focus({preventScroll:true});
      }
      actions.onRemoved(current.entry.id, !entries.length);
    });
  });
  return {filter, release: () => root.unmount()};
}
