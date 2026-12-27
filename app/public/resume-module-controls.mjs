// @ts-check
import {reducedSurfaceMotion} from './surface-motion.mjs';

/** @param {HTMLDetailsElement} box @param {HTMLElement} summary @param {(open:boolean)=>void} onState */
export function moduleCollapse(box,summary,onState){
 const toggle=()=>{box.open=!box.open;box.dataset.expanded=String(box.open);onState(box.open);};
 summary.addEventListener('click',event=>{
  if(/** @type {Element} */(event.target).closest('button,input,a,select,label,textarea,[contenteditable],[draggable=true]'))return;
  event.preventDefault();toggle();
 });
 return toggle;
}

/** @type {WeakMap<HTMLElement,()=>void>} */
const activeReveals=new WeakMap();

// Only an explicit disclosure or edit intent may move the editor. Keep the
// preview, page, and any ancestor scrollers out of the browser's focus scroll.
/**
 * @param {HTMLElement} content
 * @param {{heading?:HTMLElement,focus?:HTMLElement|null,duration?:number}} [options]
 */
export function revealResumeArea(content, {heading, focus, duration=240}={}){
  const pane=/** @type {HTMLElement} */(content?.closest('#resume-controls'));
  if(!pane||!pane.clientHeight||!pane.isConnected)return;
  activeReveals.get(pane)?.();
  focus?.focus({preventScroll:true});
  const scope=new AbortController(),start=pane.scrollTop,started=performance.now();
  /** @type {number} */
  let frame;
  const stop=()=>{
    cancelAnimationFrame(frame);
    scope.abort();
    activeReveals.delete(pane);
    delete pane.dataset.revealing;
  };
  activeReveals.set(pane,stop);
  pane.dataset.revealing='true';
  for(const type of ['wheel','pointerdown','touchstart','keydown','input','click','focusin'])
    pane.addEventListener(type,stop,{capture:true,passive:true,signal:scope.signal});

  // The content has its natural height even while the disclosure clips it.
  // The scroll range grows with that disclosure. Never pad the last section.
  /** @param {number} now */
  function place(now){
    if(!pane.contains(content)||!pane.clientHeight||pane.querySelector('.resume-module-sorting'))return stop();
    const bounds=pane.getBoundingClientRect(),rect=content.getBoundingClientRect();
    const targetTop=heading?.getBoundingClientRect().top??rect.top;
    const view=pane.clientHeight,margin=12;
    const fits=rect.bottom-targetTop<=view-margin*2;
    const offset=fits?Math.max(margin,(view-rect.height)/2-(rect.top-targetTop)):margin;
    const distance=targetTop-bounds.top-pane.clientTop+pane.scrollTop-start-offset;
    const progress=duration?Math.min(1,Math.max(0,(now-started)/duration)):1;
    pane.scrollTop=start+distance*(1-(1-progress)**3);
    if(progress<1)frame=requestAnimationFrame(place);else stop();
  }
  if(reducedSurfaceMotion()){duration=0;place(started);}
  else frame=requestAnimationFrame(place);
}
