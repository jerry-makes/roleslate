// @ts-check
import {returningToPage} from './session-navigation.mjs';
import {topics, topicForPath, seenSection, restoreSeenSections, moduleLanding} from './product-tour-sections.mjs';
export {topics, seenSection};

export function currentTopic() {
  if (location.pathname===topics.profile.page && (new URLSearchParams(location.search).get('view')==='archive' || document.querySelector('[data-screen="archive"]'))) return 'archive';
  return topicForPath[location.pathname] ?? null;
}


/**
 * @typedef {keyof typeof topics} Topic
 * @typedef {{tours?:{initial?:unknown,mark(topic:string):Promise<unknown>|undefined}}} Desktop
 * @typedef {{navigationType:string,entry:{url:string}}} Activation
 */
const desktop=()=>/** @type {typeof globalThis & {desktopAPI?:Desktop}} */(globalThis).desktopAPI;
const landingKey='career-tour-module-entry';
/** @param {URL|Location} url */
function landing(url) {
  return moduleLanding(url,location.origin);
}

// Arm a visit only for a trusted module navigation. A detail link, browser Back,
// an address-bar visit or a newly opened window cannot create an entry ticket.
/** @param {(id:'archive')=>void} onArchiveEntry */
export function observeModuleNavigation(onArchiveEntry) {
  /** @type {string|null} */
  let target=null;
  const reset=()=>{target=null;};
  window.addEventListener('pointerdown',reset,true);
  window.addEventListener('keydown',reset,true);
  window.addEventListener('click',event=>{
    reset();
    const link=/** @type {HTMLAnchorElement|null} */(/** @type {Element} */(event.target).closest?.('.area-nav a.area-button,.area-nav a.side-leaf,.nav-mega a.nav-item,.local-nav a.local-item'));
    if(!link||!event.isTrusted||event.button!==0||event.ctrlKey||event.shiftKey||event.altKey||event.metaKey||
       (link.target && link.target!=='_self')||link.hasAttribute('download')||window.opener||window.top!==window)return;
    const url=new URL(link.href);
    const destination=landing(url);
    if(destination&&destination!==currentTopic())target=url.href;
  },true);
  window.addEventListener('pageswap',event=>{
    const {activation}=/** @type {Event & {activation?:Activation}} */(event);
    if(target && activation?.navigationType==='push' && activation.entry.url===target) {
      try{sessionStorage.setItem(landingKey,JSON.stringify({url:target}));}catch{}
    }
    reset();
  });
  window.addEventListener('pagehide',reset);
  document.addEventListener('beforetoggle',event=>{if(/** @type {ToggleEvent} */(event).newState==='open'&&/** @type {Element} */(event.target).matches('dialog'))reset();},true);
  // The archive module changes the current document in place.
  document.addEventListener('workbench-note-context',()=>{
    if(target===location.href && landing(location)==='archive' && document.querySelector('[data-screen="archive"]')) {
      reset(); onArchiveEntry('archive');
    }
  });
}
function takeModuleEntry() {
  try{
    const raw=sessionStorage.getItem(landingKey);
    sessionStorage.removeItem(landingKey);
    const navigation=/** @type {PerformanceNavigationTiming|undefined} */(performance.getEntriesByType('navigation')[0]);
    if(returningToPage() || window.opener || window.top!==window || navigation?.type!=='navigate')return null;
    const arrival=new URL(navigation.name);
    const freshAcceptance = desktop()?.tours && document.documentElement.hasAttribute('data-acceptance-edition') &&
      landing(arrival)==='jobs' && !sessionStorage.getItem('career-acceptance-startup-tutorial');
    if(freshAcceptance){sessionStorage.setItem('career-acceptance-startup-tutorial','1');return 'jobs';}
    if(!raw){
      const initialTopic=landing(arrival);
      return desktop()?.tours&&(initialTopic==='home'||initialTopic==='jobs')?initialTopic:null;
    }
    const entry=JSON.parse(raw);
    return entry.url===arrival.href ? landing(arrival) : null;
  }catch{return null;}
}
const roadmapEnabled=globalThis.document?.documentElement.hasAttribute('data-acceptance-roadmap');
export const firstModuleEntry = !roadmapEnabled && typeof location!=='undefined' ? takeModuleEntry() : null;
// Capture interactions even while the preferences or the shell module are loading.
let interrupted=false;
const earlyInput=firstModuleEntry?new AbortController():null;
if(earlyInput){
  /** @param {Event} event */
  const interrupt=event=>{if(event.isTrusted)interrupted=true;};
  for(const type of ['pointerdown','keydown'])window.addEventListener(type,interrupt,{capture:true,signal:earlyInput.signal});
  document.addEventListener('beforetoggle',event=>{
    if(/** @type {ToggleEvent} */(event).newState==='open'&&/** @type {Element} */(event.target).matches('dialog,[role="dialog"],[role="menu"],[role="listbox"]'))interrupted=true;
  },{capture:true,signal:earlyInput.signal});
}
export function finishEntryCheck(){
  earlyInput?.abort();
  return interrupted || Boolean(firstModuleEntry && performance.getEntriesByType('first-input').length);
}

/** @param {string} topic */
export function atModuleLanding(topic) {
  // The pool writes its default sort into the URL as it loads the first page.
  if(topic==='jobs' && !location.hash && location.pathname===topics.jobs.page && location.search==='?sort=publishedDesc')return true;
  // In QA, the seeded résumé is selected as part of loading the landing page.
  if(topic==='resume' && document.documentElement.hasAttribute('data-acceptance-edition') &&
     location.pathname===topics.resume.page && !location.hash && /^\?resume=[^&]+$/.test(location.search)){
    const initial=performance.getEntriesByType('navigation')[0];
    if(initial && landing(new URL(initial.name))==='resume')return true;
  }
  return landing(location)===topic;
}

const transferKey='career-product-tour-transfer';
/** @param {Topic} topic @param {number} index */
export function goToTourStep(topic,index) {
  const {page}=topics[topic].steps[index],token=crypto.randomUUID();
  sessionStorage.setItem(transferKey,JSON.stringify({topic,index,token,expires:Date.now()+45000}));
  location.assign(page+'#tour-'+token);
}
function takeArrival() {
  try {
    const raw=sessionStorage.getItem(transferKey);
    if (!raw) return null;
    sessionStorage.removeItem(transferKey);
    /** @type {{topic:Topic,index:number,token:string,expires:number}} */
    const {topic,index,token,expires}=JSON.parse(raw);
    if (!Object.hasOwn(topics,topic)||!Number.isInteger(index)||!Number.isFinite(expires)||expires<Date.now()||
        topics[topic].steps[index]?.page!==location.pathname||location.hash!=='#tour-'+token) return null;
    history.replaceState(history.state,'',location.pathname+location.search);
    return {topic,index};
  } catch { return null; }
}

async function browserPreferenceKey() {
  if (desktop()?.tours) return 'career-section-tours:desktop';
  let id=localStorage.getItem('career-profile-local-key');
  if (!id) {
    const bytes=crypto.getRandomValues(new Uint8Array(32));
    id=btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
    localStorage.setItem('career-profile-local-key',id);
  }
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(id)));
  return 'career-section-tours:'+Array.from(digest,n=>n.toString(16).padStart(2,'0')).join('');
}

/** @type {Set<string>} */
const seen=new Set();
restoreSeenSections(desktop()?.tours?.initial,seen);
/** @type {string|undefined} */
let preferenceKey;
const activePage=!roadmapEnabled && typeof location!=='undefined' && currentTopic();
if (activePage) {
  try {
    preferenceKey=await browserPreferenceKey();
    const previous=JSON.parse(localStorage.getItem(/** @type {string} */(preferenceKey))??'[]');
    restoreSeenSections(previous,seen);
    if (localStorage.getItem('career-first-guide-hidden')==='true') markSeen('home');
  } catch {}
}
/** @param {string} topic */
export function hasSeen(topic) { return seen.has(seenSection(topic)); }
/** @param {string} topic */
export function markSeen(topic) {
  if(roadmapEnabled)return;
  const id=seenSection(topic);
  if (seen.has(id)) return;
  seen.add(id);
  try {
    const saved=JSON.parse(localStorage.getItem(/** @type {string} */(preferenceKey))??'[]');
    restoreSeenSections(saved,seen);
    if(preferenceKey)localStorage.setItem(preferenceKey,JSON.stringify([...seen]));
  } catch {}
  void desktop()?.tours?.mark(topic)?.catch(()=>{});
}
if(activePage) window.addEventListener('storage',e=>{
  if(e.key!==preferenceKey||!e.newValue)return;
  try{restoreSeenSections(JSON.parse(e.newValue),seen);}catch{}
});
export const tourArrival=activePage?takeArrival():null;
export let tutorialPreview=Boolean(roadmapEnabled && sessionStorage.getItem('acceptance-roadmap-run-v1') || tourArrival || firstModuleEntry===activePage && firstModuleEntry && !hasSeen(firstModuleEntry) && !interrupted);
export function beginTourVisit(){tutorialPreview=true;}
export function finishTourVisit(){tutorialPreview=false;}
