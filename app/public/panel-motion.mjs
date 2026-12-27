// @ts-check
import {reducedSurfaceMotion} from './surface-motion.mjs';

// A panel swap never holds up rendering or changes the scrollable area. Keep
// size tracking, tab indicators and animations owned by child controls intact.
/** @type {WeakMap<Element, Animation>} */
const reveals = new WeakMap();
/** @param {Element | null | undefined} panel */
export function revealPanelContent(panel) {
  if (!panel?.isConnected) return;
  const previous = reveals.get(panel);
  const opacity = previous ? Number(getComputedStyle(panel).opacity) : .52;
  previous?.cancel();
  if (reducedSurfaceMotion() || !panel.getClientRects().length) return;
  const motion = panel.animate([{opacity}, {opacity:1}], {duration:170,easing:'ease-out'});
  motion.id = 'panel-content-in';
  reveals.set(panel,motion);
  const done = () => { if (reveals.get(panel) === motion) reveals.delete(panel); };
  motion.finished.then(done,done);
}

// A tab owns its pending read. Keep the previous panel visible but inert
// until either the result or the slow state takes its place. Callers still
// own request identity, cancellation, focus and data.
/** @param {HTMLElement | null | undefined} previous @param {Element | null | undefined} trigger @param {() => void} showSlow */
export function holdPanel(previous,trigger,showSlow){
  let pending=true,slow=false;
  const locked=previous?.inert;
  const busy=previous?.getAttribute('aria-busy');
  if(previous){previous.inert=true;previous.setAttribute('aria-busy','true');}
  trigger?.setAttribute('data-panel-pending','');
  function release(){
    trigger?.removeAttribute('data-panel-pending');
    if(!previous)return;
    previous.inert=/** @type {boolean} */ (locked);
    if(busy==null)previous.removeAttribute('aria-busy');
    else previous.setAttribute('aria-busy',busy);
  }
  const timer=setTimeout(()=>{
    if(!pending)return;
    slow=true;
    release();
    if(!previous||previous.isConnected)showSlow();
  },400);
  return ()=>{
    if(pending&&!slow)release();
    pending=false;
    clearTimeout(timer);
    return slow;
  };
}

/** @param {Element} host @param {string} label */
export function panelPlaceholder(host,label){
  const block=document.createElement('div');
  block.className='read-indicator';
  block.setAttribute('data-panel-placeholder','');
  block.setAttribute('role','status');
  const status=document.createElement('span');
  status.className='visually-hidden';
  status.textContent=label;
  block.append(status);
  host.replaceChildren(block);
  return block;
}

/** @type {WeakMap<Element, Animation>} */
const folds = new WeakMap();
const edges = /** @type {const} */ (['marginTop','marginBottom','paddingTop','paddingBottom','borderTopWidth','borderBottomWidth']);
const closed = Object.fromEntries(['height',...edges].map(prop=>[prop,'0px']));
/** @param {Element} panel */
function frame(panel) {
  const style = getComputedStyle(panel);
  return Object.fromEntries(['height','opacity',...edges].map(prop=>[prop,style[/** @type {'height' | 'opacity' | typeof edges[number]} */ (prop)]]));
}

/** @param {HTMLElement} panel @param {HTMLElement} control */
export function togglePanel(panel, control, expanded = control.getAttribute('aria-expanded') !== 'true') {
  const collapsed = {...closed,opacity:'0'};
  const start = panel.hidden ? collapsed : frame(panel);
  folds.get(panel)?.cancel();
  folds.delete(panel);
  control.setAttribute('aria-expanded', String(expanded));
  if (!expanded && panel.contains(document.activeElement)) control.focus({preventScroll:true});
  panel.inert = !expanded;
  if (reducedSurfaceMotion()) { panel.hidden = !expanded; return; }
  panel.hidden = false;
  const end = expanded ? frame(panel) : collapsed;
  const motion = panel.animate([{...start,overflow:'clip'}, {...end,overflow:'clip'}], {duration:240,easing:'ease-out',fill:'both'});
  folds.set(panel,motion);
  const done = () => {
    if (folds.get(panel) !== motion) return;
    folds.delete(panel);
    panel.hidden = !expanded;
    motion.cancel();
  };
  motion.finished.then(done,done);
}
