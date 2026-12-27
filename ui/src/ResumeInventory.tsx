import type {StoredResume} from './resume-library-contract';
import {createPortal} from 'react-dom';
import {mountView} from './mount-rows';
import {Highlight} from './ReferenceView';

export type LibraryEntry = Pick<StoredResume<{targetRole?: string}>,
  'id' | 'name' | 'kind' | 'savedAt' | 'targetDirection' | 'document' | 'jobKeys'>;

type InventoryFilter = 'all' | 'base' | 'custom';

interface Inventory<T extends LibraryEntry> {
  items: T[];
  query: string;
  filter: InventoryFilter;
  jobTitles(item: T): string[];
  hasEdits(item: T): boolean;
  open(item: T): void;
  edit(item: T): void;
  discard(item: T): void;
  create(): void;
  clear(): void;
  preview(item: T, target: HTMLElement): void;
}

function matches<T extends LibraryEntry>(inventory: Inventory<T>, item: T) {
  const fields = [item.name, item.targetDirection, item.document.targetRole, ...inventory.jobTitles(item)];
  return fields.join(' ').toLowerCase().includes(inventory.query);
}

const icons: Record<string, string> = {
  download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  arrow:'m9 5 7 7-7 7',
  back:'m14 5-7 7 7 7',
  target:'M21 12a9 9 0 1 1-9-9M12 12l8-8M15 3h6v6',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 6v6l4 2',
  link:'m10 14 4-4M8 16l-2 2a4 4 0 0 1-5-5l5-5a4 4 0 0 1 6 0M16 8l2-2a4 4 0 0 1 5 5l-5 5a4 4 0 0 1-6 0',
  spark:'m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4Z',
  edit:'m15 4 5 5M4 20l5-1L20 8a2 2 0 0 0-4-4L5 15l-1 5Z',
  more:'M5 12h.01M12 12h.01M19 12h.01'
};
const glyphPath = (key: string) => icons[key] ?? 'M5 3h14v18H5Z';

export function LibraryIcon({name}: {name: string}) {
  return <span className="rm-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d={glyphPath(name)}/></svg></span>;
}

export function Edition({custom}: {custom: boolean}) {
  return <span className={'rm-card-kind ' + (custom ? 'custom' : '')}>{custom ? '岗位定制版' : '通用简历'}</span>;
}

function Card<T extends LibraryEntry>({item, view}: {item: T; view: Inventory<T>}) {
  const custom = item.kind === 'custom';
  const direction = item.targetDirection || item.document.targetRole;
  const info = view.hasEdits(item) ? '有未保存修改' :
    custom ? '岗位定制版' : item.jobKeys.length + ' 个关联岗位';
  return <article className="rm-card" data-resume-id={item.id} tabIndex={0} role="button"
    aria-label={'打开' + item.name} onClick={() => view.open(item)}
    onKeyDown={event => {
      if (event.currentTarget !== event.target || !['Enter', ' '].includes(event.key)) return;
      event.preventDefault();
      view.open(item);
    }}>
    <div className="rm-card-paper">
      <Edition custom={custom}/>
      <div className="rm-mini-wrap"><div className="rm-mini" ref={host => {
        if (host) requestAnimationFrame(() => { if (host.isConnected) view.preview(item, host); });
      }}/></div>
    </div>
    <div className="rm-card-body">
      <header><h2><Highlight text={item.name} query={view.query}/></h2><LibraryIcon name="arrow"/></header>
      <p className="rm-card-direction"><LibraryIcon name="target"/>
        <span><Highlight text={direction || '未设置方向'} query={direction ? view.query : ''}/></span>
      </p>
      <footer><span><LibraryIcon name={custom ? 'spark' : 'link'}/><span>{info}</span></span></footer>
    </div>
  </article>;
}

function Empty<T extends LibraryEntry>({hasSaved, view}: {hasSaved: boolean; view: Inventory<T>}) {
  return <div className="rm-empty">
    <h2>{hasSaved ? '没有匹配的简历' : '创建第一份简历'}</h2>
    {hasSaved
      ? <button type="button" className="secondary" onClick={view.clear}>{view.query ? '清空搜索' : '清空筛选'}</button>
      : view.items.length
        ? <p>未保存的草稿仍可编辑。</p>
        : <button type="button" className="primary" onClick={view.create}>新建简历</button>}
  </div>;
}

function Draft<T extends LibraryEntry>({item, view}: {item: T; view: Inventory<T>}) {
  return <div className="rm-draft-row">
    <span><Highlight text={item.name} query={view.query}/>（未保存草稿）</span>
    <div className="rm-draft-actions">
      <button type="button" className="secondary" onClick={() => view.edit(item)}>继续填写</button>
      <button type="button" className="secondary danger rm-draft-delete" onClick={() => view.discard(item)}>删除草稿</button>
    </div>
  </div>;
}

export function mountResumeInventory<T extends LibraryEntry>(host: HTMLElement, drafts: HTMLElement, view: Inventory<T>) {
  const saved = view.items.filter(item => item.savedAt);
  const visible = saved.filter(item =>
    (view.filter === 'all' || view.filter === (item.kind === 'custom' ? 'custom' : 'base')) && matches(view, item));
  // The edition selector applies to saved documents only. Drafts still match the search term.
  const unfinished = view.items.filter(item => !item.savedAt && matches(view, item));
  const dispose = mountView(host, <>
    {createPortal(unfinished.map(item => <Draft key={item.id} item={item} view={view}/>), drafts)}
    {visible.length
      ? visible.map(item => <Card key={item.id} item={item} view={view}/>)
      : <Empty hasSaved={saved.length > 0} view={view}/>}
  </>);
  return {dispose, savedCount: saved.length, empty: !visible.length};
}
