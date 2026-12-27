// @ts-check
import './session-navigation.mjs';
import {installSidebarModes} from './sidebar-modes.mjs';
import {openAISettings} from './ai-settings-surface.mjs';
// Canonical V3 layout. Existing domain controllers retain ownership of state and requests.
/** @param {string} id @returns {HTMLElement} */
const $=id=>/** @type {HTMLElement} */ (document.getElementById(id)),route=document.body.dataset.route;
const sidebar=$('app-sidebar'),menu=$('shell-menu-open'),backdrop=$('shell-backdrop'),compactNav=matchMedia('(max-width:760px)');
/** @param {boolean} open */
const navigation=(open,{focus=true}={})=>{
 open=open&&compactNav.matches;
 sidebar.classList.toggle('mobile-open',open);
 menu.setAttribute('aria-expanded',String(open));menu.setAttribute('aria-label',open?'收起任务导航':'打开任务导航');
 document.dispatchEvent(new CustomEvent('workbench-navigation-toggle',{detail:{open}}));
 if(focus&&!open&&compactNav.matches)menu.focus({preventScroll:true});
};
function placeNavigation(){
 if(compactNav.matches){$('workspace-topbar').after(sidebar);sidebar.classList.add('narrow-navigation-panel');}
 else{if(sidebar.classList.contains('mobile-open'))navigation(false,{focus:false});if(backdrop.previousElementSibling!==sidebar)backdrop.before(sidebar);sidebar.classList.remove('narrow-navigation-panel');}
}
placeNavigation();installSidebarModes(sidebar,compactNav);compactNav.addEventListener('change',placeNavigation);
menu.onclick=()=>navigation(!sidebar.classList.contains('mobile-open'));
$('shell-toggle').onclick=()=>navigation(false);
sidebar.addEventListener('click',event=>{if(sidebar.classList.contains('mobile-open')&&/** @type {Element} */ (event.target).closest('a[href]')&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey&&!event.button)navigation(false,{focus:false});});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!event.defaultPrevented&&!document.querySelector('dialog[open],:popover-open')&&sidebar.classList.contains('mobile-open'))navigation(false);});
// A page may veto a navigation before Electron's native leave dialog.
// A successor navigation owns the highlight if it supersedes that request.
/** @type {number} */
let restoreFrame;
/** @type {Window & {navigation?:EventTarget}} */ (window).navigation?.addEventListener('navigate',()=>cancelAnimationFrame(restoreFrame));
/** @type {Window & {navigation?:EventTarget}} */ (window).navigation?.addEventListener('navigateerror',()=>{
  cancelAnimationFrame(restoreFrame);
  restoreFrame=requestAnimationFrame(()=>window.dispatchEvent(new Event('rail-navigation-cancelled')));
});
/** @param {Event & {viewTransition?:ViewTransition|null}} event */
const respectMotionPreference=event=>{
  if(document.documentElement.dataset.reduceMotion==='true'||matchMedia('(prefers-reduced-motion: reduce)').matches)event.viewTransition?.skipTransition();
 };
 addEventListener('pageswap',respectMotionPreference);
 addEventListener('pagereveal',respectMotionPreference);
const main=document.querySelector('.content.page');
function topTools(){
 const ai=/** @type {HTMLElement|null} */ (document.querySelector('[data-ai-status],[data-ai-home]'));if(ai){ai.hidden=route==='/api-config';ai.onclick=()=>void openAISettings(ai);}
 const note=document.querySelector('.note-quick-entry:not(.dialog-note-entry)');if(note&&!note.closest('dialog')&&note.parentElement!==$('v3-note-entry'))$('v3-note-entry').append(note);
 main?.querySelectorAll(':scope>header').forEach(head=>{head.classList.add('page-head');});
 for(const button of document.querySelectorAll('.suite-primary,.resume-primary,.managed-primary'))button.classList.add('primary');
 for(const header of document.querySelectorAll('.drawer-heading,.ui-dialog-heading'))header.classList.add('modal-head');
}
let queued=false;const update=()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;topTools();});};
new MutationObserver(update).observe(document.body,{childList:true,subtree:true});topTools();
