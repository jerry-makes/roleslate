import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {createRef} from 'react';
import type {CompanySummary} from './company-contract';
import {createCompanyReads,type Page,type Picker,type Selection} from './CompanyReads';
import {mountCompanyTable,mountCompanyJobs,type CompanyActions} from './CompanyTables';
import type {EmptyAction} from '../../app/public/ui-surfaces.mjs';

type Active=Selection & {opener:HTMLElement,page:number};
type Elements=Pick<Picker,'body'|'content'|'feedback'|'pager'|'position'|'previous'|'next'|'close'|'search'|'controls'>;
type Host=Pick<CompanyActions,'summaryTitle'|'urlLink'|'addFavorite'>&
  Pick<Picker,'loadJobs'|'openJob'|'placeholder'>&{
    list:HTMLElement;
    dialog:HTMLDialogElement;
    queryScope():URLSearchParams;
    openDialog(opener:HTMLElement):void;
    closeDialog():void;
    returnFromJob():void;
    emptyRecovery():EmptyAction;
    closeIcon:typeof import('../../app/public/ui-surfaces.mjs').closeIcon;
    emptyState:typeof import('../../app/public/ui-surfaces.mjs').emptyState;
    afterSurfaceExit:typeof import('../../app/public/surface-motion.mjs').afterSurfaceExit;
  };

// Keep one native input and one scroll region for the whole dialog lifetime.
// Detail and return change visibility without replacing the active selection.
function mountPicker(host: Host, move:(delta:number)=>void) {
  const picker=document.createElement('section');
  picker.className='pool-company-picker';
  picker.hidden=true;
  (host.dialog.querySelector('.pool-detail-surface')??host.dialog).append(picker);

  const headerTitle=createRef<HTMLHeadingElement>(), total=createRef<HTMLSpanElement>();
  const dismiss=createRef<HTMLButtonElement>(), filters=createRef<HTMLDivElement>();
  const form=createRef<HTMLFormElement>(), input=createRef<HTMLInputElement>();
  const region=createRef<HTMLDivElement>(), results=createRef<HTMLDivElement>();
  const message=createRef<HTMLParagraphElement>(), pageBar=createRef<HTMLElement>();
  const prev=createRef<HTMLButtonElement>(), indicator=createRef<HTMLSpanElement>(), forward=createRef<HTMLButtonElement>();
  const root=createRoot(picker);
  flushSync(()=>root.render(<>
    <header className="pool-company-picker-header">
      <h2 id="pool-company-picker-title" ref={headerTitle}/>
      <span className="pool-company-picker-count" ref={total}/>
      <button type="button" className="secondary" ref={dismiss} onClick={host.closeDialog}/>
    </header>
    <div className="pool-company-picker-tools">
      <div className="pool-company-picker-controls" ref={filters}/>
      <form className="pool-company-picker-search" role="search" ref={form}>
        <input type="search" maxLength={200} placeholder="搜索岗位" aria-label="搜索岗位" ref={input}/>
      </form>
    </div>
    <div className="pool-company-picker-body" tabIndex={0} role="region" aria-label="公司岗位结果" ref={region}>
      <div className="pool-company-picker-content" ref={results}/>
    </div>
    <p className="pool-company-feedback" role="status" ref={message}/>
    <nav className="pool-company-picker-pagination" aria-label="公司岗位分页" ref={pageBar}>
      <button type="button" className="secondary" ref={prev} onClick={()=>move(-1)}>上一页</button>
      <span tabIndex={-1} ref={indicator}/>
      <button type="button" className="secondary" ref={forward} onClick={()=>move(1)}>下一页</button>
    </nav>
  </>));
  const slots:Elements={
    controls:filters.current!,content:results.current!,body:region.current!,feedback:message.current!,
    pager:pageBar.current!,position:indicator.current!,previous:prev.current!,next:forward.current!,
    close:dismiss.current!,search:input.current!
  };
  host.closeIcon(slots.close,'关闭公司岗位');
  return {picker,heading:headerTitle.current!,count:total.current!,searchForm:form.current!,slots};
}

// The select is enhanced by the shared native select adapter. Replacing it
// on a successful read releases the previous menu and restores its focus.
function noticeActions(host:Host,controls:HTMLElement,data:Page,notice:string,companyCount:number,choose:(id:string)=>void){
  if(data.announcements.length){
    const label=document.createElement('label');
    const text=document.createElement('span');
    text.textContent='招聘公告';
    const select=document.createElement('select');
    select.append(new Option('全部岗位',''));
    for(const entry of data.announcements)select.append(new Option(entry.title,entry.id));
    select.value=notice;
    select.onchange=()=>choose(select.value);
    label.append(text,select);
    controls.append(label);
  }
  const selected=data.announcements.find(entry=>entry.id===notice);
  if(selected){
    const link=host.urlLink(controls,{kind:'original',url:selected.url});
    if(link){
      const destination=document.createElement('span');
      destination.textContent=new URL(link.href).hostname;
      destination.className='pool-company-source-host';
      destination.dataset.noticeLink='';
      link.dataset.noticeLink='';
      controls.append(destination);
    }
  }else if(data.total===1&&companyCount===1){
    const job=data.jobs[0];
    if(job?.applyUrl)host.urlLink(controls,{kind:'apply',url:job.applyUrl});
    else if(job?.originalUrl)host.urlLink(controls,{kind:'original',url:job.originalUrl});
  }
}

export function mountCompanyPicker(host:Host){
  const {list,dialog,addFavorite,closeDialog,emptyState}=host;
  let active:Active|null=null;
  let reads:ReturnType<typeof createCompanyReads>|undefined;
  let unmountJobs:(()=>void)|undefined;
  const {picker,heading,count,searchForm,slots}=mountPicker(host,delta=>{
    if(active)void reads?.read(active.page+delta,active.notice);
  });
  const {controls,content,body,feedback,pager,position,previous,next,close,search}=slots;
  searchForm.onsubmit=event=>{event.preventDefault();reads?.submit()};
  search.oninput=event=>{if(!(event as InputEvent).isComposing)reads?.scheduleSearch()};
  Object.assign(search,{oncompositionend:()=>reads?.scheduleSearch()});
  search.onkeydown=event=>{
    if(event.key==='Escape'&&!event.isComposing){event.preventDefault();closeDialog()}
  };

  function render(companies:CompanySummary[]){
    const surface=document.createElement('div');
    surface.className='pool-company-table-surface';
    list.append(surface);
    const unmount=mountCompanyTable(surface,companies,{
      summaryTitle:host.summaryTitle,open,addFavorite,urlLink:host.urlLink
    });
    if(!companies.length){
      surface.classList.add('pool-company-empty');
      emptyState(surface,{title:'没有匹配的公司',icon:'job',primary:host.emptyRecovery()});
    }
    return unmount;
  }

  function clearJobs(){
    unmountJobs?.();
    unmountJobs=undefined;
    content.replaceChildren();
  }

  function displayPicker(visible:boolean){
    dialog.toggleAttribute('data-company-picker',visible);
    dialog.toggleAttribute('data-short-company-list',visible&&!!active&&active.company.count<=3);
    dialog.setAttribute('aria-labelledby',visible?'pool-company-picker-title':'opportunity-detail-title');
    picker.hidden=!visible;
  }

  function open(company:CompanySummary,opener:HTMLElement,favoriteOpening=false){
    reads??=createCompanyReads({
      current:()=>active,loadJobs:host.loadJobs,openJob:host.openJob,paint,placeholder:host.placeholder,
      addRetry(retry){
        const button=document.createElement('button');
        button.className='secondary';
        button.type='button';
        button.textContent='重试';
        button.onclick=retry;
        feedback.append(button);
      },
      ...slots
    });
    active={company,opener,query:host.queryScope(),page:1,notice:'',keyword:'',jobOpener:null,scroll:0,favoriteOpening};
    heading.textContent=company.name;
    count.textContent=company.count+' 个岗位';
    search.value='';
    clearJobs();
    controls.replaceChildren();
    feedback.textContent='';
    pager.hidden=true;
    body.scrollTop=0;
    displayPicker(true);
    host.openDialog(opener);
    close.focus({preventScroll:true});
    void reads.read(1,'');
  }

  function paint(data:Page){
    const current=active;
    if(!current||!reads)return;
    current.page=data.page;
    count.textContent=data.total+' 个岗位';
    controls.replaceChildren();
    clearJobs();
    noticeActions(host,controls,data,current.notice,current.company.count,id=>void reads?.read(1,id));
    if(!data.jobs.length){
      emptyState(content,{title:'没有匹配的岗位',icon:'job',compact:true,
        ...(current.keyword?{primary:{label:'清空搜索',onClick(){
          search.value='';search.focus();void reads?.read(1,current.notice);
        }}}:{})});
    }else unmountJobs=mountCompanyJobs(content,data.jobs,{inspect:reads.inspect,addFavorite});
    const pages=Math.max(1,Math.ceil(data.total/data.pageSize));
    pager.hidden=pages===1;
    previous.disabled=data.page===1;
    next.disabled=data.page>=pages;
    position.textContent='第 '+data.page+' / '+pages+' 页';
  }

  function returnFromDetail(){
    if(!active||!picker.hidden)return false;
    host.returnFromJob();
    displayPicker(true);
    feedback.textContent='';
    body.scrollTop=active.scroll;
    active.jobOpener?.focus({preventScroll:true});
    return true;
  }

  function openerFor(selection:Active){
    if(selection.opener?.isConnected)return selection.opener;
    const row=[...list.querySelectorAll<HTMLElement>('tr[data-company-key]')]
      .find(row=>row.dataset.companyKey===selection.company.key);
    return row?.querySelector<HTMLElement>(selection.favoriteOpening?'.pool-company-actions .pool-favorite':'.pool-company-main')
      ??document.querySelector<HTMLElement>('[data-pool-metric=company]');
  }

  return {render,returnFromDetail,enterJob(){
    displayPicker(false);
    if(active)dialog.querySelector<HTMLElement>('#opportunity-back')?.focus({preventScroll:true});
  },close(){
    reads?.reset();
    const opener=active?openerFor(active):null;
    active=null;
    host.afterSurfaceExit(dialog,()=>{if(!dialog.open&&!active)displayPicker(false)});
    return opener;
  }};
}
