import {useLayoutEffect, useRef} from 'react';
import type {Entry} from '../../app/public/agent-scenes.mjs';
import {mountView} from './mount-rows';

interface Popover {
  show(): void;
  hide(): void;
}
interface History {
  active: string | null;
  names: ReadonlyMap<string,string>;
  pinned: readonly Entry[];
  recent: readonly Entry[];
  count: number;
  query: string;
  orderHelp: string;
  label(target:HTMLElement, text:string): void;
  blocked(id:string): boolean;
  select(id:string): void;
  setPinned(id:string, pin:boolean): Promise<void>;
  rename(id:string, opener:HTMLElement): void;
  remove(id:string, opener:HTMLElement): void;
  reset(): void;
  anchor(trigger:HTMLElement, menu:HTMLElement): Popover;
  afterExit(element:HTMLElement, done:()=>void): void;
}

function SessionMenu({session, name, history, host}:RowProps & {name:string}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const more = useRef<HTMLElement>(null);
  const options = useRef<HTMLDivElement>(null);
  const popup = useRef<Popover | null>(null);
  const pressedWhileOpen = useRef(false);
  const id = session.id;
  const disabled = history.blocked(id);

  useLayoutEffect(() => {
    const choices = options.current!;
    const disclosure = menu.current!;
    popup.current = history.anchor(more.current!,choices);
    function toggled(event:ToggleEvent) {
      if (event.newState === 'closed') history.afterExit(choices,() => {
        if (!choices.matches(':popover-open')) disclosure.open = false;
      });
    }
    choices.addEventListener('toggle',toggled);
    return () => choices.removeEventListener('toggle',toggled);
  },[history]);

  async function togglePin(button:HTMLButtonElement) {
    button.disabled = true;
    popup.current!.hide();
    try {
      await history.setPinned(id,!session.pinned);
    } finally {
      button.disabled = history.blocked(id);
      // Pinning can replace both sections. Restore focus on the new summary.
      const trigger = host.querySelector<HTMLElement>('[data-session="' + CSS.escape(id) + '"] summary');
      trigger?.focus({preventScroll:true});
    }
  }

  return <details className="agent-session-menu" ref={menu}>
    <summary ref={more} aria-label={name + '的更多操作'} role="button" className="conversation-list-action"
      onPointerDown={e => {pressedWhileOpen.current = e.button === 0 && options.current!.matches(':popover-open');}}
      onPointerCancel={() => {pressedWhileOpen.current = false;}}
      onClick={e => {
        e.preventDefault();
        const closing = options.current!.matches(':popover-open') || (e.detail > 0 && pressedWhileOpen.current);
        pressedWhileOpen.current = false;
        if (closing) popup.current!.hide();
        else {
          menu.current!.open = true;
          popup.current!.show();
        }
      }}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h.01M12 12h.01M19 12h.01"/></svg>
    </summary>
    <div ref={options}>
      <button type="button" disabled={disabled} onClick={e => void togglePin(e.currentTarget)}>
        {session.pinned ? '取消置顶' : '置顶'}
      </button>
      <button type="button" disabled={disabled} onClick={() => {
        popup.current!.hide();
        history.rename(id,more.current!);
      }}>重命名</button>
      <button type="button" className="danger" disabled={disabled} onClick={() => {
        popup.current!.hide();
        history.remove(id,more.current!);
      }}>删除对话</button>
    </div>
  </details>;
}

interface RowProps {
  host: HTMLElement;
  session: Entry;
  history: History;
}

function SessionRow(props:RowProps) {
  const {session,history} = props;
  const name = history.names.get(session.id)!;
  const group = session.pinned ? history.pinned : history.recent;
  const movable = !history.query && group.length > 1;
  return <div className="agent-session-item conversation-list-row" data-session={session.id}>
    <button type="button" className="agent-session-select conversation-list-select"
      aria-current={session.id === history.active} aria-label={name}
      data-history-draggable={movable ? '' : undefined}
      aria-keyshortcuts={movable ? 'Alt+ArrowUp Alt+ArrowDown' : undefined}
      aria-describedby={movable ? history.orderHelp : undefined}
      onClick={() => history.select(session.id)}>
      <strong className="agent-session-title" ref={label => {if (label) history.label(label,name);}}/>
    </button>
    <SessionMenu {...props} name={name}/>
  </div>;
}

export function mountSessionHistory(host:HTMLElement, history:History) {
  const {pinned,recent,count} = history;
  const row = (session:Entry) => <SessionRow key={session.id} history={history} host={host} session={session}/>;
  return mountView(host,<>
    {pinned.length > 0 && <div className="agent-history-pin-slot">
      <section className="agent-history-section" aria-labelledby="agent-history-pinned-heading">
        <h3 className="agent-history-group" id="agent-history-pinned-heading">置顶</h3>
        <div id="agent-history-pinned" data-history-group="pinned">{pinned.map(row)}</div>
      </section>
    </div>}
    {recent.length > 0 && <section className="agent-history-section" data-history-group="recent"
      aria-labelledby="agent-history-recent-heading">
      <h3 className="agent-history-group" id="agent-history-recent-heading">最近</h3>
      {recent.map(row)}
    </section>}
    {!pinned.length && !recent.length && <div className="agent-history-empty">
      <p>{count ? '没有匹配的对话' : '还没有历史对话'}</p>
      {count > 0 && <button type="button" className="secondary" onClick={history.reset}>清空搜索</button>}
    </div>}
  </>);
}
