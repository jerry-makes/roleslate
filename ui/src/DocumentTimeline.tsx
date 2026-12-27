import {Fragment, useRef, type RefObject, type MouseEvent, type FocusEvent} from 'react';
import {mountView} from './mount-rows';

import type {HistoricalFile, DocumentReference} from './document-file-contract';
import type {StoredDocument} from './agent-store-contract';

export type ExistingDocument = Partial<Pick<StoredDocument,'id'|'title'|'kind'|'updatedAt'>> & {
  exports?: (HistoricalFile|null)[];
};
interface FileEvent {
  key: string;
  id: string|null;
  date: Date|null;
  title: string;
  detail: string;
  exported?: boolean;
  directory?: string;
  path?: string;
  exportId?: string;
}
export interface FileActions {
  open(id: string, trigger: HTMLButtonElement, fromList: true): void;
  reveal?(documentId: DocumentReference['documentId'], exportId: DocumentReference['exportId']): void;
  title(control: HTMLElement): void;
}
const clock = new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});

function recordedTime(value?: string) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) return null;
  const stamp = Date.parse(value);
  const day = new Date(value.slice(0,10) + 'T00:00:00Z');
  return Number.isFinite(stamp) && Number.isFinite(day.getTime()) && day.toISOString().startsWith(value.slice(0,10)+'T')
    ? new Date(stamp) : null;
}

function fileEvents(documents: (ExistingDocument|null)[]) {
  const rows: FileEvent[] = [];
  for (const [index, doc] of documents.entries()) {
    if (!doc) continue;
    const id = typeof doc.id === 'string' && doc.id.trim() ? doc.id : null;
    const owner = id ?? index;
    if (id || doc.title || doc.kind) {
      const kind = doc.kind && {qa:'问答',summary:'讨论总结'}[doc.kind];
      rows.push({key:JSON.stringify([owner,'draft']), id, date:recordedTime(doc.updatedAt),
        title:doc.title || '未命名文档', detail:kind ? '草稿（'+kind+'）' : '草稿'});
    }
    if (!Array.isArray(doc.exports)) continue;
    for (const [i, record] of doc.exports.entries()) {
      if (!record) continue;
      const path = typeof record.path === 'string' ? record.path : '';
      const name = record.name || path.split(/[\\/]/).pop();
      const directory = path.slice(0, Math.max(path.lastIndexOf('/'),path.lastIndexOf('\\'))+1);
      rows.push({
        key:JSON.stringify([owner,'export',record.id ?? i]), id, exportId:record.id,
        exported:true, title:name || '未命名文件', detail:directory ? '导出至 '+directory : '导出',
        directory, path, date:recordedTime(record.at)
      });
    }
  }
  return rows.sort((a,b) => {
    const first = a.date?.getTime() ?? -Infinity, second = b.date?.getTime() ?? -Infinity;
    return first === second ? a.key.localeCompare(b.key,'en') : second-first;
  });
}

function dateGroups(events: FileEvent[]) {
  const today = new Date(), yesterday = new Date(today);
  yesterday.setDate(today.getDate()-1);
  const groups: {day: string; label: string; rows: FileEvent[]}[] = [];
  for (const event of events) {
    const {date} = event, day = date?.toDateString() ?? '';
    let current = groups.at(-1);
    if (!current || current.day !== day) {
      let label = '时间未知';
      if (date) {
        if (day === today.toDateString()) label = '今天';
        else if (day === yesterday.toDateString()) label = '昨天';
        else label = (date.getFullYear() !== today.getFullYear() ? date.getFullYear()+' 年 ' : '') +
          (date.getMonth()+1)+' 月 '+date.getDate()+' 日';
      }
      current = {day,label,rows:[]};
      groups.push(current);
    }
    current.rows.push(event);
  }
  return groups;
}

function PathText({value}: {value: string}) {
  const pieces = value.match(/[^\\/]+[\\/]*|[\\/]+/g) ?? [];
  return pieces.map((piece,i) => <Fragment key={i}>
    {i > 0 && <wbr/>}<span className="document-path-segment">{piece}</span>
  </Fragment>);
}

// Chromium supports an explicit anchor for the keyboard filename hint.
interface FilenameHint extends HTMLSpanElement {
  showPopover(options?: {source: HTMLElement}): void;
}

function FileRow({row, actions, preview}: {
  row: FileEvent; actions: FileActions; preview: RefObject<FilenameHint|null>;
}) {
  const {date, id, exportId, path} = row;
  const title = useRef<HTMLElement>(null);
  const suffix = id ? '' : row.exported ? '（无关联草稿）' : '（缺少关联）';
  const detail = row.detail + suffix;
  const label = row.exported ? (id ? '打开关联草稿：' : '导出记录：') + row.title : row.title;
  const entry = {
    type: 'button' as const,
    'data-event-key': row.key,
    'aria-disabled': !id || undefined,
    'aria-label': label,
    'aria-description': [date?.toLocaleString('zh-CN') ?? '时间未知',detail].join('，'),
    onClick: id ? (e: MouseEvent<HTMLButtonElement>) => actions.open(id,e.currentTarget,true) : undefined,
    onFocus(e: FocusEvent<HTMLButtonElement>) {
      const node = title.current;
      if (!node || !preview.current || !e.currentTarget.matches(':focus-visible') || node.scrollHeight <= node.clientHeight+1) return;
      preview.current.textContent = row.title;
      preview.current.showPopover({source:e.currentTarget});
    },
    onBlur() {
      if (preview.current?.matches(':popover-open')) preview.current.hidePopover();
    }
  };
  const line = {className:'document-event' + (row.exported ? ' is-export' : ''), title:path || undefined};
  const marker = <>
    {date ? <time dateTime={date.toISOString()}>{clock.format(date)}</time> : <span>—</span>}
    <i aria-hidden="true"/>
  </>;
  const name = <strong ref={node => {
    title.current = node;
    if (node) actions.title(node);
  }}>{row.exported ? <PathText value={row.title}/> : row.title}</strong>;
  const destination = row.directory ? <>导出至 <PathText value={row.directory}/>{suffix}</> : detail;
  // Web, unlinked and older records must not offer a native file action.
  const reveal = actions.reveal;
  if (id && exportId && path && reveal) {
    return <div {...line}>{marker}<span>
      <button {...entry} className="document-event-open">{name}</button>
      <button type="button" className="document-event-folder workbench-text-link" data-link-kind="external"
        title="在文件夹中显示" aria-label={'在文件夹中显示：'+row.title}
        onClick={() => reveal(id,exportId)}>{destination}</button>
    </span></div>;
  }
  return <button {...line} {...entry}>{marker}<span>{name}<small>{destination}</small></span></button>;
}

function Timeline({rows, actions}: {rows: FileEvent[]; actions: FileActions}) {
  const preview = useRef<FilenameHint>(null);
  const count = rows.filter(row => row.exported).length;
  return <>
    {rows.length > 0 ? <header><h2>最近动态</h2><span>{(rows.length-count)+' 份草稿、'+count+' 次导出'}</span></header> :
      <div className="document-timeline-empty">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
          <path d="M3 6h7l2 3h9v11H3z"/>
        </svg><span>暂无已有文件</span>
      </div>}
    {dateGroups(rows).map(group => <section key={group.day}>
      <h3>{group.label}</h3>
      {group.rows.map((row,index) => <FileRow key={index} row={row} actions={actions} preview={preview}/>)}
    </section>)}
    <span className="document-filename-preview" popover="hint" aria-hidden="true" ref={preview}/>
  </>;
}

export function mountFileTimeline(container: HTMLElement, documents: (ExistingDocument|null)[], actions: FileActions) {
  return mountView(container, <Timeline rows={fileEvents(documents)} actions={actions}/>);
}

type DocumentText = Pick<StoredDocument,'title'|'sections'>;

export function FileContent({document}: {document:DocumentText}) {
  return <>
    <h1>{document.title}</h1>
    {document.sections.map((section,i) => <section key={i}>
      <h2>{section.heading}</h2>
      {section.type === 'table'
        ? <table>{!!section.rows.length && <tbody>{section.rows.map((row,index) => <tr key={index}>
            {row.map((value,k) => index ? <td key={k}>{value}</td> : <th key={k}>{value}</th>)}
          </tr>)}</tbody>}</table>
        : <p style={{whiteSpace:'pre-wrap'}}>{section.answer ?? section.body}</p>}
    </section>)}
  </>;
}
