import {highlightSearchHtml} from './search-highlight.mjs';
import {updateTourInventory} from './product-tour-examples.mjs';
import {watchSurfaceSize,visibleSurfaceSize,unwatchSurfaceSize} from './surface-size.mjs';
import {revealPanelContent} from './panel-motion.mjs';
import {removeSurface,reducedSurfaceMotion} from './surface-motion.mjs';
import {closeIcon,confirmAction,unsavedChanges,protectNavigation,changeWorkspacePage,showBookSource} from './ui-surfaces.mjs';
import {educationMaterialFields} from './resume-experience-source.mjs';
import {pageState,rememberCurrentPage,rememberedArchiveSection} from './session-navigation.mjs';
import {draftDecision,draftBase,draftEpoch,guardDraftLinks} from './organization-drafts.mjs';
import {experienceKinds,formatPeriod,textPoints} from './profile-content.mjs';
import {experienceStructure,normalizedMonth,coveredExperienceHeader,experiencePeriod} from './experience-structure.mjs';
import {experienceLayout,experienceDetailsPatch} from './experience-fields.mjs';
import {openExperienceOrganizer} from './experience-organizer.mjs';
import {ACTIVE_SOURCE_FULL,personalInformationGroups,personalLocationLabel} from './profile-fields.mjs';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const glyph=(name='next')=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${({user:'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 8 0 0 1 16 0v2',next:'m9 6 6 6-6 6',back:'m15 6-6 6 6 6',plus:'M12 5v14M5 12h14',file:'M14 3H5v18h14V8zM14 3v5h5M8 12h8M8 16h6',spark:'m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z'})[name]??'M4 5h16v14H4z'}"/></svg>`;
const act=(label,action,props='',cls='')=>`<button type="button" class="${cls}" data-book-action="${action}" ${props}>${label}</button>`;
const points=text=>`<ul class="book-points">${textPoints(text).map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`;
const empty=(title,body='',action='')=>`<div class="book-empty">${glyph('file')}<h3>${esc(title)}</h3>${body?`<p>${esc(body)}</p>`:''}${action}</div>`;
const label=(key,title,value='',type='text')=>`<label>${esc(title)}<input name="${key}" aria-label="${esc(title)}" type="${type}" maxlength="500" value="${esc(value)}"></label>`;

export function createExperienceBook({root,api,mutate,reload,utilities,toast}){
 const initialView=new URLSearchParams(location.search).get('view');let openPersonal=initialView==='personal',openOrganizer=initialView==='organize';
 let profile,screen=initialView==='archive'?'archive':openPersonal?'basics':'home',kind='',query='',selected='',tab='content',draft=null,initial='',saving=false;
 let sourceRead=0,sourceView='current',manualSlot=null;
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
 const rows=e=>profile.evidence.filter(f=>f.experienceId===e.id&&f.state!=='inactive').sort((a,b)=>e.documentEvidenceIds?(e.documentEvidenceIds.indexOf(a.id)<0?Infinity:e.documentEvidenceIds.indexOf(a.id))-(e.documentEvidenceIds.indexOf(b.id)<0?Infinity:e.documentEvidenceIds.indexOf(b.id)):0);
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
 function header(title,tools=''){
  const archive=['sources','organizations'].includes(screen),label=archive?'返回档案':'返回经历列表';
  const back=act(glyph('back')+'<span>'+label+'</span>',archive?'archive':'home','aria-label="'+label+'" title="'+label+'"','book-back');
  return `<header class="book-head"><div>${!['home','archive'].includes(screen)?back:''}<h2>${esc(title)}</h2></div><div class="book-head-actions">${tools}</div></header>`;
 }
 function mainNav(){return `<nav class="book-nav" aria-label="我的经历页面">${[['home','经历'],['archive','档案']].map(([id,t])=>id===screen?`<span aria-current="page">${t}</span>`:act(t,id)).join('')}</nav>`;}
 const matched=text=>query&&typeof text==='string'&&text.toLowerCase().includes(query.toLowerCase());
 function matchLine(e){
  if(!query)return '';
  const text=[...rows(e).map(row=>row.text),...Object.values(e.resumeDetails??{})].find(matched);
  return text?'<span class="book-search-hit">'+highlightSearchHtml(text,query,esc,{trim:false})+'</span>':'';
 }
 function home(){
  const all=profile.experiences,list=all.filter(e=>(!kind||e.kind===kind||kind==='work'&&e.kind==='internship'||kind==='other'&&!['work','internship','project','education'].includes(e.kind))&&(!query||[e.title,...Object.values(e.resumeDetails??{}),...rows(e).map(f=>f.text)].join(' ').toLowerCase().includes(query.toLowerCase())));
  return header('经历记录',act('手动填写','manual')+act('AI 整理','add','data-book-add')+act('导入资料','import')+act('基本资料','basics'))+`<div class="book-body">${mainNav()}<div class="book-home-layout"><section class="book-home-list"><div class="book-list-controls"><label class="book-search"><input id="book-search" type="search" aria-label="搜索经历" placeholder="搜索经历、技能或证书" value="${esc(query)}"></label><div class="book-choices" role="group" aria-label="经历类型">${[['','全部'],['work','工作与实习'],['project','项目'],['education','教育'],['other','其他']].map(([id,t])=>act(t,'filter',`data-kind="${id}" aria-pressed="${kind===id}"`,kind===id?'selected':'')).join('')}</div></div><div class="book-document-list">${list.map(e=>{const d=experienceStructure(profile,e).details;return `<button type="button" class="book-document-row" data-book-action="open" data-id="${e.id}"><time>${esc(formatPeriod(d.start,d.end))}</time><div class="book-document-identity"><span class="book-tag">${esc(experienceKinds[e.kind])}</span><strong>${highlightSearchHtml(e.title,query,esc,{trim:false})}</strong><span>${highlightSearchHtml([d.institution,d.role].filter(Boolean).join(' · '),query,esc,{trim:false})}</span>${matchLine(e)}</div>${glyph()}</button>`;}).join('')||empty(all.length?'没有符合条件的经历':'从一段真实经历开始','',all.length?act(query.trim()?'清空搜索':'清空筛选','clear-filter','','secondary'):act('填写经历','first-experience'))}</div></section><aside class="book-support-panel" aria-label="技能和证书">${supportEntry('skills')}${supportEntry('certificates')}</aside></div></div>`;
 }
 function record(){const e=find();if(!e){screen='home';selected='';tab='content';return home();}const mapped=experienceStructure(profile,e),fs=rows(e);
  const fields=experienceLayout(e.kind).fields.filter(f=>mapped.details[f.key]?.trim());
  const shown=Object.fromEntries(fields.map(f=>[f.key,mapped.details[f.key]]));const visible=fs.filter(f=>!coveredExperienceHeader(f,e.title,shown));let body='';
  if(tab==='content'){
   const prose=visible.length?visible.map(f=>`<section>${f.state==='pending'||f.resumeReviewState==='needs_review'?'<span class="book-review">需核对</span>':''}${points(f.text)}</section>`).join('')
    :fields.length?'':empty('还没有经历内容','',act('补充经历','edit','','secondary'));
   body=`<article class="book-sheet"><h3>${esc(e.title)}</h3><dl class="book-meta">${fields.map(f=>`<div><dt>${esc(f.label)}</dt><dd>${esc(['start','end'].includes(f.key)?mapped.details[f.key].replace(/(\d{4})-(\d{2})/,'$1.$2'):mapped.details[f.key])}</dd></div>`).join('')}</dl>${prose?`<div class="book-prose">${prose}</div>`:''}</article>`;
  }
  if(tab==='source'){
   const labels={all:'全部',user:'用户补充',resume:'简历来源',organized:'AI 整理后确认',unknown:'来源未标注',review:'待核对来源'};
   const provenance=f=>f.organizationSourceId?'organized':f.origin==='user_provided'?'user':f.origin==='resume'?'resume':f.origin==='needs_confirmation'?'review':'unknown';
   const kinds=new Set(fs.map(provenance));
   const hasOrganized=[...Object.values(e.resumeDetailSources??{})].some(s=>s?.organizationSourceId)||kinds.has('organized');
   if(hasOrganized)kinds.add('organized');
   const filters=kinds.size?'<div class="book-choices" role="group" aria-label="筛选引文来源">'+Object.entries(labels).filter(([k])=>k==='all'||kinds.has(k)).map(([k,label])=>act(label,'source-kind','data-kind="'+k+'" aria-pressed="'+(k==='all')+'"')).join('')+'</div>':'';
   const originals=(e.documentSources??[]).map(s=>'<section class="book-source" data-evidence-kind="original"><span class="book-caption">原始输入时间：'+esc(new Date(s.at).toLocaleString())+'</span><blockquote>'+esc(s.text)+'</blockquote></section>').join('');
   const quotes=fs.map(f=>{const k=provenance(f);return '<section class="book-source" data-evidence-kind="'+k+'"><span class="book-caption">'+labels[k]+'</span><blockquote>'+esc(f.organizationOriginalText??f.organizationQuote??f.sourceQuote??f.text)+'</blockquote>'+(f.question?'<p class="book-review">'+esc(f.question)+'</p>':'')+'</section>';}).join('');
   body='<article class="book-sheet book-record-sources"><h3>原文与来源</h3>'+filters+'<div class="book-full-sources" data-evidence-kind="organized"></div>'+originals+quotes+(!originals&&!quotes&&!hasOrganized?empty('尚无来源记录'):'')+'</article>';
  }
  if(tab==='history'){const allVersions=e.documentHistory??[],inactive=profile.evidence.filter(f=>f.experienceId===e.id&&f.state==='inactive'),history=allVersions.filter(h=>h.action==='edited'||h.action==null&&h.evidenceIds?.some(id=>inactive.some(f=>f.id===id)));body=`<article class="book-sheet"><h3>保留的修改记录</h3><div data-organization-edits></div>${history.map(h=>`<section class="book-history"><div class="book-version-head"><strong>编辑前版本</strong><time>${esc(new Date(h.at).toLocaleString())}</time>${act('查看版本','history-version',`data-index="${allVersions.indexOf(h)}"`)}</div><p>${esc(h.title)}</p>${(h.evidenceIds??[]).map(id=>profile.evidence.find(f=>f.id===id)).filter(Boolean).map(f=>points(f.text)).join('')}</section>`).join('')}${inactive.length?`<section><h4>已替换或移出的原始记录</h4>${inactive.map(f=>points(f.text)).join('')}</section>`:''}</article>`;}
  return header('经历详情')+`<div class="book-body"><nav class="book-tabs" aria-label="经历详情">${[['content','内容'],['source','来源'],['history','历史']].map(([id,t])=>act(t,'tab',`data-tab="${id}" aria-pressed="${tab===id}"`,tab===id?'selected':'')).join('')}</nav>${body}</div><footer class="book-footer"><div class="book-footer-start">${act('删除经历','delete','','danger')}</div>${act('编辑经历','edit','','secondary')}</footer>`;
 }
 function startEdit(id='',row=null){selected=id;const localId=row?.id??crypto.randomUUID(),key=row?.keys?.[0]??draftBase()+':entry:'+localId;manualSlot=id?null:{id:localId,key,version:localStorage.getItem(key),remoteVersion:row?.remoteVersion??null,generation:row?.generation??0,epoch:draftEpoch()};const e=find(),mapped=e?experienceStructure(profile,e).details:{};draft={title:e?.title??'',kind:e?.kind??(kind||'project'),details:{...mapped},content:e?rows(e).map(f=>f.text).join('\n'):'',confirmPending:false};if(row?.saved?.manual)draft=structuredClone(row.saved.manual);screen='edit';initial=draftSignature(draft);return draw();}
 function editor(){const layout=experienceLayout(draft.kind);return header(selected?'编辑经历':'新增经历')+`<div class="book-body"><form class="book-editor">${label('title',layout.title,draft.title)}<div class="book-choices" role="group" aria-label="经历类型">${Object.entries(experienceKinds).map(([id,t])=>act(t,'edit-kind',`data-kind="${id}" aria-pressed="${draft.kind===id}"`,draft.kind===id?'selected':'')).join('')}</div><div class="book-fields">${layout.fields.map(f=>{const control=label(f.key,f.label,['start','end'].includes(f.key)?normalizedMonth(draft.details[f.key]??''):draft.details[f.key]??'',['start','end'].includes(f.key)&&(!draft.details[f.key]||/^\d{4}-\d{2}$/.test(normalizedMonth(draft.details[f.key])))?'month':'text').replace('<input ','<input data-detail '+(['start','end','expectedGraduation'].includes(f.key)?'data-calendar-kind="month" ':''));return f.key==='end'?'<div class="book-end-field"><div class="book-date-heading"><label for="book-end-month">结束年月</label><label class="book-ongoing"><input type="checkbox" name="ongoing" '+(draft.details.end==='至今'?'checked':'')+'>至今</label></div>'+control.slice(control.indexOf('<input'),-8).replace('<input ','<input id="book-end-month" ')+'</div>':control;}).join('')}</div><label>经历内容<textarea name="content" rows="10" maxlength="100000" placeholder="记录你做过的事 每个要点换一行">${esc(draft.content)}</textarea></label>${selected&&rows(find()).some(f=>f.state==='pending'||f.resumeReviewState==='needs_review')?'<section class="book-question"><h3>需要核对的内容</h3>'+rows(find()).filter(f=>f.state==='pending'||f.resumeReviewState==='needs_review').map(f=>'<blockquote>'+esc(f.organizationQuote??f.sourceQuote??f.text)+'</blockquote>'+(f.question?'<p>'+esc(f.question)+'</p>':'')).join('')+'<label class="book-ongoing"><input type="checkbox" name="confirmPending" '+(draft.confirmPending?'checked':'')+'>确认这段经历的待核对内容</label></section>':''}</form><p class="book-error" role="alert"></p></div><footer class="book-footer">${(manualSlot?.version||manualSlot?.remoteVersion)?act('舍弃草稿','discard-manual'):''}${act('取消','cancel-edit')}${act('保存经历','save','','primary')}</footer>`;}
 const supportHit=row=>[row.name,row.declaration,row.issuer,row.date,row.description].find(matched);
 function supportEntry(type){
  const items=(type==='skills'?profile.skills:(profile.certificates??[])).filter(row=>!query||supportHit(row));
  const title=type==='skills'?'技能与工具':'证书与荣誉';return act('<span class="book-support-heading"><strong>'+title+'</strong><span>'+items.length+' 项</span></span>'+(items.length?'<span class="book-support-summary">'+highlightSearchHtml((query?items:items.slice(0,3)).map(s=>query&&supportHit(s)!==s.name?s.name+' · '+supportHit(s):s.name).join('、'),query,esc,{trim:false})+'</span>':'')+glyph(),'support','data-kind="'+type+'" aria-label="'+title+'"','book-support-card');}
 function basics(){const p=profile.personalInformation??{};const groups=personalInformationGroups(p);const avatar=`<div class="book-personal-avatar">${p.photo?`<img class="book-avatar" src="${esc(p.photo)}" alt="个人头像">`:'<span class="book-avatar-placeholder" aria-label="未设置头像">'+glyph('user')+'</span>'}</div>`;const body=groups.map(({title,fields},index)=>`<section class="book-personal-section ${index===0?'book-personal-primary':''}"><h3>${title}</h3>${index===0?avatar:''}<dl class="book-meta">${fields.map(([k,t])=>`<div><dt>${t}</dt><dd>${esc((k==='location'?personalLocationLabel(p[k]):p[k])||'未填写')}</dd></div>`).join('')}</dl></section>`).join('');return header('基本资料',act('编辑个人资料','edit-basic'))+'<div class="book-body">'+mainNav()+'<article class="book-sheet book-personal-sheet">'+body+'</article></div>'; }
 function support(type,opener){
  const selector='#book-support-'+type,existing=document.querySelector(selector);if(existing){existing.focus();return;}
  const isSkill=type==='skills',title=isSkill?'技能与工具':'证书与荣誉',unit=isSkill?'技能':'证书',d=document.createElement('dialog');let busy=false;
  d.id='book-support-'+type;d.className='profile-a-dialog book-support-dialog';d.setAttribute('aria-label',title);
  d.innerHTML='<header class="dialog-head"><h2 tabindex="-1">'+title+'</h2></header><div class="dialog-body"><div class="book-support-list"></div><p class="form-error" role="alert"></p></div><footer class="dialog-footer"><button type="button" data-support-action="close">关闭</button><button type="button" class="secondary" data-support-action="add">添加'+unit+'</button></footer>';
  const paint=()=>{const items=[...(isSkill?profile.skills:(profile.certificates??[]))].sort((a,b)=>Number(!!supportHit(b))-Number(!!supportHit(a)));d.querySelector('.book-support-list').innerHTML=items.map(item=>'<section class="book-support-item"><div class="book-support-copy"><h3>'+esc(item.name)+'</h3>'+(isSkill?'<p>'+esc(item.declaration??'')+'</p>':'<p class="book-caption">'+esc([item.issuer,item.date].filter(Boolean).join(' · '))+'</p><p>'+esc(item.description??'')+'</p>')+'</div><div class="book-row-actions"><button type="button" data-support-action="edit" aria-label="编辑'+unit+'" data-support-id="'+esc(item.id)+'">编辑</button><button type="button" class="danger" data-support-action="delete" aria-label="删除'+unit+'" data-support-id="'+esc(item.id)+'">删除</button></div></section>').join('')||empty(isSkill?'还没有技能与工具':'还没有证书与荣誉');};
  document.body.append(d);paint();d.showModal();d.onclose=()=>{removeSurface(d);const target=opener.isConnected?opener:root.querySelector('[data-book-action=support][data-kind="'+type+'"]');target?.focus({preventScroll:true});};d.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
  d.addEventListener('click',event=>{const b=event.target.closest('[data-support-action]');if(!b||b.disabled||busy)return;const action=b.dataset.supportAction;
   if(action==='close'){d.close();return;}
   if(action==='add'||action==='edit'){
    const id=b.dataset.supportId,scrollTop=d.scrollTop;
    const child=utilities[isSkill?'skill':'certificate'](id);
    child.addEventListener('close',()=>{
      if(!d.open)return;
      paint();
      d.scrollTop=scrollTop;
      const edit=id&&d.querySelector('[data-support-action="edit"][data-support-id="'+CSS.escape(id)+'"]');
      (edit||d.querySelector('[data-support-action="add"]')).focus({preventScroll:true});
    },{once:true});
    return;
   }
   if(action==='delete')void(async()=>{if(!await confirmAction('删除这条'+unit+'记录？',{copyId:"P023",copyValues:{对象:isSkill?unit:'证书记录'},title:'删除'+unit,confirmLabel:'确认删除',danger:true,parent:d}))return;busy=true;for(const n of d.querySelectorAll('button'))n.disabled=true;try{if(isSkill)await mutate('set_skills',{items:profile.skills.filter(s=>s.id!==b.dataset.supportId).map(s=>({id:s.id,name:s.name,declaration:s.declaration??''}))});else await mutate('delete_certificate',{certificateId:b.dataset.supportId});if(d.open){paint();d.querySelector('.form-error').textContent='';}}catch{if(d.open)d.querySelector('.form-error').textContent='删除未完成 请重试';}finally{busy=false;for(const n of d.querySelectorAll('button'))n.disabled=false;}})();
  });
 }
 function sourceRecords(){
  const records=profile.sourceDocuments??[];
  return profile.resumeText?[...records,{name:'保留的简历原文',text:profile.resumeText,deleted:profile.legacySourceDeleted===true}]:records;
 }
 function sourcesPage(){
  const records=sourceRecords();
  const group=s=>s.deleted?'deleted':s.archived?'archived':'current';
  const actions=[['current','当前原文'],['archived','已归档原文'],['deleted','已删除原文']]
   .filter(([key])=>key!==sourceView&&(key==='current'||records.some(s=>group(s)===key)))
   .map(([key,title])=>act(title,'switch-sources','data-view="'+key+'"')).join('');
  const rows=records.map((source,index)=>{
   if(group(source)!==sourceView)return '';
   const title=esc(source.name??'简历原文'),props=source.id?'data-id="'+esc(source.id)+'"':'data-legacy';
   const caption=source.id?'':'<p class="book-caption">旧版导入保留的原文，用于追溯旧经历的来源。</p>';
   const open=act('查看原文','raw','data-index="'+index+'"');
   const manage=sourceView==='current'?act('删除','delete-source',props,'danger'):
    act('还原',sourceView==='deleted'?'recover-source':'restore-source',props);
   return '<section class="book-archive-row"><div class="book-source-description"><strong>'+title+'</strong>'+caption+'</div><div class="book-row-actions">'+open+manage+'</div></section>';
  }).join('');
  const tail=sourceView==='current'?'<div data-saved-originals role="region" aria-label="经历和整理原文" aria-busy="true"></div>':
    rows?'':empty(sourceView==='archived'?'暂无已归档原文':'暂无已删除原文');
  return header('原始资料',actions)+'<div class="book-body"><article class="book-sheet">'+rows+tail+'</article></div>';
 }
 // These sources belong to the original records. Never promote them to independent
 // sourceDocuments, or resurrect a document that was archived or deleted.
 async function showSavedOriginals(target){
  const request=++sourceRead,owner=profile;
  const known=new Set(sourceRecords().map(s=>s.text.trim()));
  function add(title,text,when){
   const key=text?.trim();
   if(!key||known.has(key))return;
   known.add(key);
   const item=document.createElement('section');item.className='book-archive-row';
   item.innerHTML='<div class="book-source-description"><strong>'+esc(title)+'</strong><p class="book-caption">'+esc(new Date(when).toLocaleString())+'</p></div><div class="book-row-actions"><button type="button">查看原文</button></div>';
   const open=item.querySelector('button');
   open.onclick=()=>showBookSource(title,text,open);
   target.append(item);
  }
  for(const experience of owner.experiences){
   for(const entry of [...(experience.documentSources??[])].reverse())add(experience.title+' · 手动录入',entry.text,entry.at);
  }
  try{
   const {proposals}=await api('/api/profile/organization');
   if(request!==sourceRead||!target.isConnected||owner!==profile)return;
   for(const proposal of [...proposals].reverse()){
    const label={pending:'待确认',applied:'已加入经历',undone:'已撤销加入'}[proposal.status];
    add('整理原文 · '+label,proposal.sourceText,proposal.createdAt);
   }
   if(!target.children.length&&!target.previousElementSibling)target.innerHTML=empty(known.size?'暂无当前原文':'尚未保存原始资料');
  }catch{
   if(request!==sourceRead||!target.isConnected)return;
   const retry=document.createElement('button');retry.type='button';retry.textContent='重新读取整理原文';
   retry.onclick=()=>{target.replaceChildren();target.setAttribute('aria-busy','true');void showSavedOriginals(target);};
   target.append('整理原文暂时无法读取。',retry);
  }finally{if(request===sourceRead)target.removeAttribute('aria-busy');}
 }
 function organizationsPage(){return header('整理记录')+'<div class="book-body"><article class="book-sheet book-organization-history"></article></div>';}
 function archive(){
  const sources=[...(profile.sourceDocuments??[]),...(profile.resumeText?[{id:'legacy',name:'保留的简历原文',text:profile.resumeText}]:[])];
  return header('档案')+`<div class="book-body">${mainNav()}<article class="book-sheet book-archive-sheet"><section class="book-archive-row"><h3>经历数据</h3><div class="book-row-actions">${act('经历档案备份与恢复','archive-tools')}</div></section><section class="book-archive-row"><div><h3>经历回收站</h3>${profile.experienceArchive?.length?'<p class="book-caption">'+profile.experienceArchive.length+' 段经历</p>':''}</div>${act('查看回收站','recycle')}</section><section class="book-archive-row"><h3>原始资料</h3>${act('查看原始资料','sources')}</section><section class="book-archive-row"><h3>整理记录</h3>${act('查看整理记录','organizations')}</section></article></div>`;
 }
 function recycle(opener){
  const d=document.createElement('dialog');d.className='profile-a-dialog book-recycle-dialog';d.setAttribute('aria-label','经历回收站');
  d.innerHTML='<header class="dialog-head"><h2 tabindex="-1" autofocus>经历回收站</h2><button type="button" class="secondary"></button></header><div class="dialog-body"><div class="book-recycle-list"></div><p class="form-error" role="alert"></p></div>';
  const close=closeIcon(d.querySelector('header button'),'关闭');close.onclick=()=>d.close();
  const paint=()=>{d.querySelector('.book-recycle-list').innerHTML=(profile.experienceArchive??[]).map(({experience,evidence})=>{
   const details=experienceStructure({evidence},experience).details,fact=evidence.find(f=>f.state==='active'&&f.text?.trim());
   const period=details.start||details.end?formatPeriod(details.start,details.end):'';
   const summary=[period,fact?.text?.trim()].filter(Boolean).map(s=>'<p class="book-caption">'+esc(s)+'</p>').join('');
   return '<section class="book-archive-row"><div class="book-archived-identity"><strong>'+esc(experience.title)+'</strong>'+summary+'</div><div class="book-row-actions"><button type="button" data-restore="'+esc(experience.id)+'">恢复经历</button><button type="button" class="danger" data-purge="'+esc(experience.id)+'">彻底删除</button></div></section>';
  }).join('')||empty('回收站为空');};
  document.body.append(d);paint();d.showModal();d.onclose=()=>{
   removeSurface(d);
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
 function renderOrganizationEdits(target,details){
  const current=selected;
  try{
   const {proposals}=details;
   for(const p of proposals){
    if(!p.created||!['applied','undone'].includes(p.status)||p.created.experiences?.some(e=>e.id===current))continue;
    const facts=(p.created.facts??[]).filter(f=>f.experienceId===current);
    if(!facts.length&&!p.created.metadataUpdates?.some(e=>e.experienceId===current))continue;
    const row=document.createElement('section');row.className='book-history';
    row.innerHTML=(p.appliedAt?'<time>'+esc(new Date(p.appliedAt).toLocaleString())+'</time>':'')+'<strong>'+(p.status==='undone'?'已撤销补充':'补充经历')+'</strong>'+facts.map(f=>points(f.text)).join('');
    target.append(row);
   }
   if(!target.children.length&&!target.nextElementSibling)target.innerHTML=empty('还没有修改记录');
  }catch{if(target.isConnected)target.textContent='修改记录暂时无法读取';}
 }
 async function loadOrganizationSources(details){const edits=root.querySelector('[data-organization-edits]');if(edits){renderOrganizationEdits(edits,details);return;}const target=root.querySelector('.book-full-sources,.book-organization-history');if(!target)return;const version=++sourceRead,current=selected;try{const data=screen==='organizations'?await api('/api/profile/organization'):details;if(version!==sourceRead||!target.isConnected||current!==selected)return;const ids=new Set(profile.evidence.filter(f=>f.experienceId===current&&f.organizationSourceId).map(f=>f.organizationSourceId));for(const row of Object.values(profile.experiences.find(e=>e.id===current)?.resumeDetailSources??{}))if(row.organizationSourceId)ids.add(row.organizationSourceId);const proposals=screen==='organizations'?data.proposals:data.proposals.filter(p=>ids.has(p.id));if(!proposals.length&&screen==='organizations')target.insertAdjacentHTML('beforeend',empty('还没有整理记录'));for(const p of proposals){const node=document.createElement('section');node.className=screen==='organizations'?'book-source book-archive-row':'book-source';const copy='<strong>'+esc(({pending:'待确认整理',applied:'已加入经历',undone:'已撤销加入'})[p.status])+'</strong><p class="book-caption">'+esc(new Date(p.appliedAt??p.createdAt).toLocaleString())+'</p>',actions=act('查看原文','organization-raw','data-id="'+p.id+'"')+(screen==='organizations'&&p.status==='applied'?act('撤销此次加入','organization-undo','data-id="'+p.id+'"','small'):'');node.innerHTML=screen==='organizations'?'<div>'+copy+'</div><div class="book-row-actions">'+actions+'</div>':'<div class="book-source-meta">'+copy+'</div>'+actions;target.append(node);}}catch{if(target.isConnected)target.insertAdjacentHTML('beforeend','<p class="book-caption">整理来源暂时无法读取</p>');}}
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
  updateTourInventory('profile',profile.experiences?.length,screen==='home'&&!kind&&!query);root.innerHTML=screen==='home'?home():screen==='record'?record():screen==='edit'?editor():screen==='basics'?basics():screen==='sources'?sourcesPage():screen==='organizations'?organizationsPage():archive();root.dataset.screen=screen;const inArchive=['archive','sources','organizations'].includes(screen);
  const url=new URL(location.href);
  if(screen!=='sources'&&url.searchParams.get('section')==='sources'){url.searchParams.delete('section');history.replaceState(history.state,'',url);}
  if(inArchive && url.searchParams.get('view')!=='archive'){url.searchParams.set('view','archive');history.replaceState(history.state,'',url);}
  else if(!inArchive && url.searchParams.get('view')==='archive'){url.searchParams.delete('view');history.replaceState(history.state,'',url);}
  const profileLink=document.querySelector('.local-nav a[href="/profile"]');if(profileLink){profileLink.classList.toggle('active',!inArchive);profileLink.setAttribute('aria-current',!inArchive?'page':'false');}for(const n of document.querySelectorAll('[data-book-module]')){n.classList.toggle('active',n.dataset.bookModule===screen||n.dataset.bookModule==='archive'&&inArchive);n.setAttribute('aria-current',n.dataset.bookModule===screen||n.dataset.bookModule==='archive'&&inArchive?'page':'false');}revealCurrentModule();const addEntry=document.querySelector('[data-book-add]');if(addEntry)addEntry.hidden=screen!=='home';if((screen==='record'||screen==='edit')&&selected)root.dataset.experienceId=selected;else delete root.dataset.experienceId;document.dispatchEvent(new Event('workbench-note-context'));const body=scrollPort();if(body&&previous&&previous!==screen)body.scrollTop=['archive','home'].includes(screen)?offsets.get(screen)??0:0;
  const originals=root.querySelector('[data-saved-originals]');
  if(originals)void showSavedOriginals(originals);else void loadOrganizationSources(details);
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
 async function save(){if(saving||!draft)return;const form=root.querySelector('form');if(!form.reportValidity()||!dirty())return;readDraft();if(!draft.title.trim()){form.elements.title.setCustomValidity('请填写经历名称');form.elements.title.reportValidity();form.elements.title.oninput=()=>form.elements.title.setCustomValidity('');return;}
  if(manualSlot&&(draftEpoch()!==manualSlot.epoch||localStorage.getItem(manualSlot.key)!==manualSlot.version)){toast('草稿已变化，请重新打开',true);return;}
  const editing=draft,sentSignature=draftSignature(draft);saving=true;const b=root.querySelector('[data-book-action=save]');b.disabled=true;b.textContent='保存中';b.setAttribute('aria-busy','true');try{const beforeIds=new Set(profile.experiences.map(e=>e.id)),old=find(),details=experienceDetailsPatch(old?.resumeDetails,draft.details,draft.kind,Object.keys(draft.details));const payload={experienceId:selected||undefined,title:draft.title.trim(),kind:draft.kind,details,content:draft.content,confirmPending:draft.confirmPending,clearedFields:Object.keys(details).filter(k=>!details[k])};
   if(manualSlot?.remoteVersion){
    await api('/api/profile/organization',{action:'finishManualCheckpoint',id:manualSlot.id,version:manualSlot.remoteVersion,generation:manualSlot.generation,expectedRevision:profile.revision,confirmed:true,document:payload});await reload();document.dispatchEvent(new Event('career-data-changed'));localStorage.setItem('career-profile-evidence-change',crypto.randomUUID());
   }else await mutate('save_experience_document',payload);
   if(draft!==editing||screen!=='edit')return;selected=selected||profile.experiences.find(e=>!beforeIds.has(e.id))?.id;initial=sentSignature;if(dirty())return;if(manualSlot?.version&&localStorage.getItem(manualSlot.key)===manualSlot.version)localStorage.removeItem(manualSlot.key);manualSlot=null;draft=null;screen='record';tab='content';draw();toast('经历已保存');}catch(e){const status=root.querySelector('.book-error');if(status)status.textContent=e.message==='profile_revision_conflict'?'资料已在其他窗口更新 当前输入已保留 请重新打开核对':'未能保存 当前输入已保留 请重试';}finally{saving=false;const current=root.querySelector('[data-book-action=save]');if(current){current.disabled=!dirty();current.textContent=current.disabled?'已保存':'保存经历';current.removeAttribute('aria-busy');}}}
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
  if(action==='import'){await openExperienceOrganizer({importMode:true,onSaved:reload,backIcon:glyph('back')});return;}
  if(action==='edit-kind'){readDraft();draft.kind=b.dataset.kind;draw();return;}
  if(action==='save'){await save();return;}
  if(action==='discard-manual'&&(manualSlot?.version||manualSlot?.remoteVersion)){
   if(!await confirmAction('已保存的经历会保留。',{title:'舍弃这份草稿？',confirmLabel:'舍弃草稿',danger:true}))return;
   if(localStorage.getItem(manualSlot.key)!==manualSlot.version){toast('草稿已变化，请重新打开',true);return;}
   if(manualSlot.remoteVersion)await api('/api/profile/organization',{action:'discardImportCheckpoint',id:manualSlot.id,version:manualSlot.remoteVersion,generation:manualSlot.generation,confirmed:true});
   localStorage.removeItem(manualSlot.key);initial=draftSignature(readDraft());await navigate('home');return;
  }
  if(action==='cancel-edit'){await navigate(selected?'record':'home');return;}
  if(action==='delete'){if(await confirmAction('将这段经历移出当前资料？保留历史版本与已引用的简历及投递快照。',{copyId:"P024",title:'删除经历',confirmLabel:'删除经历',danger:true})){const removedId=selected;await mutate('archive_experience',{experienceId:removedId});if(screen==='record'&&selected===removedId)screen='home';draw();}return;}
  if(action==='support'){support(b.dataset.kind,b);return;}
  if(action==='edit-basic'){utilities.personal();return;}
  if(action==='archive-tools'){const d=utilities.archive();d.querySelector('.archive-row:has([data-profile-action=source])')?.remove();return;}
  if(action==='recycle'){recycle(b);return;}
  if(action==='restore-experience'){await mutate('restore_archived_experience',{experienceId:b.dataset.id});return;}
  if(action==='export'){await utilities.export({},b);return;}
  if(action==='organization-undo'){if(await confirmAction('撤销这次整理新增的资料？后来编辑过的内容会受冲突保护，其他资料及历史版本保留。',{copyId:"P025",title:'撤销此次加入',confirmLabel:'确认撤销',danger:true})){const r=await api('/api/profile/organization',{action:'undo',id:b.dataset.id,confirmed:true,expectedRevision:profile.revision});await reload();}return;}
  if(action==='organization-raw'){const data=await api('/api/profile/organization'),p=data.proposals.find(p=>p.id===b.dataset.id);if(p&&b.isConnected)showBookSource('整理原始材料',p.sourceText,b);return;}
  if(action==='history-version'){const h=find()?.documentHistory?.[Number(b.dataset.index)];if(!h)return;const d=document.createElement('dialog');d.className='profile-a-dialog book-raw-dialog';d.setAttribute('aria-label','保留的经历版本');d.innerHTML='<header class="dialog-head"><h2 tabindex="-1" autofocus>'+esc(h.title)+'</h2></header><div class="dialog-body">'+(h.evidenceIds??[]).map(id=>profile.evidence.find(f=>f.id===id)).filter(Boolean).map(f=>points(f.text)).join('')+'</div><footer class="dialog-footer"><button type="button">关闭</button></footer>';document.body.append(d);d.showModal();const restore=document.createElement('button');restore.type='button';restore.className='secondary';restore.textContent='恢复为编辑草稿';d.querySelector('footer').append(restore);restore.onclick=async()=>{d.close();await startEdit(selected);draft.title=h.title;draft.kind=h.kind??draft.kind;draft.details={...Object.fromEntries(Object.keys(draft.details).map(k=>[k,''])),...h.details};draft.content=(h.evidenceIds??[]).map(id=>profile.evidence.find(f=>f.id===id)).filter(Boolean).map(f=>f.text).join('\n');draw();const note=document.createElement('p');note.className='book-review';note.textContent='来自历史版本 请核对内容后保存';root.querySelector('.book-editor').prepend(note);};d.querySelector('button').onclick=()=>d.close();d.onclose=()=>{removeSurface(d);b.isConnected&&b.focus();};return;}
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
