// @ts-check
import {prefersReducedMotion as reduceMotion} from './presentation-values.mjs';
export {reduceMotion};

/** @param {HTMLElement|null} row @param {DOMRectReadOnly|null} origin @param {HTMLElement} feed */
export function sendFlight(row,origin,feed){
 if(!row?.isConnected||!origin||reduceMotion()||!row.animate||!row.showPopover)return;
 const end=row.getBoundingClientRect(),frame=feed.getBoundingClientRect();
 if(!end.width||end.bottom<=frame.top||end.top>=frame.bottom)return;
 // Keep the message in flow. A temporary inert copy can cross the feed's clipping edge.
 const style=getComputedStyle(row),scroll=feed.scrollTop;
 const clippedTop=Math.max(0,Math.max(0,frame.top)-end.top),clippedBottom=Math.max(0,end.bottom-Math.min(innerHeight,frame.bottom));
 const ghost=/** @type {HTMLElement} */ (row.cloneNode(true));ghost.removeAttribute('data-message');ghost.dataset.sendFlight='';
 ghost.inert=true;ghost.setAttribute('aria-hidden','true');ghost.popover='manual';
 Object.assign(ghost.style,{position:'fixed',inset:'auto',left:end.left+'px',top:end.top+'px',
  margin:'0',width:end.width+'px',height:end.height+'px',boxSizing:'border-box',
  maxWidth:'none',maxHeight:'none',overflow:'hidden',pointerEvents:'none',transformOrigin:'top left',
  transition:'none',animation:'none',translate:'none',scale:'none',opacity:'1',color:style.color,
  background:style.background,border:style.border,borderRadius:style.borderRadius,padding:style.padding,boxShadow:style.boxShadow});
 /** @type {ParentNode} */(row.parentNode).append(ghost);ghost.showPopover();
 row.style.opacity='0';
 const animation=ghost.animate([
  {transform:'translate('+ (origin.left-end.left)+'px,'+(origin.top-end.top)+'px)',width:origin.width+'px',height:origin.height+'px',opacity:.85,clipPath:'inset(0px 0px 0px 0px)'},
  {transform:'translate(0,0)',width:end.width+'px',height:end.height+'px',opacity:1,clipPath:'inset('+clippedTop+'px 0px '+clippedBottom+'px 0px)'}
 ],{duration:230,easing:'cubic-bezier(.2,.75,.25,1)'});
 const onScroll=()=>{if(Math.abs(feed.scrollTop-scroll)>1)cancel()};
 const cleanup=()=>{ghost.remove();row.style.removeProperty('opacity');feed.removeEventListener('wheel',cancel);feed.removeEventListener('touchmove',cancel);feed.removeEventListener('scroll',onScroll)};
 const cancel=()=>{animation.cancel();cleanup()};
 feed.addEventListener('scroll',onScroll,{passive:true});feed.addEventListener('wheel',cancel,{once:true,passive:true});feed.addEventListener('touchmove',cancel,{once:true,passive:true});
 animation.finished.then(cleanup,cleanup);
 return cancel;
}
/** Animate actual content on arrival, without delaying response rendering or fabricating text.
 * @param {Iterable<Element>|ArrayLike<Element>} nodes
 * @param {{stagger?:number,duration?:number}} [options]
 */
export function revealAgentContent(nodes,{stagger=0,duration=230}={}){
 if(reduceMotion())return;
 Array.from(nodes).forEach((node,index)=>node.animate?.([
  {opacity:.12,transform:'translateY(8px)'},
  {opacity:1,transform:'translateY(0)'}
 ],{duration,delay:Math.min(6,index)*stagger,fill:'backwards',easing:'cubic-bezier(.2,.75,.25,1)'}));
}

/** Keep native disclosure and keyboard handling, but animate its actual content height.
 * @param {HTMLDetailsElement} details @param {HTMLElement} body
 */
export function mountProcessDisclosure(details,body){
 /** @type {Animation|null} */ let animation=null;
 /** @type {boolean|null} */ let destination=null;
 /** @param {boolean} open */
 const settle=open=>{
  animation?.cancel();animation=null;destination=null;
  delete details.dataset.processMotion;
  if(details.open!==open)details.open=open;
 };
 /** @type {HTMLElement} */(details.querySelector('summary')).addEventListener('click',event=>{
  event.preventDefault();details.dataset.processManual='true';
  const open=!(destination??details.open);
  if(reduceMotion()||!body.animate){settle(open);return;}
  const from=details.open?body.getBoundingClientRect().height:0;
  animation?.cancel();
  if(!details.open)details.open=true;
  const to=open?body.getBoundingClientRect().height:0;
  if(Math.abs(to-from)<1){settle(open);return;}
  destination=open;
  details.dataset.processMotion=open?'opening':'closing';
  const next=body.animate([{height:from+'px'},{height:to+'px'}],
    {duration:220,easing:'cubic-bezier(.2,.75,.25,1)',fill:'both'});
  animation=next;
  next.finished.then(()=>{if(animation===next)settle(open);},()=>{});
 });
 return settle;
}
