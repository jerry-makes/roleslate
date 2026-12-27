import {mailPageCount} from '../../app/mail-list-policy.mjs';
import type {Message} from './workbench-contract';

type Position = {source:string; filter:string; page:number};
type Snapshot = {
  mailPage: {source:string; page:number; total:number};
  messages: Message[];
  mailRunning: string[];
  revision: number;
};
type Pending<View> = {
  prior: Position;
  search: boolean;
  view: View;
  finish(): void;
};

interface MailPages<View> {
  root: HTMLElement;
  feedback: HTMLElement;
  reader: {cancel():void; invalidate():void};
  workspace: {capture():View; updateReadBadges():void};
  data(): Snapshot | undefined;
  receive(value:Snapshot): void;
  selected(): string | null;
  position(): Position;
  move(value:Position): void;
  clearSelection(): void;
  request(): Promise<Snapshot>;
  begin(): number;
  current(): number;
  render(mode?:true | 'receipt', view?:View): void;
  remember(value:Pick<Position,'page'|'filter'>): void;
  refreshSignature(): void;
  holdPanel(layout:Element|null, trigger:Element|null, slow:()=>void): ()=>unknown;
  panelPlaceholder(layout:Element|null, label:string): void;
  revealPanelContent(layout:Element|null): void;
}

const signature = (value:Snapshot) =>
  JSON.stringify(value.messages.map(({readAt,...row}) => row));

export function createMailboxPages<View>(port:MailPages<View>) {
  const {root, reader, workspace, feedback} = port;
  let pending: Pending<View> | null = null;
  const layout = () => root.querySelector('.mail-reading-layout');

  function accept(value:Snapshot) {
    const data = port.data();
    if (data && (data.mailRunning.some(id => !value.mailRunning.includes(id)) ||
      data.revision !== value.revision && data.messages.length !== value.messages.length)) {
      document.dispatchEvent(new Event('mail-events-updated'));
    }
    const source = value.mailPage?.source ?? '';
    const position = port.position();
    port.move({...position,source});
    const selected = port.selected();
    if (data && (data.mailPage?.source !== source ||
      position.filter === 'actions' && selected && !value.messages.some(m => m.id === selected))) {
      reader.invalidate();
      port.clearSelection();
      const url = new URL(location.href);
      url.searchParams.delete('mail');
      history.replaceState(null,'',url);
    }
    port.receive(value);
  }

  function change(source:string, filter:string, page:number, search=false) {
    const pos = port.position();
    if (!search && !pending && source === pos.source && filter === pos.filter && page === pos.page) return;
    reader.cancel();
    // Keep the committed position through overlapping requests, not the provisional selection.
    const prior = pending?.prior ?? {
      source: port.data()!.mailPage.source, page: port.data()!.mailPage.page, filter: pos.filter
    };
    const view = workspace.capture();
    pending?.finish();
    port.move({source, filter, page});
    const element = layout();
    const trigger = root.querySelector('[data-mail-filter="' + CSS.escape(filter) + '"]');
    const release = search ? null : port.holdPanel(element,trigger,() => {
      for (const tab of root.querySelectorAll('[data-mail-filter]')) {
        tab.setAttribute('aria-pressed',String(tab === trigger));
      }
      port.panelPlaceholder(element,'正在读取邮件列表');
    });
    pending = {prior, search, view, finish() {
      if (pending === this) pending = null;
      release?.();
    }};
    void load(true,pending);
  }

  async function load(refresh:true | 'read', change?:Pending<View>):Promise<void> {
    const version = port.begin();
    try {
      const value = await port.request();
      if (version !== port.current()) return;
      const pos = port.position();
      if (pos.page > 1 && !value.messages.length) {
        port.move({...pos,page:mailPageCount(value.mailPage.total)});
        return load(refresh,change);
      }
      change?.finish();
      const previous = port.data()!;
      const patch = refresh === 'read' && root.querySelector('.mail-reading-list') &&
        root.querySelector<HTMLElement>('[data-mail-filter][aria-pressed=true]')?.dataset.mailFilter === pos.filter &&
        previous.mailPage.source === value.mailPage.source && previous.mailPage.page === value.mailPage.page &&
        previous.mailPage.total === value.mailPage.total && signature(previous) === signature(value);
      accept(value);
      if (patch) {
        workspace.updateReadBadges();
        port.refreshSignature();
      } else if (refresh === true || root.querySelector('.mail-reading-list')) {
        const receipt = refresh === 'read' && port.position().filter === 'unread' &&
          root.querySelector('[data-mail-filter=unread][aria-pressed=true]');
        port.render(receipt ? 'receipt' : true,change?.view);
      }
      if (change) {
        feedback.textContent = '';
        const {filter,page} = port.position();
        port.remember({filter,page});
        if (!change.search) port.revealPanelContent(layout());
      }
    } catch (error) {
      if (version !== port.current()) return;
      if (change) {
        change.finish();
        port.move(change.prior);
        port.render(true,change.view);
      } else {
        const page = port.data()?.mailPage;
        if (page && port.position().source !== page.source) {
          port.move({...port.position(),source:page.source,page:page.page});
          port.render();
        }
      }
      feedback.textContent = (error as Error).message;
    }
  }

  return {
    accept, change,
    get changing() {return !!pending;},
    finish:() => pending?.finish(),
    readReceipt:() => load('read')
  };
}
