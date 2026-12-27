import {mountView} from './mount-rows';
import {ComposerGlyph} from './AgentComposer';

type Position = {follow:boolean; top:number} & ({id?:undefined; offset?:undefined} | {id:string; offset:number});
type SessionId = string | null | undefined;

export function conversationViewport(feed: HTMLElement, host: HTMLElement, composer: HTMLElement) {
  const jump = document.createElement('button');
  jump.type = 'button';
  jump.id = 'agent-scroll-bottom';
  jump.hidden = true;
  mountView(jump,<ComposerGlyph path="M12 5v14m-6-6 6 6 6-6"/>);
  jump.setAttribute('aria-label','回到最新');
  jump.title = '回到最新';
  host.append(jump);
  const positions = new Map<SessionId,Position>();
  let viewing: SessionId = null;
  let older = false, follow = true, jumping = false;
  let onLatest: undefined | (()=>void);
  let previousAnchor: Position | undefined;
  const isWelcome = () => Boolean(feed.querySelector(':scope > .agent-welcome'));
  const atBottom = () => feed.scrollHeight - feed.clientHeight - feed.scrollTop <= 2;

  // Preserve the first visible message across reflow. Pixel position is only
  // used if no anchor survives the current page of conversation history.
  function snapshot(): Position {
    const state = {follow:!older && (jumping || atBottom()),top:feed.scrollTop};
    if (!state.follow) {
      const edge = feed.getBoundingClientRect().top + feed.clientTop;
      for (const row of feed.querySelectorAll<HTMLElement>('article[data-message]')) {
        const r = row.getBoundingClientRect();
        if (r.bottom > edge) return {...state,id:row.dataset.message!,offset:r.top - edge};
      }
    }
    return state;
  }
  function sync() {
    const visible = feed.clientHeight > 0 && !isWelcome() && (older || !atBottom());
    if (!visible && document.activeElement === jump) feed.focus({preventScroll:true});
    jump.hidden = !visible;
    if (visible) {
      const distance = host.getBoundingClientRect().bottom - feed.getBoundingClientRect().bottom;
      jump.style.bottom = Math.max(8,distance + 8) + 'px';
    }
  }
  function goLatest(animate = false) {
    older = false;
    follow = true;
    previousAnchor = undefined;
    jumping = animate && !atBottom() && !matchMedia('(prefers-reduced-motion:reduce)').matches &&
      document.documentElement.dataset.reduceMotion !== 'true';
    feed.scrollTo({top:feed.scrollHeight,behavior:jumping ? 'smooth' : 'instant'});
    sync();
  }
  jump.onclick = () => {
    if (older && onLatest) onLatest();
    else goLatest(true);
  };
  for (const event of ['wheel','touchstart','pointerdown','keydown']) {
    feed.addEventListener(event,()=>{
      if (!jumping) return;
      jumping = false;
      feed.scrollTo({top:feed.scrollTop,behavior:'instant'});
      follow = atBottom();
    },{passive:true});
  }
  feed.addEventListener('scroll',()=>{
    if (!feed.clientHeight) return;
    if (atBottom()) jumping = false;
    follow = !older && (jumping || atBottom());
    if (!follow) previousAnchor = snapshot();
    sync();
  },{passive:true});
  const resize = new ResizeObserver(()=>{
    if (feed.clientHeight && follow && !older && !isWelcome()) feed.scrollTop = feed.scrollHeight;
    sync();
  });
  resize.observe(feed);
  resize.observe(composer);
  return {
    capture(id: SessionId): Position {
      if (viewing !== id) {
        if (viewing !== null && feed.clientHeight) positions.set(viewing,snapshot());
        viewing = id;
        jumping = false;
        previousAnchor = undefined;
        return positions.get(id) ?? {follow:true,top:0};
      }
      return feed.clientHeight ? snapshot() : previousAnchor ?? {follow,top:feed.scrollTop};
    },
    restore(state: Position, hasLater: boolean, latest?: ()=>void) {
      older = hasLater;
      onLatest = latest;
      follow = state.follow && !older;
      if (isWelcome()) feed.scrollTop = 0;
      else if (follow) {
        if (!jumping) feed.scrollTop = feed.scrollHeight;
      } else {
        const row = state.id && feed.querySelector('article[data-message="' + CSS.escape(state.id) + '"]');
        feed.scrollTop = row
          ? feed.scrollTop + row.getBoundingClientRect().top - feed.getBoundingClientRect().top - feed.clientTop - state.offset!
          : state.top;
      }
      previousAnchor = state;
      sync();
    },
    goLatest,
  };
}

export function mountHistoryFrame(sidebar: HTMLElement, fresh: HTMLButtonElement, toggle: HTMLButtonElement) {
  mountView(sidebar,<div className="agent-sessions-content">
    <header className="agent-sidebar-heading"><h2>会话记录</h2><span className="agent-session-count"/></header>
    <div className="agent-history-new"/>
    <div className="agent-center-filters"><input type="search" placeholder="搜索对话" aria-label="搜索对话"/></div>
    <nav id="agent-session-list" aria-label="历史对话"/>
    <span className="agent-history-assistive" id="agent-history-order-help">
      按住拖动，或按 Alt 加上、下方向键，在当前分组内调整顺序。
    </span>
    <span className="agent-history-assistive" role="status"/>
  </div>);
  mountView(toggle,<ComposerGlyph path="M4 4h16v16H4zM9 4v16" direction/>);
  fresh.id = 'agent-new';
  fresh.className = 'secondary agent-new-session';
  mountView(fresh,<><ComposerGlyph path="M12 5v14M5 12h14"/><span>新对话</span></>);
  fresh.setAttribute('aria-label','新对话');
  sidebar.querySelector('.agent-history-new')!.append(fresh);
  return {
    top: sidebar.querySelector('header')!,
    count: sidebar.querySelector<HTMLElement>('.agent-session-count')!,
    filters: sidebar.querySelector<HTMLElement>('.agent-center-filters')!,
    search: sidebar.querySelector('input')!,
    list: sidebar.querySelector('nav')!,
    orderHelp: sidebar.querySelector<HTMLElement>('#agent-history-order-help')!,
    orderStatus: sidebar.querySelector<HTMLElement>('[role=status]')!,
  };
}

interface HistoryHost {
  panel: HTMLElement;
  sidebar: HTMLElement;
  chat: HTMLElement;
  toggle: HTMLButtonElement;
  fresh: HTMLButtonElement;
  closeSidebar: HTMLButtonElement;
  cancelOrder(): void;
  tutorial(): boolean;
}

export function bindHistoryLayout({panel,sidebar,chat,toggle,fresh,closeSidebar,cancelOrder,tutorial}: HistoryHost) {
  const narrow = matchMedia('(max-width:760px)');
  const preference = 'career-agent-sessions-collapsed';
  let desktopCollapsed = false, mobileCollapsed = true;
  let restoreTutorialHistory: (()=>void) | undefined;
  try { desktopCollapsed = localStorage.getItem(preference) === 'true'; } catch { /* Session only. */ }

  const isCollapsed = () => panel.classList.contains('agent-sessions-collapsed');
  function collapse(value: boolean) {
    if (value) cancelOrder();
    const restoreFocus = value && sidebar.contains(document.activeElement);
    chat.inert = narrow.matches && !value;
    panel.classList.toggle('agent-sessions-collapsed',value);
    sidebar.inert = value;
    sidebar.setAttribute('aria-hidden',String(value));
    toggle.hidden = narrow.matches && !value;
    closeSidebar.hidden = !narrow.matches || value;
    toggle.setAttribute('aria-expanded',String(!value));
    toggle.title = value ? '展开会话记录' : '收起会话记录';
    toggle.setAttribute('aria-label',toggle.title);
    if (restoreFocus) toggle.focus({preventScroll:true});
    if (!narrow.matches) {
      sidebar.removeAttribute('role');
      sidebar.removeAttribute('aria-modal');
      return;
    }
    sidebar.setAttribute('role','dialog');
    sidebar.setAttribute('aria-modal','true');
    if (value) return;
    closeSidebar.focus({preventScroll:true});
    if (!sidebar.contains(document.activeElement)) {
      const animations = sidebar.getAnimations({subtree:true});
      Promise.allSettled(animations.map(animation=>animation.finished)).then(()=>{
        if (narrow.matches && !sidebar.inert && document.activeElement === document.body) {
          closeSidebar.focus({preventScroll:true});
        }
      });
    }
  }

  document.addEventListener('tour-leave-history',()=>{
    if (!restoreTutorialHistory) return;
    const restore = restoreTutorialHistory;
    restoreTutorialHistory = undefined;
    restore();
  });
  function setCollapsed(value: boolean) {
    if (tutorial()) {
      if (!restoreTutorialHistory) {
        const before = isCollapsed();
        restoreTutorialHistory = () => collapse(before);
      }
    } else if (narrow.matches) {
      mobileCollapsed = value;
    } else {
      desktopCollapsed = value;
      document.documentElement.toggleAttribute('data-assistant-history-collapsed',value);
      try {localStorage.setItem(preference,String(value));} catch { /* Session only. */ }
    }
    collapse(value);
  }
  const applyWidth = () => collapse(narrow.matches ? mobileCollapsed : desktopCollapsed);
  applyWidth();
  toggle.onclick = () => setCollapsed(!isCollapsed());
  closeSidebar.onclick = () => {setCollapsed(true); toggle.focus({preventScroll:true});};
  requestAnimationFrame(()=>requestAnimationFrame(()=>panel.classList.add('agent-history-ready')));

  const backdrop = document.createElement('button');
  backdrop.type = 'button';
  backdrop.className = 'agent-history-backdrop';
  backdrop.tabIndex = -1;
  backdrop.setAttribute('aria-label','关闭会话记录');
  backdrop.onclick = closeSidebar.onclick;
  panel.append(backdrop);
  narrow.addEventListener('change',applyWidth);
  fresh.addEventListener('click',()=>{if (narrow.matches) setCollapsed(true);});
  panel.addEventListener('keydown',event=>{
    if (event.defaultPrevented || !narrow.matches || isCollapsed()) return;
    if (event.key === 'Escape' && !document.querySelector(':popover-open,dialog[open]')) {
      event.preventDefault();
      setCollapsed(true);
      toggle.focus();
    } else if (event.key === 'Tab') {
      const controls = [...sidebar.querySelectorAll<HTMLElement>(
        'button:not(:disabled),summary,input:not(:disabled),select:not(:disabled)'
      )].filter(node=>node.checkVisibility());
      if (event.shiftKey && document.activeElement === controls[0]) {
        event.preventDefault();
        controls.at(-1)?.focus();
      } else if (!event.shiftKey && document.activeElement === controls.at(-1)) {
        event.preventDefault();
        controls[0]?.focus();
      }
    }
  });
  return {
    isCollapsed,
    selected() {
      if (narrow.matches) {
        mobileCollapsed = true;
        collapse(true);
      }
    },
  };
}
