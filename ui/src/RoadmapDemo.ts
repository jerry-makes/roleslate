import type {TourStep} from '../../app/public/roadmap-steps.mjs';
import {regionBox,visible} from './RoadmapRegion';
import {roadmapFrame as frame} from './RoadmapPointer';

export type LessonStep=Omit<TourStep,'demo'> & {
  demo?:TourStep['demo']|null; retryPool?:boolean; poolState?:string;
};
type Point={x:number;y:number};
type Trigger=HTMLElement & {disabled?:boolean};
interface DemoHost {
  currentTicket():number;
  attachedTo(node:HTMLElement):boolean;
  moveSurface(parent:HTMLElement):void;
  retain(cleanup:(()=>void)|null):void;
  releasePrepared():void;
  demonstrate(button:HTMLElement|null,ticket:number,from?:Point|null,spot?:string|null,activate?:()=>void):Promise<Point|null>;
  loadTabs():Promise<{jobContentTabs(parent:HTMLElement,tab:string,choose:()=>void,retain:(dispose:()=>void)=>void):void}>;
}

export function lessonTargets(step:LessonStep){
  if(step.final)return [];
  if(step.demo?.ready&&!visible(document.querySelector(step.demo.ready)))return [];
  if(location.pathname==='/'&&!document.querySelector('#shell-content.home-ready'))return [];
  if(step.preferred){
    const active=[...document.querySelectorAll<HTMLElement>(step.preferred)].findLast(el=>regionBox([el]));
    if(active)return [active];
  }
  const all=[...document.querySelectorAll<HTMLElement>(step.target)].filter(visible);
  if(step.prepare==='stage'&&all.some(el=>el.matches('.job-stage-flow'))){
    return all.filter(el=>el.matches('.job-stage-flow,.journey-question'));
  }
  return all;
}

export function roadmapPreparation({currentTicket,attachedTo,retain,demonstrate,moveSurface,releasePrepared,loadTabs}:DemoHost){
  async function openDemo(step:LessonStep,demo:NonNullable<TourStep['demo']>,ticket:number){
     const {trigger,text,popover,before,spot}=demo;
     const found=()=>[...document.querySelectorAll<Trigger>(trigger)].find(b=>!b.disabled&&(!text||text.test(b.textContent??''))&&(popover||visible(b)));
     const till=performance.now()+3800;
     let candidate:Trigger|undefined;
     while(ticket===currentTicket()&&!(candidate=found())&&performance.now()<till){
       if(demo.fallback&&document.querySelector('#opportunity-list .ui-empty'))return false;
       await frame();
     }
     if(ticket!==currentTicket()||!candidate)return false;
     const action=candidate;
     const existing=document.querySelector(step.target);
     if(!existing){
       let point;
       if(before&&!action.checkVisibility({visibilityProperty:true})){
         const opener=document.querySelector<HTMLElement>(before);
         const menu=opener&&document.getElementById(opener.getAttribute('aria-controls')!);
         if(!opener)return false;
         point=await demonstrate(opener,ticket);
         if(!point||ticket!==currentTicket())return false;
         const closeMenu=()=>{if(menu?.matches(':popover-open')||action.checkVisibility({visibilityProperty:true}))opener.click()};
         retain(closeMenu);
         moveSurface(document.documentElement);
         if(!await demonstrate(action,ticket,point)){releasePrepared();return false}
         retain(null);
       }else if(!await demonstrate(action,ticket,null,spot))return false;
     }
     const openBy=performance.now()+3800;
     let opened:HTMLDialogElement|null;
     while(!(opened=document.querySelector<HTMLDialogElement>(step.target))&&performance.now()<openBy)await frame();
     if(!opened)return false;
     const shown=opened;
     const dismiss=()=>{
       if(existing)return;
       if(popover){if(shown.matches(':popover-open'))action.click()}
       else if(shown.open)shown.close();
     };
     if(ticket!==currentTicket()){dismiss();return}
     if(!popover)shown.dataset.roadmapDemo=step.preferFooter?'footer':'';
     moveSurface(popover?document.documentElement:shown);
     retain(()=>{
       if(attachedTo(shown)||popover)moveSurface(document.documentElement);
       delete shown.dataset.roadmapDemo;
       dismiss();
     });
     return;
  }

  return async function prepare(step:LessonStep,ticket:number){
    if(step.demo)return openDemo(step,step.demo,ticket);
    if(step.prepare==='stage'){
      const workspace=document.querySelector('.my-jobs-a'),flow=workspace?.querySelector('.job-stage-flow');
      const button=[...(flow?.querySelectorAll('button')??[])].find(b=>step.match!.test(b.querySelector('strong')?.textContent??''));
      if(button&&workspace&&flow){
        const hadDetail=workspace.classList.contains('managed-show-detail');
        const prev=flow.querySelector<HTMLElement>('[aria-pressed=true]')?.dataset.stage;
        workspace.classList.add('managed-show-detail');
        retain(()=>{
          if(prev&&prev!==button.dataset.stage)flow.querySelector<HTMLElement>('[data-stage="'+CSS.escape(prev)+'"]')?.click();
          workspace.classList.toggle('managed-show-detail',hadDetail);
        });
        await demonstrate(button,ticket);
      }
    }
    if(step.prepare==='applied-filter'){
      const button=document.querySelector<HTMLElement>('.round2-job-stages [data-job-status=applied]');
      // The cursor shows the operation without replacing the user's current filters.
      if(button)await demonstrate(button,ticket,null,null,()=>{});
    }
   if(step.prepare==='import'){
     if(!await demonstrate(document.querySelector('[data-book-action="import"]'),ticket))return;
     retain(()=>document.querySelector<HTMLElement>('.book-organizer-page [aria-label="关闭整理经历"]')?.click());
   }
   if(step.prepare==='history'){
     const toggle=document.getElementById('agent-history-toggle');
     if(toggle?.getAttribute('aria-expanded')==='false'){
       if(await demonstrate(toggle,ticket))retain(()=>document.dispatchEvent(new Event('tour-leave-history')));
     }
   }
   if(step.prepare==='runs'){
     const tab=document.getElementById('automation-view-tab-history');
     if(tab&&tab.getAttribute('aria-selected')!=='true'){
       if(await demonstrate(tab,ticket))retain(()=>document.getElementById('automation-view-tab-tasks')?.click());
     }
   }
   if(step.prepare!=='job-tab')return;
   const workspace=document.querySelector('.my-jobs-a'),tabs=workspace?.querySelector('.mj-tabs');
   if(tabs&&workspace){
     const hadDetail=workspace.classList.contains('managed-show-detail');
     const selected=tabs.querySelector<HTMLElement>('[aria-pressed=true]')?.dataset.managementTab;
     workspace.classList.add('managed-show-detail');
     if(selected!==step.tab&&!await demonstrate(tabs.querySelector('[data-management-tab="'+step.tab+'"]'),ticket)){
       workspace.classList.toggle('managed-show-detail',hadDetail);return;
     }
     retain(()=>{
       if(selected&&selected!==step.tab)workspace.querySelector<HTMLElement>('.mj-tabs [data-management-tab="'+CSS.escape(selected)+'"]')?.click();
       workspace.classList.toggle('managed-show-detail',hadDetail);
     });
   }else{
     const list=document.querySelector('.time-job-lists');if(!list)return;
     const {jobContentTabs}=await loadTabs();if(ticket!==currentTicket())return;
     const sample=document.createElement('section');sample.className='roadmap-tab-sample';
     const caption=document.createElement('small');caption.textContent='示例岗位';sample.append(caption);
     let releaseTabs:(()=>void)|undefined;
     jobContentTabs(sample,step.tab!,()=>{},dispose=>{releaseTabs=dispose;});list.prepend(sample);
     const text=document.createElement('p');text.textContent=step.tab==='简历'?'跟进岗位后，可在这里查看关联的简历。':'跟进岗位后，可在这里对照岗位要求与已有经历。';sample.append(text);
     retain(()=>{releaseTabs?.();sample.remove();});
   }
  };
}
