import {prefersReducedMotion} from '../../app/public/presentation-values.mjs';
import {createOverview} from './HomeOverview';
import {createHomeDetail} from './HomeDetail';
import type {HomeSources} from './home-contract';
import type {CalendarData, Form, FormOptions} from './calendar-contract';

export type HomeHost = HTMLElement & {
  homeView?: {readonly filter:string; dispose():void};
};
export type ReadHome = <T>(url:string)=>Promise<T>;
type Key = keyof HomeSources;
type Flags = Parameters<ReturnType<typeof createOverview>['draw']>[0]['state'];
type Detail = ReturnType<typeof createHomeDetail> & {dialog:HTMLDialogElement};

// The unbundled shell owns listeners, profile checks and drawer state.
// Keep one instance of those services across page changes.
type Ports = {
  workbenchUrl:typeof import('../../app/public/workbench-paths.mjs').workbenchUrl;
  pageState:typeof import('../../app/public/session-navigation.mjs').pageState;
  showReadPlaceholder:typeof import('../../app/public/read-state.mjs').showReadPlaceholder;
  updateTourInventory:typeof import('../../app/public/product-tour-examples.mjs').updateTourInventory;
  removeSurface:typeof import('../../app/public/surface-motion.mjs').removeSurface;
  scheduleForm:typeof import('../../app/public/calendar-client.mjs').scheduleForm;
  createDrawer:typeof import('../../app/public/workbench-drawer.mjs').createDrawer;
  requestJson:typeof import('../../app/public/request-json.mjs').requestJson;
  checkedProfileKey:typeof import('../../app/public/request-json.mjs').checkedProfileKey;
  loadSchedule():Promise<Pick<FormOptions,'mountSchedule'>>;
} & Pick<typeof import('../../app/public/home-data.mjs'),'homeStages'|'homeLimits'|'projectHome'>;

function node<K extends keyof HTMLElementTagNameMap>(parent:HTMLElement, tag:K, text?:string, cls?:string) {
  const n=document.createElement(tag);
  if(text!==undefined)n.textContent=text;
  if(cls)n.className=cls;
  parent.append(n);
  return n;
}
const icons={compass:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M16 8l-3 5-5 3 3-5z',resume:'M5 3h10l4 4v14H5ZM14 3v5h5M8 12h8M8 16h6',job:'M3 7h18v14H3zM8 7V3h8v4M3 12h18',arrow:'M5 12h14M14 7l5 5-5 5',close:'m6 6 12 12M18 6 6 18'};
function icon(parent:HTMLElement,key:keyof typeof icons){
  const s=document.createElementNS('http://www.w3.org/2000/svg','svg');
  s.setAttribute('class','icon');
  s.setAttribute('viewBox','0 0 24 24');
  s.setAttribute('aria-hidden','true');
  const p=document.createElementNS(s.namespaceURI,'path');
  p.setAttribute('d',icons[key]);
  s.append(p);
  parent.append(s);
  return s;
}

function changeStage(root:HTMLElement,draw:()=>void){
  const panel=root.querySelector<HTMLElement>('.stage-panel');
  const list=root.querySelector<HTMLElement>('.overview-jobs');
  if(!panel||!list||prefersReducedMotion()||matchMedia('(forced-colors: active)').matches){
    draw();
    return;
  }
  const height=list.getBoundingClientRect().height;
  // draw replaces this snapshot synchronously. The new frame starts where
  // the old one was painted, even when it had not reached its target yet.
  draw();
  const jobs=root.querySelector<HTMLElement>('.overview-jobs')!;
  const end=jobs.getBoundingClientRect();
  const timing={duration:260,easing:'cubic-bezier(.23,.62,.35,1)'};
  if(Math.abs(end.height-height)>0.5){
    jobs.animate([{height:height+'px',overflow:'clip'},{height:end.height+'px',overflow:'clip'}],
      {...timing,id:'home-stage-height'});
  }
  // Let each incoming row fade in as there is room. The text never scales.
  for(const row of jobs.querySelectorAll<HTMLElement>(':scope > :not(.section-head)')){
    const bottom=row.getBoundingClientRect().bottom-end.top;
    const reveal=end.height>height?Math.max(0,(bottom-height)/(end.height-height)):0;
    row.animate([{opacity:0,transform:'translateY(3px)'},{opacity:1,transform:'none'}],
      {id:'home-stage-content',delay:Math.min(155,reveal*165),duration:135,easing:'ease-out',fill:'backwards'});
  }
}

export async function mountHomeWorkspace(root:HomeHost,get:ReadHome,ports:Ports){
  const {
    workbenchUrl,pageState,showReadPlaceholder,updateTourInventory,removeSurface,
    scheduleForm,createDrawer,requestJson,checkedProfileKey,homeStages,homeLimits,projectHome,loadSchedule
  }=ports;
  const profileKey=localStorage.getItem('career-profile-local-key');
  const currentFilter=root.homeView?.filter;
  root.homeView?.dispose();
  let disposed=false;
  let opener:HTMLButtonElement|undefined,openerKey:string|undefined,detail:Detail|undefined;
  const remembered=pageState('overview',()=>({filter}));
  let filter:string=currentFilter??remembered.filter??'all';
  const endpoints={career:'/api/profile/career',profile:'/api/profile',resumes:'/api/profile/resumes',workbench:workbenchUrl.view};
  const values:HomeSources={},state={} as Flags,versions:Partial<Record<Key,number>>={};
  root.className='home-overview';root.replaceChildren();
  const header=document.querySelector<HTMLElement>('.content.page>header');if(header)header.hidden=true;

  const valid=()=>!disposed&&root.isConnected;
  const overview=createOverview(root);
  function choose(key:string){
    if(key!==filter){
      filter=key;
      changeStage(root,draw);
    }
    root.querySelector<HTMLElement>('[data-home-filter="'+key+'"]')?.focus({preventScroll:true});
  }
  function draw(){
    if(!valid())return;
    const focus=(document.activeElement as HTMLElement|null)?.dataset.homeFilter;
    const data=projectHome(values),scroller=document.getElementById('main-scroll'),top=scroller?.scrollTop??0;
    // Hiding draft-only cards must not bring back first-use prompts.
    const firstSteps=data.jobs?.length===0&&(values.resumes?.library?.items??data.resumes)?.length===0;
    const needsExperience=data.experiences?.length===0;
    root.toggleAttribute('data-first-steps',firstSteps);
    root.setAttribute('aria-busy',String(Object.values(state).some(s=>s==='loading')));
    overview.draw({
      data,firstSteps,needsExperience,filter,state,stages:homeStages,limits:homeLimits,
      icons,choose,read,open,loading:showReadPlaceholder
    });
    updateTourInventory('home',data.jobs?.length,filter==='all');
    if(focus)root.querySelector<HTMLElement>('[data-home-filter="'+focus+'"]')?.focus({preventScroll:true});
    if(scroller)scroller.scrollTop=top;
  }
  function ensureDetail():Detail {
    if(detail)return detail;
    const dialog=node(document.body,'dialog',undefined,'home-detail-dialog');
    const head=node(dialog,'header',undefined,'dialog-head'),title=node(head,'h2');
    title.id='home-detail-title';
    dialog.setAttribute('aria-labelledby',title.id);
    const close=node(head,'button',undefined,'close-icon');
    close.type='button';
    close.setAttribute('aria-label','关闭');
    icon(close,'close');
    close.onclick=()=>dialog.close();
    const body=node(dialog,'section',undefined,'dialog-body');
    body.tabIndex=0;
    body.setAttribute('aria-label','完整内容');
    const footer=node(dialog,'footer',undefined,'dialog-foot');
    dialog.addEventListener('close',()=>{
      if(opener?.isConnected)opener.focus({preventScroll:true});
      else if(openerKey)root.querySelector<HTMLElement>('[data-home-open="'+CSS.escape(openerKey)+'"]')?.focus({preventScroll:true});
    });
    const controls=createHomeDetail({dialog,title,body,footer,close},{
      open,addSchedule,valid,compass:icons.compass,
      mail:id=>get(workbenchUrl.mail+'?id='+encodeURIComponent(id))
    });
    detail={dialog,...controls};
    return detail;
  }
  async function open(key:string,source:HTMLButtonElement,step=0){
    const surface=ensureDetail(),data=projectHome(values);
    if(!surface.dialog.open){opener=source;openerKey=key;}
    surface.show(key,source,step,data,filter);
  }

  async function addSchedule() {
    let saving=false, baseline='';
    let form:Form|undefined, save:HTMLButtonElement;
    const snapshot=()=>form?JSON.stringify(form.readValues()):'';
    const feedback=document.createElement('p');
    feedback.role='status';
    const drawer=createDrawer('添加日程',()=>{},feedback,{
      unsavedCopyId:'P110',centered:true,contextTools:true,saveOnClose:false,
      isDirty:()=>snapshot()!==baseline,canClose:()=>!saving
    });
    drawer.dialog.classList.add('suite-schedule-editor');
    const panel=document.createElement('section');
    drawer.open(panel);
    drawer.dialog.addEventListener('close',()=>removeSurface(drawer.dialog),{once:true});
    panel.append(feedback);
    try {
      const owner=checkedProfileKey(profileKey);
      const [data,{mountSchedule}]=await Promise.all([
        get<Omit<CalendarData,'save'>>('/api/profile/career'),loadSchedule()
      ]);
      if(!drawer.dialog.open)return;
      form=scheduleForm(panel,{
        ...data,profileKey:owner,
        save:async body=>{
          await requestJson('/api/profile/career/edit',{
            method:'POST',
            headers:{'x-profile-key':checkedProfileKey(profileKey),'content-type':'application/json'},
            body:JSON.stringify(body)
          });
          baseline=snapshot();
          saving=false;
          drawer.close();
          document.dispatchEvent(new Event('career-data-changed'));
        }
      },async work=>{
        if(saving)return;
        saving=true;
        save.disabled=true;
        try {await work();}
        catch(cause) {
          const error=cause as {profileChanged?:boolean;message:string};
          feedback.textContent=error.profileChanged?error.message:'日程未保存，输入已保留，请重试。';
        } finally {
          saving=false;
          save.disabled=false;
        }
      },{mountSchedule});
      form.id='home-schedule-'+crypto.randomUUID();
      form.querySelector<HTMLButtonElement>('button[type=submit]')!.hidden=true;
      save=node(drawer.footer,'button','保存安排','primary');
      save.type='submit';
      save.setAttribute('form',form.id);
      baseline=snapshot();
    } catch {
      feedback.textContent='无法读取安排，请关闭后重试。';
    }
  }

  // Read sections independently. Never use an obsolete response after a
  // retry or a navigation. Coalesce overlapping paints, not network calls.
  let pendingDraw:number|undefined;
  function showUpdates() {
    if(!Object.values(state).includes('loading')) {
      cancelAnimationFrame(pendingDraw!);
      pendingDraw=undefined;
      draw();
    } else pendingDraw??=requestAnimationFrame(()=>{pendingDraw=undefined;draw()});
  }
  async function read<K extends Key>(key:K) {
    const version=versions[key]=(versions[key]??0)+1;
    if(state[key]!=='loading') {
      state[key]='loading';
      showUpdates();
    }
    try {
      const value=await get<HomeSources[K]>(endpoints[key]);
      if(!valid()||versions[key]!==version)return;
      values[key]=value;
      state[key]='ready';
    } catch {
      if(!valid()||versions[key]!==version)return;
      delete values[key];
      state[key]='error';
    }
    showUpdates();
  }

  const keys=Object.keys(endpoints) as Key[];
  const refresh=()=>void Promise.all(keys.map(read));
  document.addEventListener('career-data-changed',refresh);
  document.addEventListener('profile-data-changed',refresh);
  root.homeView={
    get filter(){return filter;},
    dispose(){
      disposed=true;
      cancelAnimationFrame(pendingDraw!);
      overview.dispose();
      document.removeEventListener('career-data-changed',refresh);
      document.removeEventListener('profile-data-changed',refresh);
      if(detail){
        if(detail.dialog.open)detail.dialog.close();
        void removeSurface(detail.dialog).then(removed=>{if(removed)detail!.dispose();});
      }
    }
  };
  for(const key of keys)state[key]='loading';
  draw();
  await Promise.all(keys.map(read));
  if(valid())root.classList.add('home-ready');
}
