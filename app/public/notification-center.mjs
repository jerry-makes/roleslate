// @ts-check
/**
 * @typedef {import('../../ui/src/notification-contract').NotificationKind} Kind
 * @typedef {import('../../ui/src/notification-contract').NoticeRow} Notice
 * @typedef {Pick<Notice,'type'|'eventTime'|'id'|'view'>} Target
 * @typedef {import('../../ui/src/notification-contract').SearchSummary} Search
 * @typedef {import('../notification-store.mjs').Disposition} Disposition
 * @typedef {'read'|'clear'} Operation
 * @typedef {{notificationDisposition?(input:{action:Operation, ids:string[]}):Promise<{ok:boolean,disposition?:Disposition}>}} Bridge
 * @typedef {import('../../ui/src/notification-contract').NoticeSnapshot & {
 *   disposition?:Disposition, motionReadAt?:number, motionObservedAt?:number, inView?:string[]}} Snapshot
 * @typedef {typeof import('../../ui/src/NotificationFeed.tsx').createNotificationPanel} CreatePanel
 */
import {workbenchUrl} from './workbench-paths.mjs';
import {createNotificationSignal,installNotificationMotion} from './notification-motion.mjs';
import {afterPrimaryRead} from './read-state.mjs';
import {reducedSurfaceMotion} from './surface-motion.mjs';
import {anchoredPopover,confirmAction,showResultToast} from './ui-surfaces.mjs';
import {validNotificationId,confirmNotificationBadge,notificationProfile as profile,notificationProfileKey,readNotificationBadge,restoreNotificationBadge} from './notification-badge-state.mjs';
import {notificationRows,kinds,running,pageSize,notificationPresenter} from './notification-items.mjs';
export {notificationRows};
const sourceKey=()=> 'career-notifications-source-v1:'+profile();
/** @param {string} key */
const legacyReadKey=key=>'career-notifications-seen-v1:'+key;
/** @param {string} key */
const viewedKey=key=>'career-notifications-in-view-v1:'+key;
/** @param {string} key @param {unknown} fallback @returns {unknown} */
function read(key,fallback){try{return JSON.parse(/** @type {string} */(localStorage.getItem(key)))??fallback;}catch{return fallback;}}
/** @param {string} key @param {unknown} value */
function save(key,value){try{localStorage.setItem(key,JSON.stringify(value));}catch{/* The current window keeps its state. */}}
/** @param {string} key @returns {Set<string>} */
function readLegacyReceipts(key){
 const ids=read(legacyReadKey(key),[]);
 return new Set(Array.isArray(ids)?ids.filter(validNotificationId):[]);
}
/** @param {string} key @param {Operation} action @param {string[]} ids */
async function saveDisposition(key,action,ids){
 const input={action,ids};
 /** @type {{ok:boolean,disposition?:Disposition}|undefined} */
 let result;
 if((/** @type {typeof globalThis & {desktopAPI?:Bridge}} */(globalThis)).desktopAPI?.notificationDisposition)result=await (/** @type {typeof globalThis & {desktopAPI?:Bridge}} */(globalThis)).desktopAPI.notificationDisposition(input);
 else{
  const response=await fetch(workbenchUrl.disposition,{method:'POST',headers:{'x-profile-key':key,'content-type':'application/json'},
   body:JSON.stringify(input),keepalive:true,signal:AbortSignal.timeout(7000)});
  if(!response.ok)throw Error('notification disposition');
  result=await response.json();
 }
 if(!result?.ok||!result.disposition)throw Error('notification disposition');
 return result.disposition;
}
// Mark content only after its owning view has loaded the corresponding target.
/** @param {HTMLElement} surface @param {string|null} [target] */
export function setNotificationView(surface,target){
 if(!target){surface.removeAttribute('data-notification-view');return;}
 if(surface.dataset.notificationView===target)return;
 surface.dataset.notificationView=target;
 surface.dataset.notificationViewSince=String(Date.now());
}
/** @param {Target} row @param {number} since */
function visibleTarget(row,since){
 const at=Date.parse(row.eventTime??'');
 if(!row.view||!(at>=since)||document.hidden||!document.hasFocus()||kinds[row.type]?.[1]!==location.pathname)return null;
 return [.../** @type {NodeListOf<HTMLElement>} */(document.querySelectorAll('[data-notification-view="'+CSS.escape(row.view)+'"]'))].find(el=>{
  if(!(at>=Number(el.dataset.notificationViewSince))||el.closest('[inert]')||!el.checkVisibility({checkVisibilityCSS:true,checkOpacity:true}))return false;
  const r=el.getBoundingClientRect(),left=Math.max(0,r.left),right=Math.min(innerWidth,r.right),top=Math.max(0,r.top),bottom=Math.min(innerHeight,r.bottom);
  if(left>=right||top>=bottom)return false;
  return [0.15,0.5,0.85].some(part=>el.contains(document.elementFromPoint(left+(right-left)*part,(top+bottom)/2)));
 });
}
/** @type {Map<string,Search>} */
const sourceRows=new Map();
/** @returns {Search[]} */
const persistedSources=()=>{const raw=read(sourceKey(),[]);return (Array.isArray(raw)?raw:raw?[raw]:[]).filter(r=>r?.id);};
export function trackSourceSearch({mode='search'}={}){
 const id=crypto.randomUUID(),startedAt=new Date().toISOString();let finished=false;
 /** @param {string} status @param {Partial<Search>} [metrics] */
 const publish=(status,metrics={})=>{const item={...metrics,id,startedAt,status,mode,...(running.has(status)?{}:{finishedAt:new Date().toISOString()})};sourceRows.set(id,item);save(sourceKey(),[item,...persistedSources().filter(r=>r.id!==id)].slice(0,12));document.dispatchEvent(new CustomEvent('workbench-notifications-changed',{detail:item}));};
 /** @type {{update(metrics:Partial<Search>):void, finish(status:string,metrics?:Partial<Search>):void}} */
 const handle={update(metrics){if(!finished)publish('running',metrics);},finish(status,metrics){if(finished)return;finished=true;removeEventListener('pagehide',leave);publish(status,metrics);}};
 const leave=()=>handle.finish('cancelled');addEventListener('pagehide',leave,{once:true});publish('running');return handle;
}
function localSources(){return persistedSources().map(r=>sourceRows.get(r.id)??(running.has(r.status)&&Date.now()-Date.parse(/** @type {string} */(r.startedAt))>600000?{...r,status:'interrupted'}:r));}
const paths={bell:'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4',close:'M6 6l12 12M18 6 6 18',arrow:'m10 6 6 6-6 6',more:'M5 12h.01M12 12h.01M19 12h.01',check:'m5 12 4 4L19 6',settings:'M4 7h16M4 17h16M8 4v6m8 4v6'};
/** @param {CreatePanel} createNotificationPanel */
export function installNotifications(createNotificationPanel){
 const toggle=/** @type {HTMLElement} */(document.getElementById('notification-toggle'));if(!toggle||document.getElementById('notification-center'))return;
 const {panel,settingsButton,close,tabs,actions,mark,more,options,clearRead,clearUnread,
  content,preferences,switches,settingsError,feed,upcomingDock,upcomingMore,upcomingPreview,
  renderer}=createNotificationPanel(paths,kinds);
 const optionsSurface=anchoredPopover(more,options,{width:150,above:false,menu:true,sideMenu:true});
 // Let Chromium treat the trigger as the invoker, so light dismissal
 // cannot close and reopen the same menu during one pointer gesture.
 more.popoverTargetElement=options;
 more.popoverTargetAction='toggle';
 for(const checkbox of switches){
  const kind=/** @type {Kind} */(checkbox.dataset.kind);
  checkbox.onchange=()=>void setPreference(kind,checkbox.checked);
 }
 /** @type {Animation|undefined} */
 let upcomingViewMotion;
 let notificationScroll=0;
 /** @type {ReturnType<typeof installNotificationMotion>|undefined} */
 let motion;
 const signal=createNotificationSignal();
 const stage=/** @type {HTMLElement|null} */(toggle.querySelector('.notification-bell-stage'));
 if(stage){
  motion=installNotificationMotion({toggle,panel,stage});
 }
 let unreadOnly=false;
 /** @type {Snapshot} */
 let server={};
 let loaded=false;
 let error=false;
 /** @type {ReturnType<typeof setTimeout>|undefined} */
 let timer;
 /** @type {AbortController|null|undefined} */
 let request;
 /** @type {HTMLElement|undefined} */
 let opener;
 /** @type {string|undefined} */
 let painted;
 let owner=profile(),suspended=false,seen=new Set(),cleared=new Set(),legacySeen=readLegacyReceipts(owner);
 let showingSettings=false;
 /** @type {{kind:Kind,enabled:boolean}|null} */
 let pendingSetting=null;
 let settingsEpoch=0;
 let signalEpoch=-1;
 let showingUpcoming=false;
 let upcomingStamp='';
 let limit=pageSize;
 /** @type {object|null} */
 let dispositionWrite=null;
 /** @type {{key:string}|null} */
 let legacyWrite=null;
 /** @type {AbortController|null} */
 let confirmation=null;
 /** @type {string} */
 let viewedProfile;
 /** @type {Set<string>} */
 let viewed=new Set();
 /** @type {Set<string>} */
 let pendingViewed=new Set();
 let savingViewed=false;
 let foregroundSince=Infinity;
 /** @type {Set<Element>} */
 const changedViews=new Set();
 /** @param {string} key @returns {string[]} */
 function readViewed(key){
  const ids=read(viewedKey(key),[]);
  return Array.isArray(ids)?ids:[];
 }
 function useViewed(key=profile()){
  if(key!==viewedProfile){
   viewedProfile=key;viewed=new Set(readViewed(key));pendingViewed=new Set(viewed);
  }
 }
 function foreground(){
  if(document.hidden||!document.hasFocus())foregroundSince=Infinity;
  else if(!Number.isFinite(foregroundSince))foregroundSince=Date.now();
 }
 foreground();
 addEventListener('focus',foreground);
 addEventListener('blur',()=>{foregroundSince=Infinity;});
 document.addEventListener('visibilitychange',foreground);
 /** @param {Target} row */
 function consumeInView(row,alreadyDisplayed=false){
  const surface=visibleTarget(row,foregroundSince);
  if(!surface)return false;
  viewed.add(row.id);pendingViewed.add(row.id);
  if(!alreadyDisplayed)changedViews.add(surface);
  return true;
 }
 function persistViewed(){
  if(savingViewed||!pendingViewed.size)return;
  const pending=pendingViewed,ids=[...pending].slice(0,128);
  savingViewed=true;
  void fetch(workbenchUrl.inView,{
   method:'POST',headers:{'x-profile-key':viewedProfile,'content-type':'application/json'},
   body:JSON.stringify({ids}),keepalive:true,signal:AbortSignal.timeout(7000)
  }).then(response=>{
   if(response.ok)for(const id of ids)pending.delete(id);
  }).catch(()=>{}).finally(()=>{
   savingViewed=false;
   if(pending!==pendingViewed||ids.every(id=>!pending.has(id)))persistViewed();
  });
 }
 function commitViewed(alreadyDisplayed=false){
  persistViewed();
  if(!changedViews.size&&!alreadyDisplayed)return;
  for(const id of readViewed(viewedProfile))viewed.add(id);
  save(viewedKey(viewedProfile),[...viewed]);
  for(const surface of changedViews)surface.dispatchEvent(new Event('workbench-notification-in-view'));
  changedViews.clear();
 }
 /** @param {string} id */
 const notificationRead=id=>seen.has(id)||legacySeen.has(id)||viewed.has(id)||cleared.has(id);
 /** @param {Partial<Disposition>} [receipts] */
 function mergeDisposition({readIds=[],clearedIds=[]}={}){
  for(const id of clearedIds){cleared.add(id);seen.delete(id);}
  for(const id of readIds)if(!cleared.has(id))seen.add(id);
 }
 function migrateLegacy(){
  if(legacyWrite||!loaded)return;
  const key=owner,ids=[...legacySeen].filter(id=>!seen.has(id)&&!cleared.has(id)).slice(0,256);
  if(!ids.length)return;
  const write={key};legacyWrite=write;
  void saveDisposition(key,'read',ids).then(disposition=>{
   if(owner===key&&profile()===key){mergeDisposition(disposition);paint();}
  }).catch(()=>{}).finally(()=>{if(legacyWrite===write)legacyWrite=null;});
 }
 function currentRows(){
  const rows=notificationRows(server,localSources(),{viewed,cleared,recentLimit:Infinity});
  const unread=rows.recent.filter(entry=>!notificationRead(entry.id));
  return {...rows,unread};
 }
 /** @param {Operation} action @param {string[]} ids @param {HTMLElement} trigger */
 async function updateDisposition(action,ids,trigger){
  if(!loaded||!ids.length||dispositionWrite||owner!==profile())return false;
  const key=owner,write={};dispositionWrite=write;paint();
  try{
   for(let i=0;i<ids.length;i+=256){
    const disposition=await saveDisposition(key,action,ids.slice(i,i+256));
    if(key!==owner||key!==profile())return false;
    mergeDisposition(disposition);
   }
   return true;
  }catch{
   if(key===owner&&key===profile())showResultToast(action==='read'?'未能保存已读状态，请重试。':'未能清理通知，请重试。',{error:true,trigger});
   return false;
  }finally{
   if(dispositionWrite===write){dispositionWrite=null;paint();}
  }
 }
 mark.onclick=()=>void updateDisposition('read',currentRows().unread.map(entry=>entry.id),mark);
 /** @param {boolean} unread */
 async function clearNotifications(unread){
  if(confirmation||dispositionWrite||!loaded)return;
  const key=owner,action=unread?clearUnread:clearRead;
  const {recent}=currentRows(),ids=recent.filter(entry=>!notificationRead(entry.id)===unread).map(entry=>entry.id);
  if(!ids.length)return;
  optionsSurface.hide();
  const controller=new AbortController();confirmation=controller;
  try{
   const kind=unread?'未读':'已读';
   if(await confirmAction('这些通知将从通知中心移除，来源记录会保留。',{title:'清理这 '+ids.length+' 条'+kind+'通知？',
    confirmLabel:'确认清理',danger:true,parent:panel,opener:more,signal:controller.signal})&&panel.open&&key===owner&&key===profile()){
    await updateDisposition('clear',ids,action);
   }
  }finally{if(confirmation===controller)confirmation=null;}
 }
 clearRead.onclick=()=>void clearNotifications(false);
 clearUnread.onclick=()=>void clearNotifications(true);
 /** @param {Kind} kind @param {boolean} enabled */
 async function setPreference(kind,enabled){
  if(pendingSetting)return;
  const key=profile(),setting={kind,enabled};
  pendingSetting=setting;++settingsEpoch;settingsError.textContent='';paint();
  try{
   const r=await fetch(workbenchUrl.notificationSettings,{method:'POST',headers:{'x-profile-key':key,'content-type':'application/json'},body:JSON.stringify(setting),signal:AbortSignal.timeout(7000)});
   if(!r.ok)throw Error('notification settings');
   const {settings}=await r.json();
   if(key===profile()&&pendingSetting===setting)server={...server,settings};
  }catch{if(pendingSetting===setting)settingsError.textContent='设置没保存，请重试。';}
  finally{if(pendingSetting===setting){pendingSetting=null;++settingsEpoch;paint();void refresh();}}
 }
 /** @param {Notice} entry @param {string} target */
 async function go(entry,target){
  if(entry.status!=='scheduled'&&!running.has(entry.status)&&!notificationRead(entry.id)){
   if(!await updateDisposition('read',[entry.id],more)||!panel.open)return;
  }
  if(entry.type==='automation'&&entry.status!=='scheduled'){
   const id=entry.runId??'';
   if(location.pathname===target){
    panel.close();
    if(!document.dispatchEvent(new CustomEvent('workbench-open-run',{cancelable:true,detail:{id}})))return;
   }
   location.assign(target+'?run='+encodeURIComponent(id));return;
  }
  if(entry.mailId){location.assign('/mailbox?mail='+encodeURIComponent(entry.mailId));return;}
  if(entry.calendarId){location.assign('/organizer?calendar='+encodeURIComponent(entry.calendarId));return;}
  if(entry.sessionId){location.assign('/assistant?session='+encodeURIComponent(entry.sessionId));return;}
  if(entry.searchRun){location.assign('/crawler?sourceSearch='+encodeURIComponent(entry.searchRun));return;}
  if(location.pathname===target){
   panel.close();
   if(target==='/crawler'&&entry.id.startsWith('search:')&&!document.querySelector('#source-add-dialog[open]'))document.getElementById('source-add-open')?.click();
  }else location.assign(target);
 }
 const rowView=notificationPresenter(notificationRead,go);
 /** @param {Notice[]} upcoming */
 function paintUpcoming(upcoming){
  const available=upcoming.length>0&&!showingSettings;
  upcomingDock.hidden=!available;
  upcomingDock.toggleAttribute('data-upcoming-tucked',showingUpcoming);
  upcomingDock.inert=!available||showingUpcoming;
  if(!available)return;
  upcomingMore.hidden=upcoming.length===1;
  upcomingMore.setAttribute('aria-label','查看全部 '+upcoming.length+' 项计划');
  const stamp=JSON.stringify(upcoming[0]);
  if(stamp!==upcomingStamp){
   upcomingStamp=stamp;renderer.preview(rowView(upcoming[0]));
  }
 }
 /** @param {boolean} open */
 function showUpcoming(open){
  if(open)notificationScroll=content.scrollTop;
  const opacity=Number(getComputedStyle(feed).opacity)||1;
  upcomingViewMotion?.cancel();showingUpcoming=open;paint();
  content.scrollTop=open?0:notificationScroll;
  if(!reducedSurfaceMotion())upcomingViewMotion=feed.animate([
   {opacity:Math.min(opacity,.68),translate:open?'0 4px':'0 -3px'},{opacity:1,translate:'0 0'}
  ],{duration:155,easing:'cubic-bezier(.2,.65,.3,1)'});
  const target=open?/** @type {HTMLElement|null} */(feed.querySelector('.notification-upcoming-back')):(upcomingMore.hidden?upcomingPreview.querySelector('button'):upcomingMore);
  (target??tabs[Number(unreadOnly)]).focus({preventScroll:true});
 }
 upcomingMore.onclick=()=>showUpcoming(true);
 function returnToNotifications(){showUpcoming(false);}
 function paint(){
  useViewed();
  const {active,recent,upcoming,unread}=currentRows();
  if(loaded&&!suspended&&owner===profile())confirmNotificationBadge(toggle,owner,unread.length,/** @type {number} */(server.motionReadAt));
  if(!panel.open)return;
  const removedPlanView=showingUpcoming&&!upcoming.length&&feed.contains(document.activeElement);
  if(!upcoming.length)showingUpcoming=false;
  content.setAttribute('aria-label',showingUpcoming?'计划列表':'通知列表');
  preferences.hidden=!showingSettings;feed.hidden=showingSettings;settingsButton.setAttribute('aria-pressed',String(showingSettings));
  settingsButton.setAttribute('aria-expanded',String(showingSettings));
  for(const checkbox of switches){checkbox.checked=pendingSetting?.kind===checkbox.dataset.kind?(/** @type {NonNullable<typeof pendingSetting>} */(pendingSetting)).enabled:server.settings?.[/** @type {Kind} */(checkbox.dataset.kind)]!==false;checkbox.disabled=!!pendingSetting||!loaded;}
  tabs.forEach((tab,index)=>tab.setAttribute('aria-pressed',String(!showingUpcoming&&Number(unreadOnly)===index)));
  actions.hidden=showingSettings||showingUpcoming;
  mark.disabled=!loaded||!unread.length||!!dispositionWrite;
  clearRead.hidden=unreadOnly;
  clearRead.disabled=!loaded||recent.length===unread.length||!!dispositionWrite;
  clearUnread.disabled=mark.disabled;
  more.disabled=clearUnread.disabled&&(clearRead.hidden||clearRead.disabled);
  if(actions.hidden||more.disabled)optionsSurface.hide();
  paintUpcoming(upcoming);
  if(showingSettings)return;
  const chosen=unreadOnly?unread:recent,visible=chosen.slice(0,limit);
  const state=JSON.stringify([unreadOnly,showingUpcoming,loaded,error,unread.map(r=>r.id),
   showingUpcoming?upcoming:visible,chosen.length,unreadOnly?[]:active]);
  if(painted===state)return;painted=state;
  const prevFocus=/** @type {HTMLElement|null} */(document.activeElement),oldRows=[.../** @type {NodeListOf<HTMLElement>} */(feed.querySelectorAll('.notification-item'))],focusIdx=oldRows.indexOf(/** @type {HTMLElement} */(prevFocus)),focusedId=prevFocus?.dataset.notificationId;
  const scroll=content.scrollTop;
  renderer.show({
   upcoming:showingUpcoming?upcoming.map(rowView):null,
   active:showingUpcoming||unreadOnly?[]:active.map(rowView),
   recent:showingUpcoming?[]:visible.map(rowView),
   count:chosen.length,loaded,error,unreadOnly,
   back:returnToNotifications,retry:()=>void refresh(),
   more(){
    const id=chosen[visible.length].id;
    limit+=pageSize;paint();
    (/** @type {HTMLElement|null} */(feed.querySelector('[data-notification-id="'+CSS.escape(id)+'"]')))?.focus();
   }
  });
  content.scrollTop=scroll;
  if(removedPlanView){tabs[Number(unreadOnly)].focus({preventScroll:true});}
  else if(focusIdx>=0){
   const next=[.../** @type {NodeListOf<HTMLElement>} */(feed.querySelectorAll('.notification-item'))];
   (next.find(n=>n.dataset.notificationId===focusedId)??next[Math.min(focusIdx,next.length-1)]??tabs[Number(unreadOnly)]).focus({preventScroll:true});
  }
 }
 function schedule(){clearTimeout(timer);if(panel.open||!document.hidden)timer=setTimeout(refresh,panel.open?1800:18000);}
 function motionSettings(){return pendingSetting?.enabled===false?{...server.settings,[pendingSetting.kind]:false}:server.settings??{};}
 function resetSnapshot(){
  request?.abort();request=null;server={};loaded=false;error=false;signalEpoch=-1;
  seen=new Set();cleared=new Set();legacySeen=readLegacyReceipts(owner);
  dispositionWrite=null;legacyWrite=null;confirmation?.abort();limit=pageSize;
  restoreNotificationBadge(toggle);
 }
 async function refresh(){
  if(suspended)return;
  const key=profile();
  if(key!==owner){owner=key;pendingSetting=null;++settingsEpoch;resetSnapshot();}
  if(request||pendingSetting)return;
  const controller=new AbortController(),epoch=settingsEpoch;
  request=controller;
  try{
   const signalTimeout=AbortSignal.any([controller.signal,AbortSignal.timeout(7000)]);
   const result=await fetch(workbenchUrl.notifications,{headers:{'x-profile-key':key},signal:signalTimeout,cache:'no-store'});
   if(!result.ok)throw Error('notifications');
   /** @type {Snapshot & {motionReadAt:number,motionObservedAt:number}} */
   const snapshot=await result.json();
   if(request!==controller||key!==profile()||epoch!==settingsEpoch||pendingSetting)return;
   const time=snapshot.motionReadAt,previousAt=readNotificationBadge(key)?.observedAt;
   if(!Number.isFinite(time)||!Number.isFinite(snapshot.motionObservedAt)||!snapshot.settings||
      !Array.isArray(snapshot.replies)||!Array.isArray(snapshot.runs)||!Array.isArray(snapshot.accounts))throw Error('incomplete notifications');
   if(time<(previousAt??-Infinity)||time<(server.motionReadAt??-Infinity))return;
   server=snapshot;
   mergeDisposition(snapshot.disposition);
   useViewed(key);
   for(const id of snapshot.inView??[]){viewed.add(id);pendingViewed.delete(id);}
   const rows=notificationRows(server,localSources(),{cleared,recentLimit:Infinity}).recent;
   const alert=signal.snapshot({key,time:snapshot.motionObservedAt,readAt:time,rows,settings:motionSettings(),
    isRead:notificationRead,consume:consumeInView,consumeSince:foregroundSince,quiet:signalEpoch!==epoch});
   commitViewed();
   if(alert)motion?.alert();
   signalEpoch=epoch;loaded=true;error=false;migrateLegacy();
  }catch{if(request===controller&&key===profile())error=true;}
  finally{if(request===controller){request=null;paint();schedule();}}
 }
 const topbar=toggle.closest('#workspace-topbar')??toggle;
 const positionPanel=()=>panel.style.setProperty('--notification-panel-top',
   Math.ceil(topbar.getBoundingClientRect().bottom+6)+'px');
 const watchTopbar=motion?new ResizeObserver(positionPanel):null;
 let restorePanelFocus=true;
 /** @param {HTMLElement} trigger */
 function open(trigger){
  if(panel.open)return;
  opener=trigger;painted='';showingSettings=false;showingUpcoming=false;restorePanelFocus=true;
  // The acceptance panel leaves the toolbar in view and available for input.
  if(motion){positionPanel();panel.show();(/** @type {ResizeObserver} */(watchTopbar)).observe(topbar);}
  else panel.showModal();
  toggle.setAttribute('aria-expanded','true');
  close.focus({preventScroll:true});motion?.panelChanged();paint();void refresh();
 }
 function dismiss(restore=true){
  if(!panel.open)return;
  restorePanelFocus=restore;
  panel.close();
  motion?.panelChanged();
 }
 toggle.onclick=()=>{if(motion&&panel.open)dismiss();else open(toggle);};
 close.onclick=()=>dismiss();
 panel.addEventListener('click',e=>{
  if(motion||e.target!==panel)return;
  const r=panel.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismiss();
 });
 /** @param {KeyboardEvent} e */
 function escape(e){
  if(e.key!=='Escape'||e.defaultPrevented||(confirmation&&(/** @type {Element} */(e.target)).closest?.('dialog[open]')!==panel))return;
  if(options.matches(':popover-open')){e.preventDefault();e.stopPropagation();optionsSurface.hide();more.focus({preventScroll:true});return;}
  e.preventDefault();e.stopPropagation();
  if(showingSettings){showingSettings=false;paint();settingsButton.focus();}
  else if(showingUpcoming)returnToNotifications();
  else dismiss();

 }
 panel.addEventListener('keydown',escape);
 if(motion){
  document.addEventListener('pointerdown',e=>{
   if(panel.open&&!panel.contains(/** @type {Node} */(e.target))&&!toggle.contains(/** @type {Node} */(e.target)))dismiss(false);
  },{capture:true});
  document.addEventListener('keydown',e=>{
   if(panel.open&&!panel.contains(/** @type {Node} */(e.target)))escape(e);
  });
 }
 panel.addEventListener('close',()=>{
  if(panel.open)return;
  optionsSurface.hide();confirmation?.abort();watchTopbar?.disconnect();motion?.panelChanged();
  toggle.setAttribute('aria-expanded','false');
  if(restorePanelFocus)opener?.focus({preventScroll:true});
  schedule();
 });
 settingsButton.onclick=()=>{showingSettings=!showingSettings;showingUpcoming=false;content.scrollTop=0;paint();};
 tabs.forEach((b,i)=>b.onclick=()=>{showingSettings=false;showingUpcoming=false;unreadOnly=!!i;limit=pageSize;content.scrollTop=0;paint();});

 document.addEventListener('mail-events-updated',()=>void refresh());
 document.addEventListener('workbench-assistant-reply-rendered',event=>{
  const {id,sessionId,time}=/** @type {CustomEvent<{id:string,sessionId:string,time:string}>} */(event).detail;
  useViewed();
  /** @type {Target} */
  const row={id:'reply:'+id,type:'assistant',view:'assistant:'+sessionId,eventTime:time};
  if(!loaded||motionSettings().assistant===false||notificationRead(row.id)||
     server.replies?.some(reply=>reply.id===id))return;
  if(consumeInView(row,true)){commitViewed(true);paint();}
 });
 document.addEventListener('workbench-notifications-changed',event=>{
  const item=/** @type {CustomEvent<Search>} */(event).detail;
  if(item?.finishedAt&&!running.has(item.status)){
    const key=profile(),id=(item.mode==='sync'?'local-sync:':'search:')+item.id;
    useViewed(key);
    const row=notificationRows(server,localSources(),{cleared,recentLimit:Infinity}).recent.find(r=>r.id===id);
    const alert=signal.local({key,row,settings:motionSettings(),isRead:notificationRead,consume:consumeInView});
    commitViewed();
    if(alert)motion?.alert();
  }
  paint();
 });
 addEventListener('storage',e=>{if(e.key===notificationProfileKey||e.key===null){if(owner!==profile())void refresh();}else if(e.key===sourceKey())paint();else if(e.key===legacyReadKey(owner)){legacySeen=readLegacyReceipts(owner);migrateLegacy();paint();}else if(e.key===viewedKey(profile())){useViewed();for(const id of readViewed(viewedProfile))viewed.add(id);paint();}});
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&!panel.open)clearTimeout(timer);else void refresh();});
 addEventListener('pagehide',()=>{suspended=true;request?.abort();request=null;clearTimeout(timer);persistViewed();});
 addEventListener('pageshow',e=>{if(e.persisted){suspended=false;resetSnapshot();void refresh();}});
 afterPrimaryRead(()=>{if(!loaded&&!request&&!suspended)void refresh();});
}