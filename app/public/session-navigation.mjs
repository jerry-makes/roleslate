// @ts-check
/**
 * @typedef {{book?:{screen?:string}} & Record<string,unknown>} PageParts
 * @typedef {{href:string,entry?:string,parts:PageParts,scroll:Record<string,[number,number]>}} Page
 * @typedef {{pages:Record<string,Page>,areas:Record<string,string>}} Tab
 * @typedef {Partial<Tab> & {owner?:string,href?:string}} SavedTab
 */
// A normal shell link may return to a module. Object links, commands and browser
// reloads have their own meanings. The domain controllers still own all records.
import {pointerSeed,arrowPalette} from './pointer-palette.mjs';
import {taskAreas} from './shell-view.mjs';
import {restoreNotificationBadge} from './notification-badge-state.mjs';
import {restoreAIStatusChip} from './ai-status-chip.mjs';

// This shell module runs before rendering on every workbench page.
if(typeof window!=='undefined'){
  // The bootstrap and tutorial can set the accent before the settings UI exists.
  const root=document.documentElement;
  /** @type {string|undefined} */
  let previousSeed;
  function syncPointers(){
    const seed=pointerSeed(root.dataset.accent,root.style.getPropertyValue('--user-accent'),root.dataset.pointerMode);
    if(seed===previousSeed)return;
    previousSeed=seed;
    // During snapshot capture Chromium hit-tests the document root, above
    // the body. Expose the palette there; the CSS still owns cursor scope.
    for(const [name,value] of Object.entries(arrowPalette(seed)))root.style.setProperty(name,value);
  }
  syncPointers();
  new MutationObserver(syncPointers).observe(root,{attributes:true,attributeFilter:['data-accent','data-pointer-mode','style']});
 const restoreTopbar=()=>{restoreNotificationBadge();restoreAIStatusChip();};
 restoreTopbar();
 window.addEventListener('pagereveal',restoreTopbar);
}

const storageKey='workbench-page-session-v1';
const ticketKey=storageKey+':entry';
const archive='/profile?view=archive';
const modules=new Map(taskAreas.flatMap(([area,,,links])=>links.map(([,href])=>[href,area])));
modules.set(archive,'materials');
modules.set('/crawler','opportunities');
/** @type {Record<string,string>} */
const fields={
 '/opportunities':'from role matchScope matchFit deadlineWithin employmentType province sourceCategory education experience q hasPlan status recruitmentStatus userState location city recruitmentType personalFit newOnly company source publishedWithin discoveredWithin sort pageSize page risk riskGroup poolMetric collection tag',
 '/my-jobs':'opportunity job application panel', '/resume':'resume', '/resumes':'selected mode tab jobKey jobScope', '/mailbox':'mail',
 '/organizer':'calendar','/settings':'section'
};
const scrollSelectors=['#main-scroll','#opportunity-list','.time-job-lists','.density-detail','.book-body','.mail-reading-list','.mail-reading-pane','#resume-controls','#resume-preview-scroll','#roles-index-list','.suite-month-scroll'];
/** @type {Map<string,()=>unknown>} */
const binders=new Map();
/**
 * A single tab holds navigation state only for the profile that opened it.
 * @type {string|null|undefined}
 */
let account;
let owner='';
/** @type {Tab} */
let db={pages:{},areas:{}};
/** @type {Page|null|undefined} */
let returned;
/** @type {string|null|undefined} */
let armed;
let active=true;
/** @param {URL} url */
function pageId(url){return url.pathname==='/profile'&&url.searchParams.get('view')==='archive'?archive:url.pathname;}
/** @param {URL} url */
function publicAddress(url){
 const base=pageId(url);
 if(base===archive)return archive;
 const params=new URLSearchParams();
 for(const key of (fields[base]||'').split(' ').filter(Boolean)){
  for(const value of url.searchParams.getAll(key))params.append(key,value);
 }
 return base+(params.size?'?'+params:'');
}
/** @param {string|URLSearchParams|null|undefined} params */
export function poolQueryState(params){
 if(!params)return null;
 return publicAddress(new URL('/opportunities?'+params,location.origin)).split('?')[1]??'';
}
function ownerValid(){return active&&owner&&account===localStorage.getItem('career-profile-local-key');}
/** @param {string} key @returns {SavedTab|null} */
function readJson(key){try{return JSON.parse(/** @type {string} */(sessionStorage.getItem(key)));}catch{return null;}}
function persist(){
 if(!ownerValid())return;
 const url=new URL(location.href),id=pageId(url);
 if(!modules.has(id))return;
 // Tool sessions launched for a particular job are not the standalone tool.
 if(id==='/analysis'&&(url.searchParams.has('opportunity')||url.searchParams.has('historyId')))return;
 /** @type {PageParts} */
 const parts={};
 for(const [name,reader] of binders){try{const part=reader();if(part!=null)parts[name]=part;}catch{}}
 /** @type {Page["scroll"]} */
 const scroll={};
 for(const selector of scrollSelectors){
  const node=document.querySelector(selector);
  if(node&&(node.scrollLeft||node.scrollTop))scroll[selector]=[node.scrollLeft,node.scrollTop];
 }
 const incomplete=document.querySelector('main[data-page-read="loading"]')&&db.pages[id]?.href===publicAddress(url);
 if(!incomplete)db.pages[id]={href:publicAddress(url),entry:window.navigation?.currentEntry?.key,parts,scroll};
 db.areas[/** @type {string} */(modules.get(id))]=id;
 try{sessionStorage.setItem(storageKey,JSON.stringify({owner,...db}));}catch{}
}
/** @template T @param {string} name @param {()=>T} reader @returns {Partial<NonNullable<T>>} */
export function pageState(name,reader){
 if(typeof reader==='function')binders.set(name,reader);
 return /** @type {Partial<NonNullable<T>>} */(returned?.parts?.[name]??{});
}
export function returningToPage(){return !!returned;}
// The archive shares a document with the experience book and changes its URL in place.
export function rememberCurrentPage(){persist();}
export function rememberedArchiveSection(){return ownerValid()?db.pages[archive]?.parts?.book?.screen:null;}
function clearPresentationState(){
 for(const key of [storageKey,ticketKey,'career-view-state-v1','career-time-route-view','resume-current-id'])sessionStorage.removeItem(key);
}
// Compare the active URL, not the last saved page within an area. A bare
// navigation item means “stay here” even when a page has active filters.
/** @param {HTMLAnchorElement} a @param {string} href */
function stayOnPage(a,href){
 const here=new URL(location.href),next=new URL(href,here);
 if(next.origin!==here.origin||next.hash||a.hasAttribute('data-refresh'))return false;
 const current=pageId(here);
 if(a.classList.contains('area-button')&&modules.has(href)&&modules.has(current)&&modules.get(href)===modules.get(current))return true;
 if(current!==pageId(next))return false;
 if(!next.search||href===archive)return true;
 next.searchParams.sort();here.searchParams.sort();
 return next.search===here.search&&!here.hash;
}
/** @type {WeakMap<HTMLAnchorElement,{href:string,resolved:string|null}>} */
const originals=new WeakMap();
/** @param {HTMLAnchorElement} a */
function originalLink(a){
 const saved=originals.get(a);
 return saved?.resolved===a.getAttribute('href')?saved.href:/** @type {string} */(a.getAttribute('href'));
}
/** @param {MouseEvent} e */
function ignoreRepeat(e){
 if(e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.defaultPrevented)return;
 const a=/** @type {HTMLAnchorElement|null} */((/** @type {Element} */(e.target)).closest?.('#app-sidebar a[href],.local-nav a[href]'));
 if(!a||a.hasAttribute('download')||a.target&&a.target!=='_self'||!stayOnPage(a,originalLink(a)))return;
 e.preventDefault();e.stopImmediatePropagation();armed=null;
 if(a.closest('#app-sidebar.mobile-open'))document.getElementById('shell-toggle')?.click();
}
function start(){
 const ticket=readJson(ticketKey);
 sessionStorage.removeItem(ticketKey);
 const url=new URL(location.href),id=pageId(url),prior=db.pages[id];
 const type=(/** @type {PerformanceNavigationTiming|undefined} */(performance.getEntriesByType('navigation')[0]))?.type;
 if(prior&&prior.href===publicAddress(url)&&((ticket?.owner===owner&&ticket.href===url.href&&type==='navigate')||
    (type==='back_forward'&&prior.entry&&prior.entry===window.navigation?.currentEntry?.key)))returned=prior;

 // Resolve only plain main/subnavigation. Leave all dirty-form guards and the
 // native navigation untouched, including guards that replay the original link.
 window.addEventListener('click',e=>{
  const a=/** @type {HTMLAnchorElement|null} */((/** @type {Element} */(e.target)).closest?.('.area-nav a,.dock-footer a.area-button,.nav-mega a,.local-nav a'));
  if(!a){if(!(/** @type {Element} */(e.target)).closest?.('dialog[open]'))armed=null;return;}
  if(e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||a.hasAttribute('download')||a.target&&a.target!=='_self')return;
  const original=originalLink(a);
  if(!modules.has(original)||!ownerValid())return;
  let id=original;
  if(a.matches('.area-button'))id=db.areas[/** @type {string} */(modules.get(original))]??original;
  if(!modules.has(id)||modules.get(id)!==modules.get(original))id=original;
  const known=db.pages[id];
  const target=new URL(known?.href||id,location.origin);
  if(target.origin!==location.origin||pageId(target)!==id)return;
  // Same-document archive navigation is owned by the experience book.
  if(a.dataset.bookModule&&target.pathname===location.pathname)return;
  a.href=target.pathname+target.search;
  originals.set(a,{href:original,resolved:a.getAttribute('href')});
  armed=target.href;
 },true);
 // pageswap supplies the committed destination after all leave/confirm guards.
 /** @param {string|null|undefined} dest @param {string|null|undefined} type */
 const armEntry=(dest,type)=>{
  if(ownerValid()&&armed&&armed===dest&&['push','replace'].includes(/** @type {string} */(type))){
   const next=pageId(new URL(dest));
   if(modules.has(next))db.areas[/** @type {string} */(modules.get(next))]=next;
   try{sessionStorage.setItem(storageKey,JSON.stringify({owner,...db}));sessionStorage.setItem(ticketKey,JSON.stringify({owner,href:dest}));}catch{}
  }
 };
 let captured=false;
 if('onpageswap' in window)addEventListener('pageswap',e=>{persist();captured=true;armEntry(e.activation?.entry?.url,e.activation?.navigationType);});
 // lib.dom includes onpageswap unconditionally, older engines still need this branch.
 else (/** @type {Window} */(window)).navigation?.addEventListener('navigate',e=>{if(!e.destination.sameDocument)armEntry(e.destination.url,e.navigationType);});
 addEventListener('pagehide',()=>{if(!captured)persist();armed=null;});
 addEventListener('pageshow',e=>{if(e.persisted){captured=false;armed=null;const latest=readJson(storageKey);if(latest?.owner===owner)db=/** @type {Tab} */(latest);sessionStorage.removeItem(ticketKey);}});
 addEventListener('storage',e=>{if(e.key===null||e.key==='career-profile-local-key'){active=false;db={pages:{},areas:{}};returned=null;armed=null;clearPresentationState();}});
 // Only named reading panes are restored. Never replay inputs, clicks, dialogs,
 // progress or scroll after the user has started interacting with the new page.
 if(returned?.scroll&&Object.keys(returned.scroll).length){
  const signal=new AbortController();
  let frame=0;
  /** @type {MutationObserver} */
  let observer;
  /** @type {ReturnType<typeof setTimeout>} */
  let timer;
  const stop=()=>{signal.abort();observer?.disconnect();cancelAnimationFrame(frame);clearTimeout(timer);};
  const restore=()=>{
   frame=0;
   if(!ownerValid()||publicAddress(new URL(location.href))!==prior.href){stop();return;}
   if(document.querySelector('main[data-page-read="loading"]'))return;
   let complete=true;
   for(const [selector,[left,top]] of Object.entries(prior.scroll)){
    if(!scrollSelectors.includes(selector))continue;
    const n=document.querySelector(selector);
    if(!n){complete=false;continue;}
    n.scrollTo({left,top,behavior:'instant'});
    if(Math.abs(n.scrollTop-top)>1||Math.abs(n.scrollLeft-left)>1)complete=false;
   }
   if(complete)stop();
  };
  const schedule=()=>{if(!signal.signal.aborted&&!frame)frame=requestAnimationFrame(restore);};
  for(const event of ['pointerdown','wheel','touchstart','keydown','pagehide'])window.addEventListener(event,stop,{capture:true,passive:true,signal:signal.signal});
  observer=new MutationObserver(schedule);observer.observe(document.body,{childList:true,subtree:true});
  document.addEventListener('page-read-settled',schedule,{signal:signal.signal});
  addEventListener('resize',schedule,{signal:signal.signal});
  timer=setTimeout(stop,12000);schedule();
 }
}
async function initialize(){
 try{
  account=localStorage.getItem('career-profile-local-key');
  if(account){
   const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(account));
   owner=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
   const old=readJson(storageKey);
   if(old?.owner===owner&&old.pages&&old.areas)db={pages:old.pages,areas:old.areas};
   else if(old?.owner&&old.owner!==owner)clearPresentationState();
   else sessionStorage.removeItem(storageKey);
   start();
  }
 }catch{/* Page navigation remains usable if tab storage is unavailable. */}
}
if(typeof window!=='undefined'&&window.top===window){
 window.addEventListener('click',ignoreRepeat,true);
 await initialize();
 // On first launch the shell creates the profile key during its own initialization.
 if(!owner)window.addEventListener('load',initialize,{once:true});
}
