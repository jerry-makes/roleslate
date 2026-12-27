import type {Entry, Move} from '../../app/public/agent-scenes.mjs';

interface Drag {
  id:number;
  events:AbortController;
  group:HTMLElement;
  row:HTMLElement;
  section:HTMLElement;
  paddingBottom:number;
  bottomGutter:number;
  originalNext:Element|null;
  x:number;
  y:number;
  startX:number;
  startY:number;
  offset:number;
  dragging:boolean;
  focused?:Element|null;
  time?:number;
  hold?:ReturnType<typeof setTimeout>;
}
type Actions = {canMove():boolean;commit(move:Move):Promise<void>};
type Layout = {hasPinned:boolean;animatePins:boolean;allowMotion:boolean};

export function agentHistoryMotion(reducedSurfaceMotion:()=>boolean) {
  const easing='cubic-bezier(.2,.75,.25,1)';
  const shifts=new WeakMap<HTMLElement,Animation>();
  const rowsIn=(group?:Element|null)=>[...(group?.children??[])].filter((row):row is HTMLElement=>row.hasAttribute('data-session'));
  const groupIn=(list:HTMLElement,group:Move['group'])=>list.querySelector<HTMLElement>('[data-history-group="'+group+'"]');

  function slideRow(row:HTMLElement,offset:number,duration=165){
   if(Math.abs(offset)<.75)return;
   const animation=row.animate([{transform:'translateY('+offset+'px)'},{transform:'none'}],{duration,easing});
   shifts.set(row,animation);
   animation.onfinish=()=>{if(shifts.get(row)===animation)shifts.delete(row);};
  }

  function rearrange(rows:HTMLElement[],change:()=>void){
   const motion=!reducedSurfaceMotion();
   const before=motion?rows.map(row=>row.getBoundingClientRect().top):[];
   for(const row of rows)shifts.get(row)?.cancel();
   change();
   if(motion){
    const after=rows.map(row=>row.getBoundingClientRect().top);
    rows.forEach((row,index)=>slideRow(row,before[index]-after[index]));
   }
  }

  function insert(row:HTMLElement,before:Element|null){
   if(row.nextElementSibling===before)return;
   const group=row.parentElement! as HTMLElement & {moveBefore?(row:Node,before:Node|null):void};
   if(group.moveBefore)group.moveBefore(row,before);
   else group.insertBefore(row,before);
  }

  function restoreFocus(list:HTMLElement,focused?:Element|null){
   if(focused&&list.contains(focused)&&document.activeElement!==focused)(focused as HTMLElement).focus({preventScroll:true});
  }

  function moveFor(row:HTMLElement,anchor:HTMLElement,group:HTMLElement,position:Move['position']):Move {
   return {sessionId:row.dataset.session!, anchorId:anchor.dataset.session!,
    group:group.dataset.historyGroup as Move['group'], position};
  }

  function installAgentHistoryOrder(list:HTMLElement,{canMove,commit}:Actions){
   let pointer:Drag|null=null,frame=0,consumeClick:AbortController|null=null;
   // Offset layout ignores both the dragged row's visual lift and its neighbors' animations.
   const listTop=()=>list.getBoundingClientRect().top+list.clientTop-list.scrollTop;
   const centerOf=(row:HTMLElement)=>row.offsetTop+row.offsetHeight/2;
   function validDrop(state:Drag){
    const view=list.getBoundingClientRect(),group=state.section.getBoundingClientRect();
    const {x,y}=state;
    return x>=Math.max(view.left,group.left)&&x<Math.min(view.right,group.right)
     &&y>=Math.max(view.top,group.top)&&y<Math.min(view.bottom,group.bottom+state.bottomGutter);
   }
   function position(state:Drag){
    const base=listTop(),view=list.getBoundingClientRect(),section=state.section.getBoundingClientRect();
    const intended=state.y-state.offset;
    if(validDrop(state)){
     const center=intended+state.row.offsetHeight/2-base;
     const before=rowsIn(state.group).find(row=>row!==state.row&&center<centerOf(row))??null;
     if(before!==state.row.nextElementSibling){
      const siblings=rowsIn(state.group).filter(row=>row!==state.row);
      rearrange(siblings,()=>insert(state.row,before));
     }
    }
    const height=state.row.offsetHeight;
    const visibleTop=Math.max(view.top,Math.min(intended,view.bottom-height));
    const top=Math.max(section.top,Math.min(visibleTop,section.bottom-height));
    state.row.style.transform='translateY('+(top-base-state.row.offsetTop)+'px)';
   }
   function schedule(){
    if(!frame)frame=requestAnimationFrame(tick);
   }
   function tick(now:number){
    frame=0;
    const state=pointer;
    if(!state?.dragging)return;
    const view=list.getBoundingClientRect(),zone=Math.min(44,view.height/4);
    const fromEdge=state.y<view.top+zone?(state.y-view.top-zone)/zone
      :state.y>view.bottom-zone?(state.y-view.bottom+zone)/zone:0;
    const start=list.scrollTop,last=list.lastElementChild as HTMLElement;
    // Painted transforms can expand scrollHeight. Scroll only to the end of the layout.
    const limit=Math.max(0,last.offsetTop+last.offsetHeight+state.paddingBottom-list.clientHeight);
    const delta=fromEdge&&validDrop(state)?fromEdge*Math.min(32,now-(state.time??now-16))*.84:0;
    if(delta||start>limit)list.scrollTop=Math.max(0,Math.min(limit,start+delta));
    state.time=now;
    position(state);
    if(start!==list.scrollTop)schedule();
   }
   function finish(save:boolean,event?:PointerEvent){
    const state=pointer;
    if(!state)return;
    pointer=null;
    state.events.abort();
    clearTimeout(state.hold);
    cancelAnimationFrame(frame);frame=0;
    if(!state.dragging)return;
    if(event){state.x=event.clientX;state.y=event.clientY;}
    const accepted=save&&canMove()&&validDrop(state);
    if(accepted)position(state);
    const before=state.row.nextElementSibling,changed=accepted&&before!==state.originalNext;
    const focused=state.focused;
    rearrange(rowsIn(state.group),()=>{
     if(!accepted)insert(state.row,state.originalNext);
     state.row.style.removeProperty('transform');
     state.row.removeAttribute('data-history-dragging');
    });
    list.removeAttribute('data-history-dragging');
    restoreFocus(list,focused);
    if(changed){
     const anchor=before??state.row.previousElementSibling;
     commit(moveFor(state.row,anchor as HTMLElement,state.group,before?'before':'after'));
    }
   }
   function nextPointer(event:PointerEvent){
    if(!event.isPrimary||event.button!==0||!canMove())return;
    consumeClick?.abort();consumeClick=null;
    const choose=(event.target as Element).closest<HTMLElement>('.agent-session-select'),row=choose?.closest<HTMLElement>('[data-session]');
    if(!row||rowsIn(row.parentElement).length<2)return;
    const events=new AbortController(),listen={capture:true,signal:events.signal};
    const {pointerId:id,clientX:x,clientY:y}=event,group=row.parentElement!,touch=event.pointerType==='touch';
    const section=row.closest<HTMLElement>('.agent-history-section')!;
    // The final list padding remains a drop target when edge scrolling reaches the end.
    const paddingBottom=parseFloat(getComputedStyle(list).paddingBottom);
    const bottomGutter=group.dataset.historyGroup==='pinned'&&groupIn(list,'recent')?0:paddingBottom;
    const state:Drag={id,events,group,row,section,paddingBottom,bottomGutter,originalNext:row.nextElementSibling,x,y,
     startX:x,startY:y,offset:y-row.getBoundingClientRect().top,dragging:false};
    pointer=state;
    function lift(){
     if(!canMove()||!state.row.isConnected){finish(false);return;}
     state.dragging=true;
     state.focused=list.contains(document.activeElement)?document.activeElement:null;
     shifts.get(state.row)?.cancel();
     list.setPointerCapture(id);
     state.row.setAttribute('data-history-dragging','');
     list.setAttribute('data-history-dragging','');
     // After lifting, the release cannot be a conversation click, including after Escape.
     consumeClick=new AbortController();
     const signal=consumeClick.signal;
     document.addEventListener('click',click=>{
      if(click.detail===0||(click as PointerEvent).pointerId!==id)return;
      click.preventDefault();click.stopImmediatePropagation();
      consumeClick?.abort();consumeClick=null;
     },{capture:true,signal});
     document.addEventListener('pointerdown',()=>{
      consumeClick?.abort();consumeClick=null;
     },{capture:true,once:true,signal});
     schedule();
    }
    if(touch){
     // A swipe still scrolls. Only a stationary hold takes ownership of the gesture.
     state.hold=setTimeout(lift,260);
     list.addEventListener('touchmove',event=>{if(state.dragging&&event.cancelable)event.preventDefault();},{...listen,passive:false});
     list.addEventListener('contextmenu',event=>{if(state.dragging)event.preventDefault();},listen);
    }
    document.addEventListener('pointermove',event=>{
     if(event.pointerId!==id)return;
     state.x=event.clientX;state.y=event.clientY;
     if(!state.dragging){
      if(Math.hypot(state.x-state.startX,state.y-state.startY)<6)return;
      if(touch){finish(false);return;}
      lift();
     }
     if(state.dragging){event.preventDefault();schedule();}
    },listen);
    document.addEventListener('pointerup',event=>{if(event.pointerId===id)finish(true,event);},listen);
    document.addEventListener('pointercancel',event=>{if(event.pointerId===id)finish(false);},listen);
    list.addEventListener('lostpointercapture',event=>{if(event.pointerId===id&&event.target===list)finish(false);},listen);
    list.addEventListener('scroll',()=>{if(state.dragging)schedule();},{passive:true,signal:events.signal});
    window.addEventListener('blur',()=>finish(false),{once:true,signal:events.signal});
    document.addEventListener('visibilitychange',()=>{if(document.hidden)finish(false);},listen);
    document.addEventListener('keydown',event=>{
     if(state.dragging&&event.key==='Escape'){
      event.preventDefault();event.stopPropagation();finish(false);
     }
    },listen);
   }
   list.addEventListener('pointerdown',nextPointer);
   list.addEventListener('keydown',event=>{
    if(!event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.isComposing||!canMove()||pointer)return;
    if(!['ArrowUp','ArrowDown'].includes(event.key))return;
    const choose=(event.target as Element).closest<HTMLElement>('.agent-session-select'),row=choose?.closest<HTMLElement>('[data-session]');
    const siblings=rowsIn(row?.parentElement);
    if(!row||siblings.length<2)return;
    event.preventDefault();
    const up=event.key==='ArrowUp',anchor=up?row.previousElementSibling:row.nextElementSibling;
    if(!anchor?.hasAttribute('data-session'))return;
    rearrange(siblings,()=>insert(row,up?anchor:anchor.nextElementSibling));
    restoreFocus(list,choose);
    choose!.scrollIntoView({block:'nearest'});
    commit(moveFor(row,anchor as HTMLElement,row.parentElement!,up?'before':'after'));
   });
   return {
    cancel(){finish(false);},
    synchronize(group:Move['group'],sessions:Entry[]){
     if(pointer)return;
     const parent=groupIn(list,group),rows=rowsIn(parent);
     if(!parent||rows.length!==sessions.length||rows.every((row,index)=>row.dataset.session===sessions[index].id))return;
     const byId=new Map(rows.map(row=>[row.dataset.session,row]));
     const focused=document.activeElement;
     rearrange(rows,()=>{
      let before:HTMLElement|null=null;
      for(let index=sessions.length-1;index>=0;index--){
       const row=byId.get(sessions[index].id)!;
       insert(row,before);before=row;
      }
     });
     restoreFocus(list,focused);
    }
   };
  }

  function replaceAgentHistory(list:HTMLElement,render:()=>void,{hasPinned,animatePins,allowMotion}:Layout){
   const slotSelector=':scope > .agent-history-pin-slot';
   const previous=list.querySelector<HTMLElement>(slotSelector);
   const animate=allowMotion&&!reducedSurfaceMotion()&&(animatePins||previous?.hasAttribute('data-pin-transition'));
   const firstHeight=animate&&previous?previous.getBoundingClientRect().height:0;
   const firstOpacity=animate&&previous?Number(getComputedStyle(previous).opacity):0;
   const oldRecent=groupIn(list,'recent');
   const oldTop=animate&&oldRecent?oldRecent.getBoundingClientRect().top:0;
   const before=new Map(animate?rowsIn(oldRecent).map(row=>[row.dataset.session,row.getBoundingClientRect().top-oldTop]):[]);
   const exiting=animate&&!hasPinned&&firstHeight>.5?previous!.cloneNode(true) as HTMLElement:null;
   if(exiting){
    exiting.inert=true;exiting.setAttribute('aria-hidden','true');
    for(const element of exiting.querySelectorAll('[id],[data-session],[data-history-group],details[open]')){
     for(const attr of ['id','data-session','data-history-group','open'])element.removeAttribute(attr);
    }
   }
   render();
   const next=list.querySelector<HTMLElement>(slotSelector);
   if(exiting)list.prepend(exiting);
   const slot=next??exiting;
   if(!animate||!slot)return;
   const height=exiting?0:slot.getBoundingClientRect().height,duration=240;
   slot.setAttribute('data-pin-transition','');
   const transition=slot.animate([{height:firstHeight+'px',opacity:firstOpacity},{height:height+'px',opacity:exiting?0:1}],{duration,easing,fill:'both'});
   transition.onfinish=()=>{
    if(exiting)slot.remove();
    else {slot.removeAttribute('data-pin-transition');transition.cancel();}
   };
   const recent=groupIn(list,'recent'),top=recent?.getBoundingClientRect().top;
   for(const row of rowsIn(recent)){
    const offset=before.get(row.dataset.session);
    if(offset!==undefined)slideRow(row,offset-(row.getBoundingClientRect().top-top!),duration);
    else if(exiting)row.animate([{opacity:0},{opacity:1}],{duration,easing});
   }
  }
  return {installAgentHistoryOrder,replaceAgentHistory};
}
