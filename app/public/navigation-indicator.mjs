import {reducedSurfaceMotion} from './surface-motion.mjs';

const moving=new WeakMap();
const selected=nav=>nav?.querySelector(':scope > [aria-selected="true"], :scope > [aria-current="page"]');
function identity(item){
  if(!item?.matches('a[href]'))return item?.id;
  const url=new URL(item.href);
  return url.pathname==='/profile'&&url.searchParams.get('view')==='archive'?'/profile?view=archive':url.pathname;
}
function rectInNav(element,nav){
  const box=element.getBoundingClientRect(),base=nav.getBoundingClientRect();
  return {left:box.left-base.left+nav.scrollLeft-nav.clientLeft,top:box.top-base.top+nav.scrollTop-nav.clientTop,width:box.width,height:box.height};
}
function painted(nav,item){
  const live=moving.get(nav);
  return rectInNav(live?.marker??item,nav);
}
export function captureTab(nav){
  const item=selected(nav);
  if(!item||!item.getClientRects().length)return;
  const live=moving.get(nav);
  const snapshot={id:identity(item),inFlight:!!live,...painted(nav,item)};
  live?.stop();
  return snapshot;
}
export function animateTab(nav,from,kind='underline'){
  const item=selected(nav);
  moving.get(nav)?.stop();
  if(!from||!item||(identity(item)===from.id&&!from.inFlight)||reducedSurfaceMotion()||!item.getClientRects().length)return;
  const goal=rectInNav(item,nav),dx=goal.left-from.left;
  if(!from.width||Math.abs(dx)+Math.abs(goal.width-from.width)<1)return;
  const marker=document.createElement('span'),pill=kind==='pill';
  marker.className='nav-indicator '+kind;marker.setAttribute('aria-hidden','true');
  const style=getComputedStyle(item),h=pill?goal.height:parseFloat(style.borderBottomWidth)||2;
  Object.assign(marker.style,{left:goal.left+'px',top:(goal.top+goal.height-h)+'px',width:goal.width+'px',height:h+'px',borderRadius:pill?style.borderRadius:'1px'});
  if(!pill)marker.style.backgroundColor='var(--accent)';
  else if(!item.getAnimations().some(a=>a.transitionProperty==='background-color')&&!['transparent','rgba(0, 0, 0, 0)'].includes(style.backgroundColor)){
    marker.style.backgroundColor=style.backgroundColor;marker.style.borderColor=style.borderColor;
  }
  nav.dataset.movingIndicator=kind;nav.append(marker);
  const frame=(x,w)=>({left:x+'px',width:w+'px'});
  const frames=[frame(from.left,from.width)];
  if(!pill){
    const reach=Math.min(10,Math.abs(dx)*.16);
    const l=dx>0?from.left+dx*.54:goal.left-reach;
    const r=dx>0?goal.left+goal.width+reach:from.left+from.width+(dx+goal.width-from.width)*.54;
    frames.push({...frame(l,r-l),offset:.54},{...frame(goal.left+Math.sign(dx),goal.width),offset:.85});
  }
  frames.push(frame(goal.left,goal.width));
  const animation=marker.animate(frames,{duration:pill?200:295,easing:pill?'cubic-bezier(.2,.72,.24,1)':'cubic-bezier(.23,.62,.35,1)'});
  function stop(){
    if(moving.get(nav)?.marker!==marker)return;
    moving.delete(nav);delete nav.dataset.movingIndicator;marker.remove();animation.cancel();
    window.removeEventListener('resize',stop);
  }
  moving.set(nav,{marker,stop});animation.onfinish=stop;animation.oncancel=stop;window.addEventListener('resize',stop,{once:true});
}

// The shell makes full document navigations. Carry only module identities and
// the visual offset of an interrupted transition in this browser tab.
const nav=typeof document==='undefined'?null:document.querySelector('#workspace-topbar .local-nav');
if(nav&&nav.querySelectorAll(':scope > a').length>1){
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
    try{prior=JSON.parse(sessionStorage.getItem(key));sessionStorage.removeItem(key);}catch{}
    current=selected(nav);
    // Hierarchical navigation hides this copy of the tabs. Measuring the
    // previous pill would still flush the new document's entire layout.
    if(!prior||!current||document.documentElement.hasAttribute('data-side-tree')||reducedSurfaceMotion())return;
    const type=performance.getEntriesByType('navigation')[0]?.type;
    if(!restored&&type!=='back_forward'&&(type!=='navigate'||!document.referrer||new URL(document.referrer).pathname!==prior.path))return;
    const old=Array.from(nav.querySelectorAll(':scope > a')).find(el=>identity(el)===prior.id);
    if(!old||old===current)return;
    const box=rectInNav(old,nav);
    animateTab(nav,{id:prior.id,left:box.left+prior.dx,width:box.width+prior.dw},'pill');
  }
  arrive();
  new MutationObserver(()=>{
    const next=selected(nav);
    if(!next||next===current)return;
    if(current?.isConnected&&!document.documentElement.hasAttribute('data-side-tree'))animateTab(nav,{id:identity(current),...painted(nav,current)},'pill');
    current=next;
  }).observe(nav,{subtree:true,attributes:true,attributeFilter:['aria-current']});
  addEventListener('onpageswap' in window?'pageswap':'pagehide',depart);
  addEventListener('pageshow',e=>{if(e.persisted)arrive(true)});
}
