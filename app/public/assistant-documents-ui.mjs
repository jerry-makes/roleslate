import {modify,questionFormat} from './assistant-request-intent.mjs';
export {documentIntent} from './assistant-request-intent.mjs';
import {agentScope} from './agent-scenes.mjs';
import {overflowTitle} from './text-overflow-title.mjs';
import {confirmAction,protectNavigation,showResultToast} from './ui-surfaces.mjs';

import {reduceMotion} from './assistant-turn-motion.mjs';
import {documentEditPayload} from './assistant-document-edit.mjs';

function node(tag,text,parent){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;parent?.append(n);return n}
function button(label,parent,run){const b=node('button',label,parent);b.type='button';b.className='secondary';b.onclick=run;return b}
const explain=e=>showResultToast(e.message,{error:true,persistent:true});
const storagePrefix='career-document-edits:'+String(localStorage.getItem('career-profile-local-key')??'desktop')+':';
const taskKind=q=>questionFormat.test(q)?'qa':'summary';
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
  node('span','暂无生成文件',empty);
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
export function assistantDocumentUI({panel,form,config,api,getSession,getContext,newSession,onQuick,selectSource,refresh,global,feed}){
 if(!document.querySelector('link[href="/assistant-documents.css"]')){const link=node('link',undefined,document.head);link.rel='stylesheet';link.href='/assistant-documents.css'}
 if(!document.querySelector('link[href="/assistant-question-motion.css"]')){const link=node('link',undefined,document.head);link.rel='stylesheet';link.href='/assistant-question-motion.css'}
 const tools=node('div');tools.className='document-actions';form.before(tools);
 let shown=null,trigger=null,dirty=new Map(),writing=null,busy=false,openRequest=null,visibleSession=null,sessionBlocked=false;
 let reading=null;
 const latestForSession=new Map(),canConvertWeek=new Map();let generating=null;
 protectNavigation(()=>[...dirty.values()].some(group=>group.size));
 const quick=button('总结为文档',tools,()=>void onQuick(quick.textContent));
 quick.dataset.documentQuick='';
 tools.prepend(config);
 const pane=node('section',undefined,panel);pane.className='document-editor';pane.hidden=true;pane.setAttribute('aria-label','可编辑文档');
 const bar=node('header',undefined,pane);const label=node('strong','文档草稿',bar);
 const format=node('select',undefined,bar);format.setAttribute('aria-label','导出格式');format.append(new Option('Word 文档','docx'),new Option('可折叠 HTML','html'));
 const output=button('保存到电脑',bar,exportFile);const back=button('返回对话',bar,close);
 const updateExportLabel=()=>{output.textContent=format.hidden?'保存到电脑':format.value==='html'?'保存 HTML（.html）':'保存 Word（.docx）';};
 format.addEventListener('change',updateExportLabel);
 const scroll=node('div',undefined,pane);scroll.className='document-scroll';const paper=node('article',undefined,scroll);const issue=node('p',undefined,pane);issue.setAttribute('role','alert');issue.hidden=true;
 const fix=button('核对冲突',pane,async()=>{if(!shown)return;try{const id=shown.id,remote=await api('/documents?id='+encodeURIComponent(id));if(shown?.id!==id)return;
  for(const [key,p] of dirty.get(id)??[]){const original=fieldValue(remote,p);if(typeof original!=='string'){throw Error('章节结构已改变，请复制当前编辑后重新打开。')}
   if(original!==p.before&&original!==p.value){if(!await confirmAction('当前内容：'+original+'\n\n你的编辑：'+p.value,{title:'用你的编辑替换当前段落？',confirmLabel:'替换段落',danger:false}))return;p.before=original;persistPending(id)}}
  await flush()
 }catch(e){explain(e)}});fix.hidden=true;
 let fileList,sideSwitch,fileCount,filesMode=false,listRequest=0;
 if(global){
  const side=panel.querySelector('.agent-sessions-content'),head=side.querySelector('header');
  fileCount=node('span','—',head);fileCount.className='agent-file-count';head.querySelector('.agent-session-count').after(fileCount);fileCount.hidden=true;
  const tabs=node('div');tabs.className='document-tabs';head.after(tabs);
  const sessions=button('会话记录',tabs,()=>switchFiles(false));sideSwitch=button('生成文件',tabs,()=>void switchFiles(true));
  fileList=node('div',undefined,side);fileList.className='document-files';fileList.hidden=true;
  function markFiles(){sessions.setAttribute('aria-pressed',String(!filesMode));sideSwitch.setAttribute('aria-pressed',String(filesMode))}
  async function switchFiles(value){if(!value&&openRequest?.fromFiles)openRequest=null;filesMode=value;head.querySelector('h2').textContent=value?'生成文件':'会话记录';head.querySelector('.agent-session-count').hidden=value;fileCount.hidden=!value;side.classList.toggle('files-mode',value);fileList.hidden=!value;markFiles();if(value)try{await fetchList()}catch(e){explain(e)}}
  markFiles();
 }
 function markError(e){issue.textContent=e.message;issue.hidden=false;fix.hidden=!dirty.get(shown?.id)?.size}
 function fieldValue(d,p){if(p.field==='title')return d.title;const s=d.sections.find(s=>s.id===p.sectionId);return p.field==='cell'?s?.rows?.[p.row]?.[p.column]:s?.[p.field]}
 function persistPending(id){const group=dirty.get(id);try{if(group?.size)localStorage.setItem(storagePrefix+id,JSON.stringify([...group]));else localStorage.removeItem(storagePrefix+id)}catch{if(group?.size)markError(Error('本机未能暂存编辑，请等待保存后关闭。'))}}
 function restorePending(id){if(dirty.has(id))return;let items=[];try{items=JSON.parse(localStorage.getItem(storagePrefix+id)||'[]')}catch{}dirty.set(id,new Map(items))}
 function queue(id,k,p,before,value){const group=dirty.get(id),old=group.get(k);group.set(k,{...p,before:old?.before??before,value});persistPending(id);void flush().catch(()=>{})}
 async function drain(){
  for(const [id,group] of dirty){for(const [k,p] of group){const sent={...p};let result;
   try{result=await api('/documents/edit',{id,...await documentEditPayload(sent)})}catch(e){if(shown?.id===id)markError(e);throw e}
   if(shown?.id===id)shown.revision=result.revision;const next=group.get(k);
   if(next.value===sent.value)group.delete(k);else next.before=sent.value;persistPending(id);
   if(sent.field==='title'){for(const card of feed.querySelectorAll('[data-generated-card]'))if(card.dataset.generatedCard===id){const title=card.querySelector('.document-card-title');title.textContent=sent.value||'未命名文档';card.setAttribute('aria-label','打开文档：'+title.textContent)}}
  }}
 }
 async function flush(){if(!writing)writing=(async()=>{while([...dirty.values()].some(g=>g.size))await drain();issue.hidden=fix.hidden=true})().finally(()=>{writing=null});return writing;
 }
 function editor(tag,parent,d,p,aria){const n=node(tag,undefined,parent);const k=JSON.stringify(p),current=fieldValue(d,p);
  n.contentEditable='plaintext-only';n.setAttribute('role','textbox');n.setAttribute('aria-label',aria);n.textContent=dirty.get(d.id)?.get(k)?.value??current;
  let before=n.textContent;n.oninput=()=>{const value=n.innerText;queue(d.id,k,p,before,value);before=value};
  return n;
 }
 function rememberReading(){
  if(shown&&!pane.hidden)reading={id:shown.id,top:scroll.scrollTop,expanded:new Set([...paper.querySelectorAll('details[open]')].map(q=>q.dataset.section))};
 }
 function hideDraft(){
  pane.hidden=true;pane.inert=false;panel.classList.remove('document-open','document-leaving');shown=null;paper.replaceChildren();
 }
 const entrance=()=>pane.getAnimations().find(a=>a.animationName==='agent-document-enter');
 function render(d){
  if(shown&&shown.id!==d.id)rememberReading();
  shown=d;latestForSession.set(d.sessionId,d.id);canConvertWeek.set(d.id,d.sections.some(s=>s.heading==='本周行动'&&s.type==='text'));update(getSession(),sessionBlocked);pane.hidden=false;panel.classList.add('document-open');paper.replaceChildren();scroll.scrollTop=0;issue.hidden=fix.hidden=true;restorePending(d.id);
  paper.parentElement.querySelector('.document-qa-find')?.remove();
  editor('h1',paper,d,{field:'title'},'文档标题');format.hidden=d.kind!=='qa'&&d.preferredFormat!=='html';format.value=d.preferredFormat==='html'?'html':'docx';updateExportLabel();
  label.textContent='文档草稿';
  for(const s of d.sections){const pos={sectionId:s.id};if(s.type==='qa'){
    const details=node('details',undefined,paper),summary=node('summary',undefined,details);details.className='document-question';details.dataset.section=s.id;details.open=reading?.id===d.id&&reading.expanded.has(s.id);
    const q=editor('span',summary,d,{...pos,field:'heading'},'编辑问题');
    const syncQuestion=()=>{
     q.contentEditable=details.open?'plaintext-only':'false';
     if(details.open){q.setAttribute('role','textbox');q.setAttribute('aria-label','编辑问题');q.tabIndex=0}
     else{q.removeAttribute('role');q.removeAttribute('aria-label');q.removeAttribute('tabindex')}
    };
    const nameQuestion=()=>summary.setAttribute('aria-label',q.textContent||'未命名问题');
    q.addEventListener('input',nameQuestion);nameQuestion();details.addEventListener('toggle',syncQuestion);syncQuestion();
    q.addEventListener('click',e=>{if(details.open)e.preventDefault()});
    editor('div',details,d,{...pos,field:'answer'},'编辑回答');continue;
   }
   const sec=node('section',undefined,paper);editor('h2',sec,d,{...pos,field:'heading'},'章节标题');
   if(s.type==='text'){editor('div',sec,d,{...pos,field:'body'},s.heading+'正文');continue}
   const table=node('table',undefined,sec);for(const [row,cells] of s.rows.entries()){const tr=table.insertRow();cells.forEach((_,column)=>{const cell=node(row?'td':'th',undefined,tr);editor('div',cell,d,{...pos,field:'cell',row,column},'第 '+(row+1)+' 行第 '+(column+1)+' 列')})}
  }
  const questions=[...paper.querySelectorAll('.document-question')];
  if(questions.length){
   const find=node('div');find.className='document-qa-find';paper.before(find);
   const input=node('input',undefined,find);input.type='search';input.placeholder='查找题目或答案';input.setAttribute('aria-label',input.placeholder);
   const empty=node('p','没有匹配的题目',find);empty.hidden=true;empty.role='status';
   let beforeSearch=null;
   function filter(){
    const term=input.value.trim().toLocaleLowerCase();
    if(term&&!beforeSearch)beforeSearch=new Set(questions.filter(row=>row.open));
    if(!term&&beforeSearch){for(const row of questions)row.open=beforeSearch.has(row);beforeSearch=null;}
    for(const row of questions)row.hidden=!!term&&![...row.children].some(n=>n.textContent.toLocaleLowerCase().includes(term));
    empty.hidden=questions.some(row=>!row.hidden);
   }
   input.oninput=e=>{if(!e.isComposing)filter();};input.oncompositionend=filter;
   input.onkeydown=e=>{if(e.key==='Escape'&&(e.isComposing||e.keyCode===229)){e.stopPropagation();return;}if(e.key==='Escape'&&input.value){e.preventDefault();e.stopPropagation();input.value='';filter();}};
  }
  scroll.scrollTop=reading?.id===d.id?reading.top:0;
  back.focus({preventScroll:true});if(dirty.get(d.id)?.size)void flush().catch(()=>{});
 }
 async function open(id,opener,fromFiles=false){
  const request={fromFiles};openRequest=request;
  if(panel.classList.contains('document-leaving')){
   panel.classList.remove('document-leaving');pane.inert=false;
   const animation=entrance();if(animation?.playbackRate<0)animation.reverse();
   if(shown?.id===id){trigger=opener;back.textContent=fromFiles?'返回列表':'返回对话';back.focus({preventScroll:true});openRequest=null;return}
  }
  try{
   await flush();if(openRequest!==request)return;
   const d=await api('/documents?id='+encodeURIComponent(id));if(openRequest!==request)return;
   if(fromFiles&&getSession()?.id!==d.sessionId){
    request.sessionId=d.sessionId;await selectSource(d.sessionId);if(openRequest!==request)return;
   }
   trigger=opener;back.textContent=fromFiles?'返回列表':'返回对话';if(global&&innerWidth<=760){const closeHistory=panel.querySelector('.agent-history-close');if(closeHistory?.checkVisibility())closeHistory.click()}
   render(d);
  }catch(e){if(openRequest===request)explain(e)}finally{if(openRequest===request)openRequest=null}
 }
 async function close(){
  if(openRequest?.closing)return;
  const request={closing:true};openRequest=request;const current=shown;
  try{
   if(!current)return;
   await flush();if(openRequest!==request||shown!==current)return;
   rememberReading();
   if(!reduceMotion()){
    const animation=entrance();
    panel.classList.add('document-leaving');pane.inert=true;
    if(animation){animation.reverse();}
    const resize=panel.getAnimations().filter(a=>a.transitionProperty==='grid-template-columns');
    await Promise.allSettled([...(animation?[animation]:[]),...resize].map(a=>a.finished));
    if(openRequest!==request||shown!==current)return;
   }
   hideDraft();
  }catch{return}finally{if(openRequest===request)openRequest=null}
  if(filesMode&&trigger?.dataset.eventKey&&innerWidth<=760){
   const history=panel.querySelector('#agent-history-toggle');
   if(history?.getAttribute('aria-expanded')==='false')history.click();
  }
  if(document.activeElement===document.body||panel.contains(document.activeElement)&&!document.activeElement.checkVisibility()){
   if(trigger?.isConnected&&trigger.checkVisibility())trigger.focus({preventScroll:true});else quick.focus({preventScroll:true});
  }
  if(filesMode)await fetchList().catch(explain);
 }
 panel.addEventListener('close-document-editor',()=>void close());
 pane.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();void close()}});
 async function fetchList(){
  const request=++listRequest;
  let documents;
  try{documents=await api('/documents')}catch(e){if(filesMode&&request===listRequest)throw e;return}
  if(!filesMode||request!==listRequest)return;
  const focused=document.activeElement?.dataset.eventKey,origin=trigger?.dataset.eventKey;
  fileCount.textContent=documents.length+' 份';renderFileTimeline(fileList,documents,open);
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
 function update(session,blocked){const id=session?.id;if(visibleSession!==id){if(!openRequest?.sessionId||openRequest.sessionId!==id)openRequest=null;if(shown){rememberReading();hideDraft()}visibleSession=id}
  sessionBlocked=blocked;
  const cards=session?.messages?.filter(m=>m.role==='assistant'&&m.documentId)??[];
  for(const card of cards)canConvertWeek.set(card.documentId,card.weekHeading);
  if(cards.length&&!latestForSession.has(id))latestForSession.set(id,cards.at(-1).documentId);
  quick.textContent=canConvertWeek.get(latestForSession.get(id))?'把本周行动改成表格':'总结为文档';quick.disabled=busy||blocked||!session?.messageTotal;
 }
 async function generate(q,onDispatch,openWhenReady=false){
  const controller=new AbortController();
  if(busy||sessionBlocked)return false;let session=getSession();const initialId=session?.id,initialScope=agentScope(getContext());if(!session?.messageTotal&&taskKind(q)!=='qa'&&!/html|岗位|职位/i.test(q)){explain(Error('请先选择有聊天记录的对话。'));return false}
  busy=true;quick.disabled=true;
  try{await flush();let d,section;
   if(modify(q)&&session&&(shown||latestForSession.has(session.id))&&!/(?:对话|讨论|聊天).{0,15}(?:改|转换)成/.test(q)){const id=shown?.id??latestForSession.get(session.id);if(!id)throw Error('请先生成文档，再指定要修改的章节。');d=await api('/documents?id='+encodeURIComponent(id));
    if(d.sessionId!==session.id)throw Error('请打开这份文档的原会话再修改。');const matches=d.sections.filter(s=>s.heading&&q.includes(s.heading));
    if(matches.length!==1)throw Error('请在指令中写明一个章节的完整标题。');section=matches[0];
   }
   let configurationSignature;const headers={'x-profile-key':localStorage.getItem('career-profile-local-key')??''};
   const configResponse=await fetch('/api/app-configuration',{headers});if(!configResponse.ok)throw Error('无法读取 AI 配置。');const settings=await configResponse.json();
   if(settings.modelExecution){const r=await fetch('/api/profile/ai-models',{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({action:'describe',feature:'assistant'})});const info=await r.json();if(!r.ok){const {aiError}=await import('./ai-models-client.mjs');throw Error(info.error?aiError(Error(info.error)):'请在 AI 配置选择模型。')}configurationSignature=info.configurationSignature}
   else if(!settings.configured)throw Error('请先打开 AI 配置并选择模型。');
   if(getSession()?.id!==initialId||agentScope(getContext())!==initialScope)return false;
   if(!session){const id=await newSession();session=getSession();if(!id||session?.id!==id)return false}
   const recentCard=session.messages?.findLast(m=>m.role==='assistant'&&m.documentId);
   const prior=session.messages?.findLast(m=>m.role==='user'&&/问答|面试题|面试问题|文档|HTML/i.test(m.text));
   const followUp=/刚才|那个|这份|上次|再(?:找|查|生成)|重新/.test(q);
   const useQuestions=taskKind(q)==='qa'||followUp&&(prior?questionFormat.test(prior.text):recentCard?.documentKind==='qa');
   const kind=section?d.kind:useQuestions?'qa':'summary';
   generating={id:session.id,controller};
   const out=await api('/documents/generate',{sessionId:session.id,context:getContext(),instruction:q,kind,confirmed:true,configurationSignature,requestId:crypto.randomUUID(),...(section?{documentId:d.id,sectionId:section.id,revision:d.revision}:{})},()=>{if(getSession()?.id!==session.id||agentScope(getContext())!==initialScope)throw Error('当前对话已变化。');onDispatch?.(session.id)},controller.signal);
   latestForSession.set(session.id,out.id);await refresh();if(filesMode)await fetchList();
   const following=feed.scrollHeight-feed.scrollTop-feed.clientHeight<80;
   if(getSession()?.id===session.id&&(shown?.id===out.id||openWhenReady&&global&&following))await open(out.id,quick);
   return session.id;
  }catch(e){if(!controller.signal.aborted)explain(e);return false}finally{generating=null;busy=false;update(getSession(),sessionBlocked)}
 }
 async function exportFile(){if(!shown||output.disabled)return;const originDocument=shown,selectedFormat=format.value;output.disabled=true;
  try{await flush();if(shown!==originDocument)return;if(!window.desktopAPI?.generatedFiles)throw Error('请在桌面工作台保存文件。');const r=await window.desktopAPI.generatedFiles.save({id:originDocument.id,revision:originDocument.revision,format:selectedFormat});
   if(r.error)throw Error(r.error);if(!r.canceled){showResultToast('已保存到 '+r.record.path,window.desktopAPI.generatedFiles.reveal&&r.record.id?{retryLabel:'在文件夹中显示',retry:()=>revealExport(originDocument.id,r.record.id)}:{});if(filesMode)await fetchList()}
  }catch(e){if(shown===originDocument)markError(e);else explain(e)}finally{output.disabled=false}
 }
 return {attach,update,generate,generating:id=>!!generating&&generating.id===id,stop:id=>{if(generating?.id===id)generating.controller.abort()},hasDocument:()=>!!shown||latestForSession.has(visibleSession),editing:()=>!!shown,close};
}
