import {overflowTitle} from './text-overflow-title.mjs';
import {node,showResultToast} from './ui-surfaces.mjs';
import {holdPanel,panelPlaceholder,revealPanelContent} from './panel-motion.mjs';
import {beginPanelRead} from './read-state.mjs';
function button(label,parent,run){const b=node('button',label,parent);b.type='button';b.className='secondary';b.onclick=run;return b}
const explain=e=>showResultToast(e.message,{error:true,persistent:true});
const timelineClock=new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function recordedTime(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(value))return null;
 const stamp=Date.parse(value);
 const day=new Date(value.slice(0,10)+'T00:00:00Z');
 return Number.isFinite(stamp)&&Number.isFinite(day.getTime())&&day.toISOString().startsWith(value.slice(0,10)+'T')?new Date(stamp):null;
}
function fileEvents(documents){
 const rows=[];
 for(const [index,doc] of documents.entries()){
  if(!doc)continue;
  const id=typeof doc.id==='string'&&doc.id.trim()?doc.id:null,owner=id??index;
  if(id||doc.title||doc.kind){
   const kind={qa:'问答',summary:'讨论总结'}[doc.kind];
   rows.push({key:JSON.stringify([owner,'draft']),id,title:doc.title||'未命名文档',detail:kind?'草稿（'+kind+'）':'草稿',date:recordedTime(doc.updatedAt)});
  }
  for(const [i,record] of (Array.isArray(doc.exports)?doc.exports:[]).entries()){
   if(!record)continue;
   const path=typeof record.path==='string'?record.path:'',name=record.name||path.split(/[\\/]/).pop();
   const directory=path.slice(0,Math.max(path.lastIndexOf('/'),path.lastIndexOf('\\'))+1);
   rows.push({key:JSON.stringify([owner,'export',record.id??i]),id,exportId:record.id,exported:true,title:name||'未命名文件',
    detail:directory?'导出至 '+directory:'导出',directory,path,date:recordedTime(record.at)});
  }
 }
 return rows.sort((a,b)=>{
  const first=a.date?.getTime()??-Infinity,second=b.date?.getTime()??-Infinity;
  return first===second?a.key.localeCompare(b.key,'en'):second-first;
 });
}
async function revealExport(documentId,exportId){
 try{const result=await window.desktopAPI.generatedFiles.reveal({documentId,exportId});if(!result?.ok)throw Error(result?.error||'无法定位这个文件。')}
 catch(error){explain(error)}
}
function wrapFilePath(parent,value){
 const pieces=value.match(/[^\\/]+[\\/]*|[\\/]+/g)??[];
 for(const [i,piece] of pieces.entries()){
  if(i)parent.append(document.createElement('wbr'));
  node('span',piece,parent).className='document-path-segment';
 }
}
function renderFileTimeline(container,documents,onOpen){
 const rows=fileEvents(documents),exportCount=rows.filter(row=>row.exported).length;
 const fragment=document.createDocumentFragment(),header=node('header',undefined,fragment);
 if(rows.length){node('h2','最近动态',header);node('span',(rows.length-exportCount)+' 份草稿、'+exportCount+' 次导出',header);}else header.remove();
 if(!rows.length){
  const empty=node('div',undefined,fragment);empty.className='document-timeline-empty';
  empty.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M3 6h7l2 3h9v11H3z"/></svg>';
  node('span','暂无已有文件',empty);
 }
 const today=new Date(),yesterday=new Date(today);
 yesterday.setDate(today.getDate()-1);
 let lastDay,group;
 for(const row of rows){
  const date=row.date,day=date?.toDateString()??'';
  if(day!==lastDay){
   lastDay=day;group=node('section',undefined,fragment);
   let heading='时间未知';
   if(date){
    if(day===today.toDateString())heading='今天';
    else if(day===yesterday.toDateString())heading='昨天';
    else heading=(date.getFullYear()!==today.getFullYear()?date.getFullYear()+' 年 ':'')+(date.getMonth()+1)+' 月 '+date.getDate()+' 日';
   }
   node('h3',heading,group);
  }
  const canReveal=row.id&&row.exportId&&row.path&&window.desktopAPI?.generatedFiles?.reveal;
  const line=node(canReveal?'div':'button',undefined,group);line.className='document-event';
  if(row.exported)line.classList.add('is-export');
  if(row.path)line.title=row.path;
  const clock=node(date?'time':'span',date?timelineClock.format(date):'—',line);
  if(date)clock.dateTime=date.toISOString();
  node('i',undefined,line).setAttribute('aria-hidden','true');
  const content=node('span',undefined,line),entry=canReveal?node('button',undefined,content):line;
  if(canReveal)entry.className='document-event-open';
  entry.type='button';entry.dataset.eventKey=row.key;
  if(!row.id)entry.setAttribute('aria-disabled','true');
  entry.setAttribute('aria-label',row.exported?(row.id?'打开关联草稿：':'导出记录：')+row.title:row.title);
  if(row.id)entry.onclick=()=>onOpen(row.id,entry,true);
  const title=node('strong',row.exported?undefined:row.title,canReveal?entry:content);
  if(row.exported)wrapFilePath(title,row.title);
  overflowTitle(title);
  entry.onfocus=()=>{
   if(!entry.matches(':focus-visible')||title.scrollHeight<=title.clientHeight+1)return;
   preview.textContent=row.title;preview.showPopover({source:entry});
  };
  entry.onblur=()=>{if(preview.matches(':popover-open'))preview.hidePopover()};
  const suffix=row.id?'':row.exported?'（无关联草稿）':'（缺少关联）',detail=row.detail+suffix;
  function showDetail(host){
   if(!row.directory){host.textContent=detail;return;}
   host.append('导出至 ');wrapFilePath(host,row.directory);host.append(suffix);
  }
  if(canReveal){
   const folder=node('button',undefined,content);showDetail(folder);folder.type='button';folder.className='document-event-folder workbench-text-link';folder.dataset.linkKind='external';
   folder.title='在文件夹中显示';folder.setAttribute('aria-label','在文件夹中显示：'+row.title);
   folder.onclick=()=>void revealExport(row.id,row.exportId);
  }else showDetail(node('small',undefined,content));
  entry.setAttribute('aria-description',[date?.toLocaleString('zh-CN')??'时间未知',detail].join('，'));
 }
 const preview=node('span',undefined,fragment);preview.className='document-filename-preview';preview.popover='hint';preview.setAttribute('aria-hidden','true');
 container.replaceChildren(fragment);
}
export function assistantDocumentUI({panel,form,config,api,getSession,selectSource,global}){
 if(!document.querySelector('link[href="/assistant-documents.css"]')){const link=node('link',undefined,document.head);link.rel='stylesheet';link.href='/assistant-documents.css'}
 const tools=node('div');tools.className='document-actions';form.before(tools);
 let shown=null,trigger=null,openRequest=null,visibleSession=null;
 tools.prepend(config);
 const pane=node('section',undefined,panel);pane.className='document-editor';pane.hidden=true;pane.setAttribute('aria-label','只读文档');
 const bar=node('header',undefined,pane);node('strong','已有文件 · 只读',bar);
 const back=button('返回对话',bar,close);
 const scroll=node('div',undefined,pane);scroll.className='document-scroll';const paper=node('article',undefined,scroll);
 let fileList,sideSwitch,fileCount,filesMode=false,listRequest=0,finishListRead;
 if(global){
  const side=panel.querySelector('.agent-sessions-content'),head=side.querySelector('header');
  fileCount=node('span','—',head);fileCount.className='agent-file-count';head.querySelector('.agent-session-count').after(fileCount);fileCount.hidden=true;
  const tabs=node('div');tabs.className='document-tabs';head.after(tabs);
  const sessions=button('会话记录',tabs,()=>switchFiles(false));sideSwitch=button('已有文件',tabs,()=>void switchFiles(true));
  fileList=node('div',undefined,side);fileList.className='document-files';fileList.hidden=true;
  function markFiles(){sessions.setAttribute('aria-pressed',String(!filesMode));sideSwitch.setAttribute('aria-pressed',String(filesMode))}
  function displayFiles(value){
   filesMode=value;
   head.querySelector('h2').textContent=value?'已有文件':'会话记录';
   head.querySelector('.agent-session-count').hidden=value;fileCount.hidden=!value;
   side.classList.toggle('files-mode',value);fileList.hidden=!value;markFiles();
  }
  async function switchFiles(value){
   const changed=value!==filesMode;
   if(!value&&openRequest?.fromFiles)openRequest=null;
   if(!value){
    ++listRequest;finishListRead?.();finishListRead=null;
    displayFiles(false);
    if(changed)revealPanelContent(side.querySelector('#agent-session-list'));
    return;
   }
   try{await fetchList(changed,displayFiles)}catch(e){displayFiles(false);explain(e)}
  }
  markFiles();
 }
 function hideDraft(){
  pane.hidden=true;pane.inert=false;panel.classList.remove('document-open','document-leaving');shown=null;paper.replaceChildren();
 }
 function render(d){
   shown=d;pane.hidden=false;panel.classList.add('document-open');
   paper.replaceChildren();scroll.scrollTop=0;
   node('h1',d.title,paper);
   for(const section of d.sections){
     const sec=node('section',undefined,paper);
     node('h2',section.heading,sec);
     if(section.type==='table'){
       const table=node('table',undefined,sec);
       for(const [i,row] of section.rows.entries()){
         const tr=table.insertRow();
         for(const value of row)node(i?'td':'th',value,tr);
       }
     }else node('p',section.answer??section.body,sec).style.whiteSpace='pre-wrap';
   }
   back.focus({preventScroll:true});
 }
 function close(){
   openRequest=null;hideDraft();trigger?.focus({preventScroll:true});
 }
 pane.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();close();}});

 async function open(id,opener,fromFiles=false){
  const request={fromFiles};openRequest=request;
  try{
   const d=await api('/documents?id='+encodeURIComponent(id));if(openRequest!==request)return;
   if(fromFiles&&getSession()?.id!==d.sessionId){
    request.sessionId=d.sessionId;await selectSource(d.sessionId);if(openRequest!==request)return;
   }
   trigger=opener;back.textContent=fromFiles?'返回列表':'返回对话';if(global&&innerWidth<=760){const closeHistory=panel.querySelector('.agent-history-close');if(closeHistory?.checkVisibility())closeHistory.click()}
   render(d);
  }catch(e){if(openRequest===request)explain(e)}finally{if(openRequest===request)openRequest=null}
 }
 async function fetchList(entering=false,display){
  const request=++listRequest;
  finishListRead?.();
  const finishRead=entering?holdPanel(panel.querySelector('#agent-session-list'),sideSwitch,()=>{
   display(true);fileList.setAttribute('aria-busy','true');panelPlaceholder(fileList,'正在读取文件');
  }):beginPanelRead(fileList,{retain:fileList.childElementCount>0});
  const release=()=>{finishRead();if(entering)fileList.removeAttribute('aria-busy');};
  finishListRead=release;
  let documents;
  try{documents=await api('/documents')}catch(e){if(request===listRequest)throw e;return}
  finally{if(finishListRead===release){release();finishListRead=null;}}
  if(request!==listRequest)return;
  if(entering)display(true);
  if(!filesMode)return;
  const focused=document.activeElement?.dataset.eventKey,origin=trigger?.dataset.eventKey;
  fileCount.textContent=documents.length+' 份';renderFileTimeline(fileList,documents,open);
  if(entering)revealPanelContent(fileList);
  if(focused||origin)for(const row of fileList.querySelectorAll('[data-event-key]')){
   if(row.dataset.eventKey===origin)trigger=row;
   if(row.dataset.eventKey===focused)row.focus({preventScroll:true});
  }
 }
 function attach(row,m){
  const b=button('',row,()=>void open(m.documentId,b));b.className='document-card secondary';b.dataset.generatedCard=m.documentId;
  const title=node('strong',m.documentTitle||'文档',b);title.className='document-card-title';
  const kind={qa:'问答文档',summary:'讨论文档'}[m.documentKind];
  if(kind)node('span',kind,b).className='document-card-kind';
  const action=node('span','打开文档',b);action.className='document-card-action';b.setAttribute('aria-label','打开文档：'+title.textContent);
 }
 function update(session){
   if(visibleSession===session?.id)return;
   visibleSession=session?.id;
   if(openRequest?.sessionId!==visibleSession)openRequest=null;
   if(shown)hideDraft();
 }
 return {attach,update};
}
