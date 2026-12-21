import {reducedSurfaceMotion} from './surface-motion.mjs';
import {beginTourVisit,finishTourVisit} from './product-tour-topics.mjs';
import {createMap} from './roadmap-map.mjs';
import {showDemoClick,roadmapFrame as frame} from './roadmap-pointer.mjs';
import {taskArea} from './shell-view.mjs';
import {visible,regionBox,panelBox,spotlight,insideViewport,separate,releaseDock} from './roadmap-region.mjs';
import {chapterForPath,chapters,entryForNode,previousMainNodes,resumeTutorialStep,spine,stepOf,trailForChapter} from './roadmap-steps.mjs';
const runKey='acceptance-roadmap-run-v1',seenKey='acceptance-roadmap-seen-v1';
const positionKey='acceptance-roadmap-position-v1';
const routeKey='acceptance-roadmap-route-v1', hiddenKey='acceptance-roadmap-map-hidden-v1', pressKey='acceptance-roadmap-overlay-press-v1';
const veil=on=>document.documentElement.toggleAttribute('data-roadmap-pending',on);
const here=()=>location.pathname;
const inPractice=document.documentElement.hasAttribute('data-roadmap-practice');
const returningKey='roadmap-welcome-return';
const first=chapter=>({chapter,index:0});
function restore(){
 try{const trail=JSON.parse(sessionStorage.getItem(runKey));if(Array.isArray(trail)&&trail.length&&trail.every(s=>stepOf(s))){
   const destination=chapters[trail.at(-1).chapter].path;
   if(destination===here()||(sessionStorage.getItem(routeKey)===here()&&taskArea(destination)[2]===here()))return trail;
 }}catch{}
 sessionStorage.removeItem(runKey);return [];
}
export async function installRoadmap(){
 const launcher=document.getElementById('page-tour');if(!launcher)return;
 const routeChapter=chapterForPath(here());
 // A direct visit to Single analysis keeps its existing page tutorial.
 if(!routeChapter||routeChapter==='single'){
   (await import('./product-tour.mjs')).installPageTour();
   if(!routeChapter||!restore().length)return;
 }else{
   launcher.hidden=false;launcher.title='新手路线图';launcher.setAttribute('aria-label','新手路线图');
 }
 document.documentElement.dataset.roadmapManaged='';
 const panelKey='acceptance-roadmap-panel-position-v1',branchesKey='acceptance-roadmap-visited-branches-v1';
 const cardThemeKey='acceptance-roadmap-card-theme-v1';
  let regions=[],press,surface,anchor,controls,map,prepared,opener,welcomeCard,cancelLaunch;
 const practice=globalThis.desktopAPI?.roadmap?.practice;
  let resizeWatch,contentWatch,quietTimer,geometryFrame,revision=0,turn=0,busy=false,committed;
 let lastPanel=null,panelMotion,closing=false,mapPreview=false;
 const leaving=new WeakMap();
 let trail=restore(),hiddenByUser=sessionStorage.getItem(hiddenKey)==='1';
 const branchIds=new Set(Object.values(chapters).map(ch=>ch.branch).filter(Boolean));
 let visitedBranches=new Set();
 if(trail.length){
   try{for(const id of JSON.parse(sessionStorage.getItem(branchesKey))??[])if(branchIds.has(id))visitedBranches.add(id)}catch{}
 }
 function savedPoint(key){
   try{const p=JSON.parse(sessionStorage.getItem(key));if(Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))return p}catch{}
   return null;
 }
 function setBusy(value){
   busy=value;surface?.toggleAttribute('data-input-locked',value);
   if(value)press=null;
 }
 function ensureSurface(exit=trail.length?finish:null){
   surface=window.ensureRoadmapSurface(exit);surface.toggleAttribute('data-input-locked',busy);
   if(!anchor){anchor=document.createElement('div');anchor.className='roadmap-region';anchor.setAttribute('aria-hidden','true');surface.append(anchor)}
 }
 function cover(){
   if(!surface)return;
   spotlight(surface,anchor,null);surface.dataset.covered='';veil(true);
 }
 function clearRegion(){
   for(const el of regions)el.removeAttribute('data-roadmap-region');
    regions=[];
 }
 function clearWatch(){
    resizeWatch?.disconnect();contentWatch?.disconnect();clearTimeout(quietTimer);cancelAnimationFrame(geometryFrame);revision++;
 }
 function fadeOut(card){
   if(!card||reducedSurfaceMotion()||getComputedStyle(card).visibility==='hidden')return;
   if(leaving.has(card))return leaving.get(card);
   const opacity=getComputedStyle(card).opacity;
   for(const animation of card.getAnimations())if(animation.effect?.getKeyframes().some(key=>key.opacity!==undefined))animation.cancel();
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
     void practice.leave().then(result=>{if(!result?.ok)throw Error()}).catch(()=>{
       closing=false;setBusy(false);void show();
     });
   };
   if(exit)void exit.then(end);else end();
 }
 function cleanup(){
   closing=false;setBusy(false);trail=[];clearRegion();panelMotion?.cancel();
   visitedBranches.clear();releasePrepared();
   for(const key of [runKey,positionKey,routeKey,pressKey,panelKey,branchesKey])sessionStorage.removeItem(key);
   map?.destroy();map=null;surface?.remove();surface=null;anchor=null;controls=null;committed=null;lastPanel=null;
   releaseDock();veil(false);finishTourVisit();
   (opener?.isConnected?opener:launcher).focus({preventScroll:true});
 }
 const persist=path=>{sessionStorage.setItem(routeKey,path);sessionStorage.setItem(runKey,JSON.stringify(trail))};
 function markSeen(){
   if(localStorage.getItem(seenKey)==='1')return;
   localStorage.setItem(seenKey,'1');void globalThis.desktopAPI?.roadmap?.markSeen().catch(()=>{});
 }
 function jump(){
   const path=chapters[trail.at(-1).chapter].path;persist(path);
   if(path!==here()){
     const position=map?.position();if(position)sessionStorage.setItem(positionKey,JSON.stringify(position));
     if(lastPanel)sessionStorage.setItem(panelKey,JSON.stringify(lastPanel));
     ensureSurface();setBusy(true);clearWatch();
     const ticket=++turn,exit=fadeOut(controls);
     cover();
     void navigateChapter(path,ticket,exit);
     return
   }
   void show();
 }
 function childLink(path){
   if(!document.documentElement.hasAttribute('data-side-tree'))return null;
   return [...document.querySelectorAll('#shell-navigation a[data-leaf]')].find(a=>a.dataset.leaf===path);
 }
 function navigationLink(path){
   const direct=childLink(path)??[...document.querySelectorAll('#app-sidebar .area-button:not(.has-children)')]
     .find(a=>a.getAttribute('href')===path);
   if(direct)return visible(direct)?direct:null;
   return [...document.querySelectorAll('.local-nav a,.area-nav a,.dock-footer a,.nav-mega a,a.brand')]
     .find(a=>a.origin===location.origin&&a.pathname===path&&!a.search&&visible(a));
 }
 async function navigateChapter(path,ticket,exit){
   if(exit)await exit;
   if(ticket!==turn)return;
   if(reducedSurfaceMotion()){location.assign(path);return}
   releasePrepared();clearRegion();releaseDock();cover();
   await frame();await frame();
   if(ticket!==turn)return;
   const areaPath=taskArea(path)[2];
   let link=navigationLink(path),point;
   if(!link){
     const menu=document.getElementById('shell-menu-open');
     if(visible(menu)&&menu.getAttribute('aria-expanded')!=='true'){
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
 async function start(chapter){
   if(busy)return;
   if(practice&&!inPractice){
     // Don't navigate a live editor away from unsaved input just to show help.
     if(!welcomeCard&&!window.dispatchEvent(new Event('beforeunload',{cancelable:true}))){
       const {showResultToast}=await import('./ui-surfaces.mjs');
       showResultToast('先保存当前输入，再打开演示。',{status:'info'});return;
     }
     const oldWelcome=welcomeCard,ticket=++turn;
     const begin=oldWelcome?.querySelector('.roadmap-next');
     const restoreLaunch=failed=>{
       if(ticket!==turn)return;
       ++turn;cancelLaunch=null;sessionStorage.removeItem(returningKey);
       delete surface.dataset.starting;setBusy(false);
       if(oldWelcome){
         begin.textContent='开始教程';oldWelcome.inert=false;oldWelcome.removeAttribute('aria-busy');
         if(failed)oldWelcome.querySelector('.driver-popover-description').textContent='教程暂时无法打开，请重试。';
         begin.focus();
       }else{
         surface.remove();surface=null;anchor=null;veil(false);launcher.focus({preventScroll:true});
       }
     };
     cancelLaunch=async()=>{
       if(!(await practice.leave())?.ok)throw Error('practice_leave_failed');
       // The main process has cancelled navigation. Don't wait for the
       // disposable seed to finish or let a late failure hide a new tour.
       restoreLaunch(false);
     };
     setBusy(true);ensureSurface(cancelLaunch);surface.dataset.starting='';cover();
     if(oldWelcome){
       sessionStorage.setItem(returningKey,'1');begin.textContent='正在准备…';
       oldWelcome.inert=true;oldWelcome.setAttribute('aria-busy','true');
     }
     void practice.enter().then(result=>{if(!result?.ok)restoreLaunch(true)},()=>restoreLaunch(true));
     return;
   }
   visitedBranches.clear();sessionStorage.removeItem(branchesKey);sessionStorage.removeItem(panelKey);lastPanel=null;sessionStorage.removeItem(positionKey);sessionStorage.removeItem(pressKey);opener=launcher;trail=trailForChapter(chapter);if(!practice)markSeen();beginTourVisit();
   if(!reducedSurfaceMotion()){
     ensureSurface();surface.dataset.enteringCover='';
     surface.addEventListener('animationend',event=>{
       if(event.animationName==='roadmap-curtain-in')delete event.currentTarget.dataset.enteringCover;
     });
   }
   jump();
 }
 function welcome(){
   ensureSurface();cover();
   const card=document.createElement('section');welcomeCard=card;
   card.className='roadmap-panel roadmap-welcome';
   card.dataset.cardTheme=localStorage.getItem(cardThemeKey)==='light'?'light':'dark';
   card.setAttribute('role','dialog');card.setAttribute('aria-modal','true');
   card.setAttribute('aria-labelledby','roadmap-welcome-title');card.setAttribute('aria-describedby','roadmap-welcome-intro');
   const title=document.createElement('h2');title.className='driver-popover-title';title.id='roadmap-welcome-title';title.textContent='欢迎使用 RoleSlate 求职工作台';
   const intro=document.createElement('p');intro.className='driver-popover-description';intro.id='roadmap-welcome-intro';intro.textContent='从一段经历到一次投递，跟着路线图走一遍。点节点可以跳转，演示不会改动你的资料。';
   const footer=document.createElement('footer');footer.className='driver-popover-footer';card.append(title,intro,footer);
   function skip(){
     if(busy||!welcomeCard)return;
     setBusy(true);markSeen();const end=()=>{welcomeCard=null;cleanup()};
     const exit=fadeOut(card);if(exit)void exit.then(end);else end();
   }
   button(footer,'跳过教程',skip);
   const begin=button(footer,'开始教程',()=>{
     if(busy)return;
     if(practice&&!inPractice){start('home');return}
     setBusy(true);const enter=()=>{card.remove();welcomeCard=null;setBusy(false);start('home')};
     const exit=fadeOut(card);if(exit)void exit.then(enter);else enter();
   },'roadmap-next');
   card.addEventListener('keydown',event=>{
     if(event.key==='Escape'){event.preventDefault();event.stopPropagation();skip()}
     if(event.key==='Tab'){event.preventDefault();(document.activeElement===begin?footer.firstElementChild:begin).focus()}
   });
   surface.append(card);
   if(!reducedSurfaceMotion())card.animate([{opacity:0,translate:'0 5px'},{opacity:1,translate:'0 0'}],{duration:180,easing:'ease-out'});
   begin.focus({preventScroll:true});
 }
 function back(){if(busy||trail.length<=1)return;trail.pop();jump()}
 function next(){
   if(busy)return;
   const {chapter,index}=trail.at(-1),section=chapters[chapter],main=spine.indexOf(chapter);
   if(index+1<section.steps.length)trail.push({chapter,index:index+1});
   else if(main<0){
     while(trail.length&&trail.at(-1).chapter===chapter)trail.pop();
   }
   else if(main+1<spine.length)trail.push(first(spine[main+1]));
   else {finish();return}
   jump();
 }
 function chooseMapNode(id){
   if(busy||!trail.length)return;
   const step=entryForNode(id),current=trail.at(-1);
   if(!step)return;
   closeMapPreview(false);
   if(step.chapter===current.chapter&&step.index===current.index)return;
   if(branchIds.has(step.chapter)&&branchIds.has(current.chapter)&&current.chapter!==step.chapter){
     trail.push(trailForChapter(step.chapter)[0]);
   }
   trail.push(step);jump();
 }
 function branch(){if(busy)return;const dest=chapters[trail.at(-1).chapter].branch;if(dest){trail.push(first(dest));jump()}}
 function button(root,text,fn,cls){
   const b=document.createElement('button');b.type='button';b.className='driver-popover-footer-btn '+(cls??'');b.textContent=text;b.onclick=fn;root.append(b);return b;
 }
 function moveSurface(parent){
   if(!surface)return;
   surface.hidePopover();
   if(surface.parentElement!==parent)parent.append(surface);
   surface.showPopover();
 }
 function releasePrepared(){
   const dispose=prepared;
   prepared=null;dispose?.();
 }
 function target(step){
   if(step.final)return [];
   if(step.demo?.ready&&!visible(document.querySelector(step.demo.ready)))return [];
   if(here()==='/'&&!document.querySelector('#shell-content.home-ready'))return [];
   if(step.preferred){
     const active=[...document.querySelectorAll(step.preferred)].findLast(el=>regionBox([el]));
     if(active)return [active];
   }
   const all=[...document.querySelectorAll(step.target)].filter(visible);
   if(step.prepare==='stage'){
     const flow=all.find(el=>el.matches('.job-stage-flow'));
     return flow?all.filter(el=>el.matches('.job-stage-flow,.journey-question')):all;
   }
   return all;
 
 }
 function demonstrate(button,ticket,from,spot,activate){
   if(!button)return Promise.resolve(null);
   return showDemoClick({surface,button,from,activate,scrollTarget:spot&&button.closest(spot)||button,valid:()=>ticket===turn,
      showTarget(box){
        spotlight(surface,anchor,box);surface.toggleAttribute('data-covered',!box);
      },
     clearTarget:cover,
   });
 }
 async function prepare(step,ticket){
   if(step.demo){
     const {trigger,text,popover,before,spot}=step.demo;
     const found=()=>[...document.querySelectorAll(trigger)].find(b=>!b.disabled&&(!text||text.test(b.textContent))&&(popover||visible(b)));
     const till=performance.now()+3800;
     let action;
     while(ticket===turn&&!(action=found())&&performance.now()<till){
       if(step.demo.fallback&&document.querySelector('#opportunity-list .ui-empty'))return false;
       await frame();
     }
     if(ticket!==turn||!action)return false;
     const existing=document.querySelector(step.target);
     if(!existing){
       let point;
       if(before&&!action.checkVisibility({visibilityProperty:true})){
         const opener=document.querySelector(before);
         const menu=opener&&document.getElementById(opener.getAttribute('aria-controls'));
         if(!opener)return false;
         point=await demonstrate(opener,ticket);
         if(!point||ticket!==turn)return false;
         const closeMenu=()=>{if(menu?.matches(':popover-open')||action.checkVisibility({visibilityProperty:true}))opener.click()};
         prepared=closeMenu;
         moveSurface(document.documentElement);
         if(!await demonstrate(action,ticket,point)){releasePrepared();return false}
         prepared=null;
       }else if(!await demonstrate(action,ticket,null,spot))return false;
     }
     const openBy=performance.now()+3800;
     let shown;
     while(!(shown=document.querySelector(step.target))&&performance.now()<openBy)await frame();
     if(!shown)return false;
     const dismiss=()=>{
       if(existing)return;
       if(popover){if(shown.matches(':popover-open'))action.click()}
       else if(shown.open)shown.close();
     };
     if(ticket!==turn){dismiss();return}
     if(!popover)shown.dataset.roadmapDemo=step.preferFooter?'footer':'';
     moveSurface(popover?document.documentElement:shown);
     prepared=()=>{
       if(surface?.parentElement===shown||popover)moveSurface(document.documentElement);
       delete shown.dataset.roadmapDemo;
       dismiss();
     };
     return;
   }
    if(step.prepare==='stage'){
      const workspace=document.querySelector('.my-jobs-a'),flow=workspace?.querySelector('.job-stage-flow');
      const button=[...(flow?.querySelectorAll('button')??[])].find(b=>step.match.test(b.querySelector('strong')?.textContent??''));
      if(button){
        const hadDetail=workspace.classList.contains('managed-show-detail');
        const prev=flow.querySelector('[aria-pressed=true]')?.dataset.stage;
        workspace.classList.add('managed-show-detail');
        prepared=()=>{
          if(prev&&prev!==button.dataset.stage)flow.querySelector('[data-stage="'+CSS.escape(prev)+'"]')?.click();
          workspace.classList.toggle('managed-show-detail',hadDetail);
        };
        await demonstrate(button,ticket);
      }
    }
    if(step.prepare==='applied-filter'){
      const button=document.querySelector('.round2-job-stages [data-job-status=applied]');
      // The cursor shows the operation without replacing the user's current filters.
      if(button)await demonstrate(button,ticket,null,null,()=>{});
    }
   if(step.prepare==='import'){
     if(!await demonstrate(document.querySelector('[data-book-action="import"]'),ticket))return;
     prepared=()=>document.querySelector('.book-organizer-page [aria-label="关闭整理经历"]')?.click();
   }
   if(step.prepare==='history'){
     const toggle=document.getElementById('agent-history-toggle');
     if(toggle?.getAttribute('aria-expanded')==='false'){
       if(await demonstrate(toggle,ticket))prepared=()=>document.dispatchEvent(new Event('tour-leave-history'));
     }
   }
   if(step.prepare==='runs'){
     const tab=document.getElementById('automation-view-tab-history');
     if(tab&&tab.getAttribute('aria-selected')!=='true'){
       if(await demonstrate(tab,ticket))prepared=()=>document.getElementById('automation-view-tab-tasks')?.click();
     }
   }
   if(step.prepare!=='job-tab')return;
   const workspace=document.querySelector('.my-jobs-a'),tabs=workspace?.querySelector('.mj-tabs');
   if(tabs){
     const hadDetail=workspace.classList.contains('managed-show-detail');
     const selected=tabs.querySelector('[aria-pressed=true]')?.dataset.managementTab;
     workspace.classList.add('managed-show-detail');
     if(selected!==step.tab&&!await demonstrate(tabs.querySelector('[data-management-tab="'+step.tab+'"]'),ticket)){
       workspace.classList.toggle('managed-show-detail',hadDetail);return;
     }
     prepared=()=>{
       if(selected&&selected!==step.tab)workspace.querySelector('.mj-tabs [data-management-tab="'+CSS.escape(selected)+'"]')?.click();
       workspace.classList.toggle('managed-show-detail',hadDetail);
     };
   }else{
     const list=document.querySelector('.time-job-lists');if(!list)return;
     const {jobContentTabs}=await import('./time-route-view.mjs');if(ticket!==turn)return;
     const sample=document.createElement('section');sample.className='roadmap-tab-sample';
     const caption=document.createElement('small');caption.textContent='示例岗位';sample.append(caption);
     jobContentTabs(sample,step.tab,()=>{});list.prepend(sample);
     const text=document.createElement('p');text.textContent=step.tab==='简历'?'跟进岗位后，可在这里查看关联的简历。':'跟进岗位后，可在这里对照岗位要求与已有经历。';sample.append(text);
     prepared=()=>sample.remove();
   }
 }
 function buildCard(current,step,missing){
   const card=document.createElement('section');card.className='roadmap-panel roadmap-candidate';card.lang='zh-CN';
   card.setAttribute('role','dialog');card.setAttribute('aria-label',step.label);
   const title=document.createElement('h2');title.className='driver-popover-title';title.textContent=missing?'区域暂不可用':step.label;
   const description=document.createElement('p');description.className='driver-popover-description';description.textContent=missing?'此板块还没有加载完成。可以继续下一步，或返回再看。':step.description;
   card.dataset.cardTheme=localStorage.getItem(cardThemeKey)==='light'?'light':'dark';
   const theme=button(card,'',()=>{
     const next=card.dataset.cardTheme==='dark'?'light':'dark';
     card.dataset.cardTheme=next;localStorage.setItem(cardThemeKey,next);renderThemeButton();
   },'roadmap-theme-toggle');
   function renderThemeButton(){
     const action=card.dataset.cardTheme==='dark'?'浅色':'深色';
     const sun='<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4m0-14.2-1.4 1.4M6.3 17.7l-1.4 1.4"/>';
     const moon='<path d="M20.9 13.3A9 9 0 0 1 10.7 3.1 9 9 0 1 0 20.9 13.3Z"/>';
     theme.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(card.dataset.cardTheme==='dark'?sun:moon)+'</svg>';
     theme.title='切换为'+action+'讲解卡';theme.setAttribute('aria-label',theme.title);
   }
   renderThemeButton();
   const close=button(card,'',finish,'driver-popover-close-btn');close.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/></svg>';close.title=current.chapter==='profile'?'退出演示':'退出教程';close.setAttribute('aria-label',close.title);
   const footer=document.createElement('footer');footer.className='driver-popover-footer';card.append(title,description,footer);
   if(trail.length>1)button(footer,'上一步',back);else button(footer,'跳过教程',finish);
   if(step.retryPool)button(footer,'重新读取',()=>{
     if(busy)return;
     const retry=document.querySelector('#opportunity-app .workbench-read-state:not([hidden]) button');
     cover();retry?.click();
     void show();
   },'roadmap-retry');
   const section=chapters[current.chapter];
   if(section.branch)button(footer,'前往'+chapters[section.branch].name,branch,'roadmap-branch');
   button(footer,hiddenByUser?'显示路线图':'隐藏路线图',()=>{
     if(busy)return;
     if(controls.hasAttribute('data-map-collapsed')){openMapPreview();return}
     hiddenByUser=!hiddenByUser;sessionStorage.setItem(hiddenKey,hiddenByUser?'1':'0');updateMap();
     if(!hiddenByUser&&controls.hasAttribute('data-map-collapsed'))openMapPreview();
   },'roadmap-map-toggle');
   const last=current.index===section.steps.length-1;
   button(footer,last?(spine.indexOf(current.chapter)<0?'返回主线':step.final?'结束教程':'下一章'):'下一步',next,'roadmap-next');
   card.dataset.chapter=current.chapter;card.dataset.step=String(current.index);card.dataset.target=missing?'unavailable':step.target;
   surface.append(card);return card;
 }
 function openMapPreview(){
   if(!map||!controls||mapPreview)return;
   mapPreview=true;press=null;clearTimeout(quietTimer);revision++;
   controls.inert=true;surface.dataset.pointer='protected';map.preview(true);
 }
 function closeMapPreview(restore=true){
   if(!mapPreview)return;
   mapPreview=false;press=null;map.preview(false);controls.inert=false;updateMap();
   if(restore){controls.querySelector('.roadmap-map-toggle').focus({preventScroll:true});requestLayout()}
 }
 function updateMap(){
   if(!map||!controls)return;
   map.update(anchor,controls,hiddenByUser);
   const toggle=controls.querySelector('.roadmap-map-toggle');
   const folded=controls.hasAttribute('data-map-collapsed');
   toggle.textContent=hiddenByUser?'显示路线图':folded?'查看路线图':'隐藏路线图';
   if(folded){
     toggle.removeAttribute('aria-pressed');toggle.setAttribute('aria-haspopup','dialog');
   }else{
     toggle.setAttribute('aria-pressed',String(!hiddenByUser));toggle.removeAttribute('aria-haspopup');
   }
   toggle.title=toggle.textContent;
 }
 function setRegions(nodes,step){
   clearRegion();regions=nodes;
   for(const el of nodes)el.dataset.roadmapRegion='';
 }
 function position(card,rect,hole,move){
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
 const sameNodes=(a,b)=>a.length===b.length&&a.every((e,i)=>e===b[i]);
 function signature(box){
   return box?[box.x,box.y,box.width,box.height].map(n=>Math.round(n)).join(','):'empty';
 }
 async function settle(step,card,valid,missing=false){
   let before='',prior=[],since=performance.now(),frames=0;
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
 function watch(step){
    // CSS motion and sticky positioning can move a target without a DOM or size change.
    const track=()=>{
      if(!busy&&!mapPreview&&committed?.step===step&&!step.final&&controls.dataset.target!=='unavailable'){
        const box=regionBox(regions),key=signature(box);
        if(key!==committed.geometry){
          spotlight(surface,anchor,box);committed.geometry=key;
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
       if(records.some(record=>!surface?.contains(record.target)))requestLayout();
     });
     contentWatch.observe(content,{childList:true,subtree:true,attributes:true,attributeFilter:['class','style','hidden','aria-busy','data-read-state']});
   }
 }
 function requestLayout(){
   if(!committed||busy||mapPreview||!surface)return;
   if(committed.step.final){position(controls,panelBox(controls,null,null),null,false);updateMap();return}
   if(committed.step.poolState!==undefined&&committed.step.poolState!==(document.getElementById('opportunity-app')?.dataset.readState??'')){
     void show();return;
   }
   const nodes=target(committed.step),box=regionBox(nodes);
   // Resize and zoom must never leave the previously settled coordinates off-screen.
   const priorBox=controls.getBoundingClientRect();
   if(!insideViewport(priorBox)||!separate(priorBox,box)){
     panelMotion?.cancel();
     const rect=panelBox(controls,box,null),hole=regionBox(nodes);
     position(controls,rect,hole,false);
     spotlight(surface,anchor,hole);committed.geometry=signature(hole);updateMap();
   }
   if(box&&surface.hasAttribute('data-covered')&&controls.dataset.target!=='unavailable'){
     // A resize can briefly leave no target. A later good box must lift that provisional curtain.
     spotlight(surface,anchor,regionBox(nodes));delete surface.dataset.covered;veil(false);
   }
   if(!box&&controls.dataset.target!=='unavailable')cover();
   else if(controls.dataset.target==='unavailable'){
     if(box&&document.fonts.status!=='loading'&&!nodes.some(n=>n.closest('[aria-busy="true"]')))void show();
     return;
   }
   const gen=++revision;clearTimeout(quietTimer);
   quietTimer=setTimeout(async()=>{
     if(gen!==revision||busy)return;
     if(!box){if(controls.dataset.target!=='unavailable')void show();return}
     const valid=()=>gen===revision&&!busy&&!!surface;
     const result=await settle(committed.step,controls,valid);
     if(!result||!valid())return;
     setRegions(result.nodes,committed.step);for(const el of regions)resizeWatch?.observe(el);
     spotlight(surface,anchor,result.hole);committed.geometry=signature(result.hole);position(controls,result.rect,result.hole,true);updateMap();
     delete surface.dataset.covered;veil(false);
   },70);
 }
 async function show(){
   const ticket=++turn,valid=()=>ticket===turn;setBusy(true);clearWatch();ensureSurface();
   const current=trail.at(-1);let step=stepOf(current);
   const before=controls?.layoutBox,exit=fadeOut(controls);
   if(current.chapter==='resume'||current.chapter==='library'){
     cover();
     const until=performance.now()+6500;
     while(valid()&&!document.querySelector('main[data-page-read=ready]')&&performance.now()<until)await frame();
     if(!valid())return;
     step=resumeTutorialStep(current,!!document.querySelector(current.chapter==='resume'?'#resume-empty-create':'.resume-management[data-resume-inventory="empty"]'));
   }
   if(inPractice&&current.chapter==='single'){
     const until=performance.now()+6500;
     while(valid()&&!document.querySelector('#analysis-tab-decision:enabled')&&performance.now()<until)await frame();
     if(!valid())return;
     const tab=document.querySelector(current.index?'#analysis-tab-decision':'#analysis-tab-materials');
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
   const sameRange=committed?.step.target===step.target;
   if(!controls||!regionBox(target(step))||(!sameRange&&(step.prepare||step.demo||prepared)))cover();
   // Adjacent cards on one tab keep the original selection until we leave it.
   const sameJobTab=sameRange&&step.prepare==='job-tab'&&committed.step.tab===step.tab;
   if(!sameJobTab)releasePrepared();
   // A new section may no longer need the reserved footer. Reflow behind the curtain.
   if(document.documentElement.hasAttribute('data-roadmap-docked')&&committed?.step.target!==step.target){cover();releaseDock()}
   const prepareUntil=performance.now()+6500;
   const readySelector={'job-tab':'.mj-tabs,.time-job-lists .ui-empty',history:'#agent-history-toggle',runs:'#automation-view-tab-history',import:'[data-book-action="import"]',stage:'.job-stage-flow,.time-job-lists .ui-empty','applied-filter':'.round2-job-stages [data-job-status=applied]'}[step.prepare];
   while(valid()&&readySelector&&!document.querySelector(readySelector)&&performance.now()<prepareUntil)await new Promise(r=>setTimeout(r,45));
   if(!valid())return;
   if(inPractice&&!sameJobTab&&(step.prepare==='job-tab'||step.prepare==='stage')){
     // Match the lesson to a fixture's actual application stage, independent
     // of the list's date order. Never change selection in the live profile.
     const stage=current.chapter==='stages'?(current.index?'preparing':'following'):
       current.chapter==='submit'&&current.index>=2?'interview':'applied';
     const row=document.querySelector('.time-job-lists .time-status[data-status="'+stage+'"]')?.closest('[data-job-key]');
     // On a narrow screen the selected row may still be in list mode.
     // Demonstrate both opening it and switching to another example.
     if(row&&(!row.classList.contains('selected')||!visible(document.querySelector('.my-jobs-a .density-detail')))){
       const back=document.querySelector('.my-jobs-a .managed-back');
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
     const row=document.querySelector('.mail-list-row[aria-pressed=true]');
     if(row){await demonstrate(row,ticket);prepared=()=>document.querySelector('.mail-reader-back')?.click();}
   }
   if(inPractice&&valid()&&step.tab==='岗位判断'){
     const tabs='.managed-report-tabs [role=tab]';
     while(valid()&&!document.querySelector(tabs)&&performance.now()<prepareUntil)await frame();
     if(!valid())return;
     const tab=document.querySelectorAll(tabs)[current.index===2?1:0];
     if(tab&&tab.getAttribute('aria-selected')!=='true')await demonstrate(tab,ticket);
   }
   // A throttled demo click can take longer than the layout timeout.
   // Give the newly opened target its own measurement window.
   const until=performance.now()+6500;
   if(!valid())return;
   if(opened===false&&step.demo?.fallback)step={...step,...step.demo.fallback,demo:null};
   let card=buildCard(current,step,false),result=step.final?await settle(step,card,valid,true):null,scrolled=null;
   lastPanel??=savedPoint(panelKey);
   while(valid()&&!result&&performance.now()<until){
     const nodes=target(step);
     if(nodes.length && (step.prepare!=='job-tab'||document.querySelector('.mj-panel[data-management-tab="'+step.tab+'"],.roadmap-tab-sample'))){
       if(scrolled!==nodes[0]){
         scrolled=nodes[0];const natural=scrolled.getBoundingClientRect(),seen=regionBox([scrolled]);
         if(!step.demo&&(!seen||seen.height<Math.min(natural.height,innerHeight*.7)-1)){cover();scrolled.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'})}
       }
       result=await settle(step,card,()=>valid()&&performance.now()<until);
     }
     if(!result&&valid())await new Promise(r=>setTimeout(r,45));
   }
   if(!valid()){card.remove();return}
   if(!result){cover();card.remove();card=buildCard(current,step,true);result=await settle(step,card,valid,true)}
   if(exit)await exit;
    if(result?.hole&&valid()){
      const hole=regionBox(result.nodes);result={...result,hole,rect:panelBox(card,hole,lastPanel)};
      result.hole=regionBox(result.nodes);
    }
    if(!valid()||!result){card.remove();return}
   panelMotion?.cancel();setRegions(result.nodes,step);
   spotlight(surface,anchor,result.hole);
   position(card,result.rect,result.hole,!!before);controls?.remove();controls=card;
   card.classList.replace('roadmap-candidate','roadmap-controls');
   if(!map)map=createMap(savedPoint(positionKey),()=>closeMapPreview(),chooseMapNode);
   const visited=new Set(previousMainNodes(trail[0].chapter)),links=new Set();
   for(const item of trail){const s=stepOf(item);if(!s.final)visited.add(s.node??item.chapter);if(item.visitedBranch)visited.add(item.visitedBranch);for(const link of s.links??[])links.add(link)}
   if(branchIds.has(current.chapter)){
     visitedBranches.add(current.chapter);
     sessionStorage.setItem(branchesKey,JSON.stringify([...visitedBranches]));
   }
   for(const id of visitedBranches)visited.add(id);
   map.paint(visited,links,step.final?'':step.node??current.chapter,step.links);updateMap();
   committed={step,geometry:signature(result.hole)};delete surface.dataset.covered;veil(false);setBusy(false);
   if(!reducedSurfaceMotion())card.animate([{opacity:0,translate:'0 5px'},{opacity:1,translate:'0 0'}],{duration:180,easing:'ease-out'});
   controls.querySelector('.roadmap-next').focus({preventScroll:true});watch(step);
   if(step.poolState!==undefined)requestLayout();
 }
 // The simulated click is intentionally untrusted. Real input must not reach the
 // application or become a backdrop advance while the tutorial changes surfaces.
 const lockedPointers=new Set();let compatPointer;
 function guardTransitionInput(event){
   if(!event.isTrusted)return;
   const rescue=surface?.querySelector('.roadmap-recovery button');
   if(rescue&&visible(rescue)){
     if(event.type==='keydown'&&event.key==='Tab'){
       event.preventDefault();event.stopImmediatePropagation();rescue.focus();return;
     }
     if(event.target===rescue)return;
   }
   const locked=!!surface&&busy;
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
     if(cancelLaunch){event.preventDefault();event.stopImmediatePropagation();void cancelLaunch().catch(()=>{})}
     return;
   }
   event.preventDefault();event.stopImmediatePropagation();
 }
 for(const type of ['pointerdown','pointerup','pointercancel','mousedown','mouseup','click','auxclick','dblclick','contextmenu','keydown','keyup']){
   window.addEventListener(type,guardTransitionInput,true);
 }
 if(routeChapter!=='single')launcher.onclick=()=>start(routeChapter);
 function resizeTour(){if(!committed||busy)return;releaseDock();requestLayout()}
 window.addEventListener('resize',resizeTour);visualViewport?.addEventListener('resize',resizeTour);document.addEventListener('scroll',requestLayout,true);
 window.addEventListener('wheel',event=>{
   if(!surface||!committed||busy||mapPreview||event.ctrlKey||Math.abs(event.deltaY)<=Math.abs(event.deltaX))return;
   const nav=document.getElementById('shell-navigation'),area=hit(event);
   if(inPractice&&document.documentElement.hasAttribute('data-rail-workspace')&&area==='mask'&&visible(nav)){
     const rect=nav.getBoundingClientRect();
     if(event.clientX>=rect.left&&event.clientX<=rect.right&&event.clientY>=rect.top&&event.clientY<=rect.bottom){
       event.preventDefault();
       nav.scrollTop+=event.deltaY*(event.deltaMode===1?17:event.deltaMode===2?nav.clientHeight:1);
       return;
     }
   }
   if(area!=='protected')return;
   if(!anchor.dataset.bounds)return;
   const bounds=anchor.getBoundingClientRect();
   if(event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom)return;
   const candidates=new Set();
   for(const e of document.elementsFromPoint(event.clientX,event.clientY)){
     if(surface.contains(e)||!regions.some(r=>r===e||r.contains(e)))continue;
     for(let p=e;p&&p!==document.body;p=p.parentElement)candidates.add(p);
   }
   for(const region of regions)for(let p=region;p&&p!==document.body;p=p.parentElement)candidates.add(p);
   const scroller=[...candidates].find(e=>/auto|scroll/.test(getComputedStyle(e).overflowY)&&e.scrollHeight>e.clientHeight+1&&(event.deltaY>0?e.scrollTop+e.clientHeight<e.scrollHeight-1:e.scrollTop>0));
   if(!scroller)return;
   event.preventDefault();
   const amount=event.deltaY*(event.deltaMode===1?17:event.deltaMode===2?scroller.clientHeight:1);
   scroller.scrollBy({top:amount,behavior:'instant'});
 },{capture:true,passive:false});
 function hit(event){
   if(event.target.closest?.('.roadmap-recovery button'))return 'controls';
   if(controls&&!controls.inert&&event.composedPath().includes(controls))return 'controls';
   if(map?.isNode(event.target))return 'map-node';
   const inside=(el,pad=0)=>{if(!el?.isConnected||(el!==anchor&&!visible(el)))return false;const b=el.getBoundingClientRect();if(!b.width||!b.height)return false;return event.clientX>=b.left-pad&&event.clientX<=b.right+pad&&event.clientY>=b.top-pad&&event.clientY<=b.bottom+pad};
   return inside(anchor,6)||inside(document.querySelector('.roadmap-card'))?'protected':'mask';
 }
 window.addEventListener('pointermove',event=>{
   if(!surface||!trail.length||busy||mapPreview)return;
   const area=hit(event);if(surface.dataset.pointer!==area)surface.dataset.pointer=area;
 },true);
 window.addEventListener('pointerdown',event=>{
   if(!trail.length||!event.isTrusted||mapPreview)return;
   const area=hit(event);press={turn,area,x:event.clientX,y:event.clientY};
   if(area==='controls'&&!event.target.closest('button')){event.preventDefault();event.stopImmediatePropagation();return}
   if(area!=='controls'&&area!=='map-node'){event.preventDefault();event.stopImmediatePropagation()}
 },true);
 window.addEventListener('click',event=>{
   if(!trail.length||!event.isTrusted)return;
   if(mapPreview){
     if(!map.contains(event.target)){event.preventDefault();event.stopImmediatePropagation();closeMapPreview()}
     return;
   }
   const area=hit(event);
   if(area==='map-node')return;
   let lastPress;try{lastPress=JSON.parse(sessionStorage.getItem(pressKey))}catch{}
   const repeated=lastPress&&Date.now()-lastPress.at<450&&Math.hypot(lastPress.x-event.clientX,lastPress.y-event.clientY)<9;
   const remember=()=>sessionStorage.setItem(pressKey,JSON.stringify({at:Date.now(),x:event.clientX,y:event.clientY,area}));
   if(area==='controls'){
     const button=event.target.closest('button');
     if(!button){event.preventDefault();event.stopImmediatePropagation();return}
     if(!event.detail)return;
     // Ignore a repeated backdrop press that lands on a newly arrived card; theme toggles are safe to repeat.
     if((event.detail>1&&!button.matches('.roadmap-theme-toggle'))||repeated&&lastPress.area==='mask'){event.preventDefault();event.stopImmediatePropagation();return}
     remember();return;
   }
   event.preventDefault();event.stopImmediatePropagation();
   const previous=press;press=null;
   if(busy||committed?.step.final||event.button!==0||event.detail>1||hit(event)!=='mask'||previous?.area!=='mask'||previous.turn!==turn)return;
   if(Math.hypot(previous.x-event.clientX,previous.y-event.clientY)>8)return;
   if(repeated)return;
   remember();next();
 },true);
 window.addEventListener('keydown',event=>{
   if(!trail.length||event.altKey||event.ctrlKey||event.metaKey)return;
   if(mapPreview&&event.key!=='Tab'){
     if(['Escape','ArrowLeft','ArrowRight'].includes(event.key)){
       event.preventDefault();event.stopImmediatePropagation();
       if(event.key==='Escape')closeMapPreview();
     }
     return;
   }
   if(event.key==='Tab'&&(mapPreview||controls&&!controls.inert)){
     const buttons=[...(mapPreview?[]:[...controls.querySelectorAll('button')]),...(map?.focusItems()??[])].filter(visible);
     if(!buttons.length)return;event.preventDefault();event.stopImmediatePropagation();
     const index=buttons.indexOf(document.activeElement);buttons[(index+(event.shiftKey?-1:1)+buttons.length)%buttons.length].focus();return;
   }
   const action={Escape:finish,ArrowLeft:back,ArrowRight:committed?.step.final?null:next}[event.key];
   if(action){event.preventDefault();event.stopImmediatePropagation();action()}
 },true);
 window.addEventListener('pagehide',()=>{++turn;setBusy(false);lockedPointers.clear();clearWatch();releasePrepared()},{once:true});
 window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
 // The welcome belongs to the real window. Entering or failing to launch
 // a temporary practice server is not a completed visit.
 if(!inPractice&&sessionStorage.getItem(returningKey)){
   sessionStorage.removeItem(returningKey);markSeen();
 }
 if(trail.length){beginTourVisit();jump()}
 else if(inPractice&&practice&&document.documentElement.hasAttribute('data-roadmap-start')){
   delete document.documentElement.dataset.roadmapStart;start(routeChapter);
 }
 else if(here()==='/'&&!localStorage.getItem(seenKey)&&!globalThis.desktopAPI?.roadmap?.seen)welcome();
 else {document.getElementById('roadmap-surface')?.remove();veil(false)}
}
