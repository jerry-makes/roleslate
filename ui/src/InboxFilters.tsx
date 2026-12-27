import {useLayoutEffect, useRef} from 'react';
import {MAIL_QUERY_LIMIT, matches, type Filter} from '../../app/mail-list-policy.mjs';
import type {Message} from './workbench-contract';
import {mountView} from './mount-rows';

const tabs = [
  ['all', '全部邮件'], ['relevant', '求职相关'], ['unread', '未读'],
  ['read', '已读'], ['ignored', '已忽略']
] as const satisfies readonly (readonly [Filter, string])[];

type Tab = (typeof tabs)[number][0];

interface InboxFilterView {
  addresses: ReadonlyMap<string, string>;
  page?: {
    sources?: readonly {key: string; label: string}[];
    source?: string;
    tabs: Partial<Record<Filter, number>>;
  };
  messages: Message[];
  filter: Filter;
  query: string;
  onSource(value: string): void;
  onFilter(value: Tab): void;
  onQuery(value: string): void;
}

// Server counts describe the full mailbox. Count rows only in the unpaged reader.
export function inboxCount(messages: Message[], filter: Filter, total?: number) {
  return total ?? messages.filter(message => matches(message, filter)).length;
}

function InboxFilters({addresses, page, messages, filter, query, onSource, onFilter, onQuery}: InboxFilterView) {
  const source = useRef<HTMLSelectElement>(null);
  const search = useRef<HTMLInputElement>(null);

  // The shared select surface dispatches a native change. Restore values before
  // the mailbox controller repositions focus or restores the search selection.
  useLayoutEffect(() => {
    const select = source.current!;
    const input = search.current!;
    select.value = page?.source ?? '';
    input.value = query;
    select.onchange = () => onSource(select.value);
    input.oninput = () => {
      input.value = input.value.slice(0, MAIL_QUERY_LIMIT);
      onQuery(input.value);
    };
    return () => {
      select.onchange = null;
      input.oninput = null;
    };
  }, [page, query, onSource, onQuery]);

  return <>
    <div className="mail-source-filter">
      <select ref={source} aria-label="邮箱" data-menu-min-width="350">
        <option value="">全部邮箱</option>
        {page?.sources?.map(({key, label}) =>
          <option key={key} value={key}>{addresses.get(key) ?? label}</option>
        )}
      </select>
    </div>
    <nav className="mail-filter-tabs" aria-label="邮件范围">
      {tabs.map(([value, label]) => {
        const text = label + ' ' + inboxCount(messages, value, page?.tabs[value]);
        return <button key={value} type="button" className="secondary" aria-label={text}
          data-mail-filter={value} data-label={label} aria-pressed={filter === value}
          onClick={() => onFilter(value)}>{text}</button>;
      })}
    </nav>
    <label className="mail-search">
      <input ref={search} type="search" maxLength={MAIL_QUERY_LIMIT}
        placeholder="搜索主题、发件人或岗位" aria-label="搜索招聘邮件"/>
    </label>
  </>;
}

export function mountInboxFilters(host: HTMLElement, view: InboxFilterView) {
  return mountView(host, <InboxFilters {...view}/>);
}
