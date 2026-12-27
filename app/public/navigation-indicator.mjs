// @ts-check
/** @typedef {{id?: string, left: number, width: number}} IndicatorPosition */
import {reducedSurfaceMotion} from './surface-motion.mjs';

/** @type {WeakMap<Element, {marker: HTMLSpanElement, stop: () => void}>} */
const moving=new WeakMap();
/** @param {Element | null} nav */
const selected=nav=>nav?.querySelector(':scope > [aria-selected="true"], :scope > [aria-current="page"]');
/** @param {Element | null | undefined} item */
function identity(item){
  if(!item?.matches('a[href]'))return item?.id;
  const url=new URL(/** @type {HTMLAnchorElement} */ (item).href);
  return url.pathname==='/profile'&&url.searchParams.get('view')==='archive'?'/profile?view=archive':url.pathname;
}
/** @param {Element} element @param {Element} nav */
function rectInNav(element,nav){
  const box=element.getBoundingClientRect(),base=nav.getBoundingClientRect();
  return {left:box.left-base.left+nav.scrollLeft-nav.clientLeft,top:box.top-base.top+nav.scrollTop-nav.clientTop,width:box.width,height:box.height};
}
/** @param {Element} nav @param {Element} item */
function painted(nav,item){
  const live=moving.get(nav);
  return rectInNav(live?.marker??item,nav);
}
// Most controls stay mounted and use the CSS transition. A few lists rebuild
// their toolbar. Carry each button's own width across that render only.
const rebuiltGroups=[
  '.book-choices','.book-tabs','.mail-filter-tabs','.round2-job-stages','.calendar-a-types',
  '.calendar-a-view-tools','.automation-filters','.mj-tabs','.document-tabs',
  '.resume-binding-filters','.rm-detail-tabs','.resume-tuning-options'
];
/** @param {Element} group */
function choices(group){
  return Array.from(group.querySelectorAll(':scope > button:is([aria-pressed],[aria-selected])'));
}
/** @param {Element} button */
function lineWidth(button){
  const line=getComputedStyle(button,'::after');
  return line.content==='none'?0:parseFloat(line.width)||0;
}
/** @type {WeakMap<Element,()=>void>} */
const pendingChoices=new WeakMap();
if(typeof document!=='undefined')document.addEventListener('click',event=>{
  const button=event.target instanceof Element?event.target.closest('button'):null;
  if(!button)return;
  const home=button.closest('.home-overview');
  const group=home&&button.matches('[data-home-filter],.overview-jobs .compact-empty button')?'.stage-panel .row':
    rebuiltGroups.find(selector=>button.parentElement?.matches(selector));
  if(!group||reducedSurfaceMotion()||matchMedia('(forced-colors: active)').matches)return;
  const root=home?.parentElement??button.closest('dialog,.main-scroll')??document.body;
  const before=home?root.querySelector(group):button.parentElement;
  if(!before)return;
  const index=Array.from(root.querySelectorAll(group)).indexOf(before);
  const buttons=choices(before);
  if(index<0||!buttons.length)return;
  pendingChoices.get(before)?.();
  const widths=buttons.map(lineWidth);
  const observer=new MutationObserver(()=>{
    if(buttons[0].isConnected)return;
    const after=root.querySelectorAll(group)[index];
    if(!after)return;
    const next=choices(after);
    if(next.length!==buttons.length)return;
    stop();
    if(reducedSurfaceMotion())return;
    next.forEach((item,i)=>{
      const end=lineWidth(item);
      if(end!==widths[i])item.animate([{width:widths[i]+'px'},{width:end+'px'}],
        {id:'choice-local',pseudoElement:'::after',duration:160,easing:'ease-out'});
    });
  });
  const stop=()=>{observer.disconnect();clearTimeout(timer);pendingChoices.delete(before)};
  pendingChoices.set(before,stop);
  const timer=window.setTimeout(stop,450);
  observer.observe(root,{childList:true,subtree:true});
},true);

/** @param {HTMLElement} nav @param {IndicatorPosition} from */
function animatePill(nav,from){
  const item=selected(nav);
  moving.get(nav)?.stop();
  if(!item||identity(item)===from.id||reducedSurfaceMotion()||!item.getClientRects().length)return;
  const goal=rectInNav(item,nav),dx=goal.left-from.left;
  if(!from.width||Math.abs(dx)+Math.abs(goal.width-from.width)<1)return;
  const marker=document.createElement('span');
  marker.className='nav-indicator pill';marker.setAttribute('aria-hidden','true');
  const style=getComputedStyle(item),h=goal.height;
  Object.assign(marker.style,{left:goal.left+'px',top:(goal.top+goal.height-h)+'px',width:goal.width+'px',height:h+'px',borderRadius:style.borderRadius});
  if(!item.getAnimations().some(a=>/** @type {CSSTransition} */ (a).transitionProperty==='background-color')&&!['transparent','rgba(0, 0, 0, 0)'].includes(style.backgroundColor)){
    marker.style.backgroundColor=style.backgroundColor;marker.style.borderColor=style.borderColor;
  }
  nav.dataset.movingIndicator='pill';nav.append(marker);
  /** @param {number} x @param {number} w */
  const frame=(x,w)=>({left:x+'px',width:w+'px'});
  const frames=[frame(from.left,from.width),frame(goal.left,goal.width)];
  const animation=marker.animate(frames,{duration:200,easing:'cubic-bezier(.2,.72,.24,1)'});
  function stop(){
    if(moving.get(nav)?.marker!==marker)return;
    moving.delete(nav);delete nav.dataset.movingIndicator;marker.remove();animation.cancel();
    window.removeEventListener('resize',stop);
  }
  moving.set(nav,{marker,stop});animation.onfinish=stop;animation.oncancel=stop;window.addEventListener('resize',stop,{once:true});
}

// The shell makes full document navigations. Carry only module identities and
// the visual offset of an interrupted transition in this browser tab.
const localNav=typeof document==='undefined'?null:/** @type {HTMLElement | null} */ (document.querySelector('#workspace-topbar .local-nav'));
if(localNav&&localNav.querySelectorAll(':scope > a').length>1){
  const nav=localNav;
  const key='career-local-nav-indicator-v1';
  let current=selected(nav);
  function depart(){
    if(!current)return;
    // A settled pill has no offset. Reading its geometry after the page
    // becomes hidden can force layout of the entire outgoing document.
    const state={path:location.pathname,id:identity(current),dx:0,dw:0};
    if(moving.has(nav)){
      const base=rectInNav(current,nav),at=painted(nav,current);
      state.dx=at.left-base.left;state.dw=at.width-base.width;
    }
    try{sessionStorage.setItem(key,JSON.stringify(state));}catch{}
  }
  function arrive(restored=false){
    let prior;
    try{prior=JSON.parse(/** @type {string} */ (sessionStorage.getItem(key)));sessionStorage.removeItem(key);}catch{}
    current=selected(nav);
    // Hierarchical navigation hides this copy of the tabs. Measuring the
    // previous pill would still flush the new document's entire layout.
    if(!prior||!current||document.documentElement.hasAttribute('data-side-tree')||reducedSurfaceMotion())return;
    const type=/** @type {PerformanceNavigationTiming | undefined} */ (performance.getEntriesByType('navigation')[0])?.type;
    if(!restored&&type!=='back_forward'&&(type!=='navigate'||!document.referrer||new URL(document.referrer).pathname!==prior.path))return;
    const old=Array.from(nav.querySelectorAll(':scope > a')).find(el=>identity(el)===prior.id);
    if(!old||old===current)return;
    const box=rectInNav(old,nav);
    animatePill(nav,{id:prior.id,left:box.left+prior.dx,width:box.width+prior.dw});
  }
  arrive();
  new MutationObserver(()=>{
    const next=selected(nav);
    if(!next||next===current)return;
    if(current?.isConnected&&!document.documentElement.hasAttribute('data-side-tree'))animatePill(nav,{id:identity(current),...painted(nav,current)});
    current=next;
  }).observe(nav,{subtree:true,attributes:true,attributeFilter:['aria-current']});
  addEventListener('onpageswap' in window?'pageswap':'pagehide',depart);
  addEventListener('pageshow',e=>{if(e.persisted)arrive(true)});
}
