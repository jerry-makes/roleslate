// Follow intrinsic border-box changes after a content switch. Measure live nodes,
// so a reversed transition starts at the size already on screen.
import {reducedSurfaceMotion} from './surface-motion.mjs';

const watched=new WeakMap(), running=new Set();
const box=element=>({width:element.offsetWidth,height:element.offsetHeight});
const same=(a,b)=>a.width===b.width&&a.height===b.height;
const viewport=()=>innerWidth+'x'+innerHeight;
function stop(state){
 const animation=state.animation;
 state.animation=null;
 running.delete(state);
 animation?.cancel();
 for(const port of state.fits??[])delete port.dataset.surfaceFits;
 state.fits=null;
 delete state.element.dataset.surfaceResizing;
}
function move(state,from,to){
 stop(state);
 state.size=to;
 if(!from.width||!from.height||!to.width||!to.height||same(from,to)||reducedSurfaceMotion())return;
 const frames=[{},{}];
 for(const key of ['width','height'])if(from[key]!==to[key]){
  frames[0][key]=from[key]+'px';
  frames[1][key]=to[key]+'px';
 }
 // An expanding surface can clip the new panel for just a few frames.
 // Measure at natural size, before applying the old dimensions. Never mask
 // real overflow, even on a small screen. Restore the normal ports at finish or cancellation.
 if(to.height>from.height||to.width>from.width){
  const ports=[state.element,...state.element.querySelectorAll('.drawer-body,.dialog-body,.ui-dialog-body,.resume-history-list,[data-scroll-pane]')];
  state.fits=ports.filter(node=>node.clientHeight&&node.scrollHeight<=node.clientHeight&&node.scrollWidth<=node.clientWidth&&
    [getComputedStyle(node).overflowY,getComputedStyle(node).overflowX].includes('auto'));
  for(const port of state.fits)port.dataset.surfaceFits='';
 }
 state.element.dataset.surfaceResizing='';
 const animation=state.element.animate(frames,{duration:250,easing:'cubic-bezier(.32,0,.25,1)'});
 state.animation=animation;
 running.add(state);
 animation.finished.then(()=>{if(state.animation===animation)stop(state);},()=>{});
}
// A disclosure inside a live results page must not start watching unrelated
// search/filter refreshes. Resize only around this explicit layout change.
export function resizeSurfaceOnce(element,update){
 const from=box(element);
 for(const active of running)if(active.element===element)stop(active);
 update();
 const state={element};
 move(state,from,box(element));
 return ()=>{if(state.animation)stop(state);};
}

export function watchSurfaceSize(element,from){
 if(!element||watched.has(element))return;
 const state={element,size:box(element),viewport:viewport(),animation:null};
 function changed(){
  if(!element.isConnected||element.tagName==='DIALOG'&&!element.open)return;
  if(viewport()!==state.viewport){stop(state);state.viewport=viewport();state.size=box(element);return;}
  const anim=state.animation;
  if(!anim){move(state,state.size,box(element));return;}
  // Inspect the natural destination without painting it or interrupting the
  // current easing when a status label changes but its dimensions do not.
  const current=box(element),effect=anim.effect;
  anim.effect=null;
  const target=box(element);
  anim.effect=effect;
  if(!same(target,state.size))move(state,current,target);
 }
 const observer=new MutationObserver(records=>{
  if(records.some(r=>element.tagName!=='DIALOG'||r.target.parentElement?.closest('dialog')===element||r.target===element))changed();
 });
 observer.observe(element,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['hidden','data-step','data-company-picker','data-short-company-list','aria-selected']});
 // Keep the resting size accurate after a viewport change, font swap, or the
 // user's manual resize; these changes should not start a transition.
 const resting=new ResizeObserver(()=>{
  if(!element.isConnected){unwatchSurfaceSize(element);return;}
  if(!state.animation){state.size=box(element);state.viewport=viewport();}
 });
 resting.observe(element);
 element.addEventListener('load',changed,true);
 watched.set(element,()=>{observer.disconnect();resting.disconnect();element.removeEventListener('load',changed,true);stop(state);watched.delete(element);});
 if(from)move(state,from,state.size);
}
export function unwatchSurfaceSize(element){watched.get(element)?.();}
export const visibleSurfaceSize=box;
if(typeof document!=='undefined'){
 document.addEventListener('beforetoggle',event=>{
  const d=event.target;
  if(!d.matches('dialog:not(#context-rail-dialog,#job-agent)'))return;
  if(event.newState==='closed'){unwatchSurfaceSize(d);return;}
  requestAnimationFrame(()=>{if(d.open&&d.isConnected)watchSurfaceSize(d);});
 },true);
 const cancelRunning=()=>{for(const state of running){stop(state);state.viewport=viewport();state.size=box(state.element);}};
 window.addEventListener('resize',cancelRunning);
 matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',cancelRunning);
 new MutationObserver(cancelRunning).observe(document.documentElement,{attributes:true,attributeFilter:['data-reduce-motion']});
}
