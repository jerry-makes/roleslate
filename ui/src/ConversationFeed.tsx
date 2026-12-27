import {mountView} from './mount-rows';

type Page = {messageStart:number;messageEnd:number;messageTotal:number};
type Navigation = {page:Page;choose(end:number):void};
type Recovery = {text:string;retry():void};

function TranscriptPages({page,choose}:Navigation) {
  return <>
    {page.messageStart > 0 &&
      <button type="button" className="secondary" onClick={()=>choose(page.messageStart)}>上一页</button>}
    {page.messageEnd < page.messageTotal &&
      <button type="button" className="secondary"
        onClick={()=>choose(Math.min(page.messageEnd+100,page.messageTotal))}>下一页</button>}
  </>;
}

function RecoveryRow({text,retry}:Recovery) {
  return <>
    <p>{text}</p>
    <button className="secondary" type="button" onClick={retry}>重试</button>
  </>;
}

// Keep existing messages, open disclosures and live reply nodes in the
// document while building the next frame. Only move nodes that changed order.
export function conversationFeed(feed:HTMLElement, global:boolean, hasMessages:boolean,
  page:Page|undefined, choose:(end:number)=>void) {
  const rows = new WeakMap<Node,Node>();
  const surface = document.createDocumentFragment();
  if (page && (page.messageStart > 0 || page.messageEnd < page.messageTotal)) {
    const nav = document.createElement('div');
    surface.append(nav);
    mountView(nav,<TranscriptPages page={page} choose={choose}/>);
  }
  const content = global && hasMessages ? document.createElement('div') : surface;
  if (content instanceof HTMLElement) {
    content.className = 'agent-a-messages';
    surface.append(content);
  }

  function place(row:Node) {
    const marker = document.createElement('span');
    rows.set(marker,row);
    content.append(marker);
  }

  function recovery(text:string,retry:()=>void) {
    const row = document.createElement('article');
    row.className = 'agent-message agent-user';
    content.append(row);
    mountView(row,<RecoveryRow text={text} retry={retry}/>);
  }

  function reconcile(parent:Element, children:NodeListOf<ChildNode>) {
    let cursor = parent.firstChild;
    for (const child of [...children]) {
      const item = rows.get(child) ?? child;
      if (item === cursor) cursor = cursor.nextSibling;
      else parent.insertBefore(item,cursor);
    }
    while (cursor) {
      const next:ChildNode|null = cursor.nextSibling;
      if (!(cursor instanceof Element && cursor.hasAttribute('data-send-flight'))) cursor.remove();
      cursor = next;
    }
  }

  function commit() {
    if (!hasMessages) {
      if (surface.childNodes.length) feed.append(surface);
      return;
    }
    if (content !== surface) {
      const container = feed.querySelector(':scope > .agent-a-messages') ?? document.createElement('div');
      container.className = 'agent-a-messages';
      reconcile(container,content.childNodes);
      rows.set(content,container);
    }
    reconcile(feed,surface.childNodes);
  }
  return {content,place,recovery,commit};
}
