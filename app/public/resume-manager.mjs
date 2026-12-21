import {highlightSearch} from './search-highlight.mjs';
import {pageState} from './session-navigation.mjs';
import {tutorialPreview} from './product-tour-topics.mjs';
import {TARGET_ROLE_LIMIT} from './profile-fields.mjs';
import {settlePageRead} from './read-state.mjs';
import {watchActionFeedback} from './action-feedback.mjs';
import {removeSurface} from './surface-motion.mjs';
import {resumeHasDraft} from './resume-document-state.mjs';
import {requestJson} from './request-json.mjs';
import {createResumeLibrary,resumeHistoryRows} from './resume-library-client.mjs';
import {revealPanelContent} from './panel-motion.mjs';
import {appendElement as node,confirmAction,anchoredPopover,changeWorkspacePage} from './ui-surfaces.mjs';
import {mountResumeOptimization} from './resume-optimization-page.mjs';
import {readResumeOptimizationHistory} from './resume-optimization-choices.mjs';
import {jobResumePanelHref,preferredJobResume,resumeJobMatches} from './resume-edit-transition.mjs';
import {resumeCSS,templateCSS,paginateResume,resumeBlocks} from './resume-layout.mjs';
import {resumeScreenPreview} from './resume-screen-preview.mjs';
const $=id=>document.getElementById(id);
const button=(p,text,fn,cls='secondary')=>{const b=node(p,'button',text,cls);b.type='button';b.onclick=fn;return b;};
const glyph=(p,key)=>{const n=node(p,'span',undefined,'rm-icon');n.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+({download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',arrow:'m9 5 7 7-7 7',back:'m14 5-7 7 7 7',target:'M21 12a9 9 0 1 1-9-9M12 12l8-8M15 3h6v6',clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 6v6l4 2',link:'m10 14 4-4M8 16l-2 2a4 4 0 0 1-5-5l5-5a4 4 0 0 1 6 0M16 8l2-2a4 4 0 0 1 5 5l-5 5a4 4 0 0 1-6 0',spark:'m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4Z',edit:'m15 4 5 5M4 20l5-1L20 8a2 2 0 0 0-4-4L5 15l-1 5Z',more:'M5 12h.01M12 12h.01M19 12h.01'}[key]??'M5 3h14v18H5Z')+'"/></svg>';return n;};
const key=localStorage.getItem('career-profile-local-key')??btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');localStorage.setItem('career-profile-local-key',key);
const api=(url,input,options={})=>requestJson(url,{...options,headers:{'x-profile-key':key,...(input===undefined?{}:{'content-type':'application/json'})},...(input===undefined?{}:{method:'POST',body:JSON.stringify(input)})});
const errors={resume_saved_required:'请先打开简历并保存，再继续。',resume_revision_conflict:'简历已在另一处更新，请刷新后重试。',resume_optimization_stale:'简历、个人资料或岗位分析已变化，请重新生成建议。原简历未变。',resume_job_analysis_required:'请先完成或更新这个岗位的分析。',resume_job_selection_required:'请先关联一个已完成岗位准备的岗位。',resume_submission_already_recorded:'已有投递记录，不能覆盖投递时的简历。请到我的岗位查看。',resume_submission_conflict:'岗位进度已变化，请重新打开后核对。',resume_version_not_found:'所选版本已不可用，请重新选择。',ai_invalid_response:'未获得可靠的优化建议，原简历未变。',resume_optimization_selection_required:'请选择经历描述。'};
const explain=e=>errors[e.message]??e.message??'操作未完成，请重试。';
const priorList=pageState('resume-list',()=>({filter}));
let suppressOpen=false,data,selected=new URLSearchParams(location.search).get('selected'),filter=priorList.filter??'all',view=selected?(new URLSearchParams(location.search).get('mode')==='optimize'?'optimize':'detail'):'list',detailTab=new URLSearchParams(location.search).get('tab')??'content',screen,controller,popup,drawTicket=0,previewIdentity=null;
let openLinked=new URLSearchParams(location.search).get('openLinked')==='1';
let optimizationPage,detailJobKey=new URLSearchParams(location.search).get('jobKey'),jobScope=new URLSearchParams(location.search).get('jobScope')==='1';
const canonicalJob=key=>data.jobs.find(job=>resumeJobMatches(job,key));
const jobContexts=new Map(),documentIdentity=item=>JSON.stringify([item?.id,item?.document]);
function jobContext(item,jobKey){const id=item.id+'|'+jobKey;let entry=jobContexts.get(id);if(!entry){entry={value:null};entry.promise=api('/api/profile/resumes/context?id='+encodeURIComponent(item.id)+'&job='+encodeURIComponent(jobKey)).then(c=>(entry.value=c)).catch(e=>{jobContexts.delete(id);throw e;});jobContexts.set(id,entry);}return entry;}
const edit=item=>location.href='/resume?resume='+encodeURIComponent(item.id);
watchActionFeedback($('rm-status'));
const library=createResumeLibrary({api,getDocument:()=>library.current()?.document,isDirty:()=>false,settle:async()=>{},onOpen:item=>{if(suppressOpen)selected=item.id;else edit(item);},onEmpty:()=>{},onMetadata:()=>{},status:s=>$('rm-status').textContent=s});
const date=value=>value&&Number.isFinite(Date.parse(value))?new Date(value).toLocaleDateString('zh-CN'):'未保存';
const style=node(document.head,'style');style.textContent=resumeCSS+templateCSS;
function modal(title,small=false){const opener=document.activeElement,d=node(document.body,'dialog',undefined,'rm-dialog'+(small?' rm-small-dialog':''));d.setAttribute('aria-label',title);const h=node(d,'header');node(h,'h2',title);button(h,'关闭',()=>d.close());const body=node(d,'div',undefined,'rm-dialog-body'),status=node(body,'p','');status.role='status';watchActionFeedback(status);const footer=node(d,'footer');button(footer,'取消',()=>d.close());d.addEventListener('close',()=>{removeSurface(d);opener?.isConnected&&opener.focus({preventScroll:true});},{once:true});d.showModal();return{d,body,status,footer};}
function field(p,label,value='',type='text'){const l=node(p,'label',label),c=node(l,'input');c.type=type;c.value=value;c.setAttribute('aria-label',label);return c;}
async function refresh(){
 data=await library.sources();
 let missingJob=false;
 if(openLinked){
  openLinked=false;
  const job=canonicalJob(detailJobKey);
  const resume=job&&preferredJobResume(data.library.items.filter(r=>r.jobKeys.some(key=>resumeJobMatches(job,key))));
  if(job&&!resume){location.replace(jobResumePanelHref(job.key));return;}
  if(resume){selected=resume.id;view='detail';detailTab='content';detailJobKey=job.key;jobScope=false;}
  else{selected=detailJobKey=null;view='list';missingJob=true;}
  urlState();
 }else if(data.uninitialized&&data.legacyAvailable&&!tutorialPreview){await api('/api/profile/resumes',{operation:'initialize'});data=await library.sources();}
 if(selected&&!data.library.items.some(r=>r.id===selected)){selected=null;view='list';urlState();}
 library.setActive(selected);draw();
 if(missingJob)$('rm-status').textContent='该岗位已不存在，未打开其他简历。';
}
async function action(fn){try{if(await fn()===false)return;await refresh();}catch(e){$('rm-status').textContent=explain(e);}}
function urlState(){const u=new URL(location.href);u.searchParams.delete('resume');u.searchParams.delete('openLinked');if(view==='detail'||view==='optimize'){u.searchParams.set('selected',selected);u.searchParams.set('tab',detailTab);}else{u.searchParams.delete('selected');u.searchParams.delete('tab');}if(view!=='list'&&detailJobKey)u.searchParams.set('jobKey',detailJobKey);else if(view!=='optimize'||jobScope)u.searchParams.delete('jobKey');if(view==='optimize'){u.searchParams.set('mode','optimize');if(jobScope)u.searchParams.set('jobScope','1');else u.searchParams.delete('jobScope');}else{u.searchParams.delete('mode');u.searchParams.delete('jobScope');}history.replaceState(null,'',u);}
const continuationKey='resume-manager-last-optimize';
function optimizationContinuation(){
 let record;try{record=JSON.parse(sessionStorage.getItem(continuationKey)??'null');}catch{return null;}
 if(!record)return null;
 const item=data.library.items.find(r=>r.id===record.resumeId&&r.savedAt);
 const target=record.jobKey?canonicalJob(record.jobKey):null;
 if(!item||record.jobKey&&!target)return null;
 return {item,target:target?.key??null,scoped:!!record.scoped};
}
async function returnToLibrary(continuation){
 if(continuation)try{sessionStorage.setItem(continuationKey,JSON.stringify(continuation));}catch{return false;}
 selected=detailJobKey=null;jobScope=false;view='list';library.setActive(null);urlState();
 await draw();
 if(view==='list'){const heading=document.querySelector('.rm-heading h1');heading.tabIndex=-1;heading.focus({preventScroll:true});document.getElementById('main-scroll').scrollTop=0;}
 return true;
}
function choose(item){detailJobKey=null;jobScope=false;selected=item.id;library.setActive(selected);view='detail';detailTab='content';urlState();draw();}
const recordsFor=item=>{const rows=(data.library.optimizations??[]).filter(r=>r.savedAt&&(r.sourceId===item.id||r.appliedTo===item.id));return rows.length?rows:item.optimization?[item.optimization]:[];};
const jobsFor=item=>item.jobKeys.map(k=>data.jobs.find(j=>j.key===k)?.title??'原岗位已移除');
function fitEmptyList(){const root=$('rm-cards'),scroll=document.getElementById('main-scroll');if(!root||root.hidden||!root.classList.contains('is-empty'))return;root.style.minHeight=Math.max(140,Math.floor(scroll.getBoundingClientRect().bottom-parseFloat(getComputedStyle(scroll).paddingBottom)-root.getBoundingClientRect().top))+'px';}
const emptyObserver=new ResizeObserver(fitEmptyList);emptyObserver.observe(document.getElementById('main-scroll'));addEventListener('pagehide',()=>emptyObserver.disconnect(),{once:true});
let paintedView;
function draw(){const next=view==='detail'&&!data.library.items.find(r=>r.id===selected)?'list':view;
 const changed=paintedView&&paintedView!==next;
 const paint=()=>{paintedView=next;paintManager();if(changed&&next!=='list')document.getElementById('main-scroll').scrollTop=0;};
 return changed?changeWorkspacePage(paint):paint();
}
function paintManager(){optimizationPage?.destroy();optimizationPage=null;const liveDetail=$('rm-detail'),item=data.library.items.find(r=>r.id===selected);if(view==='detail'&&!item)view='list';const list=view==='list',reuse=view==='detail'&&previewIdentity===documentIdentity(item)&&!!liveDetail.querySelector('.rm-content-preview iframe');if(!reuse){screen?.destroy();screen=null;controller?.abort();previewIdentity=null;liveDetail.replaceChildren();}popup?.hide();popup=null;const turn=++drawTicket,root=$('rm-cards'),detail=reuse?document.createElement('section'):liveDetail;root.replaceChildren();root.hidden=!list;liveDetail.hidden=list;document.querySelector('.rm-heading').hidden=!list;document.querySelector('.rm-toolbar').hidden=!list;const host=document.querySelector('.resume-management');host.dataset.resumeInventory=data.library.items.length?'available':'empty';if(!list)host.dataset.resumeId=item.id;else delete host.dataset.resumeId;document.dispatchEvent(new CustomEvent('workbench-agent-context',{detail:!list?{resumeId:item.id}:null}));
 const q=$('rm-search').value.trim().toLowerCase(),saved=data.library.items.filter(r=>r.savedAt),matches=r=>[r.name,r.targetDirection,r.document.targetRole,...jobsFor(r)].join(' ').toLowerCase().includes(q),rows=saved.filter(r=>(filter==='all'||(r.kind==='custom'?'custom':'base')===filter)&&matches(r));
 root.classList.toggle('is-empty',list&&!rows.length);if(!root.classList.contains('is-empty'))root.style.minHeight='';else requestAnimationFrame(fitEmptyList);let drafts=$('rm-drafts');if(!drafts){drafts=node(document.querySelector('.resume-management'),'section',undefined,'rm-drafts');drafts.id='rm-drafts';document.querySelector('.rm-toolbar').before(drafts);}drafts.hidden=!list;drafts.replaceChildren();if(list)for(const r of data.library.items.filter(r=>!r.savedAt&&matches(r))){const row=node(drafts,'div',undefined,'rm-draft-row');highlightSearch(node(row,'span'),r.name,q).append('（未保存草稿）');const controls=node(row,'div',undefined,'rm-draft-actions');button(controls,'继续填写',()=>edit(r));button(controls,'删除草稿',()=>action(()=>library.remove(r,{draftOnly:true})),'secondary danger rm-draft-delete');}
 if(list){$('rm-continue').hidden=!optimizationContinuation();document.querySelector('.rm-heading p').textContent=saved.length+' 份简历';for(const r of rows){const card=node(root,'article',undefined,'rm-card');card.dataset.resumeId=r.id;card.tabIndex=0;card.role='button';card.setAttribute('aria-label','打开'+r.name);card.onclick=()=>choose(r);card.onkeydown=e=>{if(e.target===card&&['Enter',' '].includes(e.key)){e.preventDefault();choose(r);}};const paper=node(card,'div',undefined,'rm-card-paper');node(paper,'span',r.kind==='custom'?'岗位定制版':'通用简历','rm-card-kind '+(r.kind==='custom'?'custom':''));const wrap=node(paper,'div',undefined,'rm-mini-wrap'),mini=node(wrap,'div',undefined,'rm-mini');const body=node(card,'div',undefined,'rm-card-body'),title=node(body,'header');highlightSearch(node(title,'h2'),r.name,q);glyph(title,'arrow');const dir=node(body,'p',undefined,'rm-card-direction');glyph(dir,'target');highlightSearch(node(dir,'span'),r.targetDirection||r.document.targetRole||'未设置方向',r.targetDirection||r.document.targetRole?q:'');const meta=node(body,'footer');const info=node(meta,'span');glyph(info,r.kind==='custom'?'spark':'link');node(info,'span',resumeHasDraft(r)?'有未保存修改':r.kind==='custom'?'岗位定制版':r.jobKeys.length+' 个关联岗位');requestAnimationFrame(()=>{if(turn!==drawTicket||!mini.isConnected)return;paginateResume(document,r.document,mini);while(mini.children.length>1)mini.lastElementChild.remove();});}
 if(!rows.length){const empty=node(root,'div',undefined,'rm-empty');node(empty,'h2',saved.length?'没有匹配的简历':'创建第一份简历');
  if(saved.length)button(empty,q?'清空搜索':'清空筛选',()=>{if(q)$('rm-search').value='';else filter='all';draw();$('rm-search').focus({preventScroll:true});},'secondary');
  else if(data.library.items.length)node(empty,'p','未保存的草稿仍可编辑。');
  else button(empty,'新建简历',()=>library.create(),'primary');}return;}
 if(view==='optimize'){optimizationPage=mountResumeOptimization(liveDetail,{api,data,item,jobKey:detailJobKey,jobScope,onSource:id=>{selected=id;library.setActive(id);urlState();host.dataset.resumeId=id;document.dispatchEvent(new CustomEvent('workbench-agent-context',{detail:{resumeId:id}}));},onTarget:key=>{detailJobKey=key||null;urlState();},onBack:returnToLibrary,onSaved:async(saved,{inPlace=false}={})=>{selected=saved.id;view='detail';jobScope=false;detailTab='content';urlState();await refresh();$('rm-status').textContent=inPlace?'已保存这份岗位简历。':'已保存岗位版，原简历未改动。';}});return;}
 const back=button(detail,'全部简历',()=>void returnToLibrary(),'rm-back');back.title='全部简历';back.setAttribute('aria-label',back.title);back.replaceChildren();glyph(back,'back');const header=node(detail,'header',undefined,'rm-detail-heading'),identity=node(header,'div'),headingRow=node(identity,'div',undefined,'return-title-row');headingRow.append(back);const title=node(headingRow,'div',undefined,'rm-title-row');node(title,'h1',item.name);node(title,'span',item.kind==='custom'?'岗位定制版':'通用简历','rm-card-kind '+(item.kind==='custom'?'custom':''));if(item.savedAt)node(title,'span','版本 '+(item.versions?.at(-1)?.revision??item.revision),'rm-version');const related=item.jobKeys.map(canonicalJob).filter(Boolean);
 const focusJob=related.find(row=>row.key===detailJobKey)??(related.length===1?related[0]:null);
 if(focusJob)node(identity,'p',[focusJob.company,focusJob.title].filter(Boolean).join(' · '),'rm-job-identity');
 const tools=node(header,'div',undefined,'rm-heading-tools');
 if(item.savedAt&&focusJob){const ai=button(tools,'AI 优化',()=>optimize(item,focusJob.key),'primary');glyph(ai,'spark');}if(resumeHasDraft(item)||!item.savedAt)node(tools,'span',resumeHasDraft(item)?'有未保存修改':'新简历','rm-save-state');const open=button(tools,'编辑简历',()=>edit(item),'secondary');glyph(open,'edit');const more=button(tools,'更多',()=>popup.toggle());glyph(more,'more');const menu=node(tools,'div',undefined,'rm-more-menu');popup=anchoredPopover(more,menu,{width:180,above:false,menu:true,sideMenu:true});const command=(label,run,cls)=>button(menu,label,()=>{popup.hide();void run();},cls);command('重命名',()=>action(()=>library.rename(item)));command('复制简历',()=>action(()=>library.duplicate(item)));command('删除简历',()=>action(async()=>{suppressOpen=true;try{if(await library.remove(item)){view='list';urlState();return true;}return false;}finally{suppressOpen=false;}}),'danger');
 const layout=node(detail,'div',undefined,'rm-detail-grid'),pane=node(layout,'section',undefined,'rm-preview-pane'),bar=node(pane,'header',undefined,'rm-pane-tools'),tabs=node(bar,'div',undefined,'rm-detail-tabs');tabs.role='group';tabs.setAttribute('aria-label','简历内容');for(const [key,text]of [['content','简历内容'],['history','修改历史'],['records','优化记录']]){const b=button(tabs,text,()=>{const changed=detailTab!==key;
   detailTab=key;urlState();draw();
   const active=liveDetail.querySelector('.rm-detail-tabs button[aria-pressed=true]');
   active?.focus({preventScroll:true});
   if(changed)revealPanelContent(liveDetail.querySelector('.rm-preview-pane > :is(.rm-content-preview,.rm-inline-history,.rm-inline-records):not([hidden])'));
  });b.setAttribute('aria-pressed',String(detailTab===key));}if(detailTab==='content'){const output=button(bar,'导出 PDF',()=>library.exportPDF(item));output.disabled=!item.savedAt;glyph(output,'download');const content=node(pane,'div',undefined,'rm-content-preview');if(item.savedAt){if(!reuse)void showDocument(content,item,turn);}else node(content,'p','保存后可预览正式版本。');}else if(detailTab==='history'){const list=node(pane,'div',undefined,'rm-inline-history');for(const row of resumeHistoryRows(item,data)){const line=node(list,'article'),label=node(line,'div');node(label,'strong',row.name);node(label,'small',date(row.date));button(line,'查看版本',event=>{library.setActive(item.id);void library.history(row.id,event.currentTarget);});}if(!list.children.length){list.classList.add('is-empty');node(list,'p','还没有保存版本。').className='rm-empty-message';}}else records(item,pane);
 const aside=node(layout,'aside',undefined,'rm-context');const directionBlock=node(aside,'section'),dh=node(directionBlock,'header');glyph(dh,'target');node(dh,'h3','求职方向');const dr=node(directionBlock,'div',undefined,'rm-context-row');node(dr,'span',item.targetDirection||item.document.targetRole||'未设置');const db=button(dr,'',()=>direction(item),'rm-icon-button');glyph(db,'edit');db.setAttribute('aria-label','设置求职方向');const jobBlock=node(aside,'section',undefined,'rm-associations'),jh=node(jobBlock,'header');
 glyph(jh,'link');node(jh,'h3','关联岗位');button(jh,'选择岗位',()=>action(()=>library.bind(item)),'secondary rm-association-button');
 if(!item.jobKeys.length)node(jobBlock,'p','尚未关联岗位','rm-muted');
 for(const key of item.jobKeys){
  const j=canonicalJob(key),line=node(jobBlock,'article',undefined,'rm-context-job'),copy=node(line,'div',undefined,'rm-context-job-copy');
  node(copy,'strong',j?.title??'原岗位已移除');if(j?.company)node(copy,'small',j.company);
  if(!j||!item.savedAt)continue;
  const paint=c=>{
   if(!c.alreadySubmitted)return;
   button(line,'查看投递记录',()=>{location.href='/my-jobs'+(c.workspaceId?'?job='+encodeURIComponent(c.workspaceId):'');},'rm-text-button rm-association-history');
  };
  const entry=jobContext(item,j.key);
  if(entry.value)paint(entry.value);else void entry.promise.then(c=>{if(turn===drawTicket&&line.isConnected)paint(c);}).catch(()=>{});
 }

 if(item.sourceResumeName){const source=node(aside,'section',undefined,'rm-source-resume');node(source,'h3','来源简历');const parent=data.library.items.find(r=>r.id===item.sourceResumeId);if(parent)button(source,parent.name,()=>choose(parent),'rm-text-button');else node(source,'p',item.sourceResumeName);}
 if(item.kind!=='custom'&&!focusJob){
  const optimizeBlock=node(aside,'section',undefined,'rm-optimize-call');glyph(optimizeBlock,'spark');node(optimizeBlock,'h3','针对具体岗位准备简历');const optimizeButton=button(optimizeBlock,'优化为岗位版',()=>optimize(item),'secondary');optimizeButton.disabled=!item.savedAt;
 }
 if(reuse){liveDetail.querySelector('.rm-detail-heading').replaceWith(detail.querySelector('.rm-detail-heading'));liveDetail.querySelector('.rm-pane-tools').replaceWith(detail.querySelector('.rm-pane-tools'));liveDetail.querySelector('.rm-context').replaceWith(detail.querySelector('.rm-context'));const pane=liveDetail.querySelector('.rm-preview-pane');pane.querySelector('.rm-content-preview').hidden=detailTab!=='content';for(const old of pane.querySelectorAll('.rm-inline-history,.rm-inline-records'))old.remove();for(const next of detail.querySelectorAll('.rm-inline-history,.rm-inline-records'))pane.append(next);}
}
async function showDocument(parent,item,turn){const request=new AbortController(),identity=documentIdentity(item);controller=request;previewIdentity=identity;parent.setAttribute('aria-busy','true');const status=node(parent,'span','正在读取简历…','visually-hidden');status.role='status';const frame=node(parent,'iframe');frame.title='已保存简历预览';screen=resumeScreenPreview(frame,{naturalHeight:true,onReady:()=>{status.remove();parent.removeAttribute('aria-busy');},workspaceControls:true});try{const response=await fetch('/api/profile/resumes?print='+encodeURIComponent(item.id),{headers:{'x-profile-key':key},signal:request.signal});if(!response.ok)throw Error('简历读取失败');const html=await response.text();if(!parent.isConnected||previewIdentity!==identity)return;screen.load(html);}catch(e){if(e.name==='AbortError'||!parent.isConnected||previewIdentity!==identity)return;status.remove();parent.removeAttribute('aria-busy');const error=node(parent,'div',undefined,'rm-preview-error');error.role='alert';node(error,'p',explain(e));button(error,'重新读取',()=>{previewIdentity=null;draw();});}}

function direction(item){const m=modal('适用方向',true),input=field(m.body,'岗位方向',item.targetDirection??item.document.targetRole??'');input.maxLength=TARGET_ROLE_LIMIT;input.placeholder='例如：产品运营、数据分析';const b=button(m.footer,'保存',async()=>{b.disabled=true;try{await api('/api/profile/resumes',{operation:'describe',id:item.id,expectedRevision:item.revision,targetDirection:input.value});m.d.close();await refresh();}catch(e){m.status.textContent=explain(e);}finally{b.disabled=false;}},'primary');input.focus();}
function records(item,parent){
 const body=parent?node(parent,'div',undefined,'rm-inline-records'):modal('《'+item.name+'》的优化记录').body,rows=recordsFor(item);
 if(!rows.length){body.classList.add('is-empty');const empty=node(body,'div',undefined,'rm-empty-message');node(empty,'h3','还没有已保存的优化记录');return;}
 for(const r of [...rows].reverse()){
  const record=node(body,'article',undefined,'rm-applied-optimization'),history=readResumeOptimizationHistory(r,data.library.items,item);
  node(record,'h3',r.jobTitle+' · '+date(r.savedAt));
  const version=[history.source&&'来源版本：'+history.source,history.target&&'保存版本：'+history.target].filter(Boolean).join(' · ');
  if(version)node(record,'p',version,'rm-optimization-versions');
  if(!history.changes.length){node(record,'p',history.verified?'本次保存没有修改简历正文。':'未保留可核对的保存前后版本。','rm-muted');continue;}
  for(const s of history.changes){
   const section=node(record,'section',undefined,'rm-suggestion');section.dataset.change=s.kind;
   const title=s.kind==='replacement'?s.title+'（已替换）':s.kind==='correction'?s.title+'（事实更正）':s.title+'：'+(s.kind==='manual'?'手动调整':'已采用');
   node(section,'h3',title);
   const label=s.kind==='replacement'?'来自我的经历 · '+s.sourceTitle:s.kind==='correction'?'我的经历 · 已确认事实':s.kind==='manual'?'手动调整后的内容':'AI 优化后的内容';
   comparison(section,{text:s.before,after:s.after,afterLabel:label});
  }
 }
}
function comparison(root,s){const pair=node(root,'div',undefined,'rm-comparison');for(const [label,text]of [['原文',s.text],[s.afterLabel,s.after]]){const side=node(pair,'div');node(side,'strong',label);node(side,'p',text||'（已移除）');}}

function optimize(item,target,{retainScope=true}={}){if(!item.savedAt){$('rm-status').textContent=errors.resume_saved_required;return;}detailJobKey=target??null;jobScope=retainScope&&!!target&&item.kind==='custom'&&item.jobKeys.length===1&&canonicalJob(item.jobKeys[0])?.key===target;selected=item.id;view='optimize';urlState();draw();}
for(const [id,label]of [['all','全部'],['base','通用简历'],['custom','岗位定制版']]){const b=button($('rm-filters'),label,()=>{filter=id;for(const other of $('rm-filters').children)other.setAttribute('aria-pressed',String(other===b));draw();});b.setAttribute('aria-pressed',String(id===filter));}
$('rm-continue').onclick=()=>{const previous=optimizationContinuation();if(previous)optimize(previous.item,previous.target,{retainScope:previous.scoped});};$('rm-create').onclick=()=>library.create();$('rm-search').oninput=()=>data&&draw();void refresh().catch(e=>{$('rm-status').textContent=explain(e);button($('rm-status'),'重试',()=>action(refresh));}).finally(()=>settlePageRead(['/resumes']));
