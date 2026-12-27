import type {LessonStep as Step} from './RoadmapDemo';
import {lessonTargets as target} from './RoadmapDemo';
import {roadmapFrame as frame} from './RoadmapPointer';
import {insideViewport,panelBox,regionBox,separate,spotlight} from './RoadmapRegion';

type Card=HTMLElement & {layoutBox?:DOMRect};
type Placement={step:Step;geometry:string};
interface LayoutHost {
  readonly surface:HTMLElement;
  readonly anchor:HTMLElement;
  readonly controls:Card;
  readonly busy:boolean;
  readonly mapPreview:boolean;
  reducedSurfaceMotion():boolean;
  updateMap():void;
  show():Promise<void>;
  cover():void;
  veil(value:boolean):void;
}

export function roadmapLayout(host:LayoutHost){
 const {updateMap,show,cover,veil,reducedSurfaceMotion}=host;
 let regions:HTMLElement[]=[];
 let committed:Placement|null=null,lastPanel:number[]|null=null,panelMotion:Animation|undefined;
 let resizeWatch:ResizeObserver|undefined,contentWatch:MutationObserver|undefined;
 let quietTimer:number|undefined,geometryFrame=0,revision=0;
 function pauseLayout(){
   clearTimeout(quietTimer);revision++;
 }
 function clearWatch(){
   resizeWatch?.disconnect();contentWatch?.disconnect();cancelAnimationFrame(geometryFrame);
   pauseLayout();
 }
 function clearRegion(){
   for(const el of regions)el.removeAttribute('data-roadmap-region');
   regions=[];
 }
 function setRegions(nodes:HTMLElement[]){
   clearRegion();regions=nodes;
   for(const el of nodes)el.dataset.roadmapRegion='';
 }
 function position(card:Card,rect:DOMRect,hole:DOMRect|null,move:boolean){
   const from=lastPanel;lastPanel=[rect.x,rect.y];
   card.layoutBox=rect;
   card.style.setProperty('--roadmap-x',rect.x+'px');card.style.setProperty('--roadmap-y',rect.y+'px');
   if(!move||!from||reducedSurfaceMotion()||(from[0]===rect.x&&from[1]===rect.y))return;
   const start=new DOMRect(from[0],from[1],rect.width,rect.height);
   const left=Math.min(start.left,rect.left),top=Math.min(start.top,rect.top);
   const swept=new DOMRect(left,top,Math.max(start.right,rect.right)-left,Math.max(start.bottom,rect.bottom)-top);
   // If a straight move would cross the new spotlight, enter from its final side instead.
   const pathSafe=insideViewport(start)&&separate(swept,hole);
   let dx=from[0]-rect.x,dy=from[1]-rect.y;
   if(!pathSafe){
     const factor=6/Math.max(Math.abs(dx),Math.abs(dy),6);dx*=factor;dy*=factor;
     if(!separate(new DOMRect(rect.x+dx,rect.y+dy,rect.width,rect.height),hole))dx=dy=0;
   }
   if(dx||dy)panelMotion=card.animate([{transform:'translate('+dx+'px,'+dy+'px)'},{transform:'none'}],{duration:160,easing:'ease-out'});
 }
 const sameNodes=(a:HTMLElement[],b:HTMLElement[])=>a.length===b.length&&a.every((e,i)=>e===b[i]);
 function signature(box:DOMRect|null){
   return box?[box.x,box.y,box.width,box.height].map(n=>Math.round(n)).join(','):'empty';
 }
 async function settle(step:Step,card:Card,valid:()=>boolean,missing=false){
   let before='',prior:HTMLElement[]=[],since=performance.now(),frames=0;
   while(valid()){
     const nodes=missing?[]:target(step),hole=regionBox(nodes);
     if(!missing&&!hole)return null;
     const rect=panelBox(card,hole,step.final?null:lastPanel),actual=regionBox(nodes);
     const key=signature(actual)+'/'+signature(rect)+'/'+innerWidth+'/'+innerHeight;
     if(key!==before||!sameNodes(prior,nodes)){before=key;prior=nodes;since=performance.now();frames=0}
     else if(++frames>=3&&performance.now()-since>=100&&
       (missing||document.fonts.status!=='loading'&&!nodes.some(n=>n.closest('[aria-busy="true"]'))))return {nodes,hole:actual,rect};
     await frame();
   }
   return null;
 }
 function watch(step:Step){
   // CSS motion and sticky positioning can move a target without a DOM or size change.
    const track=()=>{
      if(!host.busy&&!host.mapPreview&&committed?.step===step&&!step.final&&host.controls.dataset.target!=='unavailable'){
        const box=regionBox(regions),key=signature(box);
        if(key!==committed.geometry){
          spotlight(host.surface,host.anchor,box);committed.geometry=key;
          requestLayout();
        }
      }
      geometryFrame=requestAnimationFrame(track);
    };
    geometryFrame=requestAnimationFrame(track);
    const content=document.getElementById('main-scroll')??document.querySelector('main');
   resizeWatch=new ResizeObserver(requestLayout);
   if(content)resizeWatch.observe(content);
   for(const el of regions)resizeWatch.observe(el);
   if(content){
     // The surface lives inside a demo dialog. Its own map and button updates
     // must not schedule another layout while the panel is moving.
     contentWatch=new MutationObserver(records=>{
       if(records.some(record=>!host.surface?.contains(record.target)))requestLayout();
     });
     contentWatch.observe(content,{childList:true,subtree:true,attributes:true,attributeFilter:['class','style','hidden','aria-busy','data-read-state']});
   }
 }
 function requestLayout(){
   if(!committed||host.busy||host.mapPreview||!host.surface)return;
   if(committed.step.final){position(host.controls,panelBox(host.controls,null,null),null,false);updateMap();return}
   if(committed.step.poolState!==undefined&&committed.step.poolState!==(document.getElementById('opportunity-app')?.dataset.readState??'')){
     void show();return;
   }
   const nodes=target(committed.step),box=regionBox(nodes);
   // Resize and zoom must never leave the previously settled coordinates off-screen.
   const priorBox=host.controls.getBoundingClientRect();
   if(!insideViewport(priorBox)||!separate(priorBox,box)){
     panelMotion?.cancel();
     const rect=panelBox(host.controls,box,null),hole=regionBox(nodes);
     position(host.controls,rect,hole,false);
     spotlight(host.surface,host.anchor,hole);committed.geometry=signature(hole);updateMap();
   }
   if(box&&host.surface.hasAttribute('data-covered')&&host.controls.dataset.target!=='unavailable'){
     // A resize can briefly leave no target. A later good box must lift that provisional curtain.
     spotlight(host.surface,host.anchor,regionBox(nodes));delete host.surface.dataset.covered;veil(false);
   }
   if(!box&&host.controls.dataset.target!=='unavailable')cover();
   else if(host.controls.dataset.target==='unavailable'){
     if(box&&document.fonts.status!=='loading'&&!nodes.some(n=>n.closest('[aria-busy="true"]')))void show();
     return;
   }
   const gen=++revision;clearTimeout(quietTimer);
   quietTimer=window.setTimeout(async()=>{
     if(gen!==revision||host.busy)return;
     if(!box){if(host.controls.dataset.target!=='unavailable')void show();return}
     const valid=()=>gen===revision&&!host.busy&&!!host.surface;
     const result=await settle(committed!.step,host.controls,valid);
     if(!result||!valid())return;
     setRegions(result.nodes);for(const el of regions)resizeWatch?.observe(el);
     spotlight(host.surface,host.anchor,result.hole);committed!.geometry=signature(result.hole);position(host.controls,result.rect,result.hole,true);updateMap();
     delete host.surface.dataset.covered;veil(false);
   },70);
 }

 return {
   clearRegion,clearWatch,pauseLayout,requestLayout,position,settle,
   get regions(){return regions;},
   get committed(){return committed;},
   get lastPanel(){return lastPanel;},
   set lastPanel(value:number[]|null){lastPanel=value;},
   resetPanel(){committed=null;lastPanel=null;},
   cancelMotion(){panelMotion?.cancel();},
   setRegions,
   commit(step:Step,hole:DOMRect|null){committed={step,geometry:signature(hole)};},
   watch,
 };
}
