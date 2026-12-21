import './surface-size.mjs';
import {removeSurface,reducedSurfaceMotion} from './surface-motion.mjs';
import {dialogCopy} from './dialog-copy.mjs';
// Shared presentation only: callers retain their existing business operations.
if(typeof document!=='undefined'&&!document.body?.classList.contains('v3-native')&&!document.querySelector('link[href="/ui-surfaces.css"]')){const link=document.createElement('link');link.rel='stylesheet';link.href='/ui-surfaces.css';document.head.append(link);}
export const node=(tag,text,parent)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;parent?.append(n);return n;};
export function makeElement(parent, tag, text, className) {
  const child = node(tag, text);
  if (className) child.className = className;
  parent?.append(child);
  return child;
}
export function detachedElement(tag, value, className) {
  const child = document.createElement(tag);
  if (value != null) child.textContent = value;
  if (className) child.className = className;
  return child;
}
export function appendElement(parent, tag, text, className) {
  const child = makeElement(null, tag, text, className);
  parent.append(child);
  return child;
}
export function appendTextElement(parent, tag, text) {
  return appendElement(parent, tag, text);
}
// Native snapshots include the complete old and new workspace across an in-document navigation.
let activeScreenChange;
export function changeWorkspacePage(update){
 let committed=false;
 function commit(){
  if(committed)return;
  committed=true;
  const result=update();
  document.dispatchEvent(new Event('workbench-screen-changed'));
  return result;
 }
 if(document.documentElement.hasAttribute('data-roadmap-pending')){
  // The roadmap already owns the curtain; a workspace snapshot can paint over it.
  if(activeScreenChange){activeScreenChange.transition.skipTransition();activeScreenChange.commit();}
  return commit();
 }
 if(!document.startViewTransition||reducedSurfaceMotion()||!document.querySelector('#main-scroll'))return commit();
 if(activeScreenChange){activeScreenChange.transition.skipTransition();activeScreenChange.commit();}
 const transition=document.startViewTransition({types:['workbench-screen'],update:commit});
 const change={transition,commit};activeScreenChange=change;
 transition.ready.catch(()=>{});
 const release=()=>{if(activeScreenChange===change)activeScreenChange=null;};
 transition.finished.then(release,release);
 return transition.updateCallbackDone;
}


// A preparation cue, not a gate: ordinary browsing and existing records stay available.
export async function mountExperienceNudge(reference, readProfile, message, position='beforeend'){
 if(!reference)return;
 try{
  const result=await readProfile();
  if(!reference.isConnected||!Array.isArray(result?.profile?.experiences)||result.profile.experiences.length)return;
  const nudge=node('p',message);nudge.className='workbench-experience-nudge';
  const link=node('a','去填写经历',nudge);link.href='/profile';
  reference.insertAdjacentElement(position,nudge);
 }catch{/* Do not infer missing experience from an unavailable profile. */}
}

export function showBookSource(title,text,opener){
 const dialog=document.createElement('dialog');
 dialog.className='profile-a-dialog book-raw-dialog book-source-reader';
 if(opener?.closest('.experience-book:is([data-screen=sources],[data-screen=organizations])'))dialog.dataset.archiveSource='';
 dialog.setAttribute('aria-label',title);
 const header=node('header',undefined,dialog);header.className='dialog-head';const heading=node('h2',title,header);
 if(!dialog.hasAttribute('data-archive-source')){heading.tabIndex=-1;heading.autofocus=true;}
 const body=node('div',undefined,dialog);body.className='dialog-body';node('pre',text??'',body);
 const footer=node('footer',undefined,dialog);footer.className='dialog-footer';
 const close=node('button','关闭',footer);close.type='button';close.onclick=()=>dialog.close();
 dialog.onclose=()=>{removeSurface(dialog);if(opener?.isConnected)opener.focus({preventScroll:true});};
 document.body.append(dialog);dialog.showModal();
}

// Reflect keyboard presses without changing native activation or toggle state.
if(typeof document!=='undefined'){
 let held=null;
 const release=()=>{if(held){held.removeAttribute('data-action-key-down');held=null}};
 document.addEventListener('keydown',e=>{
  const b=e.target.closest?.('button');
  if(!e.repeat&&!e.isComposing&&[' ','Enter'].includes(e.key)&&b&&!b.disabled&&b.getAttribute('aria-busy')!=='true'){
   release();held=b;b.setAttribute('data-action-key-down','');
  }
 },true);
 document.addEventListener('keyup',e=>{if([' ','Enter'].includes(e.key))release()},true);
 document.addEventListener('focusout',e=>{if(e.target===held)release()},true);
 window.addEventListener('blur',release);
}
let titleHelpId=0;
export function dialogTitleHelp(heading,text,{label='功能说明',id}={}){
 const group=document.createElement('div');
 group.className='dialog-title-group';heading.before(group);group.append(heading);
 const trigger=node('button',undefined,group);
 trigger.type='button';trigger.className='dialog-title-help';trigger.setAttribute('aria-label',label);
 trigger.innerHTML='<svg viewBox="3 3 18 18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M9.5 9.5a2.5 2.5 0 0 1 5 .3c0 1.6-2.5 1.9-2.5 4M12 17h.01"/></svg>';
 return bindHoverHelp(trigger,text,{id,group});
}

export function bindHoverHelp(trigger,text,{id,group=trigger.parentElement}={}){
 const dialog=trigger.closest('dialog'),tip=node('span',text,group);
 tip.className='dialog-title-tip';tip.id=id??'dialog-title-tip-'+(++titleHelpId);tip.role='tooltip';tip.popover='manual';
 trigger.setAttribute('aria-describedby',tip.id);
 let listeners,leaveTimer,pinned=false;
 function place(){
  if(!trigger.isConnected){hide();return;}
  const r=trigger.getBoundingClientRect(),t=tip.getBoundingClientRect();
  const gutter=8,gap=5,view=window.visualViewport;
  const x=view?.offsetLeft??0,y=view?.offsetTop??0;
  const right=x+(view?.width??document.documentElement.clientWidth),bottom=y+(view?.height??innerHeight);
  const left=Math.max(x+gutter,Math.min(r.left+(r.width-t.width)/2,right-t.width-gutter));
  if(!trigger.checkVisibility()||r.right<=x||r.left>=right||r.bottom<=y||r.top>=bottom){hide();return;}
  const close=dialog&&trigger.classList.contains('dialog-title-help')&&group.parentElement.querySelector('button:not(.dialog-title-help)')?.getBoundingClientRect();
  const nearClose=close&&left<close.right&&left+t.width>close.left;
  const below=(nearClose?Math.max(r.bottom,close.bottom):r.bottom)+gap;
  const above=(nearClose?Math.min(r.top,close.top):r.top)-gap-t.height;
  tip.style.left=left+'px';
  tip.style.top=Math.max(y+gutter,Math.min(below+t.height<=bottom-gutter?below:above,bottom-gutter-t.height))+'px';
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
  document.addEventListener('pointerdown',event=>{if(!group.contains(event.target))hide()},{signal,capture:true});
  window.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();hide()}},{signal,capture:true});
  dialog?.addEventListener('close',hide,{signal,once:true});
 }
 function leave(){clearTimeout(leaveTimer);leaveTimer=setTimeout(()=>{if(!pinned&&!trigger.matches(':focus-visible')&&!tip.matches(':hover'))hide()},250)}
 trigger.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch')show()});trigger.addEventListener('pointerleave',leave);
 tip.addEventListener('pointerenter',()=>clearTimeout(leaveTimer));tip.addEventListener('pointerleave',leave);
 trigger.addEventListener('focus',()=>{if(trigger.matches(':focus-visible'))show()});trigger.addEventListener('blur',hide);
 if(trigger.classList.contains('dialog-title-help'))trigger.addEventListener('click',()=>{if(pinned)hide();else{pinned=true;show()}});
 else if(trigger.tagName!=='BUTTON')trigger.addEventListener('click',()=>{if(pinned)hide();else{pinned=true;show();}});
 return {button:trigger,tip,setVisible(visible){if(!visible)hide();trigger.hidden=!visible}};
}
// The scrollport keeps native keyboard and wheel behaviour. A sibling thumb never widens its contents.
export function installHistoryScroll(area){
 area.classList.add('history-scroll-area');area.tabIndex=0;
 if(!customElements.get('history-scroll-rail')){
  customElements.define('history-scroll-rail',class extends HTMLElement{
   connectedCallback(){
    const port=this.previousElementSibling,host=this.parentElement;if(!port?.classList.contains('history-scroll-area'))return;
    host.classList.add('history-rail-host');
    this.setAttribute('aria-hidden','true');const thumb=this.firstElementChild??this.appendChild(document.createElement('span'));
    const events=new AbortController(),opts={signal:events.signal};let frame=0,idle,drag;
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
    const move=e=>{
     const track=this.getBoundingClientRect(),travel=track.height-thumb.getBoundingClientRect().height;
     if(travel>0)port.scrollTop=(port.scrollHeight-port.clientHeight)*Math.min(1,Math.max(0,(e.clientY-track.top-drag.offset)/travel));
     layout();
    };
    this.addEventListener('pointerdown',e=>{
     if(e.button!==0||!e.isPrimary)return;e.preventDefault();const r=thumb.getBoundingClientRect();
     drag={id:e.pointerId,offset:e.target===thumb?e.clientY-r.top:r.height/2};
     this.setPointerCapture(e.pointerId);this.classList.add('dragging');move(e);
    },opts);
    this.addEventListener('pointermove',e=>{if(drag?.id===e.pointerId)move(e)},opts);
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

export function closeIcon(control,label=control.getAttribute('aria-label')||'关闭'){
 control.type='button';control.classList.add('ui-icon-close');control.setAttribute('aria-label',label);control.title=label;
 control.innerHTML='<svg class="ui-close-glyph" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg>';return control;
}
export function fieldStack(form){
 form.classList.add('ui-field-stack');for(const label of form.querySelectorAll(':scope>label')){if(label.querySelector('input,select,textarea'))continue;const next=label.nextElementSibling;if(next?.matches('input:not([type=hidden]),select,textarea,.v3-select'))label.append(next);}return form;
}
let decisionOpen=false;
// Compare unwrapped text using the font actually used by this confirmation.
// The width budgets exclude the two borders, side padding, close control and gap.
export function sizeConfirmation(dialog) {
  const title = dialog.querySelector('h2');
  const body = dialog.querySelector('.confirmation-body, .resume-versions-body');
  const buttons = [...dialog.querySelectorAll('footer button')];
  const canvas = document.createElement('canvas').getContext('2d');
  function textWidth(element, text) {
    const style = getComputedStyle(element);
    canvas.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
    return canvas.measureText(text).width;
  }

  const titleWidth = textWidth(title, title.textContent);
  const message = body?.innerText.trim();
  const copy = body?.matches('p') ? body : body?.querySelector('p:not([role])');
  const widths = message ? message.split(/\n+/).map(line => textWidth(copy ?? body, line)) : [];
  // Some readers reserve a vertical scrollbar even for a short prompt.
  const inset = 42 + (body && getComputedStyle(body).scrollbarGutter.includes('stable') ? 17 : 0);
  const bodyLines = widths.reduce((lines, width) => lines + Math.ceil(width / (424 - inset)), 0);
  const fitsOneLine = widths.some(width => width > 424 - inset && width <= 492 - inset);
  // dialogCopy separates a target such as a résumé name with a blank line.
  // Keep the text intact and give each target its own compact, wrapping block.
  if (copy && !copy.children.length) {
    const [summary,...targets] = copy.textContent.split('\n\n');
    if (targets.length && targets.every(t => /^[^\n：]{1,20}：/.test(t))) {
      copy.textContent = summary;
      for (const text of targets) node('span', text, copy).className='confirmation-target';
    }
  }
  const actionsWidth = buttons.reduce((width, button) =>
    width + Math.max(76, textWidth(button, button.textContent) + 30), 0) + 8 * (buttons.length - 1);

  let size = 'regular';
  if (dialog.querySelector('footer label') || buttons.length > 2 || titleWidth > 424 - 86 ||
      bodyLines > 2 || fitsOneLine || actionsWidth > 424 - 38) {
    size = 'extended';
  } else if (!message && titleWidth <= 288 - 86 && actionsWidth <= 288 - 38) {
    size = 'compact';
  }
  dialog.dataset.confirmationSize = size;
}

export function chooseAction({title='确认此操作',message,subject,actions,opener=document.activeElement,parent=document.body,copyId,copyValues,signal,option,hideClose=false}){
 const copy=dialogCopy(copyId,copyValues);if(copy){title=copy.title;message=copy.message;if(copy.buttons.length===actions.length)actions=actions.map((action,i)=>({...action,label:copy.buttons[i]}));else if(actions.length===2&&copy.buttons.length===3)actions=actions.map((action,i)=>({...action,label:copy.buttons[i?2:0]}));}
 if(decisionOpen||signal?.aborted)return Promise.resolve(null);decisionOpen=true;
 return new Promise(resolve=>{
  const d=node('dialog');d.id='ui-confirm-dialog';d.className='ui-confirm confirmation-surface'+(parent.classList?.contains('pool-agent-sidebar')?' agent-local-confirm':'');d.tabIndex=-1;
  const head=node('header',undefined,d),h=node('h2',title,head);h.id='ui-confirm-title';d.setAttribute('aria-labelledby',h.id);
  const close=node('button','×',head);close.type='button';close.className='secondary ui-surface-close';closeIcon(close,'关闭确认');if(hideClose)close.remove();
  if(subject){
    d.classList.add('decision-with-subject');
    const body=node('div',undefined,d);body.className='confirmation-body decision-subject';body.id='ui-confirm-description';
    if(subject.title)node('strong',subject.title,body);
    if(subject.company)node('span',subject.company,body);
    node('p',subject.status,body);
    if(message){const error=node('p',message,body);error.className='decision-error';error.role='alert';}
    d.setAttribute('aria-describedby',body.id);
  }else if(message){
    const p=node('p',message,d);p.className='confirmation-body';p.id='ui-confirm-description';d.setAttribute('aria-describedby',p.id);
  }
  const footer=node('footer',undefined,d);
  let buttons=footer;
  if(option){
    footer.append(option);
    buttons=node('div',undefined,footer);buttons.className='confirmation-actions';
  }
  for(const action of actions){
    const b=node('button',action.label,buttons);b.type='button';
    b.className=action.danger?'ui-confirm-danger':action.primary?'primary':'secondary';
    b.onclick=()=>finish(action.value);
  }
  const abort=()=>finish(null);
  let done=false;function finish(value){if(done)return;done=true;signal?.removeEventListener('abort',abort);d.close();removeSurface(d);decisionOpen=false;const target=typeof opener==='function'?opener():opener;if(target?.isConnected)target.focus({preventScroll:true});resolve(value);}
  signal?.addEventListener('abort',abort,{once:true});
  close.onclick=()=>finish(null);d.addEventListener('cancel',e=>{e.preventDefault();finish(null);});parent.append(d);d.showModal();
  if (!subject) sizeConfirmation(d);
  d.focus({preventScroll:true});
 });
}
export async function confirmAction(message,options={}){
 const deletion=/^(删除|断开|将删除)/.test(message),paid=/发送|AI|模型/.test(message),danger=options.danger??(deletion||/放弃|替换|恢复|清除|重置/.test(message));
 const detail=deletion&&!/无法|不可|保留本地/.test(message)?message+'\n删除后不能在当前页面恢复。':message;
 const copy=dialogCopy(options.copyId,options.copyValues),displayed=copy?.message??detail;
 return await chooseAction({title:copy?.title??options.title??(deletion?'确认删除记录？':paid?'确认本次 AI 调用':'确认此操作'),message:displayed,opener:options.opener??document.activeElement,parent:options.parent??document.body,signal:options.signal,option:options.option,actions:[{label:copy?.buttons[0]??options.cancelLabel??'取消',value:false},{label:copy?.buttons.at(-1)??options.confirmLabel??(deletion?'确认删除':'确认继续'),value:true,danger,primary:!danger}]})===true;
}
export async function unsavedChanges({parent=document.body,save,message='放弃会丢失本次未保存的修改。',copyId,copyValues}={}){
 const copy=dialogCopy(copyId,copyValues),scope=parent!==document.body?parent.querySelector('h2')?.textContent:null;
 const choice=await chooseAction({title:copy?.title??(scope?'保存「'+scope+'」的修改？':'保存本次修改？'),message:copy?.message??message,parent,actions:[{label:copy?.buttons.length===3?copy.buttons[0]:'继续编辑',value:'cancel'},{label:copy?.buttons.length===3?copy.buttons[1]:'保存修改',value:'save',primary:true},{label:copy?.buttons.length===3?copy.buttons[2]:'放弃修改',value:'discard',danger:true}]});
 if(choice==='save'){await save();return false;}return choice==='discard';
}
export function confirmationGuard(target,type,message,{when=()=>true,...options}={}){
 let approved=false,pending=false;target.addEventListener(type,event=>{if(approved||!when())return;event.preventDefault();event.stopImmediatePropagation();if(pending)return;pending=true;void confirmAction(message,options).then(ok=>{pending=false;if(!ok)return;approved=true;try{if(type==='submit')target.requestSubmit(event.submitter);else target.click();}finally{approved=false;}});},true);
}
export function protectNavigation(hasChanges){
 const guard=event=>{if(hasChanges()){event.preventDefault();event.returnValue='';}};
 addEventListener('beforeunload',guard);return()=>removeEventListener('beforeunload',guard);
}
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
  panel.style.setProperty('left',Math.max(x0+edge,Math.min(left,x0+w-panel.offsetWidth-edge))+'px','important');
  panel.style.setProperty('top',Math.max(y0+edge,Math.min(top,y0+h-height-edge))+'px','important');
 };
 if(sideMenu){
  anchor.setAttribute('aria-haspopup','menu');panel.setAttribute('role','menu');
  const choices=()=>[...panel.querySelectorAll('button:not(:disabled):not([aria-disabled=true])')].filter(b=>b.checkVisibility());
  panel.addEventListener('beforetoggle',e=>{if(e.newState==='open')for(const b of panel.querySelectorAll('button'))b.setAttribute('role','menuitem')});
  panel.addEventListener('toggle',e=>{
   if(e.newState!=='open')return;
   requestAnimationFrame(()=>{
    if(panel.matches(':popover-open')&&[anchor,document.body,panel].includes(document.activeElement))choices()[0]?.focus({preventScroll:true});
   });
  });
  function keys(e){
   if(!panel.matches(':popover-open'))return;
   if(e.key==='Escape'){e.preventDefault();e.stopPropagation();panel.hidePopover();anchor.focus({preventScroll:true});return}
   if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
   const items=choices(),i=items.indexOf(document.activeElement);if(!items.length)return;
   e.preventDefault();items[e.key==='Home'?0:e.key==='End'?items.length-1:(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus();
  }
  panel.addEventListener('keydown',keys);
  anchor.addEventListener('keydown',e=>{if(e.key==='ArrowDown'&&!panel.matches(':popover-open')){e.preventDefault();anchor.click()}else keys(e)});
 }
 let listening=false;const stop=()=>{removeEventListener('resize',position);removeEventListener('scroll',position,true);visualViewport?.removeEventListener('resize',position);visualViewport?.removeEventListener('scroll',position);listening=false;};
 panel.addEventListener('toggle',e=>{const open=e.newState==='open';anchor.setAttribute('aria-expanded',String(open));if(open){position();if(!listening){addEventListener('resize',position);addEventListener('scroll',position,true);visualViewport?.addEventListener('resize',position);visualViewport?.addEventListener('scroll',position);listening=true;}}else{stop();if(panel.contains(document.activeElement)&&anchor.isConnected)anchor.focus({preventScroll:true});}});
 return {show(){panel.showPopover();position();},hide(){if(panel.matches(':popover-open'))panel.hidePopover();},toggle(){panel.togglePopover();position();},position};
}
const icons={connection:'<path d="M10 13a4.5 4.5 0 0 0 6.36 0l3.24-3.24a4.5 4.5 0 0 0-6.36-6.36L11.6 5.04M14 11a4.5 4.5 0 0 0-6.36 0L4.4 14.24a4.5 4.5 0 0 0 6.36 6.36l1.64-1.64"/>',
 resume:'<path d="M6 2.5h9l3 3V21H6zM14 3v4h4M9 11h6m-6 4h6"/>',job:'<rect x="4" y="7" width="16" height="13" rx="2"/><path d="M9 7V4h6v3M4 12h16M10 12v3h4v-3"/>',mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 6 9 7 9-7"/>',task:'<path d="m13 2-8 12h6l-1 8 9-13h-7l1-7Z"/>',calendar:'<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v4m8-4v4M4 10h16m-12 5h3"/>',profile:'<path d="M5 21v-3a7 7 0 0 1 14 0v3"/><circle cx="12" cy="7" r="4"/>',search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>'};
export function emptyState(parent,{title,description,icon='search',primary,secondary,heading='h2',compact=false}){
 const box=node('section');box.className='ui-empty'+(compact?' ui-empty-compact':'');const mark=node('span',undefined,box);mark.className='ui-empty-icon';mark.setAttribute('aria-hidden','true');mark.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+(icons[icon]??icons.search)+'</svg>';
 node(heading,title,box);if(description)node('p',description,box);const actions=node('div',undefined,box);actions.className='ui-empty-actions';for(const a of [primary,secondary]){if(!a)continue;const b=node(a.href?'a':'button',a.label,actions);b.className='secondary';if(a.href)b.href=a.href;else{b.type='button';b.onclick=a.onClick;}}
 parent?.append(box);return box;
}

export function dropdownChevron(){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.classList.add('ui-chevron');svg.setAttribute('viewBox','0 0 16 16');svg.setAttribute('aria-hidden','true');svg.innerHTML='<path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>';return svg;
}
let toastStack,toastOwner,releaseToastOwner;
const buttonAcks=new WeakMap();
export function clearButtonResultFeedback(button){buttonAcks.get(button)?.dismiss();}
export function clearTransientResultFeedback(){for(const item of [...toastStack?.children??[]])if(item.dataset.persistent!=='true')item.dismiss?.();}
globalThis.document?.addEventListener?.('beforetoggle',event=>{if(event.target?.tagName==='DIALOG'&&event.newState==='open')clearTransientResultFeedback();},true);
export function acknowledgeButton(button,text){
 if(/失败|无法|未能|未保存|未完成|出错|错误/.test(text))return null;
 const label=/已删除|删除成功/.test(text)?'已删除':/已清理/.test(text)?'已清理':/已复制|复制成功/.test(text)?'已复制':/已导出|导出成功/.test(text)?'已导出':/已保存|保存成功/.test(text)?'已保存':/取消/.test(text)?'已取消':/已完成|操作完成/.test(text)?'已完成':null;if(!label)return null;
 buttonAcks.get(button)?.dismiss();
 const token=crypto.randomUUID(),previous=button.getAttribute('aria-label'),name=previous||button.textContent.trim(),accessible=name+'：'+text;
 const originalPosition=button.style.position,positioned=getComputedStyle(button).position==='static';if(positioned)button.style.position='relative';
 const originalColor=button.style.getPropertyValue('color'),colorPriority=button.style.getPropertyPriority('color');button.style.setProperty('color','transparent','important');
 button.dataset.resultAck=token;button.dataset.actionResult=label;button.classList.add('action-result-ack');button.setAttribute('aria-label',accessible);
 const dismiss=()=>{if(button.dataset.resultAck!==token)return;delete button.dataset.resultAck;delete button.dataset.actionResult;button.classList.remove('action-result-ack');if(positioned&&button.style.position==='relative')button.style.position=originalPosition;if(button.style.getPropertyValue('color')==='transparent'&&button.style.getPropertyPriority('color')==='important'){if(originalColor)button.style.setProperty('color',originalColor,colorPriority);else button.style.removeProperty('color');}if(button.getAttribute('aria-label')===accessible){if(previous===null)button.removeAttribute('aria-label');else button.setAttribute('aria-label',previous);}buttonAcks.delete(button);};const handle={dismiss};buttonAcks.set(button,handle);setTimeout(dismiss,2000);return handle;
}
export function showResultToast(text,{error=false,status=error?'error':'success',retry,retryLabel='重试',persistent=error,dismissible=true,code,trigger,renew=false}={}){
 if(!text)return;
 const focused=trigger?.isConnected?trigger:null;if(!error&&!persistent&&focused?.tagName==='BUTTON'&&!focused.disabled&&focused.closest('dialog[open]')&&status==='success'){const ack=acknowledgeButton(focused,text);if(ack){for(const item of [...toastStack?.children??[]])if(item.dataset.persistent!=='true'&&item.querySelector('.result-toast-copy')?.textContent===text)item.dismiss?.();return ack;}}
 if(!toastStack?.isConnected){toastStack=document.createElement('div');toastStack.id='shared-result-toast';toastStack.className='shared-result-toast-stack';toastStack.popover='manual';}
 const stack=toastStack,parent=[...document.querySelectorAll('dialog[open]')].filter(d=>!d.hasAttribute('data-closing')).at(-1)??document.body;
 if(toastOwner!==parent||!stack.isConnected){for(const n of [...stack.children])if(n.dataset.persistent!=='true')n.dismiss?.();releaseToastOwner?.();if(stack.matches(':popover-open'))stack.hidePopover();parent.append(stack);toastStack=stack;toastOwner=parent;
  if(parent!==document.body){const retain=()=>{for(const n of [...stack.children])if(n.dataset.persistent!=='true')n.dismiss?.();if(stack.children.length&&stack.parentElement===parent){document.body.append(stack);toastOwner=document.body;stack.showPopover();}};parent.addEventListener('close',retain,{once:true});releaseToastOwner=()=>parent.removeEventListener('close',retain);}
 }
 const effectiveStatus=['success','error','warning','info'].includes(status)?status:'info';const duplicate=[...stack.children].find(n=>!n.inert&&n.querySelector('.result-toast-copy')?.textContent===text&&n.dataset.status===effectiveStatus&&(n.dataset.persistent==='true')===persistent&&n.resultRetry===retry);if(duplicate&&!renew)return duplicate;
 if(error)dispatchEvent(new CustomEvent('career-safe-operation-error',{detail:{code:typeof code==='string'&&/^[a-z][a-z0-9_]{0,79}$/i.test(code)?code:'ui_operation_failed'}}));
 const toast=document.createElement('div');toast.className='shared-result-toast';toast.dataset.status=effectiveStatus;toast.setAttribute('role',error?'alert':'status');
 const dot=document.createElement('span');dot.className='result-toast-dot';dot.setAttribute('aria-hidden','true');const copy=document.createElement('span');copy.className='result-toast-copy';copy.textContent=text;toast.append(dot,copy);
 if(retry){const again=document.createElement('button');again.type='button';again.dataset.toastRetry='';again.textContent=retryLabel;again.onclick=async()=>{again.disabled=true;again.setAttribute('aria-busy','true');try{await retry();}catch(e){showResultToast(e.message,{error:true,retry,retryLabel,persistent:true});}finally{again.disabled=false;again.removeAttribute('aria-busy');}};toast.append(again);}
 const returnTarget=focused??document.activeElement;
 const remove=()=>{
   toast.remove();
   if(stack.children.length||stack!==toastStack)return;
   releaseToastOwner?.();releaseToastOwner=null;
   if(stack.matches(':popover-open'))stack.hidePopover();
   stack.remove();toastStack=null;toastOwner=null;
 };
 let timer;
 const dismiss=()=>{
   if(toast.inert)return;
   clearTimeout(timer);
   if(toast.contains(document.activeElement)&&returnTarget?.isConnected&&!stack.contains(returnTarget))returnTarget.focus({preventScroll:true});
   toast.inert=true;
   toast.style.pointerEvents='none';
   if(!toast.isConnected||reducedSurfaceMotion()||!toast.animate){remove();return;}
   const style=getComputedStyle(toast),gap=parseFloat(getComputedStyle(stack).rowGap)||0;
   const motion=toast.animate([
     {opacity:style.opacity,transform:style.transform,marginBlockEnd:'0px'},
     {opacity:0,transform:'translateY(-4px)',marginBlockEnd:-(toast.offsetHeight+gap)+'px'}
   ],{duration:150,easing:'ease-out',fill:'forwards'});
   motion.finished.then(remove,remove);
 };
 toast.dismiss=dismiss;toast.resultRetry=retry;
 if(persistent){toast.dataset.persistent='true';if(dismissible){const close=document.createElement('button');close.type='button';close.textContent='×';close.setAttribute('aria-label',error?'关闭错误提示':'关闭提示');close.className='result-toast-dismiss';close.onclick=dismiss;toast.append(close);}}
 // The last toast can dispose of its stack synchronously with reduced motion.
 stack.append(toast);duplicate?.dismiss();if(!stack.matches(':popover-open'))stack.showPopover();
 if(!persistent)timer=setTimeout(dismiss,2000+(reducedSurfaceMotion()?0:320));
 return toast;
}

// These embedded lists own their scroll area. Keep the footer in normal flow
// even when invisible, so revealing it cannot move the bottom threshold.
export function pagerAtListEnd(port,nav,{refocus=false,allowTrailingPadding=false}={}){
 port.tabIndex=0;
 // Fractional scroll offsets can leave an apparently bottomed-out scrollbar
 // with only the navigation's decorative padding below the viewport.
 let tolerance=1;
 const update=()=>{
  const end=port.clientHeight>0 && port.scrollHeight-port.clientHeight-port.scrollTop<=tolerance;
  if(!end&&nav.contains(document.activeElement))port.focus({preventScroll:true});
  nav.inert=!end;
  nav.style.visibility=end?'visible':'hidden';
 };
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
   (e.key==='End'?nav.querySelector('button:enabled'):port)?.focus({preventScroll:true});
  }else if(e.key==='Tab'&&nav.inert){
   const stops=[...port.querySelectorAll('a[href],button:enabled,[tabindex="0"]')].filter(n=>!nav.contains(n)&&n.getClientRects().length);
   if(e.target===(stops.at(-1)??port)){
    e.preventDefault();move(true);nav.querySelector('button:enabled')?.focus({preventScroll:true});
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
