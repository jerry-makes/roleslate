import {visible,releaseDock} from './RoadmapRegion';
import type {createRoadmapMap} from './RoadmapMap';
import type {roadmapLayout} from './RoadmapLayout';

interface InputHost {
  readonly surface:HTMLElement|null;
  readonly anchor:HTMLElement;
  readonly controls:HTMLElement;
  readonly map:ReturnType<typeof createRoadmapMap>|null;
  readonly turn:number;
  readonly active:boolean;
  readonly busy:boolean;
  readonly mapPreview:boolean;
  readonly cancelLaunch?:(()=>Promise<void>)|null;
  layout:ReturnType<typeof roadmapLayout>;
  inPractice:boolean;
  pressKey:string;
  closeMapPreview():void;
  finish():void;
  next():void;
  back():void;
  onLeave():void;
  releasePrepared():void;
  bindLauncher():void;
}

type Press={turn:number;area:string;x:number;y:number};
type LastPress=Omit<Press,'turn'>&{at:number};
type InputEvent=Event & Partial<Pick<PointerEvent,'pointerId'|'isPrimary'> & Pick<KeyboardEvent,'key'>>;

function wheelAmount(event:WheelEvent,scroller:Element){
  return event.deltaY*(event.deltaMode===1?17:event.deltaMode===2?scroller.clientHeight:1);
}

function block(event:Event){
  event.preventDefault();
  event.stopImmediatePropagation();
}

export function installRoadmapInput(host:InputHost){
 const {layout,pressKey,inPractice,closeMapPreview,finish,back,next}=host;
 const {requestLayout,clearWatch}=layout;
 let press:Press|null=null;
 // The simulated click is intentionally untrusted. Real input must not reach the
 // application or become a backdrop advance while the tutorial changes surfaces.
 const lockedPointers=new Set<number|undefined>();let compatPointer:number|undefined;
 function guardTransitionInput(event:InputEvent){
   if(!event.isTrusted)return;
   const rescue=host.surface?.querySelector<HTMLButtonElement>('.roadmap-recovery button');
   if(rescue&&visible(rescue)){
     if(event.type==='keydown'&&event.key==='Tab'){
       block(event);rescue.focus();return;
     }
     if(event.target===rescue)return;
   }
   const locked=!!host.surface&&host.busy;
   // Compatibility mouse events have no pointerId, but follow the same press.
   const id=event.pointerId??(event instanceof MouseEvent?compatPointer:undefined);
   if(event.type==='pointerdown'){
     if(event.isPrimary)compatPointer=id;
     if(locked)lockedPointers.add(id);else lockedPointers.delete(id);
   }
   const startedLocked=id!==undefined&&lockedPointers.has(id);
   // Stop a held press even if the new card appeared before its release/click.
   if(event.type==='pointercancel'||event.type==='click'||event.type==='auxclick'||event.type==='contextmenu')lockedPointers.delete(id);
   if(!locked&&!startedLocked)return;
   if(event.type==='keydown'&&event.key==='Escape'){
     if(host.cancelLaunch){block(event);void host.cancelLaunch().catch(()=>{})}
     return;
   }
   block(event);
 }
 for(const type of ['pointerdown','pointerup','pointercancel','mousedown','mouseup','click','auxclick','dblclick','contextmenu','keydown','keyup']){
   window.addEventListener(type,guardTransitionInput,true);
 }
 host.bindLauncher();
 function resizeTour(){if(!layout.committed||host.busy)return;releaseDock();requestLayout()}
 window.addEventListener('resize',resizeTour);visualViewport?.addEventListener('resize',resizeTour);document.addEventListener('scroll',requestLayout,true);
 window.addEventListener('wheel',event=>{
   if(!host.surface||!layout.committed||host.busy||host.mapPreview||event.ctrlKey||Math.abs(event.deltaY)<=Math.abs(event.deltaX))return;
   const nav=document.getElementById('shell-navigation'),area=hit(event);
   if(inPractice&&document.documentElement.hasAttribute('data-rail-workspace')&&area==='mask'&&nav&&visible(nav)){
     const rect=nav.getBoundingClientRect();
     if(event.clientX>=rect.left&&event.clientX<=rect.right&&event.clientY>=rect.top&&event.clientY<=rect.bottom){
       event.preventDefault();
       nav.scrollTop+=wheelAmount(event,nav);
       return;
     }
   }
   if(area!=='protected')return;
   if(!host.anchor.dataset.bounds)return;
   const bounds=host.anchor.getBoundingClientRect();
   if(event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom)return;
   const candidates=new Set<Element>();
   for(const e of document.elementsFromPoint(event.clientX,event.clientY)){
     if(host.surface.contains(e)||!layout.regions.some(r=>r===e||r.contains(e)))continue;
     for(let p:Element|null=e;p&&p!==document.body;p=p.parentElement)candidates.add(p);
   }
   for(const region of layout.regions)for(let p:Element|null=region;p&&p!==document.body;p=p.parentElement)candidates.add(p);
   const scroller=[...candidates].find(e=>/auto|scroll/.test(getComputedStyle(e).overflowY)&&e.scrollHeight>e.clientHeight+1&&(event.deltaY>0?e.scrollTop+e.clientHeight<e.scrollHeight-1:e.scrollTop>0));
   if(!scroller)return;
   event.preventDefault();
   const amount=wheelAmount(event,scroller);
   scroller.scrollBy({top:amount,behavior:'instant'});
 },{capture:true,passive:false});
 function hit(event:MouseEvent){
   if((event.target as Element).closest?.('.roadmap-recovery button'))return 'controls';
   if(host.controls&&!host.controls.inert&&event.composedPath().includes(host.controls))return 'controls';
   if(host.map?.isNode(event.target as Element))return 'map-node';
   const inside=(el:Element|null,pad=0)=>{if(!el?.isConnected||(el!==host.anchor&&!visible(el)))return false;const b=el.getBoundingClientRect();if(!b.width||!b.height)return false;return event.clientX>=b.left-pad&&event.clientX<=b.right+pad&&event.clientY>=b.top-pad&&event.clientY<=b.bottom+pad};
   return inside(host.anchor,6)||inside(document.querySelector('.roadmap-card'))?'protected':'mask';
 }
 window.addEventListener('pointermove',event=>{
   if(!host.surface||!host.active||host.busy||host.mapPreview)return;
   const area=hit(event);if(host.surface.dataset.pointer!==area)host.surface.dataset.pointer=area;
 },true);
 window.addEventListener('pointerdown',event=>{
   if(!host.active||!event.isTrusted||host.mapPreview)return;
   const area=hit(event);press={turn:host.turn,area,x:event.clientX,y:event.clientY};
   if(area==='controls'&&!(event.target as Element).closest('button')){block(event);return}
   if(area!=='controls'&&area!=='map-node'){block(event)}
 },true);
 window.addEventListener('click',event=>{
   if(!host.active||!event.isTrusted)return;
   if(host.mapPreview){
     if(!host.map!.contains(event.target as Node)){block(event);closeMapPreview()}
     return;
   }
   const area=hit(event);
   if(area==='map-node')return;
   let lastPress:LastPress|null=null;try{lastPress=JSON.parse(sessionStorage.getItem(pressKey)!) }catch{}
   const repeated=lastPress&&Date.now()-lastPress.at<450&&Math.hypot(lastPress.x-event.clientX,lastPress.y-event.clientY)<9;
   const remember=()=>sessionStorage.setItem(pressKey,JSON.stringify({at:Date.now(),x:event.clientX,y:event.clientY,area}));
   if(area==='controls'){
     const button=(event.target as Element).closest('button');
     if(!button){block(event);return}
     if(!event.detail)return;
     // Ignore a repeated backdrop press that lands on a newly arrived card; theme toggles are safe to repeat.
     if((event.detail>1&&!button.matches('.roadmap-theme-toggle'))||repeated&&lastPress?.area==='mask'){block(event);return}
     remember();return;
   }
   block(event);
   const previous=press;press=null;
   if(host.busy||layout.committed?.step.final||event.button!==0||event.detail>1||hit(event)!=='mask'||previous?.area!=='mask'||previous.turn!==host.turn)return;
   if(Math.hypot(previous.x-event.clientX,previous.y-event.clientY)>8)return;
   if(repeated)return;
   remember();next();
 },true);
 window.addEventListener('keydown',event=>{
   if(!host.active||event.altKey||event.ctrlKey||event.metaKey)return;
   if(host.mapPreview&&event.key!=='Tab'){
     if(['Escape','ArrowLeft','ArrowRight'].includes(event.key)){
       block(event);
       if(event.key==='Escape')closeMapPreview();
     }
     return;
   }
   if(event.key==='Tab'&&(host.mapPreview||host.controls&&!host.controls.inert)){
     const buttons=[...(host.mapPreview?[]:[...host.controls.querySelectorAll('button')]),...(host.map?.focusItems()??[])].filter(visible);
     if(!buttons.length)return;block(event);
     const index=buttons.indexOf(document.activeElement as HTMLButtonElement);buttons[(index+(event.shiftKey?-1:1)+buttons.length)%buttons.length].focus();return;
   }
   const actions:Record<string,(()=>void)|null>={Escape:finish,ArrowLeft:back,ArrowRight:layout.committed?.step.final?null:next};
   const action=actions[event.key];
   if(action){block(event);action()}
 },true);
 window.addEventListener('pagehide',()=>{host.onLeave();lockedPointers.clear();clearWatch();host.releasePrepared()},{once:true});
 window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
 return {resetPress(){press=null}};
}
