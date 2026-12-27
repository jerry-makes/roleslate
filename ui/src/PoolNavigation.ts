import type {createUpdateCard} from './PoolUpdateCard';
import type {Metrics} from '../../app/pool-update-statistics.mjs';

type Card = Pick<ReturnType<typeof createUpdateCard>,'setCounts'|'setAnnouncementCount'|'selectMetric'>;
type Query = URLSearchParams;
type Counts = Partial<Metrics>|null;
interface Host {
  params: Query;
  readonly result: {pageSize:number}|null;
  readonly renderedQuery: string;
  readonly discoveryBusy:boolean;
  readonly card:Card|null;
  readonly list:HTMLElement;
  root:HTMLElement;
  poolReadState:HTMLElement;
  noticeSearch:HTMLInputElement;
  noticeSource:HTMLSelectElement;
  defaults:Record<string,string>;
  metricParams():Query;
  inventory(id:'jobs', count:number|undefined, eligible?:boolean):void;
  comparable:typeof import('../../app/pool-update-statistics.mjs').comparablePoolScope;
  request(query:Query, signal?:AbortSignal):Promise<{poolMetrics:Counts;announcementCount:number}>;
  moveIndex(next:Query):void;
  defaultPageSize(next:Query):string;
  wantsAnnouncements():boolean;
  readControls():void;
  render():void;
  updatePoolURL():void;
  revealPanelContent(node:HTMLElement):void;
  updatePaging():void;
  sizePoolResultLayout():void;
  resultName():string;
  paintPoolNavigation(state:'loading'|'error',retry?:()=>void):void;
  refresh(options:{signal:AbortSignal}):Promise<boolean>;
  releaseReadLayer(layer:HTMLElement):void;
  addSkeleton(list:HTMLElement):HTMLElement;
  setPageSize(size:string):void;
  scrollTop():number;
}
interface Navigation {
  controller:AbortController;
  offset:number;
  promise?:Promise<boolean>;
  timer?:number;
  layer?:HTMLElement;
  status?:HTMLElement;
  strength?:number;
}
type Action={initial?:boolean;forceRead?:boolean;fromMetric?:boolean};

export function samePoolQuery(left:Query|string,right:Query|string) {
  const a=new URLSearchParams(left),b=new URLSearchParams(right);
  a.sort();b.sort();
  return a.toString()===b.toString();
}
export function poolMetricQuery(input:Query) {
  const query=new URLSearchParams(input);
  for(const name of ['page','pageSize','sort','poolMetric'])query.delete(name);
  query.sort();
  return query.toString();
}

export function createPoolNavigation(host: Host) {
  let pending:Navigation|null=null, version=0, sequence=0;
  let lastMetric=0,lastNotice=0,lastList=0;
  const nextRead=()=>++sequence;
  const metric=()=>(host.params.get('poolMetric')??'all') as Parameters<Card['selectMetric']>[0];

  // Metrics, announcements and the displayed list share a clock, but their
  // responses may legitimately arrive in different orders.
  function paintPoolMetrics(counts:Counts,scope:string,read:number) {
    const query=host.metricParams();
    if(read<lastMetric||scope!==poolMetricQuery(query))return false;
    lastMetric=read;
    const comparable=host.comparable(query,host.defaults)&&(query.get('riskGroup')??'all')==='all';
    host.inventory('jobs',counts?.all,comparable&&metric()==='all'&&(host.params.get('collection')??'all')==='all');
    host.card?.setCounts(counts,{selectedMetric:metric(),isFiltered:!comparable});
    return true;
  }
  function paintAnnouncementCount(count:number,read:number) {
    if(!Number.isSafeInteger(count)||read<lastNotice)return;
    lastNotice=read;
    host.card?.setAnnouncementCount(count);
  }
  async function refreshPoolMetrics(signal?:AbortSignal) {
    host.inventory('jobs',undefined);
    const scope=poolMetricQuery(host.metricParams()),read=nextRead();
    const query=new URLSearchParams(scope);
    query.set('includeAnnouncements','1');
    const {poolMetrics,announcementCount}=await host.request(query,signal);
    if(signal?.aborted)return false;
    paintAnnouncementCount(announcementCount,read);
    return paintPoolMetrics(poolMetrics,scope,read);
  }

  function retain(list:HTMLElement,nav:Navigation) {
    list.inert=true;
    list.setAttribute('aria-busy','true');
    host.updatePaging();
    nav.timer=window.setTimeout(()=>{
      if(pending!==nav)return;
      const layer=nav.layer=host.addSkeleton(list);
      layer.dataset.retained='';
      // Keep the live message outside the inert subtree.
      const status=nav.status=document.createElement('span');
      status.className='visually-hidden';
      status.role='status';
      list.after(status);
      status.textContent='正在读取'+host.resultName()+'…';
      host.sizePoolResultLayout();
    },400);
  }

  function navigatePool(next:Query,{initial=false,forceRead=false,fromMetric=false}:Action={}):Promise<boolean> {
    host.moveIndex(next);
    version++;
    const pageSize=next.get('pageSize')??host.defaultPageSize(next);
    const returning=!forceRead&&pending&&host.result&&!host.discoveryBusy&&
      String(host.result.pageSize)===pageSize&&samePoolQuery(next,host.renderedQuery);
    clearTimeout(pending?.timer);
    pending?.controller.abort();
    pending?.layer?.remove();
    pending?.status?.remove();
    host.list.querySelector(':scope > .pool-view-skeleton[data-retained]')?.remove();
    if(returning){
      pending=null;
      host.params=next;
      host.card?.selectMetric(metric());
      if(!host.wantsAnnouncements())host.readControls();
      host.render();
      host.updatePoolURL();
      host.revealPanelContent(host.list);
      return Promise.resolve(true);
    }
    const offset=fromMetric?Math.min(host.scrollTop(),host.root.querySelector<HTMLElement>('.pool-update-card')?.offsetHeight??0):0;
    const controller=new AbortController(),nav:Navigation={controller,offset};
    pending=nav;
    host.params=next;
    host.setPageSize(pageSize);
    if(host.wantsAnnouncements()){
      host.noticeSearch.value=next.get('q')??'';
      host.noticeSource.value=next.get('source')??'';
    }
    host.poolReadState.hidden=true;
    host.card?.selectMetric(metric());
    const list=host.list;
    const retained=host.result&&list.childElementCount&&!list.dataset.viewRead;
    if(retained)retain(list,nav);
    else host.paintPoolNavigation('loading');

    async function read(){
      try{
        const ready=await host.refresh({signal:controller.signal});
        if(ready&&nav===pending&&retained){
          if(!nav.layer)host.revealPanelContent(list);
          else if(nav.strength!==undefined&&nav.strength>0){
            // The list has been replaced. Finish only the data-free layer.
            const layer=nav.layer;
            layer.style.animation='none';
            layer.style.opacity=String(nav.strength);
            list.append(layer);
            host.releaseReadLayer(layer);
          }
        }
        return ready;
      }catch(error){
        if(controller.signal.aborted||nav!==pending)return false;
        if(initial&&(error as Error).message==='beta_access_required')throw error;
        host.paintPoolNavigation('error',()=>void navigatePool(new URLSearchParams(host.params)));
        return false;
      }finally{
        clearTimeout(nav.timer);
        nav.status?.remove();
        if(nav===pending){
          pending=null;
          if(list.inert){
            list.inert=false;
            list.removeAttribute('aria-busy');
            host.updatePaging();
          }
        }
      }
    }
    nav.promise=read();
    return nav.promise;
  }
  return {
    get pending(){return pending},
    nextRead,navigatePool,refreshPoolMetrics,paintPoolMetrics,paintAnnouncementCount,
    beginList(){
      const read=nextRead(),at=version;
      return {read, current:()=>at===version&&read>=lastList, accept:()=>{lastList=read}};
    },
    rememberOverlay(){
      if(pending?.layer?.isConnected)pending.strength=Number(getComputedStyle(pending.layer).opacity);
    }
  };
}
