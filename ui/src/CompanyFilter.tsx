import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import type {SelectionCriteria} from '../../app/matching-contract';
import {searchTextParts} from '../../app/public/search-highlight.mjs';

type Scope = SelectionCriteria['scope'];
interface DirectoryPage { names: string[]; hasMore: boolean }
interface Directory {
  scope(): Scope;
  changed(): void;
  request(query: URLSearchParams, signal: AbortSignal): Promise<DirectoryPage>;
}
type Listing = {state: 'closed' | 'pending' | 'failed'} |
  {state: 'ready'; page: DirectoryPage; term: string; number: number};

interface View {
  values: Set<string>;
  listing: Listing;
  generation: number;
  hideAdd: boolean;
  remove(name: string): void;
  select(name: string, checked: boolean): void;
}

function CompanyFilter({values, listing, generation, hideAdd, remove, select}: View) {
  const ready = listing.state === 'ready';
  return <>
    <span>排除公司</span>
    <details>
      <summary/>
      <div className="matching-company-panel">
        <input type="search" placeholder="搜索公司名" aria-label="搜索公司名" maxLength={200}/>
        <div>{Array.from(values, name =>
          <button key={generation + ':' + name} type="button" className="secondary"
            aria-label={'移除 ' + name} onClick={() => remove(name)}>{name + ' ×'}</button>
        )}</div>
        <div className="matching-company-list">
          {ready && listing.page.names.map((name, i) => (
            <label key={i}>
              <input type="checkbox" value={name} ref={box => {
                if (box) {
                  box.checked = values.has(name);
                  box.onchange = () => select(name, box.checked);
                }
              }}/>
              <span>{searchTextParts(name, listing.term).map((part, j) =>
                part.match ? <mark key={j} className="workbench-search-match">{part.text}</mark> : part.text
              )}</span>
            </label>
          ))}
        </div>
        <span role="status">{listing.state === 'failed' ? '公司列表读取失败' :
          ready && !listing.page.names.length ? '没有匹配的公司' : ''}</span>
        <div className="matching-company-actions">
          <button type="button" className="secondary" hidden={hideAdd}>添加输入的全名</button>
          <button type="button" className="secondary" hidden={listing.state !== 'closed' && (!ready || listing.number <= 1)}>上一页</button>
          <button type="button" className="secondary" hidden={listing.state !== 'closed' && (!ready || !listing.page.hasMore)}>下一页</button>
          <button type="button" className="secondary" hidden={listing.state !== 'closed' && listing.state !== 'failed'}>重试</button>
        </div>
      </div>
    </details>
  </>;
}

export function mountCompanyFilter(parent: HTMLElement, selected: string[], directory: Directory) {
  const field = document.createElement('div');
  field.className = 'matching-company-field';
  parent.append(field);
  const root = createRoot(field);
  const values = new Set(selected);
  let generation = 0, page = 1, serial = 0;
  let listing: Listing = {state: 'closed'};
  let timer: number | undefined, controller: AbortController | undefined;
  function render(hideAdd = true) {
    flushSync(() => root.render(<CompanyFilter {...{values, listing, generation, hideAdd, remove, select}}/>));
  }
  render();
  const details = field.querySelector('details')!;
  const summary = field.querySelector('summary')!;
  const panel = field.querySelector('.matching-company-panel')!;
  const search = panel.querySelector('input')!;
  const [manual, prev, next, retry] = panel.querySelectorAll<HTMLButtonElement>('.matching-company-actions button');

  function select(name: string, checked: boolean) {
    if (checked) values.add(name);
    else values.delete(name);
    update();
    directory.changed();
  }
  function remove(name: string) {
    values.delete(name);
    update();
    search.focus();
    directory.changed();
  }
  function update() {
    // The shared disclosure enhancer owns the chevron appended to this native summary.
    summary.textContent = values.size ? [...values].join('、') : '不限';
    ++generation;
    render(!search.value.trim() || values.has(search.value.trim()));
  }
  function cancel() {
    window.clearTimeout(timer);
    controller?.abort();
    ++serial;
  }
  async function read(number: number) {
    cancel();
    page = number;
    const ticket = serial;
    controller = new AbortController();
    listing = {state: 'pending'};
    render(manual.hidden);
    const scope = directory.scope(), term = search.value.trim();
    const query = new URLSearchParams({
      companyView: 'directory', q: term, page: String(page), pageSize: '20',
      userState: scope === 'followed' ? 'my_jobs' : scope === 'saved' ? 'saved' : 'all',
    });
    const current = () => serial === ticket && details.open && panel.isConnected;
    try {
      const data = await directory.request(query, controller.signal);
      if (!current()) return;
      listing = {state: 'ready', page: {names: [...data.names], hasMore: data.hasMore}, term, number};
      render(manual.hidden);
    } catch {
      if (current()) {
        listing = {state: 'failed'};
        render(manual.hidden);
      }
    }
  }
  manual.onclick = () => {
    const name = search.value.trim();
    if (name) {
      values.add(name);
      search.value = '';
      update();
      void read(1);
      directory.changed();
      search.focus();
    }
  };
  prev.onclick = () => read(page - 1);
  next.onclick = () => read(page + 1);
  retry.onclick = () => read(page);
  search.oninput = () => {
    cancel();
    listing = {state: 'pending'};
    update();
    timer = window.setTimeout(() => read(1), 180);
  };
  details.onkeydown = event => {
    if (event.key === 'Escape' && details.open) {
      event.preventDefault();
      event.stopPropagation();
      details.open = false;
      summary.focus();
    }
  };
  details.ontoggle = () => {
    if (details.open) {
      search.focus({preventScroll: true});
      void read(1);
    } else cancel();
  };
  update();
  return {
    read: () => [...values],
    refresh: () => { if (details.open) void read(1); },
  };
}
