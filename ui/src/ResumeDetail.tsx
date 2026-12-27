import type {StoredResume} from './resume-library-contract';
import {useLayoutEffect, useRef, useState} from 'react';
import {createPortal, flushSync} from 'react-dom';
import {mountView} from './mount-rows';
import {Edition, LibraryIcon, type LibraryEntry} from './ResumeInventory';
import {mountDialogParts, type LibraryDialog} from './LibraryDialog';

type Entry = LibraryEntry & Pick<StoredResume<unknown>,
  'sourceResumeName' | 'sourceResumeId' | 'revision' | 'versions'>;
interface Job {key: string; title?: string; company?: string}
interface Submission {alreadySubmitted: boolean; workspaceId?: string}
interface Pending {value: Submission | null; promise: Promise<Submission>}
type Popover = {hide(): void; toggle(): void};

export function createResumeContextReader(read: (url: string) => Promise<Submission>) {
  const cache = new Map<string, Pending>();
  return (item: Entry, job: string) => {
    const key = item.id + '|' + job;
    const cached = cache.get(key);
    if (cached) return cached;
    const address = '/api/profile/resumes/context?id=' + encodeURIComponent(item.id) + '&job=' + encodeURIComponent(job);
    const entry: Pending = {
      value: null,
      promise: read(address).then(result => {
        entry.value = result;
        return result;
      }).catch(error => {
        cache.delete(key);
        throw error;
      })
    };
    cache.set(key, entry);
    return entry;
  };
}

const tabs = [['content', '简历内容'], ['history', '修改历史'], ['records', '优化记录']] as const;
type Tab = typeof tabs[number][0];
interface Detail {
  item: Entry;
  parent?: Entry;
  tab: Tab;
  hasEdits: boolean;
  activeKey?: string;
  lookup(key: string): Job | undefined;
  read(item: Entry, key: string): Pending;
  active(): boolean;
  popover(trigger: HTMLButtonElement, menu: HTMLDivElement): Popover;
  back(): void;
  edit(): void;
  rename(): void;
  duplicate(): void;
  remove(): void;
  optimize(key?: string): void;
  exportPDF(): void;
  changeTab(tab: Tab): void;
  direction(): void;
  associate(): void;
  open(item: Entry): void;
}

function Actions({view, current}: {view: Detail; current?: Job}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const choices = useRef<HTMLDivElement>(null);
  const popover = useRef<Popover | null>(null);
  useLayoutEffect(() => {
    const menu = view.popover(trigger.current!, choices.current!);
    popover.current = menu;
    return () => menu.hide();
  }, [view]);
  const command = (run: () => void) => () => {
    popover.current?.hide();
    run();
  };
  return <div className="rm-heading-tools">
    {view.item.savedAt && current && <button type="button" className="primary" onClick={() => view.optimize(current.key)}>AI 优化<LibraryIcon name="spark"/></button>}
    {(view.hasEdits || !view.item.savedAt) && <span className="rm-save-state">{view.hasEdits ? '有未保存修改' : '新简历'}</span>}
    <button type="button" className="secondary" onClick={view.edit}>编辑简历<LibraryIcon name="edit"/></button>
    <button type="button" className="secondary" ref={trigger} onClick={() => popover.current?.toggle()}>更多<LibraryIcon name="more"/></button>
    <div className="rm-more-menu" ref={choices}>
      <button type="button" className="secondary" onClick={command(view.rename)}>重命名</button>
      <button type="button" className="secondary" onClick={command(view.duplicate)}>复制简历</button>
      <button type="button" className="danger" onClick={command(view.remove)}>删除简历</button>
    </div>
  </div>;
}

function JobRow({job, pending, active}: {job?: Job; pending?: Pending; active(): boolean}) {
  const row = useRef<HTMLElement>(null);
  const [submission, setSubmission] = useState(pending?.value);
  useLayoutEffect(() => {
    if (!pending || pending.value) return;
    let live = true;
    void pending.promise.then(result => {
      if (live && active() && row.current?.isConnected && result.alreadySubmitted) {
        flushSync(() => setSubmission(result));
      }
    }).catch(() => {}); // Optional context. A later visit retries the failed read.
    return () => { live = false; };
  }, [pending, active]);
  return <article ref={row} className="rm-context-job">
    <div className="rm-context-job-copy">
      <strong>{job?.title ?? '原岗位已移除'}</strong>
      {job?.company && <small>{job.company}</small>}
    </div>
    {submission?.alreadySubmitted && <button type="button" className="rm-text-button rm-association-history"
      onClick={() => { location.href = '/my-jobs' + (submission.workspaceId ? '?job=' + encodeURIComponent(submission.workspaceId) : ''); }}>
      查看投递记录
    </button>}
  </article>;
}

function Context({view, jobs, current}: {view: Detail; jobs: {job?: Job; pending?: Pending}[]; current?: Job}) {
  const {item, parent} = view;
  return <>
    <section>
      <header><LibraryIcon name="target"/><h3>求职方向</h3></header>
      <div className="rm-context-row">
        <span>{item.targetDirection || item.document.targetRole || '未设置'}</span>
        <button type="button" className="rm-icon-button" aria-label="设置求职方向" onClick={view.direction}><LibraryIcon name="edit"/></button>
      </div>
    </section>
    <section className="rm-associations">
      <header><LibraryIcon name="link"/><h3>关联岗位</h3>
        <button type="button" className="secondary rm-association-button" onClick={view.associate}>选择岗位</button>
      </header>
      {!jobs.length && <p className="rm-muted">尚未关联岗位</p>}
      {jobs.map(({job, pending}, index) => <JobRow key={index} job={job} pending={pending} active={view.active}/>)}
    </section>
    {item.sourceResumeName && <section className="rm-source-resume">
      <h3>来源简历</h3>
      {parent ? <button type="button" className="rm-text-button" onClick={() => view.open(parent)}>{parent.name}</button> : <p>{item.sourceResumeName}</p>}
    </section>}
    {item.kind !== 'custom' && !current && <section className="rm-optimize-call">
      <LibraryIcon name="spark"/><h3>针对具体岗位准备简历</h3>
      <button type="button" className="secondary" disabled={!item.savedAt} onClick={() => view.optimize()}>优化为岗位版</button>
    </section>}
  </>;
}

// Only replace the header, tab strip and context. Never reparent the live PDF frame.
export function mountResumeDetail(header: HTMLElement, bar: HTMLElement, aside: HTMLElement, view: Detail) {
  const {item} = view;
  const jobs = item.jobKeys.map(view.lookup);
  const related = jobs.filter((job): job is Job => !!job);
  const current = related.find(job => job.key === view.activeKey) ?? (related.length === 1 ? related[0] : undefined);
  const rows = jobs.map(job => ({job, pending: job && item.savedAt ? view.read(item, job.key) : undefined}));
  return mountView(header, <>
    <div>
      <div className="return-title-row">
        <button type="button" className="rm-back" title="全部简历" aria-label="全部简历" onClick={view.back}><LibraryIcon name="back"/></button>
        <div className="rm-title-row">
          <h1>{item.name}</h1><Edition custom={item.kind === 'custom'}/>
          {item.savedAt && <span className="rm-version">{'版本 ' + (item.versions?.at(-1)?.revision ?? item.revision)}</span>}
        </div>
      </div>
      {current && <p className="rm-job-identity">{[current.company, current.title].filter(Boolean).join(' · ')}</p>}
    </div>
    <Actions view={view} current={current}/>
    {createPortal(<>
      <div className="rm-detail-tabs" role="group" aria-label="简历内容">
        {tabs.map(([key, text]) => <button key={key} type="button" className="secondary"
          aria-pressed={view.tab === key} onClick={() => view.changeTab(key)}>{text}</button>)}
      </div>
      {view.tab === 'content' && <button type="button" className="secondary" disabled={!item.savedAt}
        onClick={view.exportPDF}>导出 PDF<LibraryIcon name="download"/></button>}
    </>, bar)}
    {createPortal(<Context view={view} jobs={rows} current={current}/>, aside)}
  </>);
}

interface Direction {
  item: Entry;
  limit: number;
  save(input: {operation:'describe'; id:string; expectedRevision:number; targetDirection:string}): Promise<unknown>;
  refresh(): Promise<void>;
  explain(error: unknown): string;
}

export function mountDirection(dialog: LibraryDialog, view: Direction) {
  const {item} = view;
  let input: HTMLInputElement | null = null;
  async function save(button: HTMLButtonElement) {
    if (!input || button.disabled) return;
    button.disabled = true;
    try {
      await view.save({operation:'describe', id:item.id, expectedRevision:item.revision, targetDirection:input.value});
      dialog.d.close();
      await view.refresh();
    } catch (error) {
      dialog.result.textContent = view.explain(error);
    } finally {
      button.disabled = false;
    }
  }
  mountDialogParts(dialog,
    <label>岗位方向<input ref={node => { input = node; }} type="text" aria-label="岗位方向"
      defaultValue={item.targetDirection ?? item.document.targetRole ?? ''} maxLength={view.limit}
      placeholder="例如：产品运营、数据分析"/></label>,
    <button type="button" className="primary" onClick={event => void save(event.currentTarget)}>保存</button>);
  dialog.body.querySelector('input')?.focus();
}
