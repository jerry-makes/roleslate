// @ts-check
import {reducedSurfaceMotion} from './surface-motion.mjs';
const paths = {
  mode:'M3 4h18v13H3z M8 21h8 M12 17v4',
  accent:'M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1-3.7 1.8 1.8 0 0 1 1-3.3h2a4 4 0 0 0 4-4c0-4-4-7-9-7z M7 10h.01 M10 7h.01 M15 7h.01',
  motion:'M3 7h9 M2 12h6 M4 17h6 M11 12l5-7 5 7-5 7z',
  folder:'M3 6h6l2 2h10v12H3z',
  backup:'M4 8h16v12H4z M8 8V4h8v4 M9 13h6',
  support:'M5 5h14v12h-8l-4 4v-4H5z M9 9h6 M9 13h3',
  status:'M3 4h18v14H3z M6 12h3l2-4 2 6 2-3h3 M9 21h6',
  help:'M12 2a10 10 0 1 0 .01 0 M12 11v6 M12 7h.01',
  power:'M12 2v10 M7 5a8 8 0 1 0 10 0',
  window:'M3 4h18v16H3z M3 9h18',
  next:'m9 5 7 7-7 7'
};
/** @param {keyof typeof paths} name */
export function settingsIconPath(name) {return paths[name];}
/** @param {HTMLElement} parent @param {string} label @param {HTMLButtonElement["onclick"]} run */
export function settingsButton(parent,label,run,primary=false){const button=document.createElement('button');button.type='button';button.textContent=label;button.className=primary?'primary':'secondary';button.onclick=run;parent.append(button);return button;}
/** @param {HTMLElement} root */
export function settingsPressFeedback(root){
  root.addEventListener('pointerdown',event=>{
    if(root.classList.contains('settings-detail') && !root.classList.contains('settings-appearance-screen'))return;
    const control=/** @type {(HTMLElement & {disabled?:boolean}) | null} */ (
      /** @type {Element} */ (event.target).closest('button,.settings-switch-row')
    );
    if(!control||!root.contains(control)||event.button!==0||control.disabled||control.matches('.switch,.appearance-swatch,.appearance-custom,[aria-haspopup="dialog"]')||reducedSurfaceMotion())return;
    const box=control.getBoundingClientRect(),x=event.clientX-box.left,y=event.clientY-box.top;
    const diameter=2*Math.hypot(Math.max(x,box.width-x),Math.max(y,box.height-y));
    const ink=document.createElement('i');ink.className='settings-press-ink';ink.setAttribute('aria-hidden','true');
    Object.assign(ink.style,{left:x+'px',top:y+'px',width:diameter+'px',height:diameter+'px'});
    control.insertBefore(ink,control.lastElementChild);
    ink.animate([{transform:'translate(-50%,-50%) scale(.03)'},{transform:'translate(-50%,-50%) scale(1)'}],{duration:225,easing:'cubic-bezier(.2,0,.2,1)',fill:'both'});
    const listeners=new AbortController();
    /** @param {Event & {pointerId?:number}} e */
    const release=e=>{
      if(e.pointerId!=null&&e.pointerId!==event.pointerId)return;
      listeners.abort();ink.animate([{opacity:.075},{opacity:0}],{duration:125,fill:'both'}).finished.finally(()=>ink.remove());
    };
    for(const name of ['pointerup','pointercancel','blur'])window.addEventListener(name,release,{capture:true,signal:listeners.signal});
    control.addEventListener('pointerleave',release,{signal:listeners.signal});
  });
}

/** @param {HTMLButtonElement} toggle */
export function settingsSwitchRow(toggle){
  const row=/** @type {HTMLElement} */ (toggle.closest('.settings-row'));
  row.classList.add('settings-switch-row');
  row.addEventListener('click',e=>{
    if(!toggle.disabled&&!/** @type {Element} */ (e.target).closest('button')){toggle.click();toggle.focus({preventScroll:true});}
  });
}

/** @type {WeakMap<HTMLElement, Animation>} */
const folding=new WeakMap();
/** @param {HTMLElement} trigger @param {HTMLElement} region @param {boolean} open */
export function revealSetting(trigger,region,open,position=false){
  const previous=folding.get(region),height=region.hidden?0:region.offsetHeight;
  const opacity=region.hidden?0:Number(getComputedStyle(region).opacity);
  previous?.cancel();folding.delete(region);
  trigger.setAttribute('aria-expanded',String(open));
  region.hidden=false;region.inert=!open;
  if(reducedSurfaceMotion()){region.hidden=!open;region.style.overflow='';return;}
  const duration=position?280:260;
  region.style.overflow='clip';
  const animation=region.animate([
    {height:height+'px',opacity},
    {height:(open?region.offsetHeight:0)+'px',opacity:open?1:0}
  ],{duration,easing:'cubic-bezier(.32,0,.25,1)',fill:'both'});
  folding.set(region,animation);
  animation.finished.then(()=>{
    if(folding.get(region)!==animation)return;
    region.hidden=!open;region.style.overflow='';folding.delete(region);animation.cancel();
    if(position&&open&&trigger.closest('[data-section="appearance"]')){
      const host=region.closest('.settings-appearance-screen');if(!host)return;
      const extra=region.getBoundingClientRect().bottom+12-host.getBoundingClientRect().bottom;
      const space=trigger.getBoundingClientRect().top-host.getBoundingClientRect().top-70;
      if(extra>0&&space>0)host.scrollBy({top:Math.min(space,extra),behavior:'smooth'});
    }
  },()=>{});
}

/** @param {HTMLElement} element @param {boolean} enter */
export function appearanceTransition(element,enter,progress=enter?0:1){
  if(reducedSurfaceMotion())return null;
  /** @param {number} p */
  const frame=p=>({opacity:p,transform:'scale('+(0.96+p*.04)+')'});
  return element.animate([frame(progress),frame(enter?1:0)],{duration:enter?220:160,easing:'cubic-bezier(.4,0,.2,1)',fill:'both'});
}
