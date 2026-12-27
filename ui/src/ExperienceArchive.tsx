import {createPortal, flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {mountView} from './mount-rows';
import {DirectoryIcon} from './ExperienceDirectory';

type ArchiveTab = 'current' | 'archived' | 'deleted';
type Original = {name?: string; text: string; archived?: boolean; deleted?: boolean; id?: string};
type Source = {text: string; title: string; when: string};
type Proposal = {sourceText: string; status: 'pending' | 'applied' | 'undone'; createdAt: string};
type Recorded = {title: string; documentSources?: {text: string; at: string}[]};

type ArchiveOptions = {
  tab: ArchiveTab;
  records: Original[];
  experiences: Recorded[];
  load: () => Promise<{proposals: Proposal[]}>;
  sameOwner: () => boolean;
  show: (title: string, text: string, opener: HTMLButtonElement) => void;
};

const tabs = [['current', '当前原文'], ['archived', '已归档原文'], ['deleted', '已删除原文']] as const;
const labels = {pending:'待确认', applied:'已加入经历', undone:'已撤销加入'};
const group = (s: Original) => s.deleted ? 'deleted' : s.archived ? 'archived' : 'current';

function Empty({title}: {title: string}) {
  return <div className="book-empty"><DirectoryIcon name="file"/><h3>{title}</h3></div>;
}

function OriginalRow({source, index, tab}: {source: Original; index: number; tab: ArchiveTab}) {
  const identity = source.id ? {'data-id':source.id} : {'data-legacy':''};
  const current = tab === 'current';
  const action = current ? 'delete-source' : tab === 'deleted' ? 'recover-source' : 'restore-source';
  return <section className="book-archive-row">
    <div className="book-source-description">
      <strong>{source.name ?? '简历原文'}</strong>
      {!source.id && <p className="book-caption">旧版导入保留的原文，用于追溯旧经历的来源。</p>}
    </div>
    <div className="book-row-actions">
      <button type="button" className="" data-book-action="raw" data-index={index}>查看原文</button>
      <button type="button" className={current ? 'danger' : ''} data-book-action={action} {...identity}>{current ? '删除' : '还原'}</button>
    </div>
  </section>;
}

// A saved original is read-only. A matching archived or deleted document still
// reserves its text, and must never reappear through its proposal or evidence.
export function mountSourceArchive(host: HTMLElement, tools: HTMLElement, options: ArchiveOptions) {
  const {tab, records, experiences, load, sameOwner, show} = options;
  const root = createRoot(host);
  const switches = tabs.filter(([key]) => key !== tab && (key === 'current' || records.some(r => group(r) === key)));
  const rows = records.map((source,index) => group(source) === tab
    ? <OriginalRow key={index} source={source} index={index} tab={tab}/> : null);
  const hasRows = rows.some(Boolean);
  let generation = 0;

  function render(items: Source[], state: 'busy' | 'error' | 'ready', known: number) {
    flushSync(() => root.render(<>
      {createPortal(switches.map(([key,title]) =>
        <button key={key} type="button" className="" data-book-action="switch-sources" data-view={key}>{title}</button>
      ), tools)}
      {rows}
      {tab !== 'current'
        ? !hasRows && <Empty title={tab === 'archived' ? '暂无已归档原文' : '暂无已删除原文'}/>
        : <div data-saved-originals="" role="region" aria-label="经历和整理原文" aria-busy={state === 'busy' || undefined}>
          {items.map(({title,text,when}, index) => <section key={index} className="book-archive-row">
            <div className="book-source-description">
              <strong>{title}</strong><p className="book-caption">{new Date(when).toLocaleString()}</p>
            </div>
            <div className="book-row-actions">
              <button type="button" onClick={event => show(title, text, event.currentTarget)}>查看原文</button>
            </div>
          </section>)}
          {state === 'ready' && !hasRows && !items.length &&
            <Empty title={known ? '暂无当前原文' : '尚未保存原始资料'}/>}
          {state === 'error' && <>整理原文暂时无法读取。<button type="button" onClick={read}>重新读取整理原文</button></>}
        </div>}
    </>));
  }

  async function read() {
    const request = ++generation;
    const known = new Set(records.map(s => s.text.trim()));
    const items: Source[] = [];
    function add(title: string, text: string, when: string) {
      const key = text?.trim();
      if (!key || known.has(key)) return;
      known.add(key);
      items.push({title, text, when});
    }
    for (const experience of experiences) {
      for (const entry of [...(experience.documentSources ?? [])].reverse()) {
        add(experience.title + ' · 手动录入', entry.text, entry.at);
      }
    }
    render(items, 'busy', known.size);
    try {
      const {proposals} = await load();
      if (generation !== request || !host.isConnected || !sameOwner()) return;
      for (const p of [...proposals].reverse()) add('整理原文 · ' + labels[p.status], p.sourceText, p.createdAt);
      render(items, 'ready', known.size);
    } catch {
      if (generation === request && host.isConnected) render(items, 'error', known.size);
    }
  }

  if (tab === 'current') void read();
  else render([], 'ready', 0);
  return () => {
    generation++;
    root.unmount();
  };
}

export function mountRecycleList(host: HTMLElement, items: {id:string; title:string; period:string; fact?:string}[]) {
  return mountView(host, items.length ? items.map(({id, title, period, fact}) =>
    <section className="book-archive-row" key={id}>
      <div className="book-archived-identity">
        <strong>{title}</strong>
        {period && <p className="book-caption">{period}</p>}
        {fact && <p className="book-caption">{fact}</p>}
      </div>
      <div className="book-row-actions">
        <button type="button" data-restore={id}>恢复经历</button>
        <button type="button" className="danger" data-purge={id}>彻底删除</button>
      </div>
    </section>) : <Empty title="回收站为空"/>);
}
