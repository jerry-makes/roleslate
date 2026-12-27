// @ts-check
import {listenForUpdates} from './appearance-page.mjs';
import {showResultToast} from './ui-surfaces.mjs';

const inReader=()=>location.pathname==='/settings'&&(
  ['about','privacy','support-privacy','update','updates','software-updates','update-log'].includes(new URLSearchParams(location.search).get('section')??'')||
  ['#updates','#software-updates','#settings-updates','#update-log'].includes(location.hash)
);

// Keep the corner available to existing progress surfaces and movable notes.
// Observe only while a verified update is waiting for a decision.
/** @param {HTMLElement} card */
function dock(card){
  const neighbors='.task-progress-floating,.mail-sync-floating,.floating-note,.note-composer';
  function place(){
    if(!card.offsetWidth)return;
    const w=card.offsetWidth,h=card.offsetHeight,gap=12;
    const bounds=document.querySelector('.workspace')?.getBoundingClientRect();
    const left=Math.max(0,bounds?.left||0);
    const boxes=Array.from(document.querySelectorAll(neighbors),el=>el.getBoundingClientRect())
      .filter(r=>r.width&&r.height);
    let right=20,bottom=20;
    for(const box of boxes.sort((a,b)=>b.right-a.right)){
      const x=innerWidth-right,y=innerHeight-bottom;
      if(x<=box.left-gap||x-w>=box.right+gap||y<=box.top-gap||y-h>=box.bottom+gap)continue;
      if(box.left-w-gap>left+12&&box.height>160)right=Math.ceil(innerWidth-box.left+gap);
      else if(box.top-h-gap>74)bottom=Math.ceil(innerHeight-box.top+gap);
      else if(box.left-w-gap>left+12)right=Math.ceil(innerWidth-box.left+gap);
    }
    card.style.right=right+'px';card.style.bottom=bottom+'px';
  }
  const size=new ResizeObserver(place);
  const changes=new MutationObserver(observe);
  function observe(){
    size.disconnect();changes.disconnect();
    size.observe(card);
    changes.observe(document.body,{childList:true});
    for(const el of document.querySelectorAll('.floating-notes'))changes.observe(el,{childList:true});
    for(const el of document.querySelectorAll(neighbors)){
      size.observe(el);
      changes.observe(el,{attributes:true,attributeFilter:['style','hidden','class']});
    }
    place();
  }
  observe();
  window.addEventListener('resize',place);
  return ()=>{size.disconnect();changes.disconnect();window.removeEventListener('resize',place);};
}

/** @typedef {import('../../ui/update-contract').UpdateBridge} UpdateBridge */
/** @param {UpdateBridge} [api] */
export function installUpdateNotice(api=/** @type {Window & {desktopAPI?:{updates?:UpdateBridge}}} */(window).desktopAPI?.updates){
  if(!api?.onChange||!api.defer||!api.installReady)return;
  listenForUpdates(api,{
    inReader, dock, simulation:message=>showResultToast(message??''),
    rejected:()=>showResultToast('更新校验未通过，请重新检查更新。',{error:true,retryLabel:'前往关于',
      retry:()=>location.assign('/settings?section=about')}),
  });
}
