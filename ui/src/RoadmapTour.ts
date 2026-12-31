import {roadmapLesson,roadmapWelcome,removeRoadmapCard} from './RoadmapCards';
import {installRoadmapInput} from './RoadmapInput';
import {roadmapLayout} from './RoadmapLayout';
import {lessonTargets as target,roadmapPreparation} from './RoadmapDemo';
import type {LessonStep} from './RoadmapDemo';
import {roadmapFrame as frame} from './RoadmapPointer';
import {visible,regionBox,panelBox,spotlight,releaseDock} from './RoadmapRegion';
import type {createRoadmapMap} from './RoadmapMap';
import type {playRoadmapClick} from './RoadmapPointer';
import type {TourPosition} from '../../app/public/roadmap-steps.mjs';

type Done=()=>void;
type Operation=()=>Promise<{ok:boolean}>;
type AnimationExit=Promise<Animation|void>|undefined;
type Card=HTMLElement & {layoutBox?:DOMRect};
type DemoClick=Parameters<typeof playRoadmapClick>[0];
export interface TourSession {
  seen?:boolean;
  markSeen():Promise<unknown>;
  practice?:{enter:Operation;leave:Operation};
}

export type RoadmapGlobal = {
  desktopAPI?:{roadmap?:TourSession};
  ensureRoadmapSurface(exit?:Done|null):HTMLElement;
};

interface TourHost {
  steps:typeof import('../../app/public/roadmap-steps.mjs');
  createMap(saved:unknown,close:Done,open:(id:string)=>void):ReturnType<typeof createRoadmapMap>;
  showDemoClick(options:DemoClick):ReturnType<typeof playRoadmapClick>;
  beginTourVisit:Done;
  finishTourVisit:Done;
  reducedSurfaceMotion:()=>boolean;
  areaPath(path:string):string;
  ensureSurface(exit:Done|null):HTMLElement;
  inPractice:boolean;
  session():TourSession|undefined;
  loadTabs:Parameters<typeof roadmapPreparation>[0]['loadTabs'];
  loadPageTour():Promise<{installPageTour:Done}>;
  loadToast():Promise<{showResultToast(message:string,options:{status:'info'}):void}>;
}

export async function mountRoadmap(host:TourHost){
 const {createMap,showDemoClick,inPractice,beginTourVisit,finishTourVisit,reducedSurfaceMotion}=host;
 const {
   chapterForPath,chapters,entryForNode,advanceTrail,canResume,enterBranch,visitNode,visitedNodes,
   resumeTutorialStep,spine,stepOf,trailForChapter
 }=host.steps;
 const readyTargets:Record<string,string|undefined>={'job-tab':'.mj-tabs,.time-job-lists .ui-empty',history:'#agent-history-toggle',runs:'#automation-view-tab-history',import:'[data-book-action="import"]',stage:'.job-stage-flow,.time-job-lists .ui-empty','applied-filter':'.round2-job-stages [data-job-status=applied]'};
 const runKey='acceptance-roadmap-run-v1',seenKey='acceptance-roadmap-seen-v1';
 const positionKey='acceptance-roadmap-position-v1';
 const routeKey='acceptance-roadmap-route-v1', hiddenKey='acceptance-roadmap-map-hidden-v1', pressKey='acceptance-roadmap-overlay-press-v1';
 const veil=(on:boolean)=>document.documentElement.toggleAttribute('data-roadmap-pending',on);
 const here=()=>location.pathname;
 const returningKey='roadmap-welcome-return';
 function restore():TourPosition[]{
  try{
   const trail=JSON.parse(sessionStorage.getItem(runKey)!);
   if(canResume(trail,destination=>destination===here()||
      (sessionStorage.getItem(routeKey)===here()&&host.areaPath(destination)===here())))return trail;
 }catch{}
  sessionStorage.removeItem(runKey);return [];
}
 const entry=document.getElementById('page-tour');if(!entry)return;
 const launcher=entry;
 const routeChapter=chapterForPath(here());
 // A direct visit to Single analysis keeps its existing page tutorial.
 if(!routeChapter||routeChapter==='single'){
   (await host.loadPageTour()).installPageTour();
   if(!routeChapter||!restore().length)return;
 }else{
   launcher.hidden=false;launcher.title='新手路线图';launcher.setAttribute('aria-label','新手路线图');
 }
 document.documentElement.dataset.roadmapManaged='';
 const panelKey='acceptance-roadmap-panel-position-v1',branchesKey='acceptance-roadmap-visited-branches-v1';
 let surface:HTMLElement|null=null,anchor:HTMLElement|null=null,controls:Card|null=null;
 let map:ReturnType<typeof createMap>|null=null;
 let prepared:Done|null=null,opener:HTMLElement|undefined,welcomeCard:HTMLElement|null=null;
 let cancelLaunch:(()=>Promise<void>)|null=null;
 const practice=host.session()?.practice;
  let turn=0,busy=false;
 let closing=false,mapPreview=false;
 // The host attaches these as a pair before starting a demo. A ticket
 // check excludes stale callbacks after cancellation and teardown.
 const activeSurface=()=>surface!;
 const activeAnchor=()=>anchor!;
 const activeControls=()=>controls!;
 const layout=roadmapLayout({
   get surface(){return activeSurface()},get anchor(){return activeAnchor()},get controls(){return activeControls()},
   get busy(){return busy},get mapPreview(){return mapPreview},
   updateMap,show,cover,veil,reducedSurfaceMotion
 });
 const {clearRegion,clearWatch,requestLayout,settle,position}=layout;
 const leaving=new WeakMap<HTMLElement,NonNullable<AnimationExit>>();
 let trail=restore(),hiddenByUser=sessionStorage.getItem(hiddenKey)==='1';
 const branchIds=new Set(Object.values(chapters).map(ch=>ch.branch).filter((id):id is string=>!!id));
 const visitedBranches=new Set<string>();
 if(trail.length){
   try{for(const id of JSON.parse(sessionStorage.getItem(branchesKey)!)??[])if(branchIds.has(id))visitedBranches.add(id)}catch{}
 }
 function savedPoint(key:string):number[]|null{
   try{const p=JSON.parse(sessionStorage.getItem(key)!);if(Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))return p}catch{}
   return null;
 }
 function setBusy(value:boolean){
   busy=value;surface?.toggleAttribute('data-input-locked',value);
   if(value)input.resetPress();
 }
 function ensureSurface(exit:Done|null=trail.length?finish:null){
   surface=host.ensureSurface(exit);surface.toggleAttribute('data-input-locked',busy);
   if(!anchor){anchor=document.createElement('div');anchor.className='roadmap-region';anchor.setAttribute('aria-hidden','true');surface.append(anchor)}
 }
 function cover(){
   if(!surface)return;
   spotlight(activeSurface(),activeAnchor(),null);activeSurface().dataset.covered='';veil(true);
 }
 function fadeOut(card:HTMLElement|null):AnimationExit{
   if(!card||reducedSurfaceMotion()||getComputedStyle(card).visibility==='hidden')return;
   if(leaving.has(card))return leaving.get(card);
   const opacity=getComputedStyle(card).opacity;
   for(const animation of card.getAnimations())if((animation.effect as KeyframeEffect|null)?.getKeyframes().some(key=>key.opacity!==undefined))animation.cancel();
   card.dataset.leaving='';
   card.inert=true;
   const animation=card.animate([{opacity},{opacity:0}],{duration:135,easing:'ease-in',fill:'forwards'});
   const done=animation.finished.catch(()=>{});
   leaving.set(card,done);return done;
 }
 function finish(){
   if(closing)return;
   closing=true;setBusy(true);++turn;clearWatch();
   closeMapPreview(false);
   const exit=fadeOut(controls);
   const end=()=>{
     if(!inPractice){cleanup();return}
     releasePrepared();cover();
     void practice!.leave().then(result=>{if(!result?.ok)throw Error()}).catch(()=>{
       closing=false;setBusy(false);void show();
     });
   };
   if(exit)void exit.then(end);else end();
 }
 function cleanup(){
   closing=false;setBusy(false);trail=[];clearRegion();layout.cancelMotion();
   visitedBranches.clear();releasePrepared();
   for(const key of [runKey,positionKey,routeKey,pressKey,panelKey,branchesKey])sessionStorage.removeItem(key);
   map?.destroy();map=null;surface?.remove();removeRoadmapCard(controls);surface=null;anchor=null;controls=null;layout.resetPanel();
   releaseDock();veil(false);finishTourVisit();
   (opener?.isConnected?opener:launcher).focus({preventScroll:true});
 }
 const persist=(path:string)=>{sessionStorage.setItem(routeKey,path);sessionStorage.setItem(runKey,JSON.stringify(trail))};
 function markSeen(){
   if(localStorage.getItem(seenKey)==='1')return;
   localStorage.setItem(seenKey,'1');void host.session()?.markSeen().catch(()=>{});
 }
 function jump(){
   const path=chapters[trail.at(-1)!.chapter].path;persist(path);
   if(path!==here()){
     const position=map?.position();if(position)sessionStorage.setItem(positionKey,JSON.stringify(position));
     if(layout.lastPanel)sessionStorage.setItem(panelKey,JSON.stringify(layout.lastPanel));
     ensureSurface();setBusy(true);clearWatch();
     const ticket=++turn,exit=fadeOut(controls);
     cover();
     void navigateChapter(path,ticket,exit);
     return
   }
   void show();
 }
 function childLink(path:string){
   if(!document.documentElement.hasAttribute('data-side-tree'))return null;
   return [...document.querySelectorAll<HTMLAnchorElement>('#shell-navigation a[data-leaf]')].find(a=>a.dataset.leaf===path);
 }
 function navigationLink(path:string){
   const direct=childLink(path)??[...document.querySelectorAll<HTMLAnchorElement>('#app-sidebar .area-button:not(.has-children)')]
     .find(a=>a.getAttribute('href')===path);
   if(direct)return visible(direct)?direct:null;
   return [...document.querySelectorAll<HTMLAnchorElement>('.local-nav a,.area-nav a,.dock-footer a,.nav-mega a,a.brand')]
     .find(a=>a.origin===location.origin&&a.pathname===path&&!a.search&&visible(a));
 }
 async function navigateChapter(path:string,ticket:number,exit:AnimationExit){
   if(exit)await exit;
   if(ticket!==turn)return;
   if(reducedSurfaceMotion()){location.assign(path);return}
   releasePrepared();clearRegion();releaseDock();cover();
   await frame();await frame();
   if(ticket!==turn)return;
   const areaPath=host.areaPath(path);
   let link=navigationLink(path),point;
   if(!link){
     const menu=document.getElementById('shell-menu-open');
     if(menu&&visible(menu)&&menu.getAttribute('aria-expanded')!=='true'){
       point=await demonstrate(menu,ticket);
       if(ticket!==turn)return;
       if(point){
         prepared=()=>{if(menu.getAttribute('aria-expanded')==='true')menu.click()};
         await frame();
       }
     }
     link=navigationLink(path);
   }
   const baseLink=!link&&!childLink(path)&&areaPath!==here()&&areaPath!==path?navigationLink(areaPath):null;
   const nextPath=baseLink?areaPath:path;
   const open=()=>{persist(nextPath);location.assign(nextPath)};
   if(ticket!==turn)return;
   if(!link&&!baseLink){open();return}
   if(!await demonstrate(link||baseLink,ticket,point,null,open)&&ticket===turn){
     // A menu can move or replace its links while opening. Aim again at
     // the live entry rather than taking the user away mid-gesture.
     const live=navigationLink(nextPath);
     if(!live||!await demonstrate(live,ticket,point,null,open)){
       if(ticket===turn)open();
     }
   }
 }
 async function start(chapter:string){
   if(busy)return;
   if(practice&&!inPractice){
     // Don't navigate a live editor away from unsaved input just to show help.
     if(!welcomeCard&&!window.dispatchEvent(new Event('beforeunload',{cancelable:true}))){
       const {showResultToast}=await host.loadToast();
       // The navigation probe may have paused a pending autosave. We stayed on this page.
      window.dispatchEvent(new Event('career-navigation-stayed'));
      showResultToast('教程会切换到练习档案。请先保存当前修改，再从这里继续。',{status:'info'});return;
     }
     const oldWelcome=welcomeCard,ticket=++turn;
     const begin=oldWelcome?.querySelector<HTMLButtonElement>('.roadmap-next');
     const restoreLaunch=(failed:boolean)=>{
       if(ticket!==turn)return;
       ++turn;cancelLaunch=null;sessionStorage.removeItem(returningKey);
       delete activeSurface().dataset.starting;setBusy(false);
       if(oldWelcome){
         begin!.textContent='开始教程';oldWelcome.inert=false;oldWelcome.removeAttribute('aria-busy');
         if(failed)oldWelcome.querySelector('.driver-popover-description')!.textContent='教程暂时无法打开，请重试。';
         begin!.focus();
       }else{
         activeSurface().remove();surface=null;anchor=null;veil(false);launcher.focus({preventScroll:true});
       }
     };
     cancelLaunch=async()=>{
       if(!(await practice.leave())?.ok)throw Error('practice_leave_failed');
       // The main process has cancelled navigation. Don't wait for the
       // disposable seed to finish or let a late failure hide a new tour.
       restoreLaunch(false);
     };
     setBusy(true);ensureSurface(cancelLaunch);activeSurface().dataset.starting='';cover();
     if(oldWelcome){
       sessionStorage.setItem(returningKey,'1');begin!.textContent='正在准备…';
       oldWelcome.inert=true;oldWelcome.setAttribute('aria-busy','true');
     }
     void practice.enter().then(result=>{if(!result?.ok)restoreLaunch(true)},()=>restoreLaunch(true));
     return;
   }
   visitedBranches.clear();sessionStorage.removeItem(branchesKey);sessionStorage.removeItem(panelKey);layout.lastPanel=null;sessionStorage.removeItem(positionKey);sessionStorage.removeItem(pressKey);opener=launcher;trail=trailForChapter(chapter);if(!practice)markSeen();beginTourVisit();
   if(!reducedSurfaceMotion()){
     ensureSurface();activeSurface().dataset.enteringCover='';
     activeSurface().addEventListener('animationend',event=>{
       if(event.animationName==='roadmap-curtain-in')delete (event.currentTarget as HTMLElement).dataset.enteringCover;
     });
   }
   jump();
 }
 function welcome(){
   ensureSurface();cover();
   const {card,start:begin}=roadmapWelcome(skip,launchTutorial);
   welcomeCard=card;
   function skip(){
     if(busy||!welcomeCard)return;
     setBusy(true);markSeen();const end=()=>{welcomeCard=null;cleanup();removeRoadmapCard(card)};
     const exit=fadeOut(card);if(exit)void exit.then(end);else end();
   }
   function launchTutorial(){
     if(busy)return;
     if(practice&&!inPractice){start('home');return}
     setBusy(true);const enter=()=>{removeRoadmapCard(card);welcomeCard=null;setBusy(false);start('home')};
     const exit=fadeOut(card);if(exit)void exit.then(enter);else enter();
   }
   activeSurface().append(card);
   if(!reducedSurfaceMotion())card.animate([{opacity:0,translate:'0 5px'},{opacity:1,translate:'0 0'}],{duration:180,easing:'ease-out'});
   begin.focus({preventScroll:true});
 }
 function back(){if(busy||trail.length<=1)return;trail.pop();jump()}
 function next(){
   if(busy)return;
   if(advanceTrail(trail))jump();else finish();
 }
 function chooseMapNode(id:string){
   if(busy||!trail.length)return;
   const step=entryForNode(id);
   if(!step)return;
   closeMapPreview(false);
   if(visitNode(trail,step,branchIds))jump();
 }
 function branch(){if(!busy&&enterBranch(trail))jump()}
 function moveSurface(parent:HTMLElement){
   if(!surface)return;
   surface.hidePopover();
   if(surface.parentElement!==parent)parent.append(surface);
   surface.showPopover();
 }
 function releasePrepared(){
   const dispose=prepared;
   prepared=null;dispose?.();
 }
 function demonstrate(button:HTMLElement|null|undefined,ticket:number,from?:DemoClick['from'],spot?:string|null,activate?:Done){
   if(!button)return Promise.resolve(null);
   return showDemoClick({surface:activeSurface(),button,from,activate,scrollTarget:spot&&button.closest<HTMLElement>(spot)||button,valid:()=>ticket===turn,
      showTarget(box){
        spotlight(activeSurface(),activeAnchor(),box);activeSurface().toggleAttribute('data-covered',!box);
      },
     clearTarget:cover,
   });
 }
 const prepare=roadmapPreparation({
   currentTicket:()=>turn,attachedTo:node=>surface?.parentElement===node,
   moveSurface,retain:cleanup=>{prepared=cleanup},releasePrepared,demonstrate,
   loadTabs:host.loadTabs
 });
 function buildCard(current:TourPosition,step:LessonStep,missing:boolean){
   const section=chapters[current.chapter];
   const card=roadmapLesson({
     chapter:current.chapter,index:current.index,step,missing,finish,back,branch,next,
     hasBack:trail.length>1,hidden:hiddenByUser,last:current.index===section.steps.length-1,main:spine.includes(current.chapter),
     branchLabel:section.branch?chapters[section.branch].name:undefined,
     retry(){
       if(busy)return;
       const retry=document.querySelector<HTMLElement>('#opportunity-app .workbench-read-state:not([hidden]) button');
       cover();retry?.click();
       void show();
     },
     toggle(){
       if(busy)return;
       if(activeControls().hasAttribute('data-map-collapsed')){openMapPreview();return}
       hiddenByUser=!hiddenByUser;sessionStorage.setItem(hiddenKey,hiddenByUser?'1':'0');updateMap();
       if(!hiddenByUser&&activeControls().hasAttribute('data-map-collapsed'))openMapPreview();
     }
   });
   activeSurface().append(card);return card;
 }
 function openMapPreview(){
   if(!map||!controls||mapPreview)return;
   mapPreview=true;input.resetPress();layout.pauseLayout();
   controls.inert=true;activeSurface().dataset.pointer='protected';map.preview(true);
 }
 function closeMapPreview(restore=true){
   if(!mapPreview)return;
   mapPreview=false;input.resetPress();map!.preview(false);activeControls().inert=false;updateMap();
   if(restore){activeControls().querySelector<HTMLButtonElement>('.roadmap-map-toggle')!.focus({preventScroll:true});requestLayout()}
 }
 function updateMap(){
   if(!map||!controls)return;
   map.update(activeAnchor(),controls,hiddenByUser);
   const toggle=activeControls().querySelector<HTMLButtonElement>('.roadmap-map-toggle')!;
   const folded=activeControls().hasAttribute('data-map-collapsed');
   toggle.textContent=hiddenByUser?'显示路线图':folded?'查看路线图':'隐藏路线图';
   if(folded){
     toggle.removeAttribute('aria-pressed');toggle.setAttribute('aria-haspopup','dialog');
   }else{
     toggle.setAttribute('aria-pressed',String(!hiddenByUser));toggle.removeAttribute('aria-haspopup');
   }
   toggle.title=toggle.textContent;
 }
 async function show(){
   const ticket=++turn,valid=()=>ticket===turn;setBusy(true);clearWatch();ensureSurface();
   const current=trail.at(-1)!;let step:LessonStep=stepOf(current);
   const before=controls?.layoutBox,exit=fadeOut(controls);
   if(current.chapter==='resume'||current.chapter==='library'){
     cover();
     const until=performance.now()+6500;
     while(valid()&&!document.querySelector<HTMLElement>('main[data-page-read=ready]')&&performance.now()<until)await frame();
     if(!valid())return;
     step=resumeTutorialStep(current,!!document.querySelector<HTMLElement>(current.chapter==='resume'?'#resume-empty-create':'.resume-management[data-resume-inventory="empty"]'));
   }
   if(inPractice&&current.chapter==='single'){
     const until=performance.now()+6500;
     while(valid()&&!document.querySelector<HTMLElement>('#analysis-tab-decision:enabled')&&performance.now()<until)await frame();
     if(!valid())return;
     const tab=document.querySelector<HTMLElement>(current.index?'#analysis-tab-decision':'#analysis-tab-materials');
     if(tab&&tab.getAttribute('aria-selected')!=='true')await demonstrate(tab,ticket);
     if(!valid())return;
     if(current.index)step={...step,target:'.analysis-d-tabs, #analysis-panel-decision'};
   }
   if(current.chapter==='pool'){
     const pool=document.getElementById('opportunity-app');
     const waiting=()=>!pool?.dataset.readState||pool.dataset.readState==='loading';
     const until=performance.now()+3200;
     while(valid()&&waiting()&&performance.now()<until)await new Promise(r=>setTimeout(r,45));
     if(!valid())return;
     // An unread list isn't an empty list. Don't wait for a missing job,
     // open a fake detail, or aim at a retry button behind the curtain.
     const failed=pool?.dataset.readState==='error';
     if(failed||waiting()){
       step={...step,retryPool:failed,poolState:pool?.dataset.readState??''};
       if(step.demo?.fallback)step={...step,demo:null,target:failed?'.workbench-read-state':'.pool-search',
         label:failed?'暂时无法读取岗位':'正在读取岗位',
         description:failed?'重新读取查看详情，或先看下一步。':'读完后会自动演示岗位详情，也可以先看下一步。'};
     }
   }
   const sameRange=layout.committed?.step.target===step.target;
   if(!controls||!regionBox(target(step))||(!sameRange&&(step.prepare||step.demo||prepared)))cover();
   // Adjacent cards on one tab keep the original selection until we leave it.
   const sameJobTab=sameRange&&step.prepare==='job-tab'&&layout.committed.step.tab===step.tab;
   if(!sameJobTab)releasePrepared();
   // A new section may no longer need the reserved footer. Reflow behind the curtain.
   if(document.documentElement.hasAttribute('data-roadmap-docked')&&layout.committed?.step.target!==step.target){cover();releaseDock()}
   const prepareUntil=performance.now()+6500;
   const readySelector=readyTargets[step.prepare??''];
   while(valid()&&readySelector&&!document.querySelector<HTMLElement>(readySelector)&&performance.now()<prepareUntil)await new Promise(r=>setTimeout(r,45));
   if(!valid())return;
   if(inPractice&&!sameJobTab&&(step.prepare==='job-tab'||step.prepare==='stage')){
     // Match the lesson to a fixture's actual application stage, independent
     // of the list's date order. Never change selection in the live profile.
     const stage=current.chapter==='stages'?(current.index?'preparing':'following'):
       current.chapter==='submit'&&current.index>=2?'interview':'applied';
     const row=document.querySelector<HTMLElement>('.time-job-lists .time-status[data-status="'+stage+'"]')?.closest<HTMLElement>('[data-job-key]');
     // On a narrow screen the selected row may still be in list mode.
     // Demonstrate both opening it and switching to another example.
     if(row&&(!row.classList.contains('selected')||!visible(document.querySelector<HTMLElement>('.my-jobs-a .density-detail')))){
       const back=document.querySelector<HTMLElement>('.my-jobs-a .managed-back');
       if(!visible(row)&&visible(back)){
         await demonstrate(back,ticket);
         if(!valid())return;
         await frame();
       }
       if(!valid())return;
       await demonstrate(row,ticket);
       if(!valid())return;
       await frame();
     }
     if(!valid())return;
   }
   const opened=sameJobTab||await prepare(step,ticket);
   if(!valid())return;
   if(inPractice&&current.chapter==='mail'&&current.index===1&&innerWidth<=760){
     const row=document.querySelector<HTMLElement>('.mail-list-row[aria-pressed=true]');
     if(row){await demonstrate(row,ticket);prepared=()=>document.querySelector<HTMLElement>('.mail-reader-back')?.click();}
   }
   if(inPractice&&valid()&&step.tab==='岗位判断'){
     const tabs='.managed-report-tabs [role=tab]';
     while(valid()&&!document.querySelector<HTMLElement>(tabs)&&performance.now()<prepareUntil)await frame();
     if(!valid())return;
     const tab=document.querySelectorAll<HTMLElement>(tabs)[current.index===2?1:0];
     if(tab&&tab.getAttribute('aria-selected')!=='true')await demonstrate(tab,ticket);
   }
   // A throttled demo click can take longer than the layout timeout.
   // Give the newly opened target its own measurement window.
   const until=performance.now()+6500;
   if(!valid())return;
   if(opened===false&&step.demo?.fallback)step={...step,...step.demo.fallback,demo:null};
   let card=buildCard(current,step,false),result=step.final?await settle(step,card,valid,true):null,scrolled=null;
   layout.lastPanel??=savedPoint(panelKey);
   while(valid()&&!result&&performance.now()<until){
     const nodes=target(step);
     if(nodes.length && (step.prepare!=='job-tab'||document.querySelector<HTMLElement>('.mj-panel[data-management-tab="'+step.tab+'"],.roadmap-tab-sample'))){
       if(scrolled!==nodes[0]){
         scrolled=nodes[0];const natural=scrolled.getBoundingClientRect(),seen=regionBox([scrolled]);
         if(!step.demo&&(!seen||seen.height<Math.min(natural.height,innerHeight*.7)-1)){cover();scrolled.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'})}
       }
       result=await settle(step,card,()=>valid()&&performance.now()<until);
     }
     if(!result&&valid())await new Promise(r=>setTimeout(r,45));
   }
   if(!valid()){removeRoadmapCard(card);return}
   if(!result){cover();removeRoadmapCard(card);card=buildCard(current,step,true);result=await settle(step,card,valid,true)}
   if(exit)await exit;
    if(result?.hole&&valid()){
      const hole=regionBox(result.nodes);result={...result,hole,rect:panelBox(card,hole,layout.lastPanel)};
      result.hole=regionBox(result.nodes);
    }
    if(!valid()||!result){removeRoadmapCard(card);return}
   layout.cancelMotion();layout.setRegions(result.nodes);
   spotlight(activeSurface(),activeAnchor(),result.hole);
   position(card,result.rect,result.hole,!!before);removeRoadmapCard(controls);controls=card;
   card.classList.replace('roadmap-candidate','roadmap-controls');
   if(!map)map=createMap(savedPoint(positionKey),()=>closeMapPreview(),chooseMapNode);
   const {visited,links}=visitedNodes(trail);
   if(branchIds.has(current.chapter)){
     visitedBranches.add(current.chapter);
     sessionStorage.setItem(branchesKey,JSON.stringify([...visitedBranches]));
   }
   for(const id of visitedBranches)visited.add(id);
   map.paint(visited,links,step.final?'':step.node??current.chapter,step.links);updateMap();
   layout.commit(step,result.hole);delete activeSurface().dataset.covered;veil(false);setBusy(false);
   if(!reducedSurfaceMotion())card.animate([{opacity:0,translate:'0 5px'},{opacity:1,translate:'0 0'}],{duration:180,easing:'ease-out'});
   controls.querySelector<HTMLButtonElement>('.roadmap-next')!.focus({preventScroll:true});layout.watch(step);
   if(step.poolState!==undefined)requestLayout();
 }
 const input=installRoadmapInput({
   get surface(){return activeSurface()},get anchor(){return activeAnchor()},get controls(){return activeControls()},get map(){return map},
   get turn(){return turn}, get active(){return trail.length>0},get busy(){return busy},get mapPreview(){return mapPreview},
   get cancelLaunch(){return cancelLaunch}, layout, inPractice, pressKey, closeMapPreview, finish, back, next,
   bindLauncher(){if(routeChapter!=='single')launcher.onclick=()=>start(routeChapter)},
   onLeave(){++turn;setBusy(false)},releasePrepared
 });
 // The welcome belongs to the real window. Entering or failing to launch
 // a temporary practice server is not a completed visit.
 if(!inPractice&&sessionStorage.getItem(returningKey)){
   sessionStorage.removeItem(returningKey);markSeen();
 }
 if(trail.length){beginTourVisit();jump()}
 else if(inPractice&&practice&&document.documentElement.hasAttribute('data-roadmap-start')){
   delete document.documentElement.dataset.roadmapStart;start(routeChapter);
 }
 else if(here()==='/'&&!localStorage.getItem(seenKey)&&!host.session()?.seen)welcome();
 else {document.getElementById('roadmap-surface')?.remove();veil(false)}
}
