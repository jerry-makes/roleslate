// @ts-check
// Presentation lifecycle only. Domain controllers own requests, errors and data.
import {prefersReducedMotion as reduced} from './presentation-values.mjs';
/** @typedef {HTMLElement|null|undefined} Region */
/** @typedef {{label?:string,retain?:boolean,deferIndicator?:boolean}} ReadOptions */
/** @type {WeakMap<HTMLElement,()=>void>} */
const regions=new WeakMap();
/** @param {string} label */
function indicator(label){const n=document.createElement('span');n.className='read-indicator';n.role='status';const glyph=document.createElement('span');glyph.className='read-spinner';glyph.setAttribute('aria-hidden','true');const text=document.createElement('span');text.className='visually-hidden';text.textContent=label;n.append(glyph,text);return n;}
// Inline reads share the regional spinner. Updating textContent removes the entire indicator.
/** @param {Element} host @param {string} label */
export function showReadPlaceholder(host, label) {
  const notice = indicator(label);
  notice.className = 'inline-read-indicator';
  if (host.getAttribute('role') === 'status') notice.removeAttribute('role');
  // A short read should not flash a spinner between two usable states.
  notice.hidden=true;
  host.replaceChildren(notice);
  setTimeout(()=>{if(notice.parentNode===host)notice.hidden=false},140);
}
// Register ownership immediately, even if a fast read won't need a visible
// indicator. Reduced motion suppresses the CSS delay, so defer just the glyph.
/** @param {Region} root @param {ReadOptions} [options] */
export function beginPanelRead(root,options){
 return beginRegionRead(root,{...options,deferIndicator:reduced()});
}

/** @param {Region} root @param {ReadOptions} [options] */
export function beginRegionRead(root,{label='正在读取内容',retain=false,deferIndicator=false}={}){
 if(!root)return()=>{};regions.get(root)?.();
 const priorBusy=root.getAttribute('aria-busy'),hadClass=root.classList.contains('read-region'),n=indicator(label);
 root.classList.add('read-region');root.dataset.regionRead=retain?'refresh':'initial';root.setAttribute('aria-busy','true');root.append(n);
 /** @type {ReturnType<typeof setTimeout>|undefined} */ let timer;
 if(deferIndicator){
  n.style.visibility='hidden';
  timer=setTimeout(()=>{n.style.visibility='';},140);
 }
 let finished=false;const done=()=>{if(finished)return;finished=true;clearTimeout(timer);n.remove();if(regions.get(root)!==done)return;regions.delete(root);delete root.dataset.regionRead;if(!hadClass)root.classList.remove('read-region');if(priorBusy===null)root.removeAttribute('aria-busy');else root.setAttribute('aria-busy',priorBusy);};
 regions.set(root,done);return done;
}
let pageFinished=false;
/** @type {ReturnType<typeof setTimeout>|undefined} */ let timer;
/** @type {Element|null|undefined} */ let pendingMainFocus;
/** @type {import('./ui-surfaces.mjs').ResultToast|null|undefined} */ let timeoutToast;
let timeoutPending=false;
function focusMain(){const main=document.querySelector('main');if(!main||main.inert)return;main.tabIndex=-1;main.dataset.skipFocus='true';main.focus({preventScroll:true});main.scrollIntoView({block:'start',behavior:'instant'});main.addEventListener('blur',()=>delete main.dataset.skipFocus,{once:true});}
// Give the route's read the first connection and store slots. Secondary
// controls remain live while it loads, and a slow route cannot hold them up.
/** @param {()=>unknown} start */
export function afterPrimaryRead(start){
 if(!document.querySelector('main[data-page-read=loading]')){start();return;}
 const controller=new AbortController(),options={once:true,signal:controller.signal};
 const release=()=>{
  if(controller.signal.aborted)return;
  clearTimeout(deadline);controller.abort();start();
 };
 const deadline=setTimeout(release,220);
 document.addEventListener('page-read-settled',()=>requestAnimationFrame(release),options);
 addEventListener('pagehide',()=>{clearTimeout(deadline);controller.abort();},options);
}
// The placeholder itself owns the slow path. Fade the live layer from its
// current strength, including a read that finished halfway through its entry.
// No copied content, extra interaction delay or second animation on the page.
/** @param {Region} layer */
export function releaseReadLayer(layer){
 if(!layer)return;
 if(reduced()||!layer.isConnected){layer.remove();return;}
 layer.inert=true;
 layer.setAttribute('aria-hidden','true');
 const opacity=Number(getComputedStyle(layer).opacity);
 if(!opacity){layer.remove();return;}
 const exit=layer.animate([{opacity},{opacity:0}],{duration:150,easing:'ease-out',fill:'forwards'});
 const remove=()=>layer.remove();
 exit.finished.then(remove,remove);
}
/** @param {readonly (string|undefined)[]} [paths] */
export function settlePageRead(paths){
 if(paths&&!paths.includes(document.body.dataset.route))return;
 timeoutPending=false;timeoutToast?.dismiss?.();timeoutToast=null;
 const main=/** @type {HTMLElement|null} */ (document.querySelector('main[data-page-read]'));if(!main||pageFinished)return;
 const placeholder=document.getElementById('page-read-indicator'),wasVisible=placeholder&&!placeholder.hidden;
 pageFinished=true;clearTimeout(timer);main.dataset.pageRead='ready';main.inert=false;main.removeAttribute('aria-hidden');main.removeAttribute('aria-busy');
 const root=document.documentElement,workspace=root.hasAttribute('data-rail-workspace');
 const blending=workspace&&root.matches(':active-view-transition-type(workbench-route)');
 if(wasVisible&&workspace){
   placeholder.removeAttribute('id');
   releaseReadLayer(placeholder);
 }else{
   // Unpause the old snapshot only after the new layout has had a paint.
   // Layout work must not consume the first frames of the crossfade.
   if(blending&&!reduced()){
     root.setAttribute('data-route-paint','');
     requestAnimationFrame(()=>requestAnimationFrame(()=>root.removeAttribute('data-route-paint')));
   }
   placeholder?.remove();
   if(!blending&&(wasVisible||workspace)&&!reduced()){main.classList.add('page-read-enter');main.addEventListener('animationend',()=>main.classList.remove('page-read-enter'),{once:true});}
 }
 document.dispatchEvent(new Event('page-read-settled'));
 if(pendingMainFocus&&document.activeElement===pendingMainFocus)focusMain();pendingMainFocus=null;
}
if(typeof document!=='undefined'){
 const skip=document.querySelector('[data-skip-main]');skip?.addEventListener('click',event=>{event.preventDefault();if(document.querySelector('main')?.inert){pendingMainFocus=skip;return;}focusMain();});
 const main=document.querySelector('main[data-page-read=loading]');
 if(main){
  // Never leave a page inaccessible after a broken module or indefinitely slow read.
  timer=setTimeout(()=>{if(pageFinished)return;settlePageRead();timeoutPending=true;void import('./ui-surfaces.mjs').then(({showResultToast})=>{if(!timeoutPending)return;timeoutToast=showResultToast('页面读取时间较长，可重新读取或切换板块。',{error:true,retry:()=>location.reload(),retryLabel:'重新读取'});if(timeoutToast)timeoutToast.dataset.pageReadTimeout='true';});},15000);
  addEventListener('pagehide',()=>{clearTimeout(timer);document.documentElement.removeAttribute('data-route-paint')},{once:true});
  addEventListener('pageshow',event=>{if(event.persisted)settlePageRead();});
 }
}
