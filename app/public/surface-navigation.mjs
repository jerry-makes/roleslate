// @ts-check
// Keep native popover and scroll semantics on the original controls. This
// module owns positioning and keyboard navigation only, never application data.
/**
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag @param {string} [text] @param {Element|null} [parent]
 */
export function surfaceNode(tag,text,parent){
 const element=document.createElement(tag);
 if(text!==undefined)element.textContent=text;
 parent?.append(element);
 return element;
}

/** @param {number} value @param {number} start @param {number} end */
function clamp(value,start,end){return Math.max(start,Math.min(value,end));}

let titleHelpId=0;
/** @param {HTMLElement} heading @param {string} text @param {{label?:string,id?:string}} [options] */
export function dialogTitleHelp(heading,text,{label='功能说明',id}={}){
 const group=document.createElement('div');
 group.className='dialog-title-group';heading.before(group);group.append(heading);
 const trigger=surfaceNode('button',undefined,group);
 trigger.type='button';trigger.className='dialog-title-help';trigger.setAttribute('aria-label',label);
 trigger.innerHTML='<svg viewBox="3 3 18 18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M9.5 9.5a2.5 2.5 0 0 1 5 .3c0 1.6-2.5 1.9-2.5 4M12 17h.01"/></svg>';
 return bindHoverHelp(trigger,text,{id,group});
}

/** @param {HTMLElement} trigger @param {string} text @param {{id?:string,group?:HTMLElement}} [options] */
export function bindHoverHelp(trigger,text,{id,group=/** @type {HTMLElement} */(trigger.parentElement)}={}){
 const dialog=trigger.closest('dialog'),tip=surfaceNode('span',text,group);
 tip.className='dialog-title-tip';tip.id=id??'dialog-title-tip-'+(++titleHelpId);tip.role='tooltip';tip.popover='manual';
 trigger.setAttribute('aria-describedby',tip.id);
 /** @type {AbortController|null|undefined} */
 let listeners;
 /** @type {ReturnType<typeof setTimeout>|undefined} */
 let leaveTimer;
 let pinned=false;
 function place(){
  if(!trigger.isConnected){hide();return;}
  const r=trigger.getBoundingClientRect(),t=tip.getBoundingClientRect();
  const gutter=8,gap=5,view=window.visualViewport;
  const x=view?.offsetLeft??0,y=view?.offsetTop??0;
  const right=x+(view?.width??document.documentElement.clientWidth),bottom=y+(view?.height??innerHeight);
  const left=clamp(r.left+(r.width-t.width)/2,x+gutter,right-t.width-gutter);
  if(!trigger.checkVisibility()||r.right<=x||r.left>=right||r.bottom<=y||r.top>=bottom){hide();return;}
  const close=dialog&&trigger.classList.contains('dialog-title-help')&&/** @type {HTMLElement} */(group.parentElement).querySelector('button:not(.dialog-title-help)')?.getBoundingClientRect();
  const nearClose=close&&left<close.right&&left+t.width>close.left;
  const below=(nearClose?Math.max(r.bottom,close.bottom):r.bottom)+gap;
  const above=(nearClose?Math.min(r.top,close.top):r.top)-gap-t.height;
  tip.style.left=left+'px';
  tip.style.top=clamp(below+t.height<=bottom-gutter?below:above,y+gutter,bottom-gutter-t.height)+'px';
 }
 function hide(){
  clearTimeout(leaveTimer);pinned=false;listeners?.abort();listeners=null;
  if(tip.matches(':popover-open'))tip.hidePopover();
 }
 function show(){
  clearTimeout(leaveTimer);if(listeners||!trigger.getClientRects().length)return;
  listeners=new AbortController();const {signal}=listeners;tip.showPopover();place();if(signal.aborted)return;
  const visible=new IntersectionObserver(([entry])=>{if(!entry.isIntersecting)hide();else place()});visible.observe(trigger);
  const sizing=new ResizeObserver(place);sizing.observe(trigger);sizing.observe(tip);
  signal.addEventListener('abort',()=>{visible.disconnect();sizing.disconnect()},{once:true});
  window.visualViewport?.addEventListener('resize',place,{signal});window.visualViewport?.addEventListener('scroll',place,{signal});
  window.addEventListener('resize',place,{signal});
  document.addEventListener('scroll',place,{signal,capture:true});
  document.addEventListener('pointerdown',event=>{if(!group.contains(/** @type {Node} */(event.target)))hide()},{signal,capture:true});
  window.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();hide()}},{signal,capture:true});
  dialog?.addEventListener('close',hide,{signal,once:true});
 }
 function leave(){clearTimeout(leaveTimer);leaveTimer=setTimeout(()=>{if(!pinned&&!trigger.matches(':focus-visible')&&!tip.matches(':hover'))hide()},250)}
 trigger.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch')show()});trigger.addEventListener('pointerleave',leave);
 tip.addEventListener('pointerenter',()=>clearTimeout(leaveTimer));tip.addEventListener('pointerleave',leave);
 trigger.addEventListener('focus',()=>{if(trigger.matches(':focus-visible'))show()});trigger.addEventListener('blur',hide);
 if(trigger.tagName!=='BUTTON'||trigger.classList.contains('dialog-title-help')){
  trigger.addEventListener('click',()=>{if(pinned)hide();else{pinned=true;show()}});
 }
 return {button:trigger,tip,
  /** @param {boolean} visible */
  setVisible(visible){if(!visible)hide();trigger.hidden=!visible}};
}
// The scrollport keeps native keyboard and wheel behaviour. A sibling thumb never widens its contents.
/** @param {HTMLElement} area */
export function installHistoryScroll(area){
 area.classList.add('history-scroll-area');area.tabIndex=0;
 if(!customElements.get('history-scroll-rail')){
  customElements.define('history-scroll-rail',class extends HTMLElement{
   /** @type {undefined|(()=>void)} */ cleanup;
   connectedCallback(){
    const port=this.previousElementSibling,host=/** @type {HTMLElement} */(this.parentElement);if(!port?.classList.contains('history-scroll-area'))return;
    host.classList.add('history-rail-host');
    this.setAttribute('aria-hidden','true');const thumb=/** @type {HTMLElement|null} */(this.firstElementChild)??this.appendChild(document.createElement('span'));
    const events=new AbortController(),opts={signal:events.signal};let frame=0;
    /** @type {ReturnType<typeof setTimeout>|undefined} */ let idle;
    /** @type {{id:number,offset:number}|null} */ let drag=null;
    const layout=()=>{
     frame=0;const range=port.scrollHeight-port.clientHeight;
     this.hidden=range<=1||port.clientHeight===0;if(this.hidden)return;
     const r=port.getBoundingClientRect(),parent=host.getBoundingClientRect();
     this.style.top=(r.top-parent.top+host.scrollTop-host.clientTop+3)+'px';
     this.style.left=(r.right-parent.left+host.scrollLeft-host.clientLeft-12)+'px';
     const height=Math.max(1,port.clientHeight-6),size=Math.min(height,Math.max(22,height*port.clientHeight/port.scrollHeight));
     this.style.height=height+'px';thumb.style.height=size+'px';
     thumb.style.transform='translateY('+((height-size)*port.scrollTop/range)+'px)';
    };
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(layout)};
    port.addEventListener('scroll',()=>{schedule();this.classList.add('scrolling');clearTimeout(idle);idle=setTimeout(()=>this.classList.remove('scrolling'),500)},{...opts,passive:true});
    const size=new ResizeObserver(schedule);size.observe(port);size.observe(host);
    const content=new MutationObserver(schedule);content.observe(port,{childList:true,subtree:true,characterData:true});
    /** @param {PointerEvent} e @param {number} offset */
    const move=(e,offset)=>{
     const track=this.getBoundingClientRect(),travel=track.height-thumb.getBoundingClientRect().height;
     if(travel>0)port.scrollTop=(port.scrollHeight-port.clientHeight)*clamp((e.clientY-track.top-offset)/travel,0,1);
     layout();
    };
    this.addEventListener('pointerdown',e=>{
     if(e.button!==0||!e.isPrimary)return;e.preventDefault();const r=thumb.getBoundingClientRect();
     drag={id:e.pointerId,offset:e.target===thumb?e.clientY-r.top:r.height/2};
     this.setPointerCapture(e.pointerId);this.classList.add('dragging');move(e,drag.offset);
    },opts);
    this.addEventListener('pointermove',e=>{if(drag?.id===e.pointerId)move(e,drag.offset)},opts);
    this.addEventListener('lostpointercapture',()=>{drag=null;this.classList.remove('dragging')},opts);
    this.addEventListener('wheel',e=>{if(e.ctrlKey||!e.deltaY)return;const factor=e.deltaMode===1?16:e.deltaMode===2?port.clientHeight:1;
     const top=port.scrollTop;port.scrollTop+=e.deltaY*factor;if(port.scrollTop!==top)e.preventDefault()},{...opts,passive:false});
    this.cleanup=()=>{size.disconnect();content.disconnect();events.abort();clearTimeout(idle);cancelAnimationFrame(frame)};
    schedule();
   }
   disconnectedCallback(){this.cleanup?.()}
  });
 }
 area.after(document.createElement('history-scroll-rail'));
}

/**
 * @param {HTMLElement} anchor @param {HTMLElement} panel
 * @param {{width?:number,above?:boolean,menu?:boolean,avoid?:Element|null,sideMenu?:boolean}} [options]
 */
export function anchoredPopover(anchor,panel,{width=320,above=true,menu=false,avoid=null,sideMenu=false}={}){
 panel.popover='auto';panel.classList.add('ui-popover');if(menu)panel.classList.add('ui-menu');panel.style.setProperty('--popover-width',width+'px');
 if(!panel.id)panel.id='ui-popover-'+crypto.randomUUID();anchor.setAttribute('aria-controls',panel.id);anchor.setAttribute('aria-expanded','false');
 const position=()=>{if(!panel.matches(':popover-open'))return;const r=anchor.getBoundingClientRect(),edge=12,v=visualViewport,x0=v?.offsetLeft??0,y0=v?.offsetTop??0,w=Math.min(v?.width??innerWidth,document.documentElement.clientWidth||innerWidth,document.documentElement.getBoundingClientRect().width||innerWidth),h=v?.height??innerHeight;
  if(!anchor.isConnected||r.bottom<y0||r.top>y0+h){panel.hidePopover();return;}
  panel.style.width=Math.min(width,w-edge*2)+'px';panel.style.maxHeight=Math.max(80,h-edge*2)+'px';const safe=avoid?.getBoundingClientRect(),upper=safe?.top??r.top,lower=safe?.bottom??r.bottom,height=panel.offsetHeight,up=upper-y0-edge,down=y0+h-lower-edge,placeAbove=above?(up>=height+8||up>down):!(down>=height+8||down>=up);
  let left=r.left,top=placeAbove?upper-height-8:lower+8;
  if(sideMenu){
   const fitsRight=r.right+6+panel.offsetWidth<=x0+w-edge, fitsLeft=r.left-6-panel.offsetWidth>=x0+edge;
   left=fitsRight?r.right+6:fitsLeft?r.left-6-panel.offsetWidth:r.right-panel.offsetWidth;
   if(fitsRight||fitsLeft)top=r.top;
  }
  panel.style.setProperty('left',clamp(left,x0+edge,x0+w-panel.offsetWidth-edge)+'px','important');
  panel.style.setProperty('top',clamp(top,y0+edge,y0+h-height-edge)+'px','important');
 };
 if(sideMenu){
  anchor.setAttribute('aria-haspopup','menu');panel.setAttribute('role','menu');
  const choices=()=>[.../** @type {NodeListOf<HTMLButtonElement>} */(panel.querySelectorAll('button:not(:disabled):not([aria-disabled=true])'))].filter(b=>b.checkVisibility());
  panel.addEventListener('beforetoggle',e=>{if(/** @type {ToggleEvent} */(e).newState==='open')for(const b of panel.querySelectorAll('button'))b.setAttribute('role','menuitem')});
  panel.addEventListener('toggle',e=>{
   if(/** @type {ToggleEvent} */(e).newState!=='open')return;
   requestAnimationFrame(()=>{
    if(panel.matches(':popover-open')&&[anchor,document.body,panel].includes(/** @type {HTMLElement} */(document.activeElement)))choices()[0]?.focus({preventScroll:true});
   });
  });
  /** @param {KeyboardEvent} e */
  function keys(e){
   if(!panel.matches(':popover-open'))return;
   if(e.key==='Escape'){e.preventDefault();e.stopPropagation();panel.hidePopover();anchor.focus({preventScroll:true});return}
   if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
   const items=choices(),i=items.indexOf(/** @type {HTMLButtonElement} */(document.activeElement));if(!items.length)return;
   e.preventDefault();items[e.key==='Home'?0:e.key==='End'?items.length-1:(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus();
  }
  panel.addEventListener('keydown',keys);
  anchor.addEventListener('keydown',e=>{if(e.key==='ArrowDown'&&!panel.matches(':popover-open')){e.preventDefault();anchor.click()}else keys(e)});
 }
 let listening=false;const stop=()=>{removeEventListener('resize',position);removeEventListener('scroll',position,true);visualViewport?.removeEventListener('resize',position);visualViewport?.removeEventListener('scroll',position);listening=false;};
 panel.addEventListener('toggle',e=>{const open=/** @type {ToggleEvent} */(e).newState==='open';anchor.setAttribute('aria-expanded',String(open));if(open){position();if(!listening){addEventListener('resize',position);addEventListener('scroll',position,true);visualViewport?.addEventListener('resize',position);visualViewport?.addEventListener('scroll',position);listening=true;}}else{stop();if(panel.contains(document.activeElement)&&anchor.isConnected)anchor.focus({preventScroll:true});}});
 return {show(){panel.showPopover();position();},hide(){if(panel.matches(':popover-open'))panel.hidePopover();},toggle(){panel.togglePopover();position();},position};
}
// These embedded lists own their scroll area. Keep the footer in normal flow
// even when invisible, so revealing it cannot move the bottom threshold.
/** @param {HTMLElement} port @param {HTMLElement} nav @param {{refocus?:boolean,allowTrailingPadding?:boolean}} [options] */
export function pagerAtListEnd(port,nav,{refocus=false,allowTrailingPadding=false}={}){
 port.tabIndex=0;
 const first=()=>/** @type {HTMLButtonElement|null} */(nav.querySelector('button:enabled'));
 // Fractional scroll offsets can leave an apparently bottomed-out scrollbar
 // with only the navigation's decorative padding below the viewport.
 let tolerance=1;
 const update=()=>{
  const end=port.clientHeight>0 && port.scrollHeight-port.clientHeight-port.scrollTop<=tolerance;
  if(!end&&nav.contains(document.activeElement))port.focus({preventScroll:true});
  nav.inert=!end;
  nav.style.visibility=end?'visible':'hidden';
 };
 /** @param {boolean} end */
 const move=end=>{
  port.scrollTo({top:end?port.scrollHeight:0,behavior:'instant'});
  update();
 };
 port.addEventListener('scroll',update,{passive:true});
 port.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
  if(e.key==='End'||e.key==='Home'){
   e.preventDefault();
   move(e.key==='End');
   (e.key==='End'?first():port)?.focus({preventScroll:true});
  }else if(e.key==='Tab'&&nav.inert){
   const stops=[...port.querySelectorAll('a[href],button:enabled,[tabindex="0"]')].filter(n=>!nav.contains(n)&&n.getClientRects().length);
   if(e.target===(stops.at(-1)??port)){
    e.preventDefault();move(true);first()?.focus({preventScroll:true});
   }
  }
 });
 const resize=new ResizeObserver(()=>{
  if(allowTrailingPadding)tolerance=Math.max(1,parseFloat(getComputedStyle(nav).paddingBottom)||0);
  update();
 });
 if(allowTrailingPadding)resize.observe(nav);
 resize.observe(port);
 if(port.firstElementChild)resize.observe(port.firstElementChild);
 update();
 if(refocus){move(false);port.focus({preventScroll:true});}
}
