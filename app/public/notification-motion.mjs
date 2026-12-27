// @ts-check
/** @typedef {import('../../ui/src/notification-contract').IdleClip} IdleClip */
/** @typedef {import('../../ui/src/notification-contract').Clip} Clip */
/** @typedef {import('../../ui/src/notification-contract').NoticeRow} NoticeRow */
/** @typedef {import('../../ui/src/notification-contract').MotionContext} MotionContext */
/** @typedef {import('../../ui/src/notification-contract').SignalRead} SignalRead */

const idleDelay=30_000, noticeCooldown=8_000;
/** @type {IdleClip[]} */
const choices=['cycle','basketball','rope'];
const previousIdleKey='career-notification-last-idle';

/** @param {string|undefined|null} previous @param {{manual?:boolean,failed?:Set<IdleClip>,random?:()=>number}} [options] */
export function chooseIdleNotification(previous,{manual=false,failed=new Set(),random=Math.random}={}){
  const available=choices.filter(kind=>kind!==previous&&!failed.has(kind));
  if(!available.length)return null;
  const last=choices.indexOf(/** @type {IdleClip} */(previous));
  if(!manual||last<0)return available[Math.floor(random()*available.length)];
  return [...choices.slice(last+1),...choices.slice(0,last)].find(kind=>available.includes(kind))??null;
}

export function createNotificationSignal(){
  /** @type {string|undefined} */
  let scope;
  /** @type {number|undefined} */
  let watermark;
  /** @type {MotionContext['settings']} */
  let previous={};
  /** @type {Set<string>} */
  let terminal=new Set();
  /** @param {NoticeRow[]} rows */
  function remember(rows){
    for(const row of rows)terminal.add(row.id);
    if(terminal.size>300)terminal=new Set([...terminal].slice(-300));
  }
  return {
    /** @param {SignalRead} read */
    snapshot({key,time,readAt=time,rows,settings,isRead,quiet,consume,consumeSince}){
      if(key!==scope){scope=key;watermark=undefined;previous={};terminal.clear();}
      if(!Number.isFinite(time)||(watermark!==undefined&&time<watermark))return false;
      // On the first read, an already open target can consume a new arrival without a motion cue.
      const since=watermark??consumeSince;
      let fresh=false;
      if(Number.isFinite(since)&&(!quiet||watermark===undefined))for(const row of rows){
        const at=Date.parse(row.eventTime??'');
        if(!(at>=/** @type {number} */(since)&&at<=readAt)||settings[row.type]===false||previous[row.type]===false||
           terminal.has(row.id)||isRead(row.id))continue;
        const consumed=consume?.(row);
        if(!consumed&&!quiet&&watermark!==undefined)fresh=true;
      }
      remember(rows);watermark=time;previous={...settings};
      return fresh;
    },
    /** @param {MotionContext & {row?:NoticeRow}} source */
    local({key,row,settings,isRead,consume}){
      if(key!==scope||watermark===undefined||!row||!(Date.parse(row.eventTime??'')>=watermark)||
         settings.source===false||previous.source===false||terminal.has(row.id)||isRead(row.id))return false;
      remember([row]);return !consume?.(row);
    },
  };
}

/** @param {{toggle:HTMLElement,panel:HTMLDialogElement,stage:HTMLElement,manual?:HTMLButtonElement}} controls */
export function installNotificationMotion({toggle,panel,stage,manual}){
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const mouse=matchMedia('(hover: hover)');
  const now=()=>performance.now();
  const reduced=()=>reduce.matches||document.documentElement.dataset.reduceMotion==='true';
  const canCount=()=>!reduced()&&!document.hidden&&document.hasFocus();
  /** @type {WeakSet<HTMLDialogElement>} */
  const dialogs=new WeakSet();
  const buttonSelector='button,summary,[role="button"],[role="tab"],input:is([type="button"],[type="submit"],[type="reset"],[type="image"])';
  const popoverSelector='[popover=""],[popover="auto"],[popover]:is([role="dialog"],[role="menu"],[role="listbox"])';
  let idleSince=now(),lastNotice=-Infinity;
  /** @type {ReturnType<typeof setTimeout>|undefined} */
  let timer;
  /** @type {{kind:Clip,exception?:HTMLElement,abort:AbortController}|undefined} */
  let current;
  /** @type {IdleClip|undefined} */
  let lastIdle;
  /** @type {Set<IdleClip>} */
  const failedIdle=new Set();
  function previousIdle(){
    try{const saved=sessionStorage.getItem(previousIdleKey);if(choices.includes(/** @type {IdleClip} */(saved)))return saved;}catch{}
    return lastIdle;
  }
  /** @param {IdleClip} kind */
  function recordIdle(kind){
    lastIdle=kind;
    try{sessionStorage.setItem(previousIdleKey,kind);}catch{}
  }
  /** @param {boolean} manual */
  const idleChoice=manual=>chooseIdleNotification(previousIdle(),{manual,failed:failedIdle});
  let pageAvailable=canCount(),hovering=false;
  let route=routeKey();

  function routeKey(){
    const {pathname,search}=location;
    // Settings has its own history-backed screens. Other query updates include
    // search filters and restored selections, which can change during refresh.
    return pathname==='/settings' ? pathname+'?'+(new URLSearchParams(search).get('section')??'') : pathname;
  }
  /** @param {HTMLElement} [exception] */
  function blocksFocus(exception){
    const focus=document.activeElement;
    return focus&&focus!==exception&&(focus===toggle||panel.contains(focus))&&focus.matches(':focus-visible')&&
      !document.documentElement.hasAttribute('data-pointer-focus');
  }
  /** @param {HTMLElement} [exception] */
  function canPlay(exception){
    return canCount()&&!hovering&&!(mouse.matches&&toggle.matches(':hover'))&&!blocksFocus(exception)&&
      !toggle.closest('[inert]')&&!document.querySelector('dialog:modal');
  }
  function clearIdle(){
    clearTimeout(timer);
    timer=undefined;
  }
  function stop(){
    if(!current)return;
    const {abort}=current;
    current=undefined;
    abort.abort();
  }
  function schedule(){
    if(current||!canCount()){clearIdle();return;}
    const remaining=idleDelay-(now()-idleSince);
    if(remaining<=0){
      clearIdle();
      if(canPlay()){const kind=idleChoice(false);if(kind)start(kind);}
    }else if(timer===undefined){
      timer=setTimeout(()=>{
        timer=undefined;
        schedule();
      },Math.ceil(remaining));
    }
  }
  function restart(){
    stop();
    clearIdle();
    idleSince=now();
    schedule();
  }
  function stopShowing(){
    // A completed or interrupted visible clip starts a fresh interval. A cue
    // still waiting to show keeps its original deadline through hover or focus.
    if(current&&toggle.hasAttribute('data-notification-motion')){restart();return;}
    stop();
    schedule();
  }
  /** @param {Clip} kind @param {HTMLElement} [exception] */
  function start(kind,exception){
    clearIdle();
    stop();
    const run={kind,exception,abort:new AbortController()};
    current=run;
    const finish=()=>{if(current===run)restart();};
    void import('./notification-bell-art.mjs').then(({playNotificationBell})=>{
      if(current!==run)return;
      if(!canPlay(exception)||(exception&&exception===manual&&!panel.open)){stopShowing();return;}
      return playNotificationBell(toggle,stage,kind,run.abort.signal,finish,()=>{
        if(current===run&&kind!=='wave')recordIdle(kind);
      });
    }).catch(()=>{
      if(current!==run)return;
      if(kind!=='wave')failedIdle.add(kind);
      finish();
    });
  }
  function visibilityChanged(){
    if(manual)manual.disabled=reduced();
    const available=canCount();
    if(available===pageAvailable)return;
    pageAvailable=available;
    if(!available)hovering=false;
    restart();
  }
  function displayChanged(){
    if(current&&!canPlay(current.exception))stopShowing();
    else schedule();
  }
  /** @param {HTMLDialogElement} dialog */
  function dialogChanged(dialog){
    if(dialog.open&&dialog.checkVisibility({checkVisibilityCSS:true})){
      if(dialogs.has(dialog))return;
      dialogs.add(dialog);
      restart();
    }else if(dialogs.delete(dialog)){
      if(dialog===panel)stopShowing();
      else displayChanged();
    }
  }

  document.addEventListener('click',event=>{
    if(!event.isTrusted)return;
    const button=(/** @type {Element} */(event.target)).closest?.(buttonSelector);
    if(button&&button!==manual&&!button.matches(':disabled,[aria-disabled="true"]'))restart();
  },true);
  document.addEventListener('keydown',event=>{
    if(!event.isTrusted||event.repeat||event.isComposing||!['Enter',' '].includes(event.key))return;
    const button=(/** @type {Element} */(event.target)).closest?.('[role="button"],[role="tab"]');
    if(button===event.target&&!(/** @type {Element} */(button)).matches('button,a[href],input,summary,[aria-disabled="true"]'))restart();
  },true);
  document.addEventListener('toggle',event=>{
    const surface=/** @type {Element} */(event.target);
    if(surface instanceof HTMLDialogElement){dialogChanged(surface);return;}
    if(!surface.matches?.(popoverSelector))return;
    if(surface.matches(':popover-open')&&surface.checkVisibility({checkVisibilityCSS:true}))restart();
    else displayChanged();
  },true);
  document.addEventListener('close',event=>{
    if(event.target instanceof HTMLDialogElement)dialogChanged(event.target);
  },true);
  document.addEventListener('workbench-floating-open',restart);
  document.addEventListener('workbench-screen-changed',restart);
  document.addEventListener('workbench-navigation-toggle',event=>{
    if((/** @type {CustomEvent<{open?:boolean}>} */(event)).detail?.open)restart();
    else displayChanged();
  });
  function routeChanged(){
    const next=routeKey();
    if(next===route)return;
    route=next;
    restart();
  }
  (/** @type {Window & {navigation?:EventTarget}} */(window)).navigation?.addEventListener('currententrychange',routeChanged);
  window.addEventListener('popstate',routeChanged);

  toggle.addEventListener('pointerenter',event=>{
    if(event.pointerType==='touch')return;
    hovering=true;
    stopShowing();
  });
  toggle.addEventListener('pointerleave',()=>{
    hovering=false;
    schedule();
  });
  for(const target of [panel,toggle]){
    target.addEventListener('focusin',displayChanged);
    target.addEventListener('focusout',()=>queueMicrotask(displayChanged));
  }
  const shell=toggle.closest('.app');
  if(shell)new MutationObserver(displayChanged).observe(shell,{attributeFilter:['inert']});
  document.addEventListener('visibilitychange',visibilityChanged);
  for(const type of ['blur','focus'])window.addEventListener(type,visibilityChanged);
  window.addEventListener('resize',stopShowing);
  window.addEventListener('pagehide',()=>{clearIdle();stop();});
  window.addEventListener('pageshow',event=>{
    if(event.persisted){pageAvailable=canCount();restart();}
  });
  reduce.addEventListener('change',visibilityChanged);
  new MutationObserver(visibilityChanged).observe(document.documentElement,{attributeFilter:['data-reduce-motion']});

  manual?.addEventListener('click',()=>{
    if(current?.kind==='wave'||!panel.open||!canPlay(manual))return;
    const kind=idleChoice(true);
    if(kind)start(kind,manual);
  });
  if(manual)manual.disabled=reduced();
  schedule();
  return {
    panelChanged(){dialogChanged(panel);},
    alert(){
      const time=now(),exception=current?.exception;
      if(current?.kind==='wave'||time-lastNotice<noticeCooldown||!canPlay(exception))return;
      lastNotice=time;
      start('wave',exception);
    },
  };
}
