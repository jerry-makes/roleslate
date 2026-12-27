// @ts-check
import {showReadPlaceholder} from './read-state.mjs';
import {reducedSurfaceMotion} from './surface-motion.mjs';

// Animate the new live panel, not a snapshot of a previous job. Pending reads
// leave the tab strip and workspace available and never wait on the animation.
/** @param {HTMLElement|null|undefined} panel */
export function revealJobPanel(panel){
 if(!panel?.isConnected||panel.closest('[hidden]')||!panel.hasAttribute('data-job-tab-enter')||panel.hasAttribute('aria-busy'))return;
 panel.removeAttribute('data-job-tab-enter');
 if(reducedSurfaceMotion())return;
 panel.classList.add('mj-tab-entering');
 /** @param {AnimationEvent} e */
 const clear=e=>{if(e.target===panel&&e.animationName==='mj-tab-enter'){
  panel.classList.remove('mj-tab-entering');
  panel.removeEventListener('animationend',clear);panel.removeEventListener('animationcancel',clear);
 }};
 panel.addEventListener('animationend',clear);panel.addEventListener('animationcancel',clear);
}

/** @param {HTMLElement} host @param {string} label */
export function showJobPanelRead(host,label){
 const panel=/** @type {HTMLElement} */ (host.parentElement);
 if(!panel.matches('.mj-panel')){showReadPlaceholder(host,label);return ()=>{};}
 // Clear the previous job synchronously. A quick read has no separate
 // loading row. Busy semantics and the request itself are immediate.
 panel.setAttribute('aria-busy','true');
 let pending=true;
 const current=()=>panel.isConnected&&host.parentElement===panel;
 const timer=setTimeout(()=>{
  if(!current())return;
  host.classList.add('mj-tab-loading');host.textContent=label;
 },140);
 return ()=>{
  if(!pending)return;
  pending=false;clearTimeout(timer);
  if(!current())return;
  if(host.classList.contains('mj-tab-loading')){host.classList.remove('mj-tab-loading');host.textContent=''}
  panel.removeAttribute('aria-busy');revealJobPanel(panel);
 };
}
