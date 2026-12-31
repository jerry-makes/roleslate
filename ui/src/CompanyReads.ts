import type {companyJob} from '../../app/job-company-view.mjs';
import type {CompanySummary} from './company-contract';

type Job=ReturnType<typeof companyJob>;
export interface Page {
  jobs: Job[];
  announcements: {id:string;title:string;url:string;count:number}[];
  page: number;
  total: number;
  pageSize: number;
}
export interface Selection {
  company: CompanySummary;
  query: URLSearchParams;
  notice: string;
  keyword: string;
  favoriteOpening: boolean;
  presented?: boolean;
  jobOpener: HTMLButtonElement|null;
  scroll: number;
}
export interface Picker {
  current: ()=>Selection|null;
  loadJobs: (query: URLSearchParams,key:string,page:number,notice:string,keyword:string,signal:AbortSignal)=>Promise<Page>;
  openJob: (job:Job, signal:AbortSignal)=>Promise<unknown>;
  paint: (page:Page)=>void;
  addRetry: (retry:()=>void)=>void;
  placeholder: (container:HTMLElement,label:string)=>void;
  controls: HTMLElement;
  content: HTMLElement;
  body: HTMLElement;
  feedback: HTMLElement;
  pager: HTMLElement;
  position: HTMLElement;
  previous: HTMLButtonElement;
  next: HTMLButtonElement;
  close: HTMLButtonElement;
  search: HTMLInputElement;
}

// A company read and a detail read share one slot. Each completion must still
// belong to the same opening of the picker, even when its company key is reused.
export function createCompanyReads({
  current,loadJobs,openJob,paint,addRetry,placeholder,
  controls,content,body,feedback,pager,position,previous,next,close,search,
}:Picker){
  let request: AbortController|null=null;
  let searchTimer: number|null=null;

  function stopSearch(){
    if(searchTimer!==null)window.clearTimeout(searchTimer);
    searchTimer=null;
  }
  function setReading(reading:boolean){
    content.inert=reading;
    if(reading)content.setAttribute('aria-busy','true');
    else content.removeAttribute('aria-busy');
  }
  function scheduleSearch(){
    if(!current())return;
    stopSearch();
    request?.abort();
    setReading(true);
    searchTimer=window.setTimeout(submit,180);
  }
  function submit(){
    const selection=current();
    if(selection)void read(1,controls.querySelector('select')?.value??selection.notice);
  }
  function hideLinks(hidden:boolean){
    for(const link of controls.querySelectorAll<HTMLElement>('[data-notice-link],.pool-company-source-link')){
      link.hidden=hidden;
    }
  }
  function reset(){
    stopSearch();
    setReading(false);
    request?.abort();
    request=null;
  }

  async function read(page:number,notice:string){
    const selection=current();
    if(!selection)return;
    stopSearch();
    const keyword=search.value.trim();
    if(keyword!==selection.keyword)page=1;
    request?.abort();
    hideLinks(notice!==selection.notice);
    const controller=new AbortController();
    request=controller;
    placeholder(feedback,'正在读取岗位…');
    setReading(true);
    try{
      const data=await loadJobs(selection.query,selection.company.key,page,notice,keyword,controller.signal);
      if(current()!==selection||controller.signal.aborted)return;
      const focused=document.activeElement;
      const restoreSelect=controls.contains(focused);
      const focusedPager=focused===previous?previous:focused===next?next:null;
      selection.notice=notice;
      selection.keyword=keyword;
      paint(data);
      body.scrollTop=0;
      feedback.textContent='';
      setReading(false);
      if(!selection.presented&&selection.favoriteOpening&&document.activeElement===close){
        content.querySelector<HTMLElement>('.pool-favorite')?.focus({preventScroll:true});
      }
      selection.presented=true;
      if(restoreSelect)controls.querySelector<HTMLElement>('.v3-select-trigger,select')?.focus({preventScroll:true});
      if(focusedPager){
        const target=pager.hidden?close:focusedPager.disabled?position:focusedPager;
        target.focus({preventScroll:true});
      }
    }catch{
      if(current()!==selection||controller.signal.aborted)return;
      hideLinks(false);
      const select=controls.querySelector('select');
      if(select){
        select.value=selection.notice;
        select.dispatchEvent(new Event('input'));
      }
      feedback.textContent=selection.presented?'暂时无法更新岗位，仍显示上次结果。':'岗位暂时无法读取。';
      addRetry(()=>read(page,notice));
    }finally{
      if(request===controller){
        request=null;
        if(searchTimer===null)setReading(false);
      }
    }
  }

  async function inspect(job:Job,opener:HTMLButtonElement){
    const selection=current();
    if(!selection)return;
    request?.abort();
    const controller=new AbortController();
    request=controller;
    selection.jobOpener=opener;
    selection.scroll=body.scrollTop;
    opener.disabled=true;
    placeholder(feedback,'正在读取岗位详情…');
    try{
      await openJob(job,controller.signal);
    }catch{
      if(!controller.signal.aborted&&current()===selection){
        feedback.textContent='岗位详情暂时无法读取，请重试。';
        addRetry(()=>{if(current()===selection&&opener.isConnected&&!controller.signal.aborted)void inspect(job,opener);});
      }
    }finally{
      opener.disabled=false;
      if(request===controller)request=null;
    }
  }
  return {read,inspect,scheduleSearch,submit,reset};
}
