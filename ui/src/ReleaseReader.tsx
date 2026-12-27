import {useLayoutEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import type {KeyboardEvent, MouseEvent} from 'react';
import {Row} from './SettingsControls';

export type Change = {type: string; text: string};
export interface Release {
  version: string;
  notes?: string;
  changes?: Change[];
  available: boolean;
  current: boolean;
  simulated?: boolean;
  publishedAt?: string;
}

function status(item: Release) {
  if (item.simulated) return item.available ? '可更新 · 模拟' : '模拟';
  return item.available ? '可更新版本' : item.current ? '当前版本' : '';
}

function Published({item}: {item: Release}) {
  return item.publishedAt ? <time dateTime={item.publishedAt}
    aria-label={item.simulated ? '模拟日期 ' + item.publishedAt : undefined}>{item.publishedAt}</time> : null;
}

// Display provider-supplied text as text nodes only. Historical directions remain in the reader.
function PlainNotes({notes, summary}: {notes: string; summary: boolean}) {
  const lines = notes.trim().split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const bullets = lines.length > 1 && lines.every(line => /^[•·*-]\s+/.test(line));
  const className = summary ? 'update-summary-notes' : 'release-notes-text';
  if (!bullets) return <p className={className}>{summary ? lines[0] : notes}</p>;
  const changes = summary ? lines.filter(line => !line.includes(' → ')) : lines;
  const visible = (changes.length ? changes : lines).slice(0, summary ? 2 : lines.length);
  return <ul className={className}>{visible.map((line, i) =>
    <li key={i}><span>{line.replace(/^[•·*-]\s+/, '')}</span></li>)}</ul>;
}

function changesFor(item: Release): Change[] | undefined {
  if (item.changes?.length) return item.changes;
  const parsed = (item.notes || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean)
    .map(line => /^【(新增|改进|修复)】(.+)$/.exec(line));
  if (parsed.length && parsed.every(Boolean)) {
    return parsed.map(change => ({type:change![1], text:change![2]}));
  }
}

export function Notes({item, summary = false, highlights}: {
  item?: Release; summary?: boolean; highlights?: Change[];
}) {
  if (!item) return <PlainNotes notes="暂无更新日志。" summary={summary}/>;
  const changes = changesFor(item);
  if (!changes) return <PlainNotes notes={item.notes || '此版本未提供更新说明。'} summary={summary}/>;
  const selected = summary ? changes.filter((entry, i) =>
    i === changes.findIndex(other => other.type === entry.type)).slice(0, 3) : changes;
  return <ul className="release-changes">{(highlights || selected).map(({type, text}, i) =>
    <li key={i}>
      <span className="change-type" data-type={type}>{type}</span>
      <span className="change-copy">{text}</span>
    </li>)}</ul>;
}

type Props = {items: Release[]; reveal(article: HTMLElement): void};

function ReleaseReader({items, reveal}: Props) {
  const [index, setIndex] = useState(0);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const picker = useRef<HTMLSelectElement>(null);
  const article = useRef<HTMLElement>(null);
  const current = items[index];

  useLayoutEffect(() => {
    if (!article.current) return;
    // A keyboard move in the wide tab list also updates the compact native select.
    if (picker.current && picker.current.selectedIndex !== index) {
      picker.current.selectedIndex = index;
      picker.current.dispatchEvent(new Event('input', {bubbles:true}));
    }
  }, [index]);

  if (!current) return <p className="settings-update-empty">暂无更新日志。</p>;
  function select(next: number) {
    if (!items[next]) return;
    if (next === index) {
      return;
    }
    flushSync(() => setIndex(next));
    const scroller = article.current!.closest('#main-scroll');
    if (scroller) scroller.scrollTop = 0;
    reveal(article.current!);
  }
  function navigate(event: KeyboardEvent<HTMLButtonElement>, from: number) {
    const next: Record<string, number> = {
      ArrowDown:from + 1, ArrowUp:from - 1, Home:0, End:items.length - 1,
    };
    if (!Object.hasOwn(next, event.key)) return;
    event.preventDefault();
    const target = (next[event.key] + items.length) % items.length;
    select(target);
    tabs.current[target]?.focus({preventScroll:true});
    tabs.current[target]?.scrollIntoView({block:'nearest'});
  }

  return <>
    {items.length > 1 && <div className="release-nav">
      <div className="release-list" role="tablist" aria-label="选择版本" aria-orientation="vertical">
        {items.map((item, i) => <button key={i} ref={node => {tabs.current[i] = node;}}
          className="release-tab" type="button" role="tab" aria-controls="release-article"
          tabIndex={index === i ? 0 : -1} aria-selected={index === i}
          onClick={() => select(i)} onKeyDown={event => navigate(event, i)}>
          <span className="release-tab-label">
            <strong>{item.version}</strong>
            {status(item) && <span>{item.simulated ? '模拟' : item.current ? '当前' : '可更新'}</span>}
          </span>
          <Published item={item}/>
        </button>)}
      </div>
      <div className="release-picker">
        <select ref={picker} aria-label="选择版本" onChange={e => select(e.currentTarget.selectedIndex)}>
          {items.map((item, i) => <option key={i} value={i}>
            {[item.version, status(item), item.publishedAt].filter(Boolean).join('　')}
          </option>)}
        </select>
      </div>
    </div>}
    <article ref={article} className="release-article" id="release-article" tabIndex={0}
      aria-labelledby="release-article-title" role={items.length > 1 ? 'tabpanel' : undefined}>
      <header className="release-article-title">
        <h3 id="release-article-title">{current.version}</h3>
        {status(current) && <span className="release-status">{status(current)}</span>}
        <Published item={current}/>
      </header>
      <Notes item={current}/>
    </article>
  </>;
}

export interface HistoryRecovery {
  icon: string;
  readVersion(): Promise<string | undefined>;
  resume(version: string): Promise<void>;
}

function RecoveryRow({icon, readVersion, resume}: HistoryRecovery) {
  async function retry(event: MouseEvent<HTMLButtonElement>) {
    const button = event.currentTarget;
    button.disabled = true;
    const version = await readVersion();
    if (version) return resume(version);
    button.disabled = false;
    button.focus();
  }
  return <Row title="当前版本读取失败" icon={icon}>
    <button type="button" className="secondary" onClick={retry}>重新读取</button>
  </Row>;
}

export function mountReleaseReader(target: HTMLElement, props: Props, recovery?: HistoryRecovery) {
  const root = createRoot(target);
  const single = props.items.length === 1;
  if (recovery) {
    // Keep the readable history beside the retry control, outside its row.
    const body = 'settings-reference-body release-reader' + (single ? ' single-release' : '');
    flushSync(() => root.render(<>
      <RecoveryRow {...recovery}/>
      <div className={body}><ReleaseReader {...props}/></div>
    </>));
  } else {
    target.classList.add('settings-reference-body', 'release-reader');
    target.classList.toggle('single-release', single);
    flushSync(() => root.render(<ReleaseReader {...props}/>));
  }
  return () => root.unmount();
}
