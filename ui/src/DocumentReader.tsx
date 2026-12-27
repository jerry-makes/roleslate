import {holdPanel,panelPlaceholder} from '../../app/public/panel-motion.mjs';
import {createRef} from 'react';
import {createRoot} from 'react-dom/client';
import {createPortal, flushSync} from 'react-dom';
import {FileContent, mountFileTimeline, type ExistingDocument, type FileActions} from './DocumentTimeline';
import type {StoredDocument} from './agent-store-contract';

type SessionLink = {id:string};
type ReadDocument = Pick<StoredDocument,'title'|'sessionId'|'sections'>;
type Pending = {fromFiles:boolean; sessionId?:string};

export interface ReaderHost extends Pick<FileActions,'title'|'reveal'> {
  panel: HTMLElement;
  global: boolean;
  getSession(): SessionLink | null | undefined;
  selectSource(id:string): Promise<void>;
  api(path:'/documents'): Promise<(ExistingDocument|null)[]>;
  api(path:`/documents?id=${string}`): Promise<ReadDocument>;
  revealPanelContent(node:HTMLElement): void;
  beginPanelRead(node:HTMLElement, options:{retain:boolean}): () => void;
  explain(error:unknown): void;
}

function readerPanel(panel: HTMLElement, close: () => void) {
  const pane = document.createElement('section');
  pane.className = 'document-editor';
  pane.hidden = true;
  pane.setAttribute('aria-label','只读文档');
  panel.append(pane);
  const root = createRoot(pane);
  const back = createRef<HTMLButtonElement>();
  const scroll = createRef<HTMLDivElement>();
  let label = '返回对话';
  function display(document?:ReadDocument) {
    flushSync(() => root.render(<>
      <header>
        <strong>已有文件 · 只读</strong>
        <button type="button" className="secondary" onClick={close} ref={back}>{label}</button>
      </header>
      <div className="document-scroll" ref={scroll}>
        <article>{document && <FileContent document={document}/>}</article>
      </div>
    </>));
  }
  display();
  pane.addEventListener('keydown',event => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    close();
  });

  return {
    show(document:ReadDocument, fromList:boolean) {
      label = fromList ? '返回列表' : '返回对话';
      pane.hidden = false;
      panel.classList.add('document-open');
      scroll.current!.scrollTop = 0;
      display(document);
      back.current!.focus({preventScroll:true});
    },
    hide() {
      pane.hidden = true;
      pane.inert = false;
      panel.classList.remove('document-open','document-leaving');
      display();
    },
    get visible() {return !pane.hidden;}
  };
}

// The assistant owns the history header and the existing session list. Only
// mount into dedicated siblings, so that switching tabs retains both lists.
function fileShelf(host:ReaderHost, open:FileActions['open'], leave:()=>void, restore:(list:HTMLElement,focused?:string) => void) {
  const side = host.panel.querySelector<HTMLElement>('.agent-sessions-content')!;
  const head = side.querySelector('header')!;
  const sessionCount = head.querySelector<HTMLElement>('.agent-session-count')!;
  const count = document.createElement('span');
  count.className = 'agent-file-count';
  count.textContent = '—';
  count.hidden = true;
  sessionCount.after(count);
  const tabs = document.createElement('div');
  tabs.className = 'document-tabs';
  head.after(tabs);
  const root = createRoot(tabs);
  const list = document.createElement('div');
  list.className = 'document-files';
  list.hidden = true;
  side.append(list);

  let filesMode = false;
  let generation = 0;
  let finishRead: (() => void) | undefined;
  let disposeTimeline: (() => void) | undefined;
  function markFiles() {
    flushSync(() => root.render(<>
      <button type="button" className="secondary" aria-pressed={!filesMode} onClick={() => switchFiles(false)}>会话记录</button>
      <button type="button" className="secondary" aria-pressed={filesMode} onClick={() => switchFiles(true)}>已有文件</button>
    </>));
  }

  function displayFiles(value:boolean) {
    filesMode = value;
    head.querySelector('h2')!.textContent = value ? '已有文件' : '会话记录';
    sessionCount.hidden = value;
    count.hidden = !value;
    side.classList.toggle('files-mode',value);
    list.hidden = !value;
    markFiles();
  }
  async function switchFiles(value:boolean) {
    const changed = value !== filesMode;
    if (!value) {
      leave();
      generation++;
      finishRead?.();
      finishRead = undefined;
      displayFiles(false);
      if (changed) host.revealPanelContent(side.querySelector<HTMLElement>('#agent-session-list')!);
      return;
    }
    try {await fetchList(changed);}
    catch (error) {displayFiles(false);host.explain(error);}
  }
  async function fetchList(entering:boolean) {
    const request = ++generation;
    finishRead?.();
    const finish = entering ? holdPanel(side.querySelector<HTMLElement>('#agent-session-list'),tabs.lastElementChild,()=>{
      displayFiles(true);
      list.setAttribute('aria-busy','true');
      panelPlaceholder(list,'正在读取文件');
    }) : host.beginPanelRead(list,{retain:list.childElementCount > 0});
    const release = () => { finish(); if (entering) list.removeAttribute('aria-busy'); };
    finishRead = release;
    let documents;
    try {
      documents = await host.api('/documents');
    } catch (error) {
      if (request === generation) throw error;
      return;
    } finally {
      if (finishRead === release) { release(); finishRead = undefined; }
    }
    if (request !== generation) return;
    if (entering) displayFiles(true);
    const focused = (document.activeElement as HTMLElement|null)?.dataset.eventKey;
    count.textContent = documents.length + ' 份';
    disposeTimeline?.();
    disposeTimeline = mountFileTimeline(list,documents,{open,title:host.title,reveal:host.reveal});
    if (entering) host.revealPanelContent(list);
    restore(list,focused);
  }
  markFiles();
}

export function createDocumentReader(host:ReaderHost) {
  const {panel,global} = host;
  let pending: Pending | null = null;
  let trigger: HTMLElement | undefined;
  let visibleSession: string | undefined | null = null;
  const reader = readerPanel(panel,() => {
    pending = null;
    reader.hide();
    trigger?.focus({preventScroll:true});
  });

  async function open(id:string, opener:HTMLElement, fromFiles=false) {
    const request: Pending = {fromFiles};
    pending = request;
    try {
      const content = await host.api(`/documents?id=${encodeURIComponent(id)}`);
      if (pending !== request) return;
      if (fromFiles && host.getSession()?.id !== content.sessionId) {
        request.sessionId = content.sessionId;
        await host.selectSource(content.sessionId);
        if (pending !== request) return;
      }
      trigger = opener;
      if (global && innerWidth <= 760) {
        const closeHistory = panel.querySelector<HTMLElement>('.agent-history-close');
        if (closeHistory?.checkVisibility()) closeHistory.click();
      }
      reader.show(content,fromFiles);
    } catch (error) {
      if (pending === request) host.explain(error);
    } finally {
      if (pending === request) pending = null;
    }
  }

  if (global) fileShelf(host,open,() => {
    if (pending?.fromFiles) pending = null;
  },(list,focused) => {
    const origin = trigger?.dataset.eventKey;
    if (!focused && !origin) return;
    for (const row of list.querySelectorAll<HTMLElement>('[data-event-key]')) {
      if (row.dataset.eventKey === origin) trigger = row;
      if (row.dataset.eventKey === focused) row.focus({preventScroll:true});
    }
  });

  function update(session?: SessionLink | null) {
    if (visibleSession === session?.id) return;
    visibleSession = session?.id;
    if (pending?.sessionId !== visibleSession) pending = null;
    if (reader.visible) reader.hide();
  }
  // The message already owns its text root. A portal appends one card without
  // replacing text, introducing a wrapper or claiming the message container.
  function attach(body:HTMLElement, message:{
    documentId:string;
    documentTitle?:string;
    documentKind?:string;
  }) {
    const title=message.documentTitle||'文档';
    const kind=message.documentKind==='qa'?'问答文档':
      message.documentKind==='summary'?'讨论文档':null;
    const root=createRoot(document.createDocumentFragment());
    flushSync(()=>root.render(createPortal(
      <button type="button" className="document-card secondary" data-generated-card={message.documentId}
        aria-label={'打开文档：'+title} onClick={event=>void open(message.documentId,event.currentTarget)}>
        <strong className="document-card-title">{title}</strong>
        {kind&&<span className="document-card-kind">{kind}</span>}
        <span className="document-card-action">打开文档</span>
      </button>,body
    )));
    return ()=>root.unmount();
  }
  return {open,update,attach};
}
