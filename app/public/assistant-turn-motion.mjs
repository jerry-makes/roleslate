export const reduceMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches||document.documentElement.dataset.reduceMotion==='true';

export function sendFlight(row,origin,feed){
 if(!row?.isConnected||!origin||reduceMotion()||!row.animate||!row.showPopover)return;
 const end=row.getBoundingClientRect(),frame=feed.getBoundingClientRect();
 if(!end.width||end.bottom<=frame.top||end.top>=frame.bottom)return;
 // Keep the message in flow. A temporary inert copy can cross the feed's clipping edge.
 const style=getComputedStyle(row),scroll=feed.scrollTop;
 const clippedTop=Math.max(0,Math.max(0,frame.top)-end.top),clippedBottom=Math.max(0,end.bottom-Math.min(innerHeight,frame.bottom));
 const ghost=row.cloneNode(true);ghost.removeAttribute('data-message');ghost.dataset.sendFlight='';
 ghost.inert=true;ghost.setAttribute('aria-hidden','true');ghost.popover='manual';
 Object.assign(ghost.style,{position:'fixed',inset:'auto',left:end.left+'px',top:end.top+'px',
  margin:'0',width:end.width+'px',height:end.height+'px',boxSizing:'border-box',
  maxWidth:'none',maxHeight:'none',overflow:'hidden',pointerEvents:'none',transformOrigin:'top left',
  transition:'none',animation:'none',translate:'none',scale:'none',opacity:'1',color:style.color,
  background:style.background,border:style.border,borderRadius:style.borderRadius,padding:style.padding,boxShadow:style.boxShadow});
 row.parentNode.append(ghost);ghost.showPopover();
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
export function pendingText(body,stage='正在处理'){
 const existing=body.querySelector('.agent-pending-stage');
 if(existing){
  if(stage!==existing.textContent){existing.textContent=stage;body.setAttribute('aria-label',stage);revealAgentContent([existing],{duration:180});}
  return;
 }
 body.setAttribute('role','status');body.setAttribute('aria-label',stage);
 const text=document.createElement('span');text.setAttribute('aria-hidden','true');text.className='agent-pending-stage';text.textContent=stage;body.append(text);
 const dots=document.createElement('span');dots.className='agent-pending-dots';dots.setAttribute('aria-hidden','true');body.append(dots);
 for(let i=0;i<4;i++)dots.append(document.createElement('i'));
}

/** Animate actual content on arrival, without delaying response rendering or fabricating text. */
export function revealAgentContent(nodes,{stagger=0,duration=230}={}){
 if(reduceMotion())return;
 Array.from(nodes).forEach((node,index)=>node.animate?.([
  {opacity:.12,transform:'translateY(8px)'},
  {opacity:1,transform:'translateY(0)'}
 ],{duration,delay:Math.min(6,index)*stagger,fill:'backwards',easing:'cubic-bezier(.2,.75,.25,1)'}));
}

/** Keep native disclosure and keyboard handling, but animate its actual content height. */
export function mountProcessDisclosure(details,body){
 let animation=null,destination=null;
 const settle=open=>{
  animation?.cancel();animation=null;destination=null;
  delete details.dataset.processMotion;
  if(details.open!==open)details.open=open;
 };
 details.querySelector('summary').addEventListener('click',event=>{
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
