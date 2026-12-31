import {revealPanelContent} from './panel-motion.mjs';
import {revisionReview,mountBookPage,mountRecycleDialog,openExperienceVersion,mountExperienceDetail,mountExperienceEditor,mountExperienceDirectory,mountSourceArchive,mountRecycleList,mountOrganizationArchive,openSupportDialog} from './appearance-page.mjs';
import {searchTextParts} from './search-highlight.mjs';
import {updateTourInventory} from './product-tour-examples.mjs';
import {watchSurfaceSize,visibleSurfaceSize,unwatchSurfaceSize} from './surface-size.mjs';
import {removeSurface,reducedSurfaceMotion} from './surface-motion.mjs';
import {showResultToast,closeIcon,confirmAction,unsavedChanges,protectNavigation,changeWorkspacePage,showBookSource} from './ui-surfaces.mjs';
import {educationMaterialFields} from './resume-experience-source.mjs';
import {pageState,rememberCurrentPage,rememberedArchiveSection} from './session-navigation.mjs';
import {draftDecision,draftBase,draftEpoch,guardDraftLinks} from './organization-drafts.mjs';
import {documentFactOrder,experienceKinds,formatPeriod,textPoints} from './profile-content.mjs';
import {experienceStructure,experienceDetailLabels,normalizedMonth,coveredExperienceHeader,experiencePeriod} from './experience-structure.mjs';
import {experienceLayout,experienceDetailsPatch} from './experience-fields.mjs';
import {openExperienceOrganizer} from './experience-organizer.mjs';
import {ACTIVE_SOURCE_FULL,personalInformationGroups,personalLocationLabel} from './profile-fields.mjs';

export function createExperienceBook({root,api,mutate,reload,utilities,toast}){
 const initialView=new URLSearchParams(location.search).get('view');let openPersonal=initialView==='personal',openOrganizer=initialView==='organize';
 let profile,screen=initialView==='archive'?'archive':openPersonal?'basics':'home',kind='',query='',selected='',tab='content',draft=null,initial='',saving=false;
 let sourceView='current',manualSlot=null;
 const previous=pageState('book',()=>({
  screen:screen==='edit'?(selected?'record':manualSlot?.remoteVersion?'draft':'home'):screen,
  selected,kind,query,tab,sourceView,
  checkpoint:screen==='edit'&&!selected&&manualSlot?.remoteVersion?{id:manualSlot.id,version:manualSlot.remoteVersion,generation:manualSlot.generation,epoch:manualSlot.epoch}:null
 }));
 kind=previous.kind??'';query=previous.query??'';sourceView=previous.sourceView??'current';
 if(['archive','sources','organizations','basics','record','home'].includes(previous.screen))screen=previous.screen;
 if(initialView==='archive'&&new URLSearchParams(location.search).get('section')==='sources'){screen='sources';sourceView='current';}
 selected=previous.selected??'';tab=['content','source','history'].includes(previous.tab)?previous.tab:'content';
 let restoreCheckpoint=previous.screen==='draft'?previous.checkpoint:null;
 async function openSavedDraft(checkpoint){
  const controller=new AbortController();let interacted=false;
  const interrupt=()=>{interacted=true;};
  for(const event of ['pointerdown','keydown','pagehide'])window.addEventListener(event,interrupt,{capture:true,signal:controller.signal});
  try{
   if(checkpoint.epoch!==draftEpoch())return;
   const saved=await api('/api/profile/organization',{action:'readImportCheckpoint',id:checkpoint.id,version:checkpoint.version});
   if(saved?.manual&&!interacted&&screen==='home'&&checkpoint.epoch===draftEpoch())startEdit('',{id:checkpoint.id,remoteVersion:checkpoint.version,generation:checkpoint.generation,saved});
  }catch{/* A checkpoint explicitly removed or superseded is not recreated. */}
  finally{controller.abort();}
 }
 async function storeManual(){
  const {key,version,epoch}=manualSlot;if(draftEpoch()!==epoch||localStorage.getItem(key)!==version)throw Error('profile_revision_conflict');
  const saved={draftId:manualSlot.id,mode:'description',material:draft.content,manual:structuredClone(draft),filename:'',step:'source',answers:[],skipped:[],edits:[],questionInputs:[]};
  const r=await api('/api/profile/organization',{action:'saveDescriptionCheckpoint',id:manualSlot.id,version:manualSlot.remoteVersion,generation:manualSlot.generation,confirmed:true,saved});
  manualSlot.remoteVersion=r.version;if(version)localStorage.removeItem(key);manualSlot.version=null;
 }
 async function leaveManual(){
  if(!dirty())return true;
  try{if(!await draftDecision(root,storeManual))return false;}
  catch{const error=root.querySelector('.book-error');if(error)error.textContent='草稿保存失败，资料仍保留在当前窗口';return false;}
  initial=draftSignature(draft);return true;
 }
 guardDraftLinks(()=>!selected&&dirty(),leaveManual);
 const rows=e=>profile.evidence.filter(f=>f.experienceId===e.id&&f.state!=='inactive').sort(documentFactOrder(e.documentEvidenceIds));
 const find=()=>profile.experiences.find(e=>e.id===selected);
 const readDraft=()=>{if(screen!=='edit'||!draft)return draft;const form=root.querySelector('form');if(!form)return draft;draft.title=form.elements.title.value;draft.content=form.elements.content.value;for(const n of form.querySelectorAll('[data-detail]'))draft.details[n.name]=n.value;if(form.elements.ongoing?.checked)draft.details.end='至今';draft.confirmPending=form.elements.confirmPending?.checked??false;return draft;};
 const draftSignature=d=>JSON.stringify({title:d.title.trim(),kind:d.kind,details:Object.fromEntries(Object.entries(d.details).filter(([,v])=>v?.trim()).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,['start','end'].includes(k)?normalizedMonth(v):v.trim()])),content:d.content.split(/\r?\n/).map(line=>line.trim()).filter(Boolean),confirmPending:!!d.confirmPending});
 const dirty=()=>screen==='edit'&&draftSignature(readDraft())!==initial;
 protectNavigation(dirty);
 const moduleNav=document.querySelector('.local-nav');
 function revealCurrentModule(){
  if(!moduleNav||!matchMedia('(max-width:900px)').matches)return;
  const active=moduleNav.querySelector('a[aria-current="page"]');
  if(!active)return;
  const tab=active.getBoundingClientRect(),bounds=moduleNav.getBoundingClientRect();
  if(tab.right>bounds.right)moduleNav.scrollLeft+=tab.right-bounds.right;
  else if(tab.left<bounds.left)moduleNav.scrollLeft-=bounds.left-tab.left;
 }
 if(moduleNav)new ResizeObserver(revealCurrentModule).observe(moduleNav);
 const archiveScreens=['archive','sources','organizations'];
 const archiveDestination=()=>{const last=rememberedArchiveSection();return archiveScreens.includes(last)?last:'archive';};
 for(const archiveLink of document.querySelectorAll('.local-nav a[href="/profile?view=archive"],#shell-navigation a[data-leaf="/profile?view=archive"]')){archiveLink.dataset.bookModule='archive';archiveLink.onclick=e=>{e.preventDefault();void navigate(archiveDestination());};}
 const navigate=async next=>{
  const move=()=>{if(archiveScreens.includes(screen)!==archiveScreens.includes(next))rememberCurrentPage();screen=next;draft=null;return draw();};
  if(saving||(!selected&&dirty()&&!await leaveManual()))return;
  if(selected&&dirty()&&!await unsavedChanges({copyId:"P090",save:async()=>{await save();if(!dirty()&&screen!=='edit')await move();}}))return;
  await move();
 };
 function mountDirectory(){
  const host=root.querySelector('.book-body');
  if(screen==='archive')return mountExperienceDirectory(host,{screen,count:profile.experienceArchive?.length??0});
  if(screen==='basics'){
   const info=profile.personalInformation??{};
   const groups=personalInformationGroups(info).map(({title,fields})=>({
    title,fields:fields.map(([key,label])=>[
     label,String((key==='location'?personalLocationLabel(info[key]):info[key])||'未填写')
    ])
   }));
   return mountExperienceDirectory(host,{screen,photo:info.photo,groups});
  }
  return mountExperienceDirectory(host,{
   screen,kind,query,items:profile.experiences,labels:experienceKinds,facts:rows,parts:searchTextParts,
   skills:profile.skills,certificates:profile.certificates??[],
   describe(item){
    const d=experienceStructure(profile,item).details;
    return {period:formatPeriod(d.start,d.end),identity:[d.institution,d.role].filter(Boolean).join(' · ')};
   }
  });
 }
 let releaseRecord,releasePage;
 const loadProposals=()=>api('/api/profile/organization');
 function mountRecord(e,details){
  const mapped=experienceStructure(profile,e),facts=rows(e);
  const fields=experienceLayout(e.kind).fields.filter(f=>mapped.details[f.key]?.trim())
    .map(({key,label})=>({key,label,value:mapped.details[key]}));
  const shown=Object.fromEntries(fields.map(f=>[f.key,f.value]));
  const visible=facts.filter(f=>!coveredExperienceHeader(f,e.title,shown));
  return mountExperienceDetail(root.querySelector('.book-body'),{
    tab,record:e,fields,facts,visible,evidence:profile.evidence,points:textPoints,details
  });
 }
 function startEdit(id='',row=null){selected=id;const localId=row?.id??crypto.randomUUID(),key=row?.keys?.[0]??draftBase()+':entry:'+localId;manualSlot=id?null:{id:localId,key,version:localStorage.getItem(key),remoteVersion:row?.remoteVersion??null,generation:row?.generation??0,epoch:draftEpoch()};const e=find(),mapped=e?experienceStructure(profile,e).details:{};draft={title:e?.title??'',kind:e?.kind??(kind||'project'),details:{...mapped},content:e?rows(e).map(f=>f.text).join('\n'):'',confirmPending:false};if(row?.saved?.manual)draft=structuredClone(row.saved.manual);screen='edit';initial=draftSignature(draft);return draw();}
 function support(type,opener){
  openSupportDialog({
   root,opener,type,read:()=>profile,query:()=>query,mutate,removeSurface,
   edit:id=>utilities[type==='skills'?'skill':'certificate'](id),
   confirm:(parent,unit,object)=>confirmAction('删除这条'+unit+'记录？',{
    copyId:"P023",copyValues:{对象:object},title:'删除'+unit,confirmLabel:'确认删除',danger:true,parent
   })
  });
 }
 function sourceRecords(){
  const records=profile.sourceDocuments??[];
  return profile.resumeText?[...records,{name:'保留的简历原文',text:profile.resumeText,deleted:profile.legacySourceDeleted===true}]:records;
 }
 function mountOriginals(){
  const owner=profile;
  return mountSourceArchive(root.querySelector('.book-sheet'),root.querySelector('.book-head-actions'),{
   tab:sourceView,records:sourceRecords(),experiences:owner.experiences,
   sameOwner:()=>profile===owner,load:loadProposals,show:showBookSource
  });
 }
 function recycle(opener){
  const d=document.createElement('dialog');d.className='profile-a-dialog book-recycle-dialog';d.setAttribute('aria-label','经历回收站');
  const releaseDialog=mountRecycleDialog(d);
  const close=closeIcon(d.querySelector('header button'),'关闭');close.onclick=()=>d.close();
  let releaseList;
  const paint=()=>{
   const items=(profile.experienceArchive??[]).map(({experience,evidence})=>{
    const {details}=experienceStructure({evidence},experience);
    return {
     id:experience.id,title:experience.title,
     period:details.start||details.end?formatPeriod(details.start,details.end):'',
     fact:evidence.find(f=>f.state==='active'&&f.text?.trim())?.text?.trim()
    };
   });
   releaseList?.();
   releaseList=mountRecycleList(d.querySelector('.book-recycle-list'),items);
  };
  document.body.append(d);paint();d.showModal();d.onclose=()=>{
   void removeSurface(d).then(removed=>{if(removed){releaseList?.();releaseDialog();}});
   const target=opener.isConnected?opener:root.querySelector('[data-book-action=recycle]');
   target?.focus({preventScroll:true});
  };
  d.querySelector('.book-recycle-list').onclick=async event=>{
   const button=event.target.closest('[data-restore],[data-purge]');if(!button||button.disabled)return;
   const purge=button.hasAttribute('data-purge'),experienceId=purge?button.dataset.purge:button.dataset.restore;
   if(purge){
    const entry=profile.experienceArchive?.find(r=>r.experience.id===experienceId);
    if(!entry||!await confirmAction('这段经历和其中的事实记录将无法恢复。',{parent:d,title:'永久删除「'+entry.experience.title+'」？',confirmLabel:'永久删除',danger:true})||!d.open)return;
   }
   button.disabled=true;button.setAttribute('aria-busy','true');
   try{await mutate(purge?'purge_archived_experience':'restore_archived_experience',{experienceId});if(d.open){paint();d.querySelector('.form-error').textContent='';(d.querySelector('[data-restore]')??close).focus({preventScroll:true});}}
   catch{if(d.open){d.querySelector('.form-error').textContent=purge?'删除未完成 请重试':'恢复未完成 请重试';button.disabled=false;button.removeAttribute('aria-busy');}}
  };
 }
 const offsets=new Map();
 let recordRead=0;
 // Commit the provenance, excerpts and selected tab together, including after a restore.
 async function readRecordDetails(){
  try{return await api('/api/profile/organization');}catch{return null;}
 }
 function draw(){
  if(!profile)return;
  const turn=++recordRead;
  const commit=details=>{
   if(turn!==recordRead)return;
   const paint=()=>paintScreen(details);
   if(root.dataset.screen==='record'&&screen==='edit'&&selected){
     paint();
     const form=root.querySelector('.book-editor');
     form?.querySelector('[name=title]')?.focus({preventScroll:true});
     if(form&&!reducedSurfaceMotion())form.animate(
       [{opacity:.5,clipPath:'inset(0 0 20% 0)'},{opacity:1,clipPath:'inset(0 0 0 0)'}],
       {duration:180,easing:'ease-out',id:'experience-edit-in'});
     return;
   }
   return root.dataset.screen&&root.dataset.screen!==screen?changeWorkspacePage(paint):paint();
  };
  return screen==='record'&&tab!=='content'?readRecordDetails().then(commit):commit();
 }
 function scrollPort(){
  return ['home','archive','basics','record'].includes(root.dataset.screen)
   ?root.closest('#main-scroll')??root.querySelector('.book-body'):root.querySelector('.book-body');
 }
 function paintScreen(details){
  const previous=root.dataset.screen,priorBody=scrollPort();
  if(previous&&priorBody&&previous!==screen)offsets.set(previous,priorBody.scrollTop);
  updateTourInventory('profile',profile.experiences?.length,screen==='home'&&!kind&&!query);
  releaseRecord?.();releaseRecord=undefined;
  releasePage?.();
  if(screen==='record'&&!find()){screen='home';selected='';tab='content';}
  releasePage=mountBookPage(root,screen==='edit'
   ?{screen,existing:!!selected,discard:!!(manualSlot?.version||manualSlot?.remoteVersion)}
   :{screen});
  if(['home','basics','archive'].includes(screen))releaseRecord=mountDirectory();
  if(screen==='sources')releaseRecord=mountOriginals();
  if(screen==='record')releaseRecord=mountRecord(find(),details);
  if(screen==='edit'){
   releaseRecord=mountExperienceEditor(root.querySelector('.book-editor'),{
    draft,layout:experienceLayout(draft.kind),kinds:experienceKinds,facts:selected?rows(find()):[],normalize:normalizedMonth
   });
   // The editor owns one live region. Only an actionable revision belongs beside Save.
   const status=document.createElement('p');
   status.className='book-error';
   status.setAttribute('role','alert');
   root.querySelector('.book-body').append(status);
  }
  root.dataset.screen=screen;const inArchive=['archive','sources','organizations'].includes(screen);
  const url=new URL(location.href);
  if(screen!=='sources'&&url.searchParams.get('section')==='sources'){url.searchParams.delete('section');history.replaceState(history.state,'',url);}
  if(inArchive && url.searchParams.get('view')!=='archive'){url.searchParams.set('view','archive');history.replaceState(history.state,'',url);}
  else if(!inArchive && url.searchParams.get('view')==='archive'){url.searchParams.delete('view');history.replaceState(history.state,'',url);}
  const profileLink=document.querySelector('.local-nav a[href="/profile"]');if(profileLink){profileLink.classList.toggle('active',!inArchive);profileLink.setAttribute('aria-current',!inArchive?'page':'false');}for(const n of document.querySelectorAll('[data-book-module]')){n.classList.toggle('active',n.dataset.bookModule===screen||n.dataset.bookModule==='archive'&&inArchive);n.setAttribute('aria-current',n.dataset.bookModule===screen||n.dataset.bookModule==='archive'&&inArchive?'page':'false');}revealCurrentModule();const addEntry=document.querySelector('[data-book-add]');if(addEntry)addEntry.hidden=screen!=='home';if((screen==='record'||screen==='edit')&&selected)root.dataset.experienceId=selected;else delete root.dataset.experienceId;document.dispatchEvent(new Event('workbench-note-context'));const body=scrollPort();if(body&&previous&&previous!==screen)body.scrollTop=['archive','home'].includes(screen)?offsets.get(screen)??0:0;
  if(screen==='organizations'){
   releaseRecord=mountOrganizationArchive(root.querySelector('.book-organization-history'),loadProposals);
  }
  const search=root.querySelector('#book-search');if(search)search.oninput=()=>{query=search.value;const position=search.selectionStart;draw();const next=root.querySelector('#book-search');next.focus({preventScroll:true});try{next.setSelectionRange(position,position);}catch{}};
  const ongoing=root.querySelector('[name=ongoing]');if(ongoing?.checked){const end=root.querySelector('[name=end]');end.type='month';end.disabled=true;end.value='';}if(ongoing)ongoing.onchange=()=>{const n=root.querySelector('[name=end]');draft.endTouched=true;if(ongoing.checked){n.dataset.previous=n.value;n.value='';n.disabled=true;}else{n.type='month';n.value=n.dataset.previous??'';n.disabled=false;}root.querySelector('form').dispatchEvent(new Event('input'));};
  root.querySelector('form')?.addEventListener('submit',e=>{e.preventDefault();void save();});
  root.querySelector('form')?.addEventListener('input',event=>{
   const form=event.currentTarget,name=event.target.name;
   if(['start','end','expectedGraduation','courses'].includes(name))draft[name+'Touched']=true;
   if(name==='content'&&!selected){
    const periods=form.elements.content.value.split(/\r?\n/).map(experiencePeriod).filter(p=>p&&(p.label||!p.rest));
    const academic=draft.kind==='education'?educationMaterialFields(form.elements.content.value,{start:draft.startTouched?form.elements.start.value:'',end:draft.endTouched?form.elements.end.value:''}):{};
    for(const key of ['start','end','expectedGraduation','courses']){
     if(draft[key+'Touched']||!form.elements[key])continue;
     const values=new Set(periods.map(p=>key==='end'&&p.expectedEnd?'':p[key]));
     const value=academic[key]?.value??(values.size===1?[...values][0]:'')??'',input=form.elements[key];
     if(key==='end'){ongoing.checked=value==='至今';input.disabled=ongoing.checked;input.type='month';}
     input.value=value==='至今'?'':value;
    }
   }
   const b=root.querySelector('[data-book-action=save]');b.disabled=saving||!dirty();if(!saving)b.textContent=b.disabled?'已保存':'保存经历';});
  const saveButton=root.querySelector('[data-book-action=save]');if(saveButton)saveButton.disabled=saving||!!selected&&!dirty();
  document.dispatchEvent(new CustomEvent('workbench-agent-context',{detail:{experienceId:screen==='record'||screen==='edit'?selected:null}}));
 }
 function compareExperience(status,editing){
  if(!selected||manualSlot)return;
  const id=selected;
  revisionReview(status,{
   message:'其他窗口更新了资料，当前输入已保留。',
   apply:'保留输入，基于此版本继续编辑',
   async load(){
    const {profile:latest}=await api('/api/profile');
    if(draft!==editing||selected!==id||!status.isConnected)return;
    const record=latest.experiences.find(e=>e.id===id);
    if(!record)return {fields:[],empty:'这段经历已被移出，当前输入已保留。'};
    const facts=latest.evidence.filter(f=>f.experienceId===id&&f.state!=='inactive').sort(documentFactOrder(record.documentEvidenceIds));
    const values=experienceStructure(latest,record).details;
    const previous=JSON.parse(initial);
    const incoming={title:record.title,kind:record.kind,details:values,content:facts.map(f=>f.text).join('\n')};
    const next=JSON.parse(draftSignature(incoming)),layout=experienceLayout(record.kind);
    const fields=[];
    function showField(label,value){
     fields.push(label+'（新版） '+(value||'已清空'));
    }
    if(previous.kind!==next.kind)showField('类型',experienceKinds[record.kind]);
    if(previous.title!==next.title)showField(layout.title,next.title);
    for(const key of new Set([...Object.keys(previous.details),...Object.keys(next.details)])){
      if(next.details[key]!==previous.details[key])
        showField(layout.fields.find(field=>field.key===key)?.label??experienceDetailLabels[key]??'其他内容',next.details[key]);
    }
    if(JSON.stringify(previous.content)!==JSON.stringify(next.content))showField('经历内容',incoming.content);
    return {fields,empty:'这段经历没有变化，其他资料已更新。',keep(){
     if(saving||draft!==editing||selected!==id||!status.isConnected)return;
     readDraft();
     const mine=JSON.parse(draftSignature(editing));
     if(mine.title===previous.title)editing.title=incoming.title;
     if(mine.kind===previous.kind)editing.kind=incoming.kind;
     if(JSON.stringify(mine.content)===JSON.stringify(previous.content))editing.content=incoming.content;
     for(const key of new Set([...Object.keys(editing.details),...Object.keys(values)])){
       if(mine.details[key]===previous.details[key])editing.details[key]=values[key]??'';
     }
     editing.baseRevision=latest.revision;
     editing.reviewedDetails=record.resumeDetails;
     initial=draftSignature(incoming);
     draw();
     const notice=document.createElement('span');
     notice.className='revision-applied';
     notice.textContent='已保留你的修改，其他字段采用新版。请核对后再保存。';
     root.querySelector('.book-error').replaceChildren(notice);
     const saveButton=root.querySelector('[data-book-action=save]');saveButton.disabled=!dirty();saveButton.textContent=dirty()?'保存经历':'已保存';
     root.querySelector('input[name=title]')?.focus();
    }};
   }
  });
 }
 async function save(){if(saving||!draft)return;const form=root.querySelector('form');if(!form.reportValidity()||!dirty())return;readDraft();if(!draft.title.trim()){form.elements.title.setCustomValidity('请填写经历名称');form.elements.title.reportValidity();form.elements.title.oninput=()=>form.elements.title.setCustomValidity('');return;}
  if(manualSlot&&(draftEpoch()!==manualSlot.epoch||localStorage.getItem(manualSlot.key)!==manualSlot.version)){toast('草稿已变化，请重新打开',true);return;}
  const editing=draft,sentSignature=draftSignature(draft);saving=true;const b=root.querySelector('[data-book-action=save]');b.disabled=true;b.textContent='保存中';b.setAttribute('aria-busy','true');try{const beforeIds=new Set(profile.experiences.map(e=>e.id)),old=find(),details=experienceDetailsPatch(editing.reviewedDetails??old?.resumeDetails,draft.details,draft.kind,Object.keys(draft.details));const payload={experienceId:selected||undefined,title:draft.title.trim(),kind:draft.kind,details,content:draft.content,confirmPending:draft.confirmPending,clearedFields:Object.keys(details).filter(k=>!details[k])};
   if(manualSlot?.remoteVersion){
    await api('/api/profile/organization',{action:'finishManualCheckpoint',id:manualSlot.id,version:manualSlot.remoteVersion,generation:manualSlot.generation,expectedRevision:profile.revision,confirmed:true,document:payload});await reload();document.dispatchEvent(new Event('career-data-changed'));localStorage.setItem('career-profile-evidence-change',crypto.randomUUID());
   }else await mutate('save_experience_document',payload,editing.baseRevision);delete editing.baseRevision;delete editing.reviewedDetails;
   if(draft!==editing||screen!=='edit')return;selected=selected||profile.experiences.find(e=>!beforeIds.has(e.id))?.id;initial=sentSignature;if(dirty())return;if(manualSlot?.version&&localStorage.getItem(manualSlot.key)===manualSlot.version)localStorage.removeItem(manualSlot.key);manualSlot=null;draft=null;screen='record';tab='content';draw();toast('经历已保存');}catch(e){const status=root.querySelector('.book-error');if(status&&draft===editing){
   const changed=e.message==='profile_revision_conflict';
   if(changed&&selected&&!manualSlot){
    root.querySelector('.book-footer').prepend(status);
    compareExperience(status,editing);
   }else{
    if(status.closest('.book-footer'))root.querySelector('.book-body').append(status);
    status.textContent=changed?'资料已在其他窗口更新，当前输入已保留。':'未能保存，当前输入已保留，请重试。';
   }
  }}finally{saving=false;const current=root.querySelector('[data-book-action=save]');if(current){current.disabled=!dirty();current.textContent=current.disabled?'已保存':'保存经历';current.removeAttribute('aria-busy');}}}
 root.addEventListener('click',event=>{const b=event.target.closest('[data-book-action]');if(!b||b.disabled)return;const action=b.dataset.bookAction;void(async()=>{
  if(action==='basics'){const p=profile.personalInformation??{};if(!p.photo&&!personalInformationGroups(p).some(group=>group.fields.some(([key])=>String(p[key]??'').trim()))){utilities.personal();return;}}
  if(['home','basics','archive','sources','organizations'].includes(action)){if(action==='sources')sourceView='current';
   const from=screen;await navigate(action==='archive'&&b.closest('.book-nav')?archiveDestination():action);
   if(b.classList.contains('book-back')&&screen===action){
    const opener=action==='archive'&&['sources','organizations'].includes(from)?root.querySelector('[data-book-action="'+from+'"]'):
     action==='home'&&from==='basics'?root.querySelector('[data-book-action=basics]'):
     action==='home'&&from==='record'?root.querySelector('[data-book-action=open][data-id="'+CSS.escape(selected)+'"]'):null;
    (opener??(from==='sources'&&action==='home'?root.querySelector('#book-search'):null))?.focus({preventScroll:true});
   }
   return;}
  if(action==='open'){selected=b.dataset.id;tab='content';await navigate('record');return;}
  if(action==='filter'){
   kind=b.dataset.kind;
   const restoreFocus=b===document.activeElement;
   draw();
   if(restoreFocus)root.querySelector('[data-book-action="filter"][aria-pressed="true"]')?.focus({preventScroll:true});
   return;
  }
  if(action==='clear-filter'){if(query.trim())query='';else kind='';void draw();root.querySelector('#book-search')?.focus({preventScroll:true});return;}
  if(action==='source-kind'){
   const sheet=b.closest('.book-record-sources'),kind=b.dataset.kind;
   if(b.getAttribute('aria-pressed')==='true')return;
   for(const control of sheet.querySelectorAll('[data-book-action="source-kind"]'))control.setAttribute('aria-pressed',String(control===b));
   for(const block of sheet.querySelectorAll('[data-evidence-kind]'))block.hidden=kind!=='all'&&block.dataset.evidenceKind!==kind;
   revealPanelContent(sheet);
   return;
  }
  if(action==='tab'){
   const turn=++recordRead,next=b.dataset.tab;
   const tabs=b.closest('.book-tabs');
   tabs?.removeAttribute('aria-busy');
   if(tab===next)return;
   let details;
   if(next!=='content'){
    tabs?.setAttribute('aria-busy','true');
    details=await readRecordDetails();
    if(turn!==recordRead||!b.isConnected||screen!=='record')return;
   }
   const old=root.querySelector('.book-sheet'),from=old&&visibleSurfaceSize(old);
   if(old)unwatchSurfaceSize(old);
   tab=next;paintScreen(details);
   const sheet=root.querySelector('.book-sheet');
   watchSurfaceSize(sheet,from);
   revealPanelContent(sheet);
   root.querySelector('[data-tab][aria-pressed=true]')?.focus({preventScroll:true});return;
  }
  if(action==='edit'){startEdit(selected);return;}
  if(action==='manual'||action==='first-experience'){const info=await api('/api/profile/organization');if(root.isConnected&&screen==='home'&&(action==='manual'||!profile.experiences.length)){await startEdit('',{generation:info.generation});root.querySelector('.book-editor [name=title]')?.focus({preventScroll:true});}return;}
  if(action==='add'){await openExperienceOrganizer({questionLayout:'sheet',descriptionEntry:true,onManual:row=>startEdit('',row),onSaved:async()=>{await reload();screen='home';draw();}});return;}
  if(action==='import'){await openExperienceOrganizer({importMode:true,onSaved:reload});return;}
  if(action==='edit-kind'){readDraft();draft.kind=b.dataset.kind;draw();return;}
  if(action==='save'){await save();return;}
  if(action==='discard-manual'&&(manualSlot?.version||manualSlot?.remoteVersion)){
   if(!await confirmAction('已保存的经历会保留。',{title:'舍弃这份草稿？',confirmLabel:'舍弃草稿',danger:true}))return;
   if(localStorage.getItem(manualSlot.key)!==manualSlot.version){toast('草稿已变化，请重新打开',true);return;}
   if(manualSlot.remoteVersion)await api('/api/profile/organization',{action:'discardImportCheckpoint',id:manualSlot.id,version:manualSlot.remoteVersion,generation:manualSlot.generation,confirmed:true});
   localStorage.removeItem(manualSlot.key);initial=draftSignature(readDraft());await navigate('home');return;
  }
  if(action==='cancel-edit'){await navigate(selected?'record':'home');return;}
  if(action==='delete'){
   const removedId=selected,record=find();
   if(!record||saving)return;
   const ids=new Set(rows(record).map(f=>f.id));
   if(profile.skills?.some(skill=>ids.has(skill.evidenceId))&&!await confirmAction('这段经历还为技能提供依据，移出后需要重新核对。已引用的简历和投递快照保留。',{title:'移出经历？',confirmLabel:'移出经历',danger:true}))return;
   if(screen!=='record'||selected!==removedId||find()!==record)return;
   await mutate('archive_experience',{experienceId:removedId});
   if(screen==='record'&&selected===removedId){screen='home';draw();}
   const notice=showResultToast('已将「'+record.title+'」移入回收站',{persistent:true,retryLabel:'撤销',retry:async()=>{
    if(saving||dirty()){toast('请先完成当前编辑，再撤销移出。',true);return;}
    if(!profile.experienceArchive?.some(x=>x.experience.id===removedId)){notice?.dismiss?.();return;}
    try{await mutate('restore_archived_experience',{experienceId:removedId});notice?.dismiss?.();toast('经历已恢复');}
    catch{toast('恢复未完成，请在回收站核对。',true);}
   }});
   return;
  }
  if(action==='support'){support(b.dataset.kind,b);return;}
  if(action==='edit-basic'){utilities.personal();return;}
  if(action==='archive-tools'){utilities.archive({includeSources:false});return;}
  if(action==='recycle'){recycle(b);return;}
  if(action==='restore-experience'){await mutate('restore_archived_experience',{experienceId:b.dataset.id});return;}
  if(action==='export'){await utilities.export({},b);return;}
  if(action==='organization-undo'){if(await confirmAction('撤销这次整理新增的资料？后来编辑过的内容会受冲突保护，其他资料及历史版本保留。',{copyId:"P025",title:'撤销此次加入',confirmLabel:'确认撤销',danger:true})){const r=await api('/api/profile/organization',{action:'undo',id:b.dataset.id,confirmed:true,expectedRevision:profile.revision});await reload();}return;}
  if(action==='organization-raw'){const data=await api('/api/profile/organization'),p=data.proposals.find(p=>p.id===b.dataset.id);if(p&&b.isConnected)showBookSource('整理原始材料',p.sourceText,b);return;}
  if(action==='history-version'){
   const version=find()?.documentHistory?.[Number(b.dataset.index)];
   if(!version)return;
   openExperienceVersion({
    version,opener:b,evidence:()=>profile.evidence,points:textPoints,removeSurface,
    begin:async()=>{await startEdit(selected);return draft;},
    refresh:()=>{
     draw();
     const note=document.createElement('p');note.className='book-review';
     note.textContent='来自历史版本 请核对内容后保存';
     root.querySelector('.book-editor').prepend(note);
    }
   });
   return;
  }
  if(action==='switch-sources'){sourceView=b.dataset.view;await draw();root.querySelector('[data-book-action=switch-sources]')?.focus();return;}
  if(['delete-source','restore-source','recover-source'].includes(action)){
   const data=b.hasAttribute('data-legacy')?{legacy:true}:{sourceId:b.dataset.id};
   const original=profile.resumeText;
   if(action==='delete-source'&&!await confirmAction('可以在已删除原文中还原。',{title:'删除这份原文？',confirmLabel:'删除原文',danger:true}))return;
   if(data.legacy&&original!==profile.resumeText)throw Error('profile_revision_conflict');
   const operation={'delete-source':'delete_source','restore-source':'restore_source','recover-source':'recover_source'}[action];
   await mutate(operation,data);
   root.querySelector('[data-book-action=switch-sources],.book-back')?.focus({preventScroll:true});
   return;
  }
  if(action==='raw'){const s=sourceRecords()[Number(b.dataset.index)];if(s)showBookSource(s.name??'原始资料',s.text,b);return;}
 })().catch(e=>toast(e.message==='source_archive_full'?ACTIVE_SOURCE_FULL:e.message==='profile_revision_conflict'?'资料已更新 请重新读取后再操作':'操作未完成 请重试'));});
 return {render(value){profile=value;if(restoreCheckpoint){const checkpoint=restoreCheckpoint;restoreCheckpoint=null;void openSavedDraft(checkpoint);}if(!saving||screen!=='edit')draw();if(openOrganizer&&screen==='home'&&root.querySelector('[data-book-add]')){
    openOrganizer=false;
    const url=new URL(location.href);url.searchParams.delete('view');history.replaceState(history.state,'',url);
    root.querySelector('[data-book-add]').click();
   }
   if(openPersonal){openPersonal=false;const url=new URL(location.href);url.searchParams.delete('view');history.replaceState(history.state,'',url);utilities.personal();}},dirty};
}
