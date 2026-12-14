import {showReadPlaceholder} from './read-state.mjs';
import {closeIcon,emptyState} from './ui-surfaces.mjs';
import {afterSurfaceExit} from './surface-motion.mjs';

const kinds={campus:'校招',social:'社招',internship:'实习'};
const paths={source:'M13 4h7v7m0-7-9 9m-1-8H5v15h14v-5',next:'M4 12h15m-6-6 6 6-6 6'};
const dateFormat=new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',timeZone:'Asia/Shanghai'});

function add(parent,tag,value,className){
  const node=document.createElement(tag);
  if(value!==undefined)node.textContent=value;
  if(className)node.className=className;
  parent?.append(node);
  return node;
}
function icon(button,name){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  svg.setAttribute('focusable','false');
  const path=document.createElementNS(svg.namespaceURI,'path');
  path.setAttribute('d',paths[name]);svg.append(path);button.append(svg);
  return svg;
}
function action(parent,text,listener,className='secondary'){
  const button=add(parent,'button',text,className);
  button.type='button';button.onclick=listener;
  return button;
}
function urlLink(parent,{url,kind}){
  let parsed;
  try{parsed=new URL(url);}catch{return null;}
  if(!['http:','https:'].includes(parsed.protocol)||parsed.username||parsed.password)return null;
  const link=add(parent,'a',undefined,'pool-company-source-link');
  link.href=parsed.href;link.target='_blank';link.rel='noopener noreferrer';
  icon(link,'source');link.append(kind==='apply'?'去投递':'查看原文');
  return link;
}
function date(parent,value,prefix='',suffix='',className){
  const stamp=Date.parse(value);
  if(!Number.isFinite(stamp))return null;
  const time=add(parent,'time',prefix+dateFormat.format(stamp)+suffix,className);
  time.dateTime=new Date(stamp).toISOString();return time;
}
function companyTime(parent,company){
  return date(parent,company.deadline,'',' 截止','pool-company-deadline')
    ??date(parent,company.publishedAt,'',' 发布','pool-company-published');
}

export function companySummaryTitle(title,company){
  const original=title.trim();
  let label=original.replace(/^(?:\(高级\)|（高级）)\s*/u,'');
  const employer=String(company??'').normalize('NFKC').replace(/\s+/gu,'');
  const knownBrandTitle=original.normalize('NFKC')==='成本兼收货主管(万怡酒店)';
  while(label){
    const suffix=/(?:\(([^()]*)\)|（([^（）]*)）)\s*$/u.exec(label);
    if(!suffix)break;
    const note=(suffix[1]??suffix[2]).normalize('NFKC').trim();
    const compact=note.replace(/\s+/gu,'');
    const code=/^(?:J\d{4,}|(?:岗位|职位)(?:编号|编码)\s*:?\s*[A-Z\d_-]+)$/iu.test(note);
    const repeatedEmployer=compact.length>=2&&(compact===employer||
      /(?:酒店|集团|公司)$/u.test(compact)&&employer.includes(compact));
    if(!code&&!repeatedEmployer&&!(knownBrandTitle&&note==='万怡酒店'))break;
    label=label.slice(0,suffix.index).trimEnd();
  }
  return label||original;
}
function conditions(parent,job){
  const pair=add(parent,'div',undefined,'pool-company-conditions');
  if(!job.education&&!job.experience){add(pair,'span','条件未说明');return;}
  add(pair,'span',job.education?'学历：'+job.education:'学历未说明');
  add(pair,'span',job.experience?'经验：'+job.experience:'经验未说明');
}
function companyTags(parent,types){
  const tags=add(parent,'div',undefined,'pool-company-tags');
  for(const type of types){
    if(!Object.hasOwn(kinds,type))continue;
    add(tags,'span',kinds[type],'pool-company-tag').dataset.kind=type;
  }
  if(!tags.childElementCount)add(tags,'span','—');
}

export function installPoolCompanyView({list,dialog,queryScope,loadJobs,openDialog,closeDialog,openJob,returnFromJob,emptyRecovery,addFavorite}){
  let active=null,request=null,searchTimer=null;
  const picker=add(dialog.querySelector('.pool-detail-surface')??dialog,'section',undefined,'pool-company-picker');
  picker.hidden=true;
  const header=add(picker,'header',undefined,'pool-company-picker-header');
  const heading=add(header,'h2');heading.id='pool-company-picker-title';
  const count=add(header,'span',undefined,'pool-company-picker-count');
  const close=action(header,undefined,closeDialog);closeIcon(close,'关闭公司岗位');
  const tools=add(picker,'div',undefined,'pool-company-picker-tools');
  const controls=add(tools,'div',undefined,'pool-company-picker-controls');
  const searchForm=add(tools,'form',undefined,'pool-company-picker-search');searchForm.setAttribute('role','search');
  const search=add(searchForm,'input');search.type='search';search.maxLength=200;
  search.placeholder='搜索岗位';search.setAttribute('aria-label','搜索岗位');
  searchForm.onsubmit=event=>{event.preventDefault();if(active)void read(1,selectedNotice());};
  search.oninput=event=>{if(!event.isComposing)scheduleSearch();};
  search.oncompositionend=scheduleSearch;
  search.onkeydown=event=>{if(event.key==='Escape'&&!event.isComposing){event.preventDefault();closeDialog();}};
  const body=add(picker,'div',undefined,'pool-company-picker-body');
  body.tabIndex=0;body.setAttribute('role','region');body.setAttribute('aria-label','公司岗位结果');
  const content=add(body,'div',undefined,'pool-company-picker-content');
  const feedback=add(picker,'p',undefined,'pool-company-feedback');feedback.setAttribute('role','status');
  const pager=add(picker,'nav',undefined,'pool-company-picker-pagination');
  pager.setAttribute('aria-label','公司岗位分页');
  const previous=action(pager,'上一页',()=>read(active.page-1,active.notice));
  const position=add(pager,'span');
  position.tabIndex=-1;
  const next=action(pager,'下一页',()=>read(active.page+1,active.notice));
  function render(companies){
    const surface=add(list,'div',undefined,'pool-company-table-surface');
    const table=add(surface,'table',undefined,'pool-company-table');
    table.setAttribute('aria-label','公司列表');
    const row=add(add(table,'thead'),'tr');
    for(const [label,cls]of [['公司 / 岗位',''],['行业','pool-company-industry-cell'],['地点','pool-company-location'],['时间','pool-company-time'],['要求','pool-company-tags-cell'],['操作','']]){
      const column=add(row,'th',label,cls);column.scope='col';
      if(label==='时间')column.title='优先显示截止日期，无截止日期时显示发布日期';
    }
    const tbody=add(table,'tbody');
    for(const company of companies){
      const tr=add(tbody,'tr');tr.dataset.companyKey=company.key;
      if(company.favoriteJob)tr.dataset.opportunityId=company.favoriteJob.id;
      const entry=add(tr,'th');entry.scope='row';
      const identity=add(entry,'div',undefined,'pool-company-identity');
      const heading=add(identity,'div',undefined,'pool-company-name');
      add(heading,'strong',company.name);
      date(heading,company.updatedAt,'本地更新 ','','pool-company-update');
      const titles=company.titles.slice(0,2).map(title=>companySummaryTitle(title,company.name));
      const summary=add(identity,'p',undefined,'pool-company-summary');
      add(summary,'span',titles.join('、'),'pool-company-summary-titles');
      if(company.count>titles.length)add(summary,'span',' 等 '+company.count+' 项','pool-company-more-count');
      const locations=company.locations.join('、')+(company.locationCount>company.locations.length?' 等 '+company.locationCount+' 项':'');
      const mobile=add(entry,'div',undefined,'pool-company-mobile');
      if(locations)add(mobile,'p',locations);
      companyTime(mobile,company);companyTags(mobile,company.types);
      add(tr,'td','—','pool-company-industry-cell');
      add(tr,'td',locations||'—','pool-company-location');
      const time=add(tr,'td',undefined,'pool-company-time');
      if(!companyTime(time,company))add(time,'span','—');
      companyTags(add(tr,'td',undefined,'pool-company-tags-cell'),company.types);
      const functions=add(add(tr,'td'),'div',undefined,'pool-company-actions pool-table-actions');
      if(company.link)urlLink(functions,company.link);
      const button=action(functions,'查看详细',event=>open(company,event.currentTarget),'pool-company-main pool-table-open');
      button.setAttribute('aria-label','查看详细：'+company.name);
      tr.addEventListener('click',event=>{
        if(!event.target.closest('a,button,input,select,label')&&!window.getSelection()?.toString())open(company,button);
      });
      const favorite=addFavorite(functions,company.favoriteJob,event=>open(company,event.currentTarget,true));
      if(!company.favoriteJob){
        favorite.title='先选岗位';
        favorite.setAttribute('aria-haspopup','dialog');
        favorite.setAttribute('aria-label','选岗收藏：'+company.name);
      }
    }
    if(!companies.length){
      surface.classList.add('pool-company-empty');
      emptyState(surface,{title:'没有匹配的公司',icon:'job',primary:emptyRecovery()});
    }
  }

  function open(company,opener,favoriteOpening=false){
    active={company,opener,query:queryScope(),page:1,notice:'',keyword:'',jobOpener:null,scroll:0,favoriteOpening};
    heading.textContent=company.name;count.textContent=company.count+' 个岗位';
    search.value='';
    content.replaceChildren();controls.replaceChildren();feedback.textContent='';pager.hidden=true;body.scrollTop=0;
    displayPicker(true);openDialog(opener);close.focus({preventScroll:true});
    void read(1,'');
  }

  function displayPicker(visible){
    dialog.toggleAttribute('data-company-picker',visible);
    dialog.toggleAttribute('data-short-company-list',visible && active?.company.count <= 3);
    dialog.setAttribute('aria-labelledby',visible?'pool-company-picker-title':'opportunity-detail-title');
    picker.hidden=!visible;
  }
  function selectedNotice(){return controls.querySelector('select')?.value??active.notice;}
  function stopSearch(){clearTimeout(searchTimer);searchTimer=null;}
  function setReading(reading){
    content.inert=reading;
    if(reading)content.setAttribute('aria-busy','true');else content.removeAttribute('aria-busy');
  }
  function scheduleSearch(){
    if(!active)return;
    stopSearch();request?.abort();setReading(true);
    searchTimer=setTimeout(()=>{if(active)void read(1,selectedNotice());},180);
  }
  function paint(data){
    const current=active;
    current.page=data.page;
    count.textContent=data.total+' 个岗位';
    controls.replaceChildren();content.replaceChildren();
    if(data.announcements.length){
      const label=add(controls,'label');
      add(label,'span','招聘公告');
      const select=add(label,'select');
      add(select,'option','全部岗位').value='';
      for(const notice of data.announcements)add(select,'option',notice.title).value=notice.id;
      select.value=current.notice;select.onchange=()=>read(1,select.value);
    }
    const selected=data.announcements.find(notice=>notice.id===current.notice);
    if(selected){
      const link=urlLink(controls,{kind:'original',url:selected.url});
      if(link){
        const destination=add(controls,'span',new URL(link.href).hostname,'pool-company-source-host');
        destination.dataset.noticeLink='';link.dataset.noticeLink='';
      }
    }
    else if(data.total===1&&current.company.count===1){
      const job=data.jobs[0],original=job?.originalUrl;
      if(job?.applyUrl)urlLink(controls,{kind:'apply',url:job.applyUrl});
      else if(original)urlLink(controls,{kind:'original',url:original});
    }
    if(!data.jobs.length)emptyState(content,{title:'没有匹配的岗位',icon:'job',compact:true,
      ...(current.keyword?{primary:{label:'清空搜索',onClick(){search.value='';search.focus();void read(1,current.notice);}}}:{})});
    else{
      const table=add(content,'table',undefined,'pool-company-jobs');table.setAttribute('aria-label','公司岗位');
      const headerRow=add(add(table,'thead'),'tr');
      for(const label of ['岗位','地点 / 类型','学历 / 经验','操作'])add(headerRow,'th',label).scope='col';
      const rows=add(table,'tbody');
      for(const job of data.jobs){
        const row=add(rows,'tr');row.dataset.companyJobId=job.id;
        const identity=add(row,'th',undefined,'pool-company-job-identity');identity.scope='row';
        add(identity,'strong',job.title);
        const meta=add(add(row,'td'),'div',undefined,'pool-company-job-meta');
        add(meta,'span',job.provinces.join('、')||'—');
        if(Object.hasOwn(kinds,job.type))add(meta,'span',kinds[job.type],'pool-company-tag').dataset.kind=job.type;
        conditions(add(row,'td'),job);
        const actions=add(add(row,'td'),'div',undefined,'pool-company-job-actions');
        addFavorite(actions,job);
        const button=action(actions,'查看详情',event=>inspect(job,event.currentTarget),'secondary pool-company-job-open');
        button.setAttribute('aria-label','查看详情：'+job.title);icon(button,'next');
      }
    }
    const pages=Math.max(1,Math.ceil(data.total/data.pageSize));
    pager.hidden=pages===1;
    previous.disabled=data.page===1;next.disabled=data.page>=pages;
    position.textContent='第 '+data.page+' / '+pages+' 页';
  }

  async function read(page,notice){
    const current=active;
    if(!current)return;
    stopSearch();
    const keyword=search.value.trim();
    if(keyword!==current.keyword)page=1;
    request?.abort();
    for(const el of controls.querySelectorAll('[data-notice-link],.pool-company-source-link'))el.hidden=notice!==current.notice;
    const controller=new AbortController();request=controller;
    showReadPlaceholder(feedback,'正在读取岗位…');setReading(true);
    try{
      const data=await loadJobs(current.query,current.company.key,page,notice,keyword,controller.signal);
      if(active!==current||controller.signal.aborted)return;
      const focused=document.activeElement;
      const restoreSelect=controls.contains(focused);
      const restorePager=focused===previous||focused===next;
      current.notice=notice;current.keyword=keyword;
      paint(data);body.scrollTop=0;feedback.textContent='';
      setReading(false);
      if(!current.presented&&current.favoriteOpening&&document.activeElement===close)
        content.querySelector('.pool-favorite')?.focus({preventScroll:true});
      current.presented=true;
      if(restoreSelect)controls.querySelector('.v3-select-trigger,select')?.focus({preventScroll:true});
      if(restorePager)(pager.hidden?close:focused.disabled?position:focused).focus({preventScroll:true});
    }catch{
      if(active!==current||controller.signal.aborted)return;
      for(const el of controls.querySelectorAll('[data-notice-link],.pool-company-source-link'))el.hidden=false;
      const select=controls.querySelector('select');if(select){select.value=current.notice;select.dispatchEvent(new Event('input'));}
      feedback.textContent=current.presented?'暂时无法更新岗位，仍显示上次结果。':'岗位暂时无法读取。';
      action(feedback,'重试',()=>read(page,notice));
    }finally{
      if(request===controller){request=null;if(searchTimer===null)setReading(false);}
    }
  }
  async function inspect(job,opener){
    const current=active;if(!current)return;
    request?.abort();
    const controller=new AbortController();request=controller;
    current.jobOpener=opener;current.scroll=body.scrollTop;
    opener.disabled=true;showReadPlaceholder(feedback,'正在读取岗位详情…');
    try{await openJob(job,controller.signal);}
    catch{
      if(!controller.signal.aborted&&active===current)feedback.textContent='岗位详情暂时无法读取，请重试。';
    }finally{opener.disabled=false;if(request===controller)request=null;}
  }
  function returnFromDetail(){
    if(!active||picker.hidden===false)return false;
    returnFromJob();
    displayPicker(true);feedback.textContent='';body.scrollTop=active.scroll;
    active.jobOpener?.focus({preventScroll:true});
    return true;
  }
  return {render,returnFromDetail,enterJob(){
    displayPicker(false);
    if(active)dialog.querySelector('#opportunity-back')?.focus({preventScroll:true});
  },
    close(){
      stopSearch();setReading(false);
      request?.abort();request=null;
      const opener=active?.opener?.isConnected?active.opener:active?
        [...list.querySelectorAll('tr[data-company-key]')].find(row=>row.dataset.companyKey===active.company.key)
          ?.querySelector(active.favoriteOpening?'.pool-company-actions .pool-favorite':'.pool-company-main')??document.querySelector('[data-pool-metric=company]'):null;
      active=null;
      afterSurfaceExit(dialog,()=>{if(!dialog.open&&!active)displayPicker(false);});
      return opener;
    }};
}

