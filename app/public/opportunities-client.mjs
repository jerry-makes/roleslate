import {revealPanelContent} from './panel-motion.mjs';
import {autoSaveSetting} from './gear-preferences.mjs';
import {highlightSearch} from './search-highlight.mjs';
import {updateTourInventory} from './product-tour-examples.mjs';
import {tutorialPreview} from './product-tour-topics.mjs';
import {settlePageRead,releaseReadLayer} from './read-state.mjs';
import {showResultToast} from './ui-surfaces.mjs';
import {pageState,returningToPage,poolQueryState} from './session-navigation.mjs';
import {createPoolTable,installPoolTableLayout} from './pool-table.mjs';
import {installPoolCompanyView} from './pool-company-view.mjs';
import {noticeLink,noticeMaterialReader} from './notice-material-client.mjs';
import {createImportWizard} from './import-wizard.mjs';
import {GEOGRAPHY_PROVINCES,completeGeographyOptions,canonicalProvince,canonicalCity} from '/geography-catalog.mjs';
import {updatePoolNumber,installPoolGalleryLayout,centeredPoolOptions,installPoolHeaderA} from './opportunity-gallery.mjs';
import {dropdownChevron} from './ui-surfaces.mjs';
import {renderJobInformation,renderJobFacts,renderJobSource,salaryLabel,pageTarget,indexLabels,sourceLabels,visibleSourceName,jobPublishedLabel,jobSourceLabel,comparisonJobContent} from './job-presentation.mjs';
import {compactValues,poolCardFacts} from './pool-summary.mjs';
import {explicitMatchConflict} from './match-evidence-state.mjs';
const takeFeedbackTrigger=installFeedbackTriggers(document);
import {chooseAction,closeIcon,confirmAction} from './ui-surfaces.mjs';
import { requestJson } from '/request-json.mjs';
import {poolProgressText,discoveryResultProgress,poolStoppedPanelNote,poolCountText,discoveryLoginBlocked,discoverySourceBlocked,discoverySourceFailed} from '/pool-progress.mjs';
import {RISK_GROUP_LABELS} from '/job-risk-policy.mjs';
import {emptyState,anchoredPopover} from './ui-surfaces.mjs';
import { processingFeedback,installFeedbackTriggers } from '/processing-feedback.mjs';
import {poolWaitingNotice} from './pool-waiting-notice.mjs';
import {afterSurfaceExit,reducedSurfaceMotion} from './surface-motion.mjs';
import {manualJobEditor} from './manual-job-editor.mjs';
import {installPoolUpdateCard} from './pool-update-card.mjs';
import {comparablePoolScope} from './pool-update-statistics.mjs';
import {JOB_POOL_CAPACITY} from '/public/job-pool-capacity.mjs';
import {createIndexClient} from './job-index-client.mjs';
import {indexRecord} from './job-index-links.mjs';
import {taskDialog} from '/task-dialog.mjs';
import {installPoolMatching,matchLabels} from '/pool-matching.mjs';
const $ = id => document.getElementById(id);
const status = $('opportunity-status'), root = $('opportunity-app');
const noticeForm=$('pool-announcement-query'),noticeSearch=$('pool-announcement-q'),noticeSource=$('pool-announcement-source');
const poolReadState=document.createElement('section');poolReadState.className='workbench-read-state';poolReadState.hidden=true;root.dataset.readState='loading';$('opportunity-list').before(poolReadState);
function poolReadFailed(error){root.dataset.readState=result?'stale':'error';poolReadState.hidden=false;poolReadState.replaceChildren();emptyState(poolReadState,{title:'暂时无法读取岗位',description:result?'下方保留上次读取的岗位。请重试更新。':'已有岗位不会删除，请重试。',primary:{label:'重新读取',onClick:()=>void load()}});}

const overview=document.createElement('div');overview.className='pool-overview page-head';const metrics=document.createElement('div');metrics.className='pool-overview-metrics';overview.append(metrics);const metricsValues=new Map();for(const [key,label]of [['companies','家公司'],['jobs','个岗位'],['new','可投递'],['risk','今日发现']]){const cell=document.createElement('div'),value=document.createElement('strong'),caption=document.createElement('span');value.textContent='—';caption.textContent=label;cell.append(value,caption);metrics.append(cell);metricsValues.set(key,value);}const pageActions=document.querySelector('main>header>.actions');pageActions.classList.add('page-tools');overview.append(pageActions);root.before(overview);document.querySelector('main>header').hidden=true;
const advancedPanel=$('pool-more-filters').querySelector('.pool-advanced-panel'),advancedToggle=$('pool-more-filters').querySelector('summary');for(const input of advancedPanel.querySelectorAll('input,select,textarea'))input.setAttribute('form','pool-query');document.body.append(advancedPanel);const advancedPopup=centeredPoolOptions(advancedToggle,advancedPanel);advancedToggle.onclick=e=>{e.preventDefault();advancedPopup.toggle();};advancedPanel.addEventListener('toggle',e=>{$('pool-more-filters').open=e.newState==='open';});

document.querySelector('[popovertarget="pool-risk-disclaimer"]')?.setAttribute('hidden','');
// The scope line precedes risk totals at every width, including block flow on mobile.
document.querySelector('.pool-metric-filters').before($('pool-count-scope'));
$('pool-query').querySelector('button[type=submit]').textContent='搜索';$('pool-q').placeholder='公司、岗位、关键词';
$('pool-query').querySelector('button[type=submit]').hidden=true;
$('pool-clear').hidden=true;
let key = localStorage.getItem('career-profile-local-key');
if (!key) {
  key = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
  localStorage.setItem('career-profile-local-key', key);
}
const api = (path = '', method = 'GET', value,options={}) => requestJson('/api/profile/opportunities' + path, {
  ...options,
  method, headers: { 'x-profile-key': key, ...(value === undefined ? {} : { 'content-type': 'application/json' }) },
  ...(value === undefined ? {} : { body: JSON.stringify(value) }) });
const labels = { discovered: '已发现', saved: '已保存', ignored: '已忽略', converted: '已进入工作区' };
const queryFields = ['matchFit','deadlineWithin','employmentType','province','sourceCategory','education','experience','salaryDisclosure','q','hasPlan','status','recruitmentStatus','userState','location','city','recruitmentType','personalFit','newOnly','company','source','publishedWithin','discoveredWithin','sort','pageSize'];

for(const name of ['tag','personalFit','hasPlan','company','location','source']){const control=$('pool-'+name);if(control){control.disabled=true;control.closest('label').hidden=true;}}
for(const name of ['newOnly','userState']){$('pool-'+name).closest('label').hidden=true;$('pool-'+name).disabled=false;}
const field=(name,label,values,parent)=>{const wrap=document.createElement('label');wrap.textContent=label;const select=document.createElement('select');select.name=name;select.id='pool-'+name;for(const [value,text]of values)select.add(new Option(text,value));wrap.append(select);parent.append(wrap);return select;};
$('pool-city').dataset.requiresSelection='pool-province';
const basics=$('pool-city').closest('.pool-fields');basics.prepend(field('province','省份',[['','全部省份']],document.createDocumentFragment()).parentElement);
field('sourceCategory','来源类别',[['','全部来源'],['company','公司招聘平台'],['official','官方招聘平台'],['software','招聘软件'],['other','其他来源']],basics);
const more=advancedPanel.querySelector('.pool-fields');
more.append($('pool-sourceCategory').closest('label'));const geographyPanel=document.createElement('section');geographyPanel.className='pool-location-panel';const geographyTrigger=document.createElement('button');geographyTrigger.type='button';geographyTrigger.className='pool-location-trigger';geographyTrigger.setAttribute('aria-label','选择省份和城市');geographyTrigger.textContent='不限地点';basics.prepend(geographyTrigger);geographyPanel.append($('pool-province').closest('label'),$('pool-city').closest('label'));for(const input of geographyPanel.querySelectorAll('select'))input.setAttribute('form','pool-query');document.body.append(geographyPanel);const geographyPopup=anchoredPopover(geographyTrigger,geographyPanel,{width:320,above:false});geographyTrigger.onclick=()=>geographyPopup.toggle();root.dataset.compactFilters='closed';const compactFilters=document.createElement('button');compactFilters.type='button';compactFilters.className='pool-compact-filters secondary';compactFilters.textContent='筛选';compactFilters.setAttribute('aria-expanded','false');basics.id='pool-basic-fields';compactFilters.setAttribute('aria-controls',basics.id);geographyTrigger.after(compactFilters);compactFilters.onclick=()=>{const open=root.dataset.compactFilters!=='open';root.dataset.compactFilters=open?'open':'closed';compactFilters.setAttribute('aria-expanded',String(open));};
const geographyValue=document.createElement('span');geographyTrigger.replaceChildren(geographyValue,dropdownChevron());
function paintGeography(){geographyValue.textContent=[$('pool-province').value,$('pool-city').value].filter((v,i,a)=>v&&a.indexOf(v)===i).join(' · ')||'不限地点';geographyTrigger.title=geographyValue.textContent;}
field('employmentType','工作性质',[['all','全部工作性质'],['fulltime','全职'],['parttime','兼职'],['internship','实习'],['contract','合同 / 劳务'],['remote','远程'],['hybrid','混合办公'],['unknown','未说明']],basics);$('pool-recruitmentType').options[0].textContent='全部岗位类别';
const quickFilters=document.createElement('div');quickFilters.className='pool-quick-filters';const quickButtons=[];for(const [key,value,label]of [['publishedWithin','7','近7天发布'],['experience','entry','应届 / 无经验'],['employmentType','fulltime','全职岗位'],['employmentType','internship','实习岗位']]){const b=document.createElement('button');b.type='button';b.className='small';b.textContent=label;b.onclick=()=>{const control=$('pool-'+key);control.value=control.value===value?defaults[key]??'':value;control.dispatchEvent(new Event('change',{bubbles:true}));syncQuickFilters();};quickButtons.push([b,key,value]);quickFilters.append(b);}$('pool-query').append(quickFilters);$('pool-query').querySelector('.pool-search-actions').prepend($('pool-more-filters'));advancedToggle.textContent='更多筛选';
function syncQuickFilters(){for(const [b,key,value]of quickButtons)b.setAttribute('aria-pressed',String($('pool-'+key)?.value===value));}
advancedPanel.addEventListener('change',syncQuickFilters);

field('deadlineWithin','招聘截止',[['any','不限截止时间'],['7','近7天截止']],more);
field('education','学历要求',[['','不限学历'],['any','学历不限'],['school','高中 / 中专'],['college','大专'],['bachelor','本科'],['master','硕士'],['doctor','博士'],['unknown','未说明']],more);
field('salaryDisclosure','薪资说明',[['all','不限薪资说明'],['disclosed','薪资已说明'],['undisclosed','薪资未说明']],more);
field('experience','经验要求',[['','不限经验'],['entry','应届 / 无经验要求'],['1-3','1–3年'],['3-5','3–5年'],['5+','5年以上'],['unknown','未说明']],more);
for(const input of advancedPanel.querySelectorAll('input,select,textarea'))input.setAttribute('form','pool-query');
const collections=document.createElement('nav');collections.className='pool-collections';collections.setAttribute('aria-label','收藏视图');
for(const [value,text]of [['all','全部机会'],['saved','已收藏'],['my_jobs','跟进中']]){const b=document.createElement('button');b.type='button';b.textContent=text;b.className='secondary';b.dataset.collection=value;b.onclick=()=>{void applyCommonQuery(filterQuery(params,{userState:value==='all'?null:value}));};collections.append(b);}
document.querySelector('.pool-results-heading').prepend(collections);const sortLabel=$('pool-sort').closest('label');$('pool-sort').setAttribute('form','pool-query');document.querySelector('.pool-results-heading>.actions').prepend(sortLabel);
const toolbar=document.querySelector('.pool-results-heading'),toolbarSummary=document.createElement('div');toolbarSummary.className='pool-toolbar-summary';toolbarSummary.append(collections,$('opportunity-count').parentElement);toolbar.prepend(toolbarSummary);const toolbarTools=toolbar.querySelector(':scope>.actions');toolbarTools.classList.add('pool-toolbar-tools');const comparisonTools=document.createElement('div');comparisonTools.className='pool-comparison-tools';comparisonTools.setAttribute('role','group');comparisonTools.setAttribute('aria-label','岗位比较');comparisonTools.append($('compare-count'),$('pool-compare'),$('compare-clear'));toolbarTools.append(comparisonTools);const views=document.createElement('div');views.className='pool-view-tools';views.setAttribute('role','group');views.setAttribute('aria-label','视图');const viewLabel=document.createElement('span');viewLabel.textContent='视图';views.append(viewLabel);const viewButtons=[];let poolView=['table','cards'].includes(sessionStorage.getItem('career-pool-display-b'))?sessionStorage.getItem('career-pool-display-b'):'cards';for(const [value,label]of [['table','表格'],['cards','卡片']]){const b=document.createElement('button');b.type='button';b.className='small';b.textContent=label;b.onclick=()=>void changePoolView(value);views.append(b);viewButtons.push([b,value]);}toolbarTools.prepend(views);

const gallery=installPoolGalleryLayout({root,overview,pageActions,advancedPanel,basics,geographyTrigger,compactFilters,quickFilters});
field('matchFit','AI 匹配',[['all','全部匹配度'],['rated','已评'],['extreme','极高匹配'],['high','高匹配'],['medium','中匹配'],['low','低匹配'],['unrated','未评']],document.querySelector('.pool-gallery-fields')).setAttribute('aria-label','AI 匹配');
const matchSortOption=new Option('匹配度优先','matchFit');$('pool-sort').add(matchSortOption);
// Gallery layout moves work nature outside the form; keep its real form owner.
for(const input of advancedPanel.querySelectorAll('input,select,textarea'))input.setAttribute('form','pool-query');
const defaults = {salaryDisclosure:'all',matchFit:'all',deadlineWithin:'any',employmentType:'all', hasPlan:'any', status: 'active',recruitmentStatus:'all',userState:'all',recruitmentType:'all',personalFit:'all',newOnly:'any', publishedWithin: 'any', discoveredWithin: 'any', sort: 'publishedDesc', pageSize: '20' };
function defaultPageSize(query,view=poolView){
  return view==='cards'&&!['company','announcements'].includes(query.get('poolMetric'))?'24':defaults.pageSize;
}
async function changePoolView(view){
  if(busy||!result||wantsCompanyView()||wantsAnnouncements()||view===poolView)return;
  const previous=poolView, previousSize=defaultPageSize(params,previous);
  poolView=view;
  try{sessionStorage.setItem('career-pool-display-b',view);}catch{/* The view still works without session storage. */}
  const size=defaultPageSize(params,view);
  const pending=poolNavigation||$('opportunity-list').hasAttribute('data-view-read');
  const resize=!params.has('pageSize')&&size!==previousSize;
  if(!pending&&!resize){render();revealPanelContent($('opportunity-list'));return;}
  const target=new URLSearchParams(params);
  // Anchor repeated switches to the last successful page, never to another filter's results.
  if(resize&&result.page>1&&samePoolQuery(target,renderedQuery,['page'])){
    target.set('page',String(Math.floor((result.page-1)*result.pageSize/Number(size))+1));
  }
  // A cached page for the same URL may have a different implicit page size.
  await navigatePool(target,{forceRead:true});
}
let sourceJump;try{sourceJump=JSON.parse(sessionStorage.getItem('career-source-jobs-scope')||'null');}catch{}
let params = new URLSearchParams(location.search), result = null, items = [], selected = null, busy = false, poolUpdateCard=null;
const assistantVisit=params.get('from')==='assistant';
let directionKeyword=params.get('from')==='direction'?params.get('q'):null;
params.delete('from');
const directionSearch=()=>!!directionKeyword&&params.get('q')===directionKeyword&&!params.has('matchScope');
function syncMatchControls(){
 const hidden=directionSearch(),select=$('pool-matchFit');
 select.closest('label').hidden=hidden;select.disabled=hidden;
 if(hidden)matchSortOption.remove();else if(!matchSortOption.isConnected)$('pool-sort').add(matchSortOption);
}
if(directionKeyword){params.delete('matchFit');params.delete('matchScope');if(params.get('sort')==='matchFit')params.delete('sort');}
syncMatchControls();
const legacyOpportunity=params.get('opportunity');
for(const name of ['opportunity','session','job','resume','application'])params.delete(name);
if(params.has('experience')&&![...$('pool-experience').options].some(o=>o.value===params.get('experience')))params.delete('experience');
if(legacyOpportunity&&!location.hash)history.replaceState(null,'',location.pathname+(params.size?'?'+params:'')+'#opportunity='+encodeURIComponent(legacyOpportunity));
const poolReturn=pageState('pool',()=>({comparison:[...compareIds],previous:poolQueryState(priorMatchQuery),
 jobQuery:poolQueryState(parkedJobQuery),noticeQuery:poolQueryState(parkedNoticeQuery),search:searchDraft}));
let poolNavigation=null,poolMatching=null,priorMatchQuery=poolReturn.previous!=null?new URLSearchParams(poolReturn.previous):null;
let parkedJobQuery=poolReturn.jobQuery!=null?new URLSearchParams(poolReturn.jobQuery):null,parkedNoticeQuery=new URLSearchParams(poolReturn.noticeQuery??{poolMetric:'announcements'});
const wantsAnnouncements=(query=params)=>query.get('poolMetric')==='announcements';
let legacyDirectionId=!params.has('q')&&!wantsAnnouncements()?params.get('role'):null;params.delete('role');
if(!legacyDirectionId&&typeof poolReturn.search==='string'&&poolReturn.search.trim()!==(params.get('q')??'')){
 const q=poolReturn.search.trim();if(q)params.set('q',q);else params.delete('q');params.delete('page');updatePoolURL();
}
if(wantsAnnouncements())for(const name of [...params.keys()])if(!['poolMetric','q','source','page','pageSize'].includes(name))params.delete(name);
function updatePoolURL(){
 const visible=new URLSearchParams(params);
 if(directionSearch())visible.set('from','direction');else directionKeyword=null;
 syncMatchControls();history.replaceState(null,'',location.pathname+(visible.size?'?'+visible:'')+location.hash);
}
async function resolveLegacyDirection(){
 if(!legacyDirectionId)return;
 const {roles}=await requestJson('/api/profile/roles',{headers:{'x-profile-key':key}});
 const direction=[...(roles.saved??[]),...(roles.latest?.directions??[])].find(r=>r.id===legacyDirectionId);
 if(direction){directionKeyword=direction.name;params.set('q',direction.name);params.delete('page');}
 else showResultToast('该方向已不可用',{error:true});
 legacyDirectionId=null;updatePoolURL();
}
let searchTimer,searchComposing=false,searchDraft=null;
if(!wantsAnnouncements())for(const name of ['tag','personalFit','hasPlan','company','location'])params.delete(name);
if(!['saved','my_jobs'].includes(params.get('userState')))params.delete('userState');
// Older deep links keep a meaningful broad group, without an invisible extra risk filter.
if(params.has('risk')){if(!params.has('riskGroup')){
  const legacy=params.get('risk');if(legacy==='signals')params.set('riskGroup','high');else if(['clear','verify','insufficient'].includes(legacy))params.set('riskGroup','non_high');
}params.delete('risk');}
let context = null;

const favoriteRequests=new Map();
let activePoolReads=0;
let pendingCommonQuery=null,applyingAdvanced=false;
const pendingPageFocus=new WeakMap();
const detailDialog=$('opportunity-dialog');closeIcon($('opportunity-back'),'关闭岗位详情');let detailOpener=null,poolPosition=null,previousOverflow='';
// Move original nodes: retain listeners, drafts and modal note ownership.
const detail=$('opportunity-detail'),identity=document.createElement('header');
identity.className='pool-detail-identity';identity.append($('opportunity-detail-title'),$('opportunity-detail-info'));
const facts=$('opportunity-facts'),source=$('opportunity-detail-source');
const recruitmentFacts=document.createElement('section'),applicationActions=document.createElement('section');
recruitmentFacts.className='pool-recruitment-facts';recruitmentFacts.setAttribute('aria-label','招聘状态');
applicationActions.className='pool-application-actions';applicationActions.setAttribute('aria-label','投递跟进');
const openedApplicationLinks=new Set(),applicationWrites=new Set(),recruitmentReads=new Set();
let currentApplication=null;
const content=document.createElement('div');content.className='pool-detail-panel';
const description=$('opportunity-detail-description'),requirements=$('opportunity-detail-requirements');
const jobContent=document.createElement('div');jobContent.className='pool-job-content';content.append(jobContent);description.hidden=requirements.hidden=true;content.append(description,requirements);
content.append($('opportunity-risk-section'),$('opportunity-pending-risk'));
const analysisButton=document.createElement('button');analysisButton.type='button';analysisButton.className='pool-analysis-entry';analysisButton.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4Z"/></svg><span>AI 岗位分析</span>';
let detailRevision=0,analysisRevision=null;
analysisButton.onclick=async()=>{
  if(!selected||analysisRevision===detailRevision)return;
  const item=selected,revision=detailRevision;
  const stillOpen=()=>detailDialog.open&&selected?.id===item.id&&revision===detailRevision;
  analysisRevision=revision;
  try{
    let tracked=Boolean(context?.inMyJobs),errorMessage;
    while(!tracked){
      const choice=await chooseAction({
        title:'AI 岗位分析',message:errorMessage,opener:analysisButton,parent:detailDialog,
        subject:{title:item.title?.trim(),company:item.company?.trim(),status:'该岗位尚未加入「我的岗位」'},
        actions:[
          {label:'暂不加入「我的岗位」，直接分析',value:'direct'},
          {label:'加入我的岗位并分析',value:'join'}
        ]
      });
      if(!choice||!stillOpen())return;
      if(choice==='direct')break;
      try{
        const updated=await writeUserState(item,{inMyJobs:true});
        document.dispatchEvent(new Event('career-data-changed'));
        if(!stillOpen()){await refresh({background:true});return;}
        tracked=updated.inMyJobs===true;
        if(tracked)context={...context,...updated};
      }catch{
        if(!stillOpen())return;
      }
      if(!tracked)errorMessage='加入我的岗位失败，请重试。';
    }
    const id=encodeURIComponent(item.id);
    history.replaceState(history.state,'',location.pathname+location.search+'#opportunity='+id);
    location.assign(tracked?'/my-jobs?opportunity='+id+'&panel=analysis':'/analysis?opportunity='+id);
  }finally{if(analysisRevision===revision)analysisRevision=null;}
};
// This detail is read-only. Retire only its personal/source editor mounts; storage and other pages remain untouched.
const footer=document.createElement('footer');footer.className='pool-detail-footer';footer.append($('opportunity-detail-actions'));detailDialog.append(footer);
detail.replaceChildren(identity,facts,recruitmentFacts,source,applicationActions,content);
const agentSlot=document.createElement('span');agentSlot.dataset.agentSlot='';detailDialog.querySelector('.opportunity-dialog-heading').insertBefore(agentSlot,$('opportunity-back'));
function ensureDetailDialog(){
  if(detailDialog.open)return;
  poolPosition??={x:scrollX,y:scrollY};
  previousOverflow=document.body.style.overflow;
  document.body.style.overflow='hidden';
  detailDialog.showModal();
}
let recentJoin;
function clearDetailSelection(){
  recentJoin=undefined;
  detailRevision++;selected=null;
  const detail=$('opportunity-detail');
  if(detailDialog.open)detail.hidden=true;
  else afterSurfaceExit(detailDialog,()=>{if(!selected)detail.hidden=true;});
  document.dispatchEvent(new CustomEvent('career-job-selected',{detail:{jobOpportunityId:null,workspaceId:null}}));
}
const detailReadView=document.createElement('section');
 detailReadView.className='pool-detail-read';detailReadView.hidden=true;
 detail.before(detailReadView);
 let detailRead=null;
 function setDetailReadState(state){
   detailReadView.hidden=!state;
   if(state){
     detailDialog.dataset.detailRead=state;
     detailDialog.setAttribute('aria-labelledby','pool-detail-read-title');
   }else{
     delete detailDialog.dataset.detailRead;
     detailDialog.setAttribute('aria-labelledby','opportunity-detail-title');
   }
 }
 async function openJobDetail(item,opener){
   if(detailRead||busy)return;
   linkedRead?.abort();
   takeFeedbackTrigger();
   detailOpener=opener??detailOpener;
   delete detailDialog.dataset.noteObject;
   clearDetailSelection();
   if(item.searchPreview)return showPreview(item);
   const read=new AbortController(),signal=AbortSignal.any([read.signal,AbortSignal.timeout(15000)]);
   detailRead=read;
   const trigger=opener?.tagName==='BUTTON'?opener:null;
   if(trigger){trigger.disabled=true;trigger.setAttribute('aria-busy','true');}
   let resetDone=false;
   const reset=()=>{if(trigger&&!resetDone){resetDone=true;trigger.disabled=false;trigger.removeAttribute('aria-busy');}};
   read.signal.addEventListener('abort',reset,{once:true});
   detailReadView.replaceChildren();
   const heading=add(detailReadView,'h2',item.title||'岗位详情');heading.id='pool-detail-read-title';
   if(item.company)add(detailReadView,'p',item.company,'pool-detail-read-company');
   const feedback=add(detailReadView,'p','正在读取岗位详情','pool-detail-read-status');feedback.role='status';
   const shapes=add(detailReadView,'div','','pool-detail-read-shapes');shapes.setAttribute('aria-hidden','true');
   add(shapes,'div','','pool-detail-read-facts skeleton-shape');
   for(let i=0;i<3;i++)add(shapes,'div','','pool-detail-read-line skeleton-shape');
   setDetailReadState('loading');ensureDetailDialog();
   $('opportunity-back').focus({preventScroll:true});
   detailDialog.scrollTop=0;
   try{
     await show(item,{signal});
     signal.throwIfAborted();
     if(detailRead===read)setDetailReadState(null);
   }catch(error){
     if(read.signal.aborted||detailRead!==read)return;
     setDetailReadState('error');shapes.remove();
     feedback.textContent=error.message==='job_opportunity_not_found'?'找不到这个岗位':'暂时无法读取岗位详情';
     button(detailReadView,'重新读取',()=>void openJobDetail(item,opener));
   }finally{
     read.signal.removeEventListener('abort',reset);reset();
     if(detailRead===read)detailRead=null;
   }
 }
 const companyView=installPoolCompanyView({
  list:$('opportunity-list'),dialog:detailDialog,queryScope:()=>new URLSearchParams(params),
  loadJobs(query,companyKey,page,announcement,keyword,signal){
    const next=new URLSearchParams(query);next.set('companyView','jobs');next.set('companyKey',companyKey);next.set('page',String(page));
    if(announcement)next.set('announcement',announcement);
    if(keyword)next.set('companyJobKeyword',keyword);
    return api('/companies?'+next,'GET',undefined,{signal});
  },
  openDialog(opener){detailOpener=opener;ensureDetailDialog();},
  closeDialog:closeDetail,openJob:(item,signal)=>show(item,{signal,fromCompany:true}),
  returnFromJob(){
    $('job-agent')?.close?.();
    clearDetailSelection();$('opportunity-dialog-status').textContent='';
  },
  emptyRecovery:poolEmptyRecovery,addFavorite:companyFavorite
});
new MutationObserver(()=>$('opportunity-dialog-status').textContent=status.dataset.phase==='waiting'?'':status.textContent).observe(status,{childList:true,characterData:true,subtree:true});
async function closeDetail(){
  if(detailRead){detailRead.abort();detailRead=null;}
  if(companyView.returnFromDetail())return;
  if(detailDialog.open)detailDialog.close();
}
detailDialog.addEventListener('cancel',event=>{if(event.target!==detailDialog)return;event.preventDefault();closeDetail();});
detailDialog.addEventListener('close',()=>{
  if(detailDialog.open)return;
  if(detailRead){detailRead.abort();detailRead=null;}
  setDetailReadState(null);
  detailOpener=companyView.close()??detailOpener;
  clearDetailSelection();document.body.style.overflow=previousOverflow;
  const opener=detailOpener?.isConnected?detailOpener:document.querySelector(`[data-opportunity-id="${CSS.escape(detailDialog.dataset.noteObject??'')}"] button`);
  opener?.focus({preventScroll:true});if(poolPosition)scrollTo(poolPosition.x,poolPosition.y);poolPosition=null;
});
const compareIds = new Set((poolReturn.comparison??[]).slice(0,4));
const add = (parent, tag, text, className) => { const node = document.createElement(tag); node.textContent = text ?? ''; if (className) node.className = className; parent.append(node); return node; };
function button(parent, label, action) { const node = add(parent, 'button', label, 'secondary'); node.type = 'button'; node.onclick = event=>{if(node.closest('.pool-job-card')){detailOpener=node;if(!detailDialog.open)poolPosition={x:scrollX,y:scrollY};}return action(event);}; return node; }
const dateLabel=value=>value?new Date(value).toLocaleString():'未知';
const groupLabels=RISK_GROUP_LABELS;
function warning(parent,risk,{evidence=false}={}){
  const label=add(parent,'span','','pool-high-risk');const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('width','14');svg.setAttribute('height','14');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
  const triangle=document.createElementNS(svg.namespaceURI,'path');triangle.setAttribute('d','M12 2 23 22H1Z');triangle.setAttribute('fill','currentColor');
  const mark=document.createElementNS(svg.namespaceURI,'path');mark.setAttribute('d','M12 8v6m0 3v1');mark.setAttribute('stroke','white');mark.setAttribute('stroke-width','2');
  svg.append(triangle,mark);label.append(svg);add(label,'span','疑似风险岗位');const finding=risk?.findings?.find(row=>row.level==='signal'&&row.evidence?.kind==='text'&&row.evidence.quote?.trim());if(finding){label.title=finding.title+'：'+finding.evidence.quote;if(evidence){const summary=add(parent,'div','','pool-risk-card-evidence');add(summary,'p',finding.title,'pool-risk-reason');const quote=add(summary,'p','“'+finding.evidence.quote+'”','pool-risk-excerpt');quote.title=finding.evidence.quote;}}return label;
}
function reveal(node){for(let parent=node.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;if(node.closest('#source-entry'))openLink();else if(node.closest('#pool-import-panel'))openManual();node.focus();}
async function writeUserState(item,input){
  return (await api('/'+encodeURIComponent(item.id)+'/context','PATCH',input)).context;
}
function needsUserStateRefresh(field){
  const scope=params.get('userState');
  return !result||activePoolReads>0||poolNavigation||discoveryBusy||
    result.grouping||wantsAnnouncements()||!samePoolQuery(params,renderedQuery)||
    scope==='unfollowed'||scope===(field==='favorite'?'saved':'my_jobs');
}
function updateVisibleUserState(id,field,value){
  const state=result?.userStates?.[id];
  if(state){
    state[field]=value;
    state.status=state.inMyJobs?'my_jobs':state.favorite?'saved':'unfollowed';
  }
  if(selected?.id===id)context={...context,[field]:value};
}
async function setUserState(item,input){
  const revision=detailRevision;
  let saved;
  try{saved=await writeUserState(item,input);}
  catch(error){
    if(!input.undoJoin||error.message!=='opportunity_version_conflict')throw error;
    status.textContent='';
    if(activePoolDetail(item,revision)){
      recentJoin=undefined;
      renderDetailActions();
      showResultToast('跟进记录已变化，未撤销。',{error:true});
    }
    return false;
  }
  const {inMyJobs}=saved;
  if(activePoolDetail(item,revision)){
    recentJoin=saved.joinReceipt?{id:item.id,token:saved.joinReceipt}:undefined;
    if(inMyJobs&&!recentJoin&&input.allowUndo)showResultToast('已加入我的岗位');
  }
  updateVisibleUserState(item.id,'inMyJobs',inMyJobs);
  document.dispatchEvent(new Event('career-data-changed'));
  if(selected?.id===item.id)renderDetailActions();
  if(needsUserStateRefresh('inMyJobs'))await refresh();
  else {
    const row=document.querySelector('[data-opportunity-id="'+CSS.escape(item.id)+'"]');
    const actions=row?.querySelector('.pool-card-actions,.pool-table-actions');
    if(actions){
      actions.querySelector('.pool-track-toggle')?.remove();
      row.querySelector('.pool-my-jobs-link')?.remove();
      appendTrackingAction(actions,item,inMyJobs,row.querySelector('.pool-card-origin'));
    }
  }
  const owner=detailDialog.open?$('opportunity-detail-actions'):document.querySelector('[data-opportunity-id="'+CSS.escape(item.id)+'"]');owner?.querySelector('.pool-track-toggle')?.focus({preventScroll:true});
}
function userActions(parent,item,state,origin){
  appendFavorite(parent,item,state);
  appendTrackingAction(parent,item,state.inMyJobs,origin);
}
function appendTrackingAction(parent,item,joined,origin){
  const table=parent.classList.contains('pool-table-actions');
  const group=joined&&!origin&&!table?add(parent,'span','','pool-joined'):parent;
  const detail=parent.id==='opportunity-detail-actions';
  const receipt=detail&&joined&&recentJoin?.id===item.id?recentJoin.token:null;
  if(receipt)add(group,'span','已加入','pool-join-result').role='status';
  const label=receipt?'撤销':joined?(table?'取消跟进':'取消加入'):(origin||table?'加入跟进':'加入我的岗位');
  const input=receipt?{undoJoin:receipt}:detail&&!joined?{inMyJobs:true,allowUndo:true}:{inMyJobs:!joined};
  button(group,label,()=>run(()=>setUserState(item,input),joined?'正在移出列表…':'正在加入我的岗位…')).classList.add('pool-track-toggle');
  if(!joined||table)return;
  const link=add(origin??group,'a','','ui-action-link pool-my-jobs-link');link.href='/my-jobs?opportunity='+encodeURIComponent(item.id);link.setAttribute('aria-label','查看我的岗位');link.title='查看我的岗位';link.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16v13H4zM9 7V4h6v3M4 12h16M10 12v3h4v-3"/></svg>';
}
function bookmarkIcon(filled=false){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
 svg.innerHTML='<path d="M6 3h12v18l-6-4-6 4z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>';
 if(filled)svg.querySelector('path').setAttribute('fill','currentColor');
 return svg;
}
function appendFavorite(parent,item,state,named=false){
 const favorite=button(parent,'',event=>{event.stopPropagation();void saveFavorite(item,state,event.currentTarget);});
 favorite.classList.add('pool-favorite');favorite.dataset.favoriteId=item.id;favorite.dataset.confirmed=String(state.favorite);
 if(named)favorite.dataset.favoriteTitle=item.title;
 paintFavorite(favorite,item.id);
 return favorite;
}
function companyFavorite(parent,item,choose){
 if(item)return appendFavorite(parent,item,item,true);
 const favorite=button(parent,'选岗收藏',choose);favorite.className='pool-favorite';favorite.prepend(bookmarkIcon());
 return favorite;
}
function paintFavorite(control,id){
 const request=favoriteRequests.get(id),confirmed=control.dataset.confirmed==='true',table=control.closest('.pool-table-actions,.pool-company-job-actions');
 // Keep the native hit target, icon and label nodes through both halves of a save.
 control.disabled=request?.pending??false;
 const text=request?.error?'失败重试':confirmed?'已收藏':'收藏';
 const labelNode=control.lastChild;
 if(labelNode?.nodeType!==Node.TEXT_NODE)control.append(text);
 else if(labelNode.data!==text)labelNode.data=text;
 control.setAttribute('aria-pressed',String(confirmed));control.setAttribute('aria-busy',String(!!request?.pending));
 if(request?.error||confirmed)control.title=request?.error??'取消收藏';else control.removeAttribute('title');
 const label=request?.error?`失败重试：${request.error}；原状态${confirmed?'已收藏':'未收藏'}`:confirmed?'取消收藏':'收藏';
 control.setAttribute('aria-label',label+(control.dataset.favoriteTitle?'：'+control.dataset.favoriteTitle:''));
 control.classList.toggle('favorite-error',!!request?.error);control.classList.toggle('is-saved',confirmed);
 if(table||control.closest('.pool-card-actions')){
   const icon=control.querySelector('svg');
   if(!icon)control.prepend(bookmarkIcon(confirmed&&!!table));
   else if(table)icon.querySelector('path').setAttribute('fill',confirmed?'currentColor':'none');
 }
}
async function saveFavorite(item,state,trigger){const previous=favoriteRequests.get(item.id);if(previous?.pending)return;let starred=false;const restoreFocus=document.activeElement?.dataset.favoriteId===item.id;const confirmed=trigger?trigger.dataset.confirmed==='true':state.favorite;const target=previous?.error?previous.target:!confirmed;favoriteRequests.set(item.id,{pending:true,target});const paint=()=>document.querySelectorAll(`[data-favorite-id="${CSS.escape(item.id)}"]`).forEach(control=>paintFavorite(control,item.id));paint();
 try{const updated=(await api('/'+item.id+'/context','PATCH',{favorite:target})).context;favoriteRequests.delete(item.id);state.favorite=updated.favorite;starred=target&&!confirmed&&updated.favorite;if(!starred||!trigger?.closest('.pool-card-actions'))showResultToast(updated.favorite?'已收藏':'已取消收藏');document.querySelectorAll(`[data-favorite-id="${CSS.escape(item.id)}"]`).forEach(control=>{control.dataset.confirmed=String(updated.favorite);});updateVisibleUserState(item.id,'favorite',updated.favorite);try{if(needsUserStateRefresh('favorite'))await refresh();}catch{status.textContent='收藏已保存，列表读取未完成，请刷新列表。';}if(selected?.id===item.id)renderDetailActions();if(!document.querySelector(`[data-opportunity-id="${CSS.escape(item.id)}"]`))$('opportunity-list').focus({preventScroll:true});}
 catch{favoriteRequests.set(item.id,{target,error:'保存未完成，请重试，原收藏状态未改变'});showResultToast('收藏未保存，请重试',{error:true,retry:()=>saveFavorite(item,state)});}
 finally{
  paint();
  if(starred&&!reducedSurfaceMotion()){
   const toggle=trigger?.isConnected?trigger:document.querySelector('[data-favorite-id="'+CSS.escape(item.id)+'"]');
   toggle?.querySelector('svg')?.animate([{scale:1},{scale:1.23,offset:.42},{scale:1}],{duration:235,easing:'ease-out',id:'favorite-saved'});
  }
  if(restoreFocus&&document.activeElement===document.body){
   if(trigger?.closest('.pool-company-picker:not([hidden])'))trigger.focus({preventScroll:true});
   else if(!document.querySelector('dialog[open]'))document.querySelector('[data-favorite-id="'+CSS.escape(item.id)+'"]')?.focus({preventScroll:true});
  }
 }
}
const manualEditor=manualJobEditor({parent:detailDialog,api,onSaved:async item=>{await show(item);await refresh();}});
function renderDetailActions(){const parent=$('opportunity-detail-actions');parent.replaceChildren();parent.closest('footer').hidden=!!selected.historicalOnly;if(selected.historicalOnly)return;userActions(parent,selected,context);parent.prepend(analysisButton);if(selected.sourceType==='manual'&&(!selected.company||!selected.normalizedContent.trim()))button(parent,'补充岗位信息',()=>manualEditor.show(selected));}
async function run(action, label,{notify=false,feedback=false,noticeHost}={}) {
  if (busy) return;
  busy = true; status.dataset.phase='waiting'; status.textContent = label;const finishNotice=poolWaitingNotice(label,{host:noticeHost??[...document.querySelectorAll('dialog[open]')].at(-1)??document.body});document.querySelectorAll('.pool-action-error').forEach(n=>n.remove());
  // Task dialogs already have a nearby live status; avoid a duplicate spinner/toast.
  const taskSurface=[importTask,linkTask].find(task=>task.dialog.open);
  let done;
  if(taskSurface){const controls=[...taskSurface.dialog.querySelectorAll('button')].filter(control=>!control.hasAttribute('data-read-stop')).map(control=>[control,control.disabled]);for(const [control]of controls)control.disabled=true;taskSurface.dialog.setAttribute('aria-busy','true');done=()=>{for(const [control,disabled]of controls)control.disabled=disabled;taskSurface.dialog.removeAttribute('aria-busy');};}
  else {const trigger=takeFeedbackTrigger();done=processingFeedback(root,status,label,{trigger,visual:feedback&&!trigger?.matches('.pool-card-title,.pool-job-title,.pool-table-title,.pool-detail-open')});}
  let succeeded=false;try { if ((succeeded=await action() !== false)) status.textContent = '已完成'; }
  catch (error) { status.dataset.phase='error'; status.textContent = ({ invalid_job_opportunity: '请填写岗位名称，并检查字段内容。', invalid_source_url: '请使用有效的 HTTP 或 HTTPS 来源链接。',
    jd_confirmation_required: '请检查并确认非空的岗位描述。', job_opportunity_not_found: '这个岗位机会已不存在，请刷新列表。',
    job_membership_failed:'岗位已在岗位池，未能全部加入我的岗位，请重试加入。',
    invalid_opportunity_query: '筛选参数无效，请清空筛选后重试。',
    source_identity_conflict:'岗位身份不一致，请核对原文后重新读取。',
    index_preview_expired:'搜索结果已过期，请重新搜索。',
    source_preview_expired:'读取结果已过期，请重新读取链接；已填写内容仍保留。',
    opportunity_version_conflict:'岗位已经更新，请重新打开详情再编辑。',
    invalid_job_context: '标签最多 20 个、每个最多 40 字；备注最多 10000 字。请检查输入。',
    invalid_job_compare: '请选择 2–4 个不同且仍存在的岗位。',
    job_capacity_limit: `岗位池已达到 ${JOB_POOL_CAPACITY.toLocaleString('en-US')} 条容量上限，已有岗位保留。`,
    invalid_job_action_plan: '请选择有效的下一步和日期；任务最多 50 项、每项最多 200 字。请检查输入。',
    invalid_opportunity_transition: '当前状态不支持这项操作。', beta_access_required: '请重新输入测试访问码。' })[error.message] ?? '操作未完成，原有岗位和输入仍保留，请重试。'; }
  finally { finishNotice({error:status.dataset.phase==='error'?status.textContent:null});delete status.dataset.phase;busy = false; done({notify:succeeded&&(notify||/保存|加入|移出|删除|导入/.test(label))}); if(status.textContent==='已完成')status.textContent=''; updatePaging(); updateComparisonSelection(); flushCommonQuery(); }
}
function updatePaging() {
  const unavailable=$('opportunity-list').matches('[data-view-read],[aria-busy=true]');
  const onePage=!unavailable&&result?.total>0&&result.total<=result.pageSize;
  if(!$('opportunity-list').inert)root.toggleAttribute('data-single-page',onePage);
  $('pool-previous').disabled = unavailable||!result || result.page <= 1;
  $('pool-next').disabled = unavailable||!result || result.page >= Math.max(1, Math.ceil(result.total / result.pageSize));
  if(typeof jumpInput!=='undefined'){jumpInput.disabled=unavailable||!result?.total||onePage;jumpButton.disabled=jumpInput.disabled;if(result){jumpInput.value=String(result.page);jumpInput.setCustomValidity('');}}
}
function updateComparisonSelection() {
  comparisonTools.dataset.hasSelection = String(compareIds.size > 0);
  comparisonTools.hidden=compareIds.size===0;
  $('compare-count').textContent = `已选 ${compareIds.size} / 4`;
  $('pool-compare').disabled = busy || compareIds.size < 2 || compareIds.size > 4;$('pool-compare').textContent='比较 '+compareIds.size;$('pool-compare').setAttribute('aria-label','比较已选岗位（'+compareIds.size+'）');
  $('compare-clear').disabled=busy||compareIds.size===0;
}
let renderedQuery='';
let metricReadSequence=0,lastPaintedMetricRead=0,lastPaintedListRead=0,lastPaintedNoticeRead=0,navigationVersion=0;

function poolScope(input,omit=[]){
  const query=new URLSearchParams(input);
  for(const name of omit)query.delete(name);
  query.sort();return query.toString();
}
const poolMetricQuery=input=>poolScope(input,['page','pageSize','sort','poolMetric']);
const samePoolQuery=(left,right,omit)=>poolScope(left,omit)===poolScope(right,omit);
const metricParams=()=>wantsAnnouncements()?parkedJobQuery??new URLSearchParams():params;
function paintPoolMetrics(counts,scope,read){
  const query=metricParams();
  if(read<lastPaintedMetricRead||scope!==poolMetricQuery(query))return false;
  lastPaintedMetricRead=read;
  updateTourInventory('jobs',counts?.all,comparablePoolScope(query,defaults)&&(query.get('riskGroup')??'all')==='all'&&(params.get('poolMetric')??'all')==='all'&&(params.get('collection')??'all')==='all');
  poolUpdateCard?.setCounts(counts,{selectedMetric:params.get('poolMetric')??'all',
    isFiltered:!comparablePoolScope(query,defaults)||(query.get('riskGroup')??'all')!=='all'});
  return true;
}
function paintAnnouncementCount(count,read){
  if(!Number.isSafeInteger(count)||read<lastPaintedNoticeRead)return;
  lastPaintedNoticeRead=read;
  poolUpdateCard?.setAnnouncementCount(count);
}
async function refreshPoolMetrics(signal){
  updateTourInventory('jobs',undefined);
  const scope=poolMetricQuery(metricParams()),read=++metricReadSequence;
  const query=new URLSearchParams(scope);query.set('includeAnnouncements','1');
  const {poolMetrics,announcementCount}=await api('/metrics?'+query,'GET',undefined,{signal});
  if(signal?.aborted)return false;
  paintAnnouncementCount(announcementCount,read);
  return paintPoolMetrics(poolMetrics,scope,read);
}

function wantsCompanyView(query=params){return query.get('poolMetric')==='company';}
function usesPoolNavigation(query=params){return wantsAnnouncements(query)||['company','recent'].includes(query.get('poolMetric'));}
function setPoolLayout(companyMode){
  const noticeMode=wantsAnnouncements(),main=root.closest('main');
  main.classList.toggle('pool-company-mode',companyMode);
  main.classList.toggle('pool-announcement-mode',noticeMode);
  for(const control of [$('pool-query'),collections,toolbarTools])control.hidden=noticeMode;

  noticeForm.hidden=!noticeMode;
  views.hidden=companyMode||noticeMode;
  for(const [b,value]of viewButtons)b.setAttribute('aria-pressed',String(value===poolView));
  tableLayout.update(companyMode||noticeMode?'table':poolView,!companyMode&&!noticeMode);
}
const resultName=()=>wantsAnnouncements()?'招聘公告':wantsCompanyView()?'公司':'岗位';
function paintPoolNavigation(state,retry){
  const list=$('opportunity-list'),companyMode=wantsCompanyView();
  if(!result)root.dataset.readState=state==='loading'?'navigating':'navigation-error';
  list.replaceChildren();
  list.inert=false;
  list.dataset.viewRead=state;
  list.classList.remove('pool-empty','pool-card-mode','pool-recent-empty');
  $('opportunity-count').textContent=state==='loading'?'':'结果暂不可用';
  $('pool-page-info').textContent='第 — / — 页';
  list.setAttribute('aria-label',resultName()+'列表');
  if(state==='loading')list.setAttribute('aria-busy','true');
  else list.removeAttribute('aria-busy');
  setPoolLayout(companyMode);
  if(state==='loading'){
    const skeleton=add(list,'div','','pool-view-skeleton');
    const status=add(skeleton,'span','正在读取'+resultName()+'…','visually-hidden');status.role='status';
    sizePoolResultLayout();
  }else emptyState(list,{title:'暂时无法读取'+resultName(),icon:'job',primary:{label:'重新读取',onClick:retry}});
  updatePaging();
}
function navigatePool(next,{initial=false,forceRead=false,fromMetric=false}={}){
  indexClient.navigate(next);
  navigationVersion++;
  const pageSize=next.get('pageSize')??defaultPageSize(next);
  const returning=!forceRead&&poolNavigation&&result&&!discoveryBusy&&
    String(result.pageSize)===pageSize&&samePoolQuery(next,renderedQuery);
  clearTimeout(poolNavigation?.timer);
  poolNavigation?.controller.abort();
  poolNavigation?.layer?.remove();
  poolNavigation?.status?.remove();
  $('opportunity-list').querySelector(':scope > .pool-view-skeleton[data-retained]')?.remove();
  if(returning){
    poolNavigation=null;params=next;
    poolUpdateCard?.selectMetric(params.get('poolMetric')??'all');
    if(!wantsAnnouncements())readControls();
    render();updatePoolURL();revealPanelContent($('opportunity-list'));
    return Promise.resolve(true);
  }
  const offset=fromMetric?Math.min($('main-scroll')?.scrollTop??0,root.querySelector('.pool-update-card')?.offsetHeight??0):0;
  const controller=new AbortController(), navigation={controller,offset};
  poolNavigation=navigation;params=next;
  $('pool-pageSize').value=pageSize;
  if(wantsAnnouncements()){noticeSearch.value=next.get('q')??'';noticeSource.value=next.get('source')??'';}
  poolReadState.hidden=true;
  poolUpdateCard?.selectMetric(params.get('poolMetric')??'all');
  // Keep a stable, non-interactive result until this read owns either
  // a skeleton or its content. Stale reads must not touch the next view.
  const list=$('opportunity-list');
  const retained=result&&list.childElementCount&&!list.dataset.viewRead;
  if(retained){
    list.inert=true;
    list.setAttribute('aria-busy','true');
    updatePaging();
    navigation.timer=setTimeout(()=>{
      if(poolNavigation!==navigation)return;
      // Keep the previous list inert underneath. A near-boundary response
      // can reverse a faint skeleton instead of flashing a full replacement.
      const layer=navigation.layer=add(list,'div','','pool-view-skeleton');
      layer.dataset.retained='';
      // The old list is inert. Keep the announcement outside its subtree.
      const status=navigation.status=document.createElement('span');
      status.className='visually-hidden';status.role='status';
      list.after(status);status.textContent='正在读取'+resultName()+'…';
      sizePoolResultLayout();
    },400);
  }else paintPoolNavigation('loading');
  navigation.promise=read();
  return navigation.promise;

  async function read(){
    try{
      const ready=await refresh({signal:controller.signal});
      if(!ready||navigation!==poolNavigation||!retained)return ready;
      // Only the data-free layer may finish over the committed list.
      const {layer,strength}=navigation;
      if(!layer)revealPanelContent(list);
      else if(strength>0){
        layer.style.animation='none';
        layer.style.opacity=String(strength);
        list.append(layer);
        releaseReadLayer(layer);
      }
      return ready;
    }
    catch(error){
      if(controller.signal.aborted||navigation!==poolNavigation)return false;
      if(initial&&error.message==='beta_access_required')throw error;
      paintPoolNavigation('error',()=>void navigatePool(new URLSearchParams(params)));
      return false;
    }finally{
      clearTimeout(navigation.timer);
      navigation.status?.remove();
      if(navigation===poolNavigation){
        poolNavigation=null;
        if(list.inert){list.inert=false;list.removeAttribute('aria-busy');updatePaging();}
      }
    }
  }
}
function render() {
  const query=params.toString(),scroll=document.getElementById('main-scroll'),pagePosition=query===renderedQuery?scroll?.scrollTop??0:poolNavigation?.offset??0,position=query===renderedQuery?$('opportunity-list').scrollTop:0;renderedQuery=query;
  const companyMode=result.grouping==='company',list=$('opportunity-list');
  if(poolNavigation?.layer?.isConnected)
    poolNavigation.strength=Number(getComputedStyle(poolNavigation.layer).opacity);
  poolMatching?.bindScope(result.matchScope??null);
  list.inert=false;delete list.dataset.viewRead;list.removeAttribute('aria-busy');
  list.classList.remove('pool-recent-empty');
  list.setAttribute('aria-label',resultName()+'列表');
  if(wantsAnnouncements())renderAnnouncements(list);
  else renderJobs(list,companyMode,pagePosition);
  list.scrollTop=position;if(scroll)scroll.scrollTop=pagePosition;
}
function renderJobs(list,companyMode,pagePosition){
  paintGeography();syncQuickFilters();
  for(const [key,value]of Object.entries({companies:result.grouping?result.total:undefined,jobs:result.totalJobs??result.total,new:result.summary?.recruiting,risk:result.summary?.discoveredToday})){
    const node=metricsValues.get(key);
    if(key==='jobs'||key==='companies')updatePoolNumber(node,poolCountText(value));
    else node.textContent=poolCountText(value);
  }
  list.replaceChildren();gallery.update(result);
  list.classList.toggle('pool-empty',companyMode&&!result.companies.length);
  $('pool-total').textContent=`本地 ${result.poolTotal} 个岗位`;$('pool-total').hidden=!([...params].some(([name,value])=>!['page','pageSize','sort'].includes(name)&&value&&value!==defaults[name]));
  $('pool-count-scope').textContent='当前搜索与筛选范围'+((params.get('status')??'active')==='active'?'（不含已忽略岗位）':'');
  indexClient.report();for(const b of collections.children)b.setAttribute('aria-pressed',String(b.dataset.collection===(['saved','my_jobs'].includes(params.get('userState'))?params.get('userState'):'all')));
  const pages = Math.max(1, Math.ceil(result.total / result.pageSize));
  $('pool-page-info').textContent = `第 ${result.page} / ${pages} 页`;
  updatePaging();
  if(companyMode)companyView.render(result.companies);
  const rows=companyMode?items:items.concat(indexClient.rows());
  const tableBody=poolView==='table'&&rows.length?createPoolTable(list):null;
  renderJobRows(rows,tableBody);
  paintPoolContentState(pagePosition);
}
function renderJobRows(rows,tableBody){
  for(const item of rows){
    const card = add(tableBody??$('opportunity-list'), tableBody?'tr':'article', '', tableBody?'pool-table-row':'workspace-section pool-job-card');
    if(item.searchPreview)card.dataset.searchPreview=item.id;else card.dataset.opportunityId=item.id;
    card.tabIndex=0;
    const indexState=result.jobRadar?.[item.id]?.state;
    const indexNote=indexState&&indexState!=='seen'?indexLabels[indexState]:null;
    const openCard=()=>void openJobDetail(item,card);
    card.onclick=event=>{if(!event.target.closest('button,a,input,label,select,summary,details'))openCard();};
    card.onkeydown=event=>{if(event.target===card&&(event.key==='Enter'||(poolView==='cards'&&event.key===' '))){event.preventDefault();openCard();}};
    if(item.searchPreview){if(tableBody)add(card,'td','');}
    else{
    const choice = add(tableBody?add(card,'td','','pool-table-choice'):card, 'label', '选择比较 '), checkbox = document.createElement('input');
    checkbox.type = 'checkbox';checkbox.disabled=!!item.historicalOnly; checkbox.checked = compareIds.has(item.id); choice.prepend(checkbox);
    checkbox.onchange = () => {
      if (checkbox.checked && compareIds.size >= 4) { checkbox.checked = false; status.textContent = '一次最多比较 4 个岗位。'; return; }
      if (checkbox.checked) compareIds.add(item.id); else compareIds.delete(item.id);
      updateComparisonSelection();
    };
    checkbox.setAttribute('aria-label','选择'+item.title);
    }
    if(poolView==='cards'){
      card.classList.add('pool-vacancy-card');card.setAttribute('aria-roledescription','可打开详情的岗位卡片');card.setAttribute('aria-keyshortcuts','Enter Space');card.setAttribute('aria-label',(item.company||'公司未说明')+' · '+item.title);
      const inner=add(card,'div','','pool-card-inner'),company=add(inner,'div','','pool-card-company');add(company,'span',item.company?.slice(0,1)||'职','v3-company-mark');
      const copy=add(company,'div','','pool-card-company-copy'),name=add(copy,'p',item.company||'公司未说明');name.title=item.company||'公司未说明';
      const level=directionSearch()?null:result.matchLevels?.[item.id];
      const sourceRow=matchLabels[level]||recruitmentLabel(item)?add(copy,'div','','pool-card-source-row'):copy;
      const origin=add(sourceRow,'div','','pool-card-origin'),category=result.sourceCategories?.[item.id];add(origin,'span',indexRecord(item)?jobSourceLabel(item)+(item.searchPreview?' · 未保存':''):item.source?.startsWith('ai-source-')?'AI 检索':({company:'公司招聘平台',official:'官方招聘平台',software:'招聘软件',other:'其他来源'})[category]||visibleSourceName(item.sourceName)||'来源未说明');
      if(sourceRow!==copy)showPoolBadges(sourceRow,item,level);
      if(indexNote)add(origin,'span',indexNote);
      const titleBox=add(inner,'div','','pool-card-title-box');add(titleBox,'h3',item.title,'pool-card-title');
      const facts=poolCardFacts(item),meta=add(titleBox,'div','','pool-card-meta');for(const [kind,text]of Object.entries({location:facts.location,nature:facts.nature,experience:facts.experience})){const value=add(meta,'span',text);value.dataset.fact=kind;value.title=text;}
      const terms=add(inner,'div','','pool-card-terms');add(terms,'strong',salaryLabel(item),'pool-salary');
      if(facts.deadline){const year=new Date(facts.deadlineISO).getFullYear(),label=(year!==new Date().getFullYear()?year+'-':'')+facts.deadline;const deadline=add(terms,'time',label+' 截止','pool-card-deadline');deadline.dateTime=facts.deadlineISO;deadline.title='招聘截止：'+dateLabel(facts.deadlineISO);}
      else add(terms,'span','截止未说明','pool-card-deadline pool-unknown-deadline');
      if(result.riskGroups[item.id]==='high')warning(inner,result.riskHints?.[item.id],{evidence:true});
      if(item.searchPreview){
        const actions=add(card,'div','','pool-card-actions');
        button(actions,'查看详情',event=>void openJobDetail(item,event.currentTarget));
        savePreviewButton(actions,item);continue;
      }
      if(item.historicalOnly)continue;
      const actions=add(card,'div','','pool-card-actions'),state=result.userStates[item.id];userActions(actions,item,state,origin);paintFavorite(actions.querySelector('.pool-favorite'),item.id);
      continue;
    }
    const main=add(card,'td','','pool-table-identity'),title=button(main,item.title,event=>void openJobDetail(item,event.currentTarget));title.className='pool-table-title pool-job-title pool-detail-open';title.setAttribute('aria-label','查看详情：'+item.title);
    const company=add(main,'span',item.company||'公司未说明','pool-table-company');company.title=item.company||'公司未说明';
    if(indexRecord(item))add(main,'span',jobSourceLabel(item)+(item.searchPreview?' · 未保存':''),'pool-source-tag');
    if(item.source?.startsWith('ai-source-'))add(main,'span','AI 检索','pool-source-tag');
    showPoolBadges(main,item,directionSearch()?null:result.matchLevels?.[item.id]);
    if(result.riskGroups[item.id]==='high')warning(main,result.riskHints?.[item.id]);if(item.pendingSourceUpdate){const marker=add(main,'span','来源有更新','pool-table-clue');marker.title='显示已保存的岗位内容';}
    const summary=poolCardFacts(item),location=add(card,'td','','pool-table-location');const city=add(location,'span',summary.location,'pool-table-cell-text');city.title=summary.location;
    const conditions=add(card,'td','','pool-table-conditions');
    for(const text of [item.education||'学历未说明',summary.experience])add(conditions,'span',text,'pool-table-cell-text').title=text;
    const pay=add(card,'td','','pool-table-pay');const salary=add(pay,'strong',salaryLabel(item),'pool-salary');salary.title=salaryLabel(item);
    const actions=add(card,'td','','pool-table-actions');const viewButton=button(actions,'查看详情',event=>void openJobDetail(item,event.currentTarget));viewButton.className='pool-table-open';viewButton.setAttribute('aria-label','查看岗位详情：'+item.title);
    if(item.searchPreview){savePreviewButton(actions,item);continue;}
    if(item.historicalOnly)continue;
    userActions(actions,item,result.userStates[item.id]);const favorite=actions.querySelector('.pool-favorite');favorite.dataset.favoriteTitle=item.title;paintFavorite(favorite,item.id);

  }
}
function recruitmentLabel(item,{includeActive=false}={}){
  const state=item?.recruitmentCheck?.status;
  if(state==='active')return includeActive?'在招':'';
  if(state==='closed'||state==='expired')return '已关闭';
  if(state==='paused')return '待核实';
  if(state==='unknown')return item.recruitmentCheck.checkedAt?'待核实':includeActive?'尚未核实':'';
  return '';
}
function recruitmentBadge(parent,item,options){
  const label=recruitmentLabel(item,options);
  if(label){const badge=add(parent,'span',label,'pool-recruitment-badge');badge.dataset.state=item.recruitmentCheck.status;}
}
function showPoolBadges(parent,item,level){
  if(!recruitmentLabel(item)&&!matchLabels[level])return;
  const badges=add(parent,'span','','pool-result-badges');
  recruitmentBadge(badges,item);showGrade(badges,level);
}
function showGrade(parent,level){
  if(!matchLabels[level])return;
  const label=['extreme','high','medium','low'].includes(level)?matchLabels[level]+'匹配':matchLabels[level];
  const badge=add(parent,'span',label,'pool-match-grade');badge.dataset.level=level;
}
function paintPoolContentState(pagePosition){
  const list=$('opportunity-list');
  const companyMode=result.grouping==='company',metric=params.get('poolMetric')??'all';
  const empty=companyMode?!result.companies.length:!items.length&&!indexClient.rows().length;
  list.classList.toggle('pool-empty',empty);
  list.classList.toggle('pool-recent-empty',!companyMode&&empty&&metric==='recent');
  list.classList.toggle('pool-card-mode',!companyMode&&poolView==='cards'&&!empty);
  if(!companyMode&&empty){
      if(poolView==='table')createPoolTable(list);
      const defaultScope=comparablePoolScope(params,defaults)&&(params.get('riskGroup')??'all')==='all';
      const mainViewer=metric==='recent'&&defaultScope;
      const emptyPool=!result.poolTotal&&metric==='all'&&defaultScope;
      const emptyCard=emptyState(list,{
        title:mainViewer?'近 24 小时没有新增岗位':result.poolTotal?'没有匹配的岗位':poolView==='table'?'还没有岗位机会':'还没有发现岗位',
        description:emptyPool?'从已有的招聘来源获取岗位。':undefined,
        icon:'job',primary:emptyPool?{label:'获取岗位',onClick:()=>$('discovery-refresh').click()}:
          mainViewer?{label:'查看全部岗位',onClick:()=>document.querySelector('[data-pool-metric=all]').click()}:poolEmptyRecovery(),
        secondary:emptyPool?{label:'新增岗位',onClick:()=>$('pool-add').click()}:undefined
      });
      if(emptyPool){
        const fetchButton=emptyCard.querySelector('.ui-empty-actions button');
        fetchButton.classList.remove('secondary');
        fetchButton.id='pool-empty-fetch';
        fetchButton.disabled=$('discovery-refresh').disabled;
      }
  }
  setPoolLayout(companyMode);sizePoolResultLayout(pagePosition);
}
function filterQuery(input,changes){
  const next=new URLSearchParams(input);
  next.delete('page');
  for(const [field,value] of Object.entries(changes)){
    if(value==null)next.delete(field);else next.set(field,value);
  }
  return next;
}
function noticeQuery(){
  return filterQuery(params,{q:noticeSearch.value.trim()||null,source:noticeSource.value||null});
}
noticeForm.onsubmit=event=>{event.preventDefault();void navigatePool(noticeQuery());};
noticeSource.onchange=()=>void navigatePool(noticeQuery());
function clearNoticeFilters(){
  noticeSearch.value=noticeSource.value='';
  noticeSearch.focus({preventScroll:true});
  void navigatePool(noticeQuery());
}
$('pool-announcement-clear').onclick=clearNoticeFilters;
function renderAnnouncements(list){
  list.replaceChildren();
  list.classList.remove('pool-card-mode');
  list.classList.toggle('pool-empty',!result.total);
  $('opportunity-count').textContent=result.total+' 条公告';
  $('pool-result-info').hidden=true;
  $('pool-page-info').textContent=`第 ${result.page} / ${Math.max(1,Math.ceil(result.total/result.pageSize))} 页`;
  const source=params.get('source')??'';
  noticeSource.replaceChildren(new Option('全部来源',''),...result.sources.map(({id,name})=>new Option(name,id)));
  if(source&&![...noticeSource.options].some(option=>option.value===source))noticeSource.add(new Option('原筛选来源',source));
  noticeSource.value=source;
  const filtered=params.has('q')||params.has('source');
  $('pool-announcement-clear').disabled=!filtered;
  for(const notice of result.items){
    const row=add(list,'article','','pool-announcement-row');
    const identity=add(row,'div','','pool-announcement-identity');
    highlightSearch(add(identity,'strong',''),notice.title,params.get('q'));
    const meta=[notice.sourceName,notice.publishedAt?'发布 '+dateLabel(notice.publishedAt):null].filter(Boolean).join('，');
    if(meta)add(identity,'p',meta);
    for(const poster of notice.posters??[]){
      button(row,'核对海报岗位（'+poster.roles.length+'）',()=>{
        openLink();const field=$('source-url');field.value=notice.sourceUrl;field.dispatchEvent(new Event('input',{bubbles:true}));
        noticeReader.reviewSaved(poster);
      });
    }
    const articles=notice.articles??[];
    const upstream=(notice.articleOrigins?.[articles[0]]??notice.origins??[])[0]?.url;
    const original=articles.includes(notice.sourceUrl)?upstream:notice.sourceUrl;
    for(const [label,url] of [['查看公告原文',original],...articles.map(url=>['公众号原文',url]),...(notice.applications??[]).map(url=>['投递入口',url])]){
      if(!url)continue;
      const link=add(row,'a',label,'secondary ui-action-link');link.href=url;link.target='_blank';link.rel='noopener noreferrer';
      if(label==='公众号原文')button(row,'读取此公告',()=>readNoticeUrl(url));
    }
  }
  if(!result.total)emptyState(list,{title:filtered?'没有匹配的招聘公告':'暂无招聘公告',icon:'job',
    primary:filtered?{label:'清空筛选',onClick:clearNoticeFilters}:undefined});
  setPoolLayout(false);updatePaging();sizePoolResultLayout();
}
function sizePoolResultLayout(pagePosition){
 const list=$('opportunity-list'),viewport=$('main-scroll');
 if(!viewport||root.hidden)return;
 const empty=list.classList.contains('pool-empty'),single=root.hasAttribute('data-single-page');
 // A short or empty result fills the visible remainder, including the
 // already scrolled part of the metric header. Keep the pager at the bottom.
 const offset=empty||single
   ?Math.min(Number.isFinite(pagePosition)?pagePosition:viewport.scrollTop,root.querySelector('.pool-update-card')?.offsetHeight??0)
   :0;
 const available=(node,endGap=22)=>viewport.getBoundingClientRect().bottom-node.getBoundingClientRect().top-viewport.scrollTop+offset-endGap;
 const skeleton=list.querySelector('.pool-view-skeleton');
 if(skeleton){
  const height=Math.max(120,Math.floor(viewport.getBoundingClientRect().bottom-list.getBoundingClientRect().top-22));
  skeleton.style.setProperty('--pool-loading-height',height+'px');
  const count=Math.max(2,Math.ceil((height-24)/56))+(skeleton.hasAttribute('data-retained')?0:1);
  while(skeleton.childElementCount>count)skeleton.lastElementChild.remove();
  while(skeleton.childElementCount<count)add(skeleton,'div','','pool-view-skeleton-row skeleton-shape').setAttribute('aria-hidden','true');
 }
 if(empty)list.style.setProperty('--pool-empty-fill',Math.max(150,Math.floor(available(list)))+'px');
 else list.style.removeProperty('--pool-empty-fill');
 if(single||(empty&&offset>0))root.style.setProperty('--pool-frame-height',Math.max(0,Math.ceil(available(root,0)))+'px');
 else root.style.removeProperty('--pool-frame-height');
}
function readControls() {
  for (const field of queryFields) {const control=$('pool-'+field);if(advancedPopup.dialog.open&&!applyingAdvanced&&advancedPanel.contains(control))continue;control.value = field==='q'&&searchDraft!==null?searchDraft:params.get(field) ?? (field==='pageSize'?defaultPageSize(params):defaults[field]) ?? '';}
  if(searchDraft===params.get('q')||searchDraft===''&&!params.has('q'))searchDraft=null;
  paintClearFilters();
}
function renderChips(){const shown=([name,value])=>!(name==='status'&&value==='all'&&!result?.hasIgnoredJobs);const count=[...params].filter(entry=>shown(entry)).filter(([k,v])=>!['q','page','pageSize','sort'].includes(k)&&v!==defaults[k]).length;compactFilters.textContent='筛选'+(count?'（'+count+'）':'');const root=$('pool-filter-chips');
  const chips=()=>[...root.querySelectorAll('button[data-filter-key]')];
  const oldChips=chips(),focused=document.activeElement;
  const oldIndex=oldChips.indexOf(focused),oldKey=focused?.dataset.filterKey;
  const matching=root.querySelector(':scope>.pool-match-filter');
  for(const chip of [...root.children])if(chip!==matching)chip.remove();
  for(const [name,value]of params){if(['page','pageSize','sort'].includes(name)||value===defaults[name]||!shown([name,value]))continue;const control=$('pool-'+name);
    const risk=name==='riskGroup'&&({high:'高风险',non_high:'非高风险'})[value];
    if(!risk&&!control)continue;
    const label=({q:'关键词',riskGroup:'风险',province:'省份',city:'城市',tag:'标签',source:'来源',userState:'收藏视图',company:'公司',location:'地点'})[name]||control.closest('label')?.childNodes[0]?.textContent.trim()||name;
    const text=risk||(control.tagName==='SELECT'?[...control.options].find(o=>o.value===value)?.textContent??value:value);
    const caption=name==='status'&&value==='all'?'含已忽略岗位':`${label}：${text}`;
    const chip=button(root,caption+' ×',async()=>{
      const restore=document.activeElement===chip,index=chips().indexOf(chip);
      const next=new URLSearchParams(params);
      if(name==='tag'){
        const keep=next.getAll('tag').filter(v=>v!==value);
        next.delete('tag');for(const tag of keep)next.append('tag',tag);
      }else next.delete(name);
      if(name==='province')next.delete('city');
      if(name==='source'&&params.get('status')==='all'&&params.get('recruitmentStatus')==='all'){
        next.delete('status');next.delete('recruitmentStatus');
      }
      next.delete('page');await applyCommonQuery(next);
      if(restore&&document.activeElement===document.body){
        const items=chips();
        (items.find(el=>el.dataset.filterKey===chip.dataset.filterKey)??items[Math.min(index,items.length-1)]??$('pool-q')).focus({preventScroll:true});
      }
    });
    if(matching)root.insertBefore(chip,matching);
    chip.dataset.filterKey=JSON.stringify([name,value]);
    chip.setAttribute('aria-label','清除'+caption);
    chip.title='清除'+caption;
    chip.onkeydown=event=>{
      if(event.altKey||event.ctrlKey||event.metaKey||event.isComposing)return;
      const items=chips(),index=items.indexOf(chip);
      if(event.key==='ArrowRight'||event.key==='ArrowLeft'){
        event.preventDefault();
        items[(index+items.length+(event.key==='ArrowRight'?1:-1))%items.length].focus();
      }else if(event.key==='Delete'||event.key==='Backspace'){
        event.preventDefault();if(!event.repeat)chip.click();
      }
    };
  }
  if(oldIndex>=0){
    const items=chips();
    (items.find(chip=>chip.dataset.filterKey===oldKey)??items[Math.min(oldIndex,items.length-1)]??$('pool-q')).focus({preventScroll:true});
  }
}
function options(id, values, label, chosen=params.get($(id).name)??'') {
  const select = $(id);
  const visible=id==='pool-source'?values.filter(value=>!['html','jsonld','api','mock'].includes(value)&&!/^(greenhouse|lever)(:|$)/i.test(value)):values;
  const entries=[['',label],...[...new Set([...visible,...(chosen?[chosen]:[])])].map(value=>[value,id==='pool-source'?visibleSourceName(sourceLabels[value]??result.sourceNames?.[value]??(sourceJump?.id===value?sourceJump.name:undefined)??'该来源'):value])];
  if(select.options.length===entries.length&&entries.every(([value,text],i)=>select.options[i].value===value&&select.options[i].textContent===text))return;
  select.replaceChildren(...entries.map(([value,text])=>new Option(text,value)));
}
async function refresh(options){
  activePoolReads++;
  try{return await readPool(options);}finally{activePoolReads--;}
}
async function readPool({background=false,signal}={}) {
  if(background&&poolNavigation)return false;
  const noticeMode=wantsAnnouncements();
  if(!noticeMode&&!params.has('sort'))params.set('sort','publishedDesc');
  const query=new URLSearchParams(params),queryAtStart=params.toString(),read=++metricReadSequence,version=navigationVersion;
  if(!query.has('pageSize'))query.set('pageSize',defaultPageSize(params));
  const companyMode=wantsCompanyView(query);
  const path=noticeMode?'/announcements':companyMode?'/companies':'';
  if(noticeMode)query.delete('poolMetric');
  else{
    query.set('compactFacets','1');
    if(companyMode)query.set('companyView','summary');
  }
  const next=await api(path+'?'+query,'GET',undefined,{signal});
  if(signal?.aborted||version!==navigationVersion||read<lastPaintedListRead||
    queryAtStart!==params.toString()||(background&&busy))return false;
  if(!noticeMode){
    if(!result&&returningToPage()&&params.has('matchScope')&&next.matchScope&&!next.matchScope.id){
      params=priorMatchQuery??new URLSearchParams();priorMatchQuery=null;updatePoolURL();return refresh({background,signal});
    }
    const provinceAlias=params.get('province');
    if(provinceAlias&&canonicalProvince(provinceAlias)!==provinceAlias){params.set('province',canonicalProvince(provinceAlias));return refresh({background,signal});}
    const legacyCity=params.get('city');if(legacyCity&&!next.filterOptions.cities.includes(legacyCity)){const canonical=canonicalCity(legacyCity,params.get('province')??'');const matches=next.filterOptions.cities.filter(city=>city===canonical||legacyCity.includes(city));if(matches.length===1)params.set('city',matches[0]);else params.delete('city');return refresh({background,signal});}
  }
  const unit=noticeMode?' 条公告':next.grouping?' 家公司':' 条';
  lastPaintedListRead=read;
  result=next;
  root.dataset.readState='ready';poolReadState.hidden=true;
  for(const option of $('pool-pageSize').options)option.textContent=option.value+unit;
  $('pool-pageSize').value=String(result.pageSize);
  if(params.has('page'))params.set('page',String(result.page));
  updatePoolURL();
  if(noticeMode){
    items=[];
    paintAnnouncementCount(next.announcementCount,read);
  }else{
    paintPoolMetrics(result.poolMetrics??{all:result.riskCounts?.all??result.totalJobs??result.total,company:result.companyTotal},poolMetricQuery(params),read);
    items = result.items;
    options('pool-location', result.filterOptions.locations, '全部地点'); options('pool-company', result.filterOptions.companies, '全部公司');
    options('pool-province',GEOGRAPHY_PROVINCES,'全部省份');
    const province=params.get('province');
    options('pool-city',province?completeGeographyOptions(province).cities:[],'全部城市');
    options('pool-source', result.filterOptions.sources, '全部来源');
    readControls();
    $('pool-tag').replaceChildren();
    for (const tag of result.filterOptions.tags) { const option = add($('pool-tag'), 'option', tag); option.value = tag; option.selected = params.getAll('tag').some(value => value.toLowerCase() === tag.toLowerCase()); }
    $('pool-tags-empty').hidden=!!result.filterOptions.tags.length;
    renderChips();
  }
  render();
  return true;
}
function clearedPoolQuery(){const scope=params.get('matchScope');return scope?new URLSearchParams({matchScope:scope,sort:'matchFit',status:'all'}):new URLSearchParams();}
function markPoolChoices(){
 $('pool-q').toggleAttribute('data-filtered',!!$('pool-q').value.trim());
 $('pool-city').closest('label')?.toggleAttribute('data-city-filtered',!!$('pool-city').value);
}
function paintClearFilters(){
 markPoolChoices();
 const baseline=clearedPoolQuery();
 const filtered=[...params].some(([field,value])=>!['page','pageSize','sort'].includes(field)&&value&&value!==(baseline.get(field)??defaults[field]??(field==='riskGroup'||field==='poolMetric'?'all':'')));
 $('pool-clear').hidden=!filtered&&!$('pool-q').value.trim();
}
function clearFilters() {
  indexClient.reset();
  if(document.activeElement===$('pool-clear'))$('pool-q').focus({preventScroll:true});
  clearTimeout(searchTimer);searchDraft=null;pendingCommonQuery=null;
  if(!busy){void navigatePool(clearedPoolQuery());return;}
  run(async () => { params = clearedPoolQuery(); readControls(); await refresh(); }, '正在读取岗位池…');
}
function poolEmptyRecovery(){
  const hasQuery=!!params.get('q');
  if(!result.poolTotal&&!hasQuery)return {label:'新增岗位',onClick:()=>$('pool-add').click()};
  return {label:hasQuery?'清空搜索':'清空筛选',onClick(){
    if(busy)return;
    clearTimeout(searchTimer);searchDraft=null;pendingCommonQuery=null;
    const next=hasQuery?new URLSearchParams(params):clearedPoolQuery();
    const metric=params.get('poolMetric');if(metric)next.set('poolMetric',metric);
    next.delete('q');next.delete('page');$('pool-q').focus({preventScroll:true});void navigatePool(next);
  }};
}
readControls();
function formQuery(group=params.get('riskGroup')){
  const query=new URLSearchParams();if(group&&group!=='all')query.set('riskGroup',group);
  if(params.has('poolMetric'))query.set('poolMetric',params.get('poolMetric'));
  if(params.has('matchScope'))query.set('matchScope',params.get('matchScope'));
  const staged=new Set(advancedControls.map(control=>control.name));
  for(const [field,value]of new FormData($('pool-query')))if((applyingAdvanced||!staged.has(field))&&value.trim()&&(field==='pageSize'?params.has(field)||value!==defaultPageSize(params):value!==defaults[field]))query.append(field,value.trim());
  if(!applyingAdvanced)for(const [field,value]of params)if(staged.has(field))query.append(field,value);
  // The form hides the raw source selector; its scope is represented by the removable pill.
  for(const source of params.getAll('source'))if(!query.getAll('source').includes(source))query.append('source',source);
  if(query.has('source')&&params.get('status')==='all'&&params.get('recruitmentStatus')==='all'){
    if(!query.has('status'))query.set('status','all');
    if(!query.has('recruitmentStatus'))query.set('recruitmentStatus','all');
  }
  return query;
}
const searchSubmit=$('pool-query').querySelector('button[type=submit]');
const indexClient=createIndexClient({
 api,field:$('pool-q'),submit:searchSubmit,info:$('pool-result-info'),counts:$('opportunity-count'),current:()=>params,
 append(rows){
   if(!items.length){render();return;}
   const list=$('opportunity-list');
   renderJobRows(rows,poolView==='table'?list.querySelector('tbody'):null);
   sizePoolResultLayout();
 },
 clear(){
   const list=$('opportunity-list');
   for(const preview of list.querySelectorAll('[data-search-preview]'))preview.remove();
   if(result&&!items.length&&!wantsAnnouncements()&&!wantsCompanyView()&&!poolNavigation)render();
 }
});
function savePreviewButton(parent,item){
 const save=button(parent,'保存到岗位池',async()=>{
  if(busy||save.disabled)return;
  save.disabled=true;
  try{
   await run(async()=>{
    const saved=await api('/index-save','POST',{id:item.id,token:item.searchPreview}).catch(error=>{
     if(error.message==='source_preview_expired')throw Error('index_preview_expired');
     throw error;
    });
    indexClient.saved(item);
    if(detailDialog.open&&detailDialog.dataset.detailRead==='preview')await closeDetail();
    await refresh();
    showResultToast(saved.added?'已保存到岗位池':'岗位已在岗位池',{status:'info'});
   },'正在保存…');
  }finally{save.disabled=false;}
 });
 save.dataset.savePreview='';
}
function showPreview(item){
 detailReadView.replaceChildren();
 add(detailReadView,'h2',item.title).id='pool-detail-read-title';
 add(detailReadView,'p',item.company+' · 未保存','pool-detail-read-company');
 renderJobFacts(add(detailReadView,'div','','pool-detail-facts'),item);
 renderJobSource(add(detailReadView,'div','','job-source'),item,true);
 renderJobInformation(add(detailReadView,'div','','pool-detail-panel'),item);
 savePreviewButton(detailReadView,item);
 setDetailReadState('preview');ensureDetailDialog();
 detailReadView.parentElement.scrollTop=0;
 $('opportunity-back').focus({preventScroll:true});
}
$('pool-query').onsubmit = event => {event.preventDefault();if(searchComposing)return;clearTimeout(searchTimer);const next=formQuery();if(!applyingAdvanced&&event.submitter===searchSubmit)indexClient.arm(next);void applyCommonQuery(next);$('pool-more-filters').open=false;advancedPopup.hide();};
$('pool-q').addEventListener('compositionstart',()=>{searchComposing=true;indexClient.reset();clearTimeout(searchTimer);});
$('pool-q').addEventListener('compositionend',()=>{searchComposing=false;$('pool-q').dispatchEvent(new Event('input'));});
$('pool-q').oninput=event=>{indexClient.reset();searchDraft=$('pool-q').value;paintClearFilters();clearTimeout(searchTimer);if(searchComposing||event.isComposing)return;const q=searchDraft.trim();searchTimer=setTimeout(()=>void applyCommonQuery(filterQuery(pendingCommonQuery??params,{q:q||null})),220);};
$('pool-q').onkeydown=event=>{if(event.key==='Enter'&&!event.isComposing&&!searchComposing){event.preventDefault();if(!event.repeat)$('pool-query').requestSubmit(searchSubmit);}};
// Common filters apply immediately; advanced fields remain staged until Apply.
const advanced=$('pool-more-filters'),advancedControls=[...advancedPanel.querySelectorAll('select')].filter(e=>e.id!=='pool-pageSize');
function resetAdvanced(){for(const control of advancedControls){if(control.multiple)for(const option of control.options)option.selected=false;else control.value=defaults[control.name]??'';control.dispatchEvent(new Event('change',{bubbles:true}));}syncQuickFilters();}
function cancelAdvanced(){for(const control of advancedControls){if(control.multiple)for(const option of control.options)option.selected=params.getAll(control.name).includes(option.value);else control.value=params.get(control.name)??defaults[control.name]??'';control.dispatchEvent(new Event('change',{bubbles:true}));}advanced.open=false;advancedPopup.hide();syncQuickFilters();}
$('pool-advanced-reset').onclick=resetAdvanced;$('pool-advanced-cancel').onclick=cancelAdvanced;
$('pool-advanced-apply').onclick=()=>{applyingAdvanced=true;$('pool-query').requestSubmit();applyingAdvanced=false;};
advanced.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();cancelAdvanced();advanced.querySelector('summary').focus();}});
document.addEventListener('click',event=>{if(advanced.open&&!advanced.contains(event.target)&&!advancedPanel.contains(event.target)&&!advancedPopup.dialog.contains(event.target))cancelAdvanced();});
function applyCommonQuery(next){
  if(busy){pendingCommonQuery=next;return Promise.resolve(false);}
  const local=navigatePool(next);
  void indexClient.afterLocal(next,local);
  return local;
}
function flushCommonQuery(){
  if(busy||!pendingCommonQuery)return;
  const next=pendingCommonQuery;pendingCommonQuery=null;
  void followPoolPageFocus(pendingPageFocus.get(next),()=>applyCommonQuery(next));
}
for(const field of ['matchFit','province','city','recruitmentType','sourceCategory','sort','pageSize'])$('pool-'+field).onchange=()=>{
  markPoolChoices();
  if(wantsAnnouncements()){
    if(field==='pageSize')void navigatePool(filterQuery(params,{pageSize:$('pool-pageSize').value}));
    return;
  }
  const value=$('pool-'+field).value;
  const next=filterQuery(pendingCommonQuery??params,{
    [field]:value&&(field==='pageSize'||value!==defaults[field])?value:null,
    q:$('pool-q').value.trim()||null
  });
  if(field==='province'){
    const province=$('pool-province').value,available=province?completeGeographyOptions(province).cities:[];
    const city=canonicalCity(next.get('city')??'',province);
    if(!available.includes(city))next.delete('city');else next.set('city',city);
    options('pool-city',available,'全部城市',next.get('city')??'');$('pool-city').value=next.get('city')??'';
  }
  void applyCommonQuery(next);
};
// Draft state follows persisted input, not UI controls created after the dialog is built.
const manualDraftIds=['title','company','location','url','description','salary','education','experience','type','source-name','external-id','published','requirements'];
const manualDraft=()=>JSON.stringify(manualDraftIds.map(name=>$('opportunity-'+name)?.value.trim()??''));
const linkDraft=()=>$('source-url').value.trim();
// A successful read is a preview, not a second job the user has typed.
const untouchedPreview=()=>sourcePreview&&['title','company','location'].every(field=>
  $('source-'+field).value===(sourcePreview[field]??''));
function finishManualImport(){
  $('opportunity-create').reset();extras.open=false;importBaseline=manualDraft();
  // Clear the abandoned read only after the manual save. Keep independently
  // edited results, a pasted table, a poster and any multi-job selection.
  if(untouchedPreview()&&batchPanel.hidden&&!noticeReader.hasDraft()){
    sourcePreview=null;$('source-preview').hidden=true;
    $('source-url').value='';linkBaseline=linkDraft();
    noticeReader.clear();setSourceDetails();
  }
}
function finishLinkImport(){
  batchPanel.hidden=true;sourcePreview=null;$('source-preview').hidden=true;
  linkBaseline=linkDraft();noticeReader.clear();
}
const importHasDraft=()=>manualDraft()!==importBaseline||linkDraft()!==linkBaseline||noticeReader.hasDraft()||
  !!sourcePreview||(!batchPanel.hidden&&!batchPanel.hasAttribute('data-no-read'));
const importPanel=$('pool-import-panel');importPanel.open=true;importPanel.querySelector(':scope>summary').hidden=true;
const manualPanel=$('opportunity-create').closest('details');manualPanel.open=true;manualPanel.querySelector(':scope>summary').hidden=true;
let importWizard;const sourceEntry=$('source-entry');let importBaseline=manualDraft(),linkBaseline=linkDraft();
const importTask=taskDialog({unsavedCopyId:'P138',id:'opportunity-import-dialog',title:'新增岗位',nodes:[importPanel],parent:root,dirty:importHasDraft,onDiscard:()=>{
 sourceReadVersion++;sourceReadController?.abort();sourcePreview=null;
 for(const f of importPanel.querySelectorAll('form'))f.reset();
 $('source-preview').hidden=true;batchPanel.hidden=true;noticeReader.clear();setSourceDetails();status.textContent='';
 importBaseline=manualDraft();linkBaseline=linkDraft();noticeReader.clear();
}});
const addingToMyJobs=()=>location.hash==='#new-from-my-jobs';
importTask.dialog.addEventListener('close',()=>{if(addingToMyJobs()&&!importHasDraft())location.replace('/my-jobs');});
async function returnToMyJobs(items){
  if(!addingToMyJobs())return false;
  const ids=[...new Set(items.map(item=>item.id))];
  if(!ids.length)throw Error('job_opportunity_not_found');
  try{
    for(const id of ids)await writeUserState({id},{inMyJobs:true});
  }catch{
    // The pool save already succeeded. Retry only membership, never the import.
    const retry=button(importTask.dialog.querySelector('.import-a-footer-actions'),'重试加入我的岗位',()=>run(async()=>{
      retry.remove();await returnToMyJobs(items);
    },'正在加入我的岗位…'));
    retry.classList.add('secondary');
    importTask.dialog.querySelector('.import-a-next').hidden=true;
    importTask.dialog.querySelector('.import-a-footer-actions button').hidden=true;
    throw Error('job_membership_failed');
  }
  location.replace('/my-jobs?opportunity='+encodeURIComponent(ids[0]));
  return true;
}
const linkTask=importTask; // Both real forms share one dialog, retaining their DOM and drafts.
const entryTabs=document.createElement('nav');entryTabs.className='round2-config-tabs pool-entry-tabs';entryTabs.setAttribute('aria-label','新增岗位方式');importTask.dialog.querySelector('header').after(entryTabs);
const manualTab=button(entryTabs,'手动新增岗位',()=>openManual()),linkTab=button(entryTabs,'读取公开岗位链接',()=>openLink());
const form=$('opportunity-create');
const fields=document.createElement('div');fields.className='pool-entry-grid';
for(const name of ['title','company','location','url','description','salary','education','experience','type','source-name','external-id','published','requirements']){const input=$('opportunity-'+name);if(!input)continue;const label=document.querySelector('label[for="'+input.id+'"]'),wrapper=document.createElement('div');wrapper.className='pool-entry-field';if(['description','requirements'].includes(name))wrapper.classList.add('pool-entry-wide');if(label)wrapper.append(label);wrapper.append(input);fields.append(wrapper);}
const extras=document.createElement('details'),extraFields=document.createElement('div');
extraFields.className='pool-entry-grid';
add(extras,'summary','更多选填信息');
extras.append(extraFields);
for(const name of ['education','experience','type','source-name','external-id','published','requirements']){
  const input=fields.querySelector('#opportunity-'+name);
  if(input)extraFields.append(input.closest('.pool-entry-field'));
}
form.prepend(fields,extras);
for(const field of importPanel.querySelectorAll('input[required]')){
  const label=field.labels[0];
  if(label){field.setAttribute('aria-label',label.textContent);label.append('（必填）');}
}
form.addEventListener('invalid',event=>{if(extras.contains(event.target))extras.open=true;},true);
const close=importTask.dialog.querySelector('header>button');closeIcon(close,'关闭新增岗位');close.classList.add('pool-dialog-close');
const importFooter=document.createElement('footer');importFooter.className='pool-dialog-footer';button(importFooter,'取消',()=>importTask.close());
const importFallback=sourceEntry.querySelector('.pool-import-fallback');importFooter.prepend(importFallback);importFallback.hidden=true;
$('source-url').setAttribute('aria-describedby','source-link-help');
const sourceDiagnostics=$('source-diagnostics');
function setSourceDetails(message=''){
  sourceDiagnostics.textContent=message;
  sourceDiagnostics.hidden=!message;
}
const submitImport=form.querySelector('button[type=submit]');submitImport.setAttribute('form','opportunity-create');submitImport.textContent='保存岗位';importFooter.append(submitImport);importTask.dialog.append(importFooter);
function entryMode(mode){manualPanel.hidden=mode!=='manual';sourceEntry.hidden=mode!=='link';submitImport.hidden=mode!=='manual';importFallback.hidden=mode!=='link';for(const [tab,value]of [[manualTab,'manual'],[linkTab,'link']]){tab.setAttribute('aria-selected',String(mode===value));tab.setAttribute('aria-pressed',String(mode===value));tab.setAttribute('role','tab');}entryTabs.setAttribute('role','tablist');importTask.dialog.dataset.mode=mode;importTask.show();importWizard?.enter(mode);}
function openManual(){entryMode('manual');}
function openLink(){entryMode('link');}
function readNoticeUrl(url){
  openLink();const input=$('source-url');input.value=url;input.dispatchEvent(new Event('input',{bubbles:true}));
  $('source-inspect').requestSubmit();
}
for(const [id,text]of [['opportunity-title','如：产品助理'],['opportunity-company','如：某科技公司'],['opportunity-location','如：杭州'],['opportunity-description','手动填写时，请粘贴已获得的岗位原文，保留职责和任职要求。'],['source-url','https://公司官网/招聘岗位链接']])$(id).placeholder=text;
const preferencePanel=$('pool-discovery-panel');
new MutationObserver(()=>{for(const task of [importTask,linkTask])if(task.dialog.open)task.status.textContent=status.dataset.phase==='waiting'?'':status.textContent;}).observe(status,{childList:true,characterData:true,subtree:true});
$('pool-add').onclick=openManual;
$('pool-add').textContent='新增岗位';$('pool-add').className='secondary small';
pageActions.append($('pool-add'),$('discovery-refresh'));
for(const [control,path]of [[$('discovery-refresh'),'M20 11a8 8 0 1 0-2.3 6.3M20 4v7h-7'],[$('pool-add'),'M12 5v14M5 12h14']]){const label=control.textContent;control.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16"><path d="'+path+'" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg><span>'+label+'</span>';if(control.id==='pool-add')control.append(control.firstElementChild);}
$('opportunity-list').tabIndex=-1;
const pagination=$('pool-previous').parentElement;pagination.classList.add('pool-pagination');pagination.prepend($('pool-pageSize').closest('label'));
const pageNavigation=document.createElement('div');pageNavigation.className='pool-page-navigation';pageNavigation.setAttribute('role','group');pageNavigation.setAttribute('aria-label','逐页翻页');pageNavigation.append($('pool-previous'),$('pool-page-info'),$('pool-next'));pagination.append(pageNavigation);
const jump=document.createElement('form');jump.className='pool-page-jump';jump.setAttribute('aria-label','跳转页码');
const jumpLabel=document.createElement('label');jumpLabel.textContent='前往';const jumpInput=document.createElement('input');jumpInput.type='text';jumpInput.inputMode='numeric';jumpInput.setAttribute('aria-label','跳转页码');jumpInput.autocomplete='off';jumpLabel.append(jumpInput);const jumpButton=document.createElement('button');jumpButton.type='submit';jumpButton.className='secondary';jumpButton.textContent='跳转';jump.append(jumpLabel,jumpButton);pagination.append(jump);
jumpInput.addEventListener('input',()=>jumpInput.setCustomValidity(''));jumpInput.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();jump.requestSubmit();}});
function jumpToPoolPage(focusFrom){
  if(!result?.total)return;
  const pages=Math.ceil(result.total/result.pageSize);
  let target;
  try{target=pageTarget(jumpInput.value,pages);}
  catch{jumpInput.setCustomValidity('请输入1到'+pages+'之间的整数页码。');jumpInput.reportValidity();return;}
  if(busy){
    const next=new URLSearchParams(pendingCommonQuery??params);next.set('page',String(target));
    pendingCommonQuery=next;
    if(focusFrom)pendingPageFocus.set(next,focusFrom);
  }else void goToPoolPage(target,focusFrom);
}
jump.onsubmit=event=>{event.preventDefault();jumpToPoolPage(jumpInput);};
jumpButton.onclick=event=>{event.preventDefault();jumpToPoolPage(event.detail===0?jumpButton:null);};
$('pool-compare').parentElement.prepend($('compare-count'));
$('pool-pageSize').setAttribute('form','pool-query');
const progressRow=document.createElement('div');progressRow.className='pool-discovery-progress';progressRow.hidden=true;progressRow.setAttribute('aria-label','岗位获取进度');const progressText=document.createElement('span');progressText.id='pool-discovery-progress-text';progressText.role='status';progressText.setAttribute('aria-live','polite');progressRow.append(progressText,$('discovery-stop'));root.prepend(progressRow);
// Approved metric: unique failed sources; the API does not count failed job records.
const showFailedSources=true;let lastProgress={status:'starting'};
function paintDiscoveryProgress(value,options){lastProgress=value;progressText.textContent=poolProgressText(value,{includeFailedSources:showFailedSources});poolUpdateCard?.setProgress(value,options);}
$('pool-clear').onclick = clearFilters;
function selectJobMetric(query,metric){
  query.delete('page');query.delete('poolMetric');
  if(metric!=='all')query.set('poolMetric',metric);
}
for(const button of document.querySelectorAll('[data-pool-metric]'))button.onclick=()=>{
  if(busy)return;
  clearTimeout(searchTimer);
  const metric=button.dataset.poolMetric;
  if(wantsAnnouncements()){
    if(metric==='announcements'){
      if($('opportunity-list').dataset.viewRead==='error')void navigatePool(new URLSearchParams(params));
      return;
    }
    parkedNoticeQuery=new URLSearchParams(params);
    const next=new URLSearchParams(parkedJobQuery??'');
    if(metric!==(next.get('poolMetric')??'all'))selectJobMetric(next,metric);
    searchDraft=null;
    void navigatePool(next);
    return;
  }
  const q=$('pool-q').value.trim();
  if(metric==='announcements'){
    parkedJobQuery=q===(params.get('q')??'')?new URLSearchParams(params):filterQuery(params,{q:q||null});
    geographyPopup.hide();advancedPopup.hide();
    void navigatePool(new URLSearchParams(parkedNoticeQuery));
    return;
  }
  const next=new URLSearchParams(params);
  selectJobMetric(next,metric);
  if(q)next.set('q',q);else next.delete('q');
  if(samePoolQuery(next,params)&&(poolNavigation||result)&&$('opportunity-list').dataset.viewRead!=='error')return;
  // Changing a metric resets the results page, not the visible filter strip.
  void navigatePool(next,{fromMetric:true});
};
const pagePosition=$('pool-page-info');
pagePosition.tabIndex=-1;
async function followPoolPageFocus(origin,read){
  if(!origin||document.activeElement!==origin)return read();
  const guard=new AbortController();
  const release=event=>{if(!origin.contains(event.target))guard.abort();};
  document.addEventListener('focusin',release,{signal:guard.signal});
  document.addEventListener('pointerdown',release,{capture:true,signal:guard.signal});
  try{
    const changed=await read();
    if(changed&&!guard.signal.aborted&&(document.activeElement===origin||document.activeElement===document.body)){
      $('opportunity-list').focus({preventScroll:true});
    }
    return changed;
  }finally{guard.abort();}
}
async function goToPoolPage(target,focusFrom){
  if(!result||target===result.page||busy)return false;
  const next=new URLSearchParams(params);
  next.set('page',String(target));
  const reset=()=>{
    const pane=$('main-scroll');
    if(pane)pane.scrollTo({top:0,behavior:'instant'});
    $('opportunity-list').scrollTop=0;
    if(document.documentElement.dataset.reduceMotion==='true'||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    root.getAnimations().find(animation=>animation.id==='pool-page-enter')?.cancel();
    const entrance=root.animate([{opacity:.68,translate:'0 6px'},{opacity:1,translate:'0 0'}],{
      duration:210,easing:'cubic-bezier(.2,.7,.25,1)'
    });
    entrance.id='pool-page-enter';
  };
  return followPoolPageFocus(focusFrom,async()=>{
    if(!await navigatePool(next))return false;
    reset();return true;
  });
}
for(const [id,offset] of [['pool-previous',-1],['pool-next',1]])$(id).onclick=async event=>{
  const trigger=$(id),restore=document.activeElement===trigger,keyboard=event.detail===0;
  if(!result||trigger.disabled)return;
  const changed=await goToPoolPage(result.page+offset,keyboard?trigger:null);
  if(restore&&(!keyboard||!changed)&&(document.activeElement===document.body||document.activeElement===trigger)){
    (trigger.disabled?pagePosition:trigger).focus({preventScroll:true});
  }
};
const careerRequest=(path,method='GET',data,signal)=>requestJson('/api/profile/career/'+path,{
  method,signal,headers:{'x-profile-key':key,...(data?{'content-type':'application/json'}:{})},...(data?{body:JSON.stringify(data)}:{})
});
function externalSource(item){
  try{const url=new URL(item.sourceUrl);return ['http:','https:'].includes(url.protocol)&&!url.username&&!url.password;}catch{return false;}
}
function activePoolDetail(item,revision){return detailDialog.open&&selected?.id===item.id&&detailRevision===revision;}
function renderRecruitmentFacts(item){
  recruitmentFacts.replaceChildren();
  const check=item.recruitmentCheck;
  recruitmentFacts.hidden=!check;
  if(!check)return;
  const stateValue=[...facts.querySelectorAll('dt')].find(node=>node.textContent==='招聘状态')?.nextElementSibling;
  if(stateValue){stateValue.replaceChildren();recruitmentBadge(stateValue,item,{includeActive:true});}
  const reason=check.status!=='active'?check.reason:'';
  const lastActiveAt=['unknown','paused'].includes(check.status)?check.lastActiveAt:null;
  const canRecheck=externalSource(item)&&!item.historicalOnly;
  recruitmentFacts.hidden=!(reason||check.checkedAt||lastActiveAt||canRecheck);
  if(recruitmentFacts.hidden)return;
  const line=add(recruitmentFacts,'div','','pool-recruitment-line');
  if(reason||check.checkedAt||lastActiveAt){
    const summary=add(line,'div','','pool-recruitment-summary');
    if(reason)add(summary,'p',reason,'pool-recruitment-explanation');
    if(check.checkedAt||lastActiveAt){
      const dates=add(summary,'dl','','pool-recruitment-dates');
      const appendDate=(label,value)=>{
        if(!value)return;
        const group=add(dates,'div','');
        add(group,'dt',label);
        const time=add(add(group,'dd',''),'time',dateLabel(value));time.dateTime=value;
      };
      appendDate('最近核验',check.checkedAt);
      appendDate('上次确认在招',lastActiveAt);
    }
  }
  if(canRecheck){
    const pending=recruitmentReads.has(item.id);
    const control=button(line,pending?'核验中…':check.checkedAt?'重新核验':'核验是否在招',()=>void recheckRecruitment(item));
    control.classList.add('pool-recheck');control.disabled=pending;control.setAttribute('aria-busy',String(pending));
  }
}
async function recheckRecruitment(item){
  if(recruitmentReads.has(item.id))return;
  const revision=detailRevision,focused=document.activeElement?.classList.contains('pool-recheck');
  recruitmentReads.add(item.id);renderRecruitmentFacts(item);
  try{
    const {opportunity}=await api('/'+encodeURIComponent(item.id)+'/recheck','POST');
    if(activePoolDetail(item,revision)){selected=opportunity;renderApplicationActions(opportunity);}
    try{await refresh({background:true});}catch{showResultToast('核验已保存，列表暂未更新',{error:true});}
  }catch{showResultToast('核验未完成，请重试',{error:true});}
  finally{
    recruitmentReads.delete(item.id);
    if(activePoolDetail(item,revision)){renderRecruitmentFacts(selected);if(focused&&document.activeElement===document.body)recruitmentFacts.querySelector('.pool-recheck')?.focus({preventScroll:true});}
  }
}
async function setPoolApplication(item,operation,expectedRevision){
  if(applicationWrites.has(item.id))return;
  const revision=detailRevision;
  applicationWrites.add(item.id);renderApplicationActions(item);
  try{
    const {application,inMyJobs}=await careerRequest('edit','POST',{jobKey:'o:'+item.id,operation,...(expectedRevision?{expectedRevision}:{})});
    openedApplicationLinks.delete(item.id);updateVisibleUserState(item.id,'inMyJobs',inMyJobs);
    document.dispatchEvent(new Event('career-data-changed'));
    if(activePoolDetail(item,revision)){currentApplication=application;renderDetailActions();}
    try{await refresh({background:true});}catch{showResultToast('记录已保存，列表暂未更新',{error:true});}
  }catch{
    if(activePoolDetail(item,revision)){
      try{const latest=(await careerRequest('pool-application?opportunity='+encodeURIComponent(item.id))).application;if(activePoolDetail(item,revision))currentApplication=latest;}catch{/* Retain the last confirmed state. */}
    }
    showResultToast(operation==='undo_pool_application'?'未能撤销投递，请查看「我的岗位」':'未能记录投递，请重试',{error:true});
  }finally{
    applicationWrites.delete(item.id);
    if(activePoolDetail(item,revision)){
      renderApplicationActions(selected);
      (applicationActions.querySelector('a,button')??source.querySelector('a'))?.focus({preventScroll:true});
    }
  }
}
function renderApplicationActions(item){
  applicationActions.replaceChildren();
  const application=currentApplication,state=item.recruitmentCheck?.status;
  applicationActions.hidden=!application||!application.applied&&!(application.canMark&&openedApplicationLinks.has(item.id)&&!['closed','expired','paused'].includes(state));
  if(applicationActions.hidden)return;
  const saving=applicationWrites.has(item.id);
  if(application.applied){
    const label=add(applicationActions,'strong','已投','pool-applied-indicator');
    if(application.appliedAt)label.title=dateLabel(application.appliedAt);
    const link=add(applicationActions,'a','查看我的岗位','workbench-text-link');
    link.href='/my-jobs?opportunity='+encodeURIComponent(item.id);
    if(application.undoRevision)button(applicationActions,saving?'撤销中…':'撤销已投',()=>void setPoolApplication(item,'undo_pool_application',application.undoRevision)).disabled=saving;
    return;
  }
  add(applicationActions,'strong','已经在原站投递了吗？');
  button(applicationActions,saving?'记录中…':'标记已投',()=>void setPoolApplication(item,'record_pool_application')).classList.add('primary','pool-mark-applied');
  applicationActions.querySelector('.pool-mark-applied').disabled=saving;
  button(applicationActions,'还没投',()=>{openedApplicationLinks.delete(item.id);renderApplicationActions(item);source.querySelector('a')?.focus({preventScroll:true});}).disabled=saving;
}
async function show(item,{signal,fromCompany=false}={}) {
  if(linkedRead&&signal!==linkedRead.signal)linkedRead.abort();
  const path='/'+encodeURIComponent(item.id),scope=params.get('matchScope');
  const detailPath=scope?path+'?'+new URLSearchParams({matchScope:scope}):path;
  const [review,loaded,applied]=item.historicalOnly&&scope?
    [{opportunity:item,matchAssessment:(await api(path+'/match-assessment?'+new URLSearchParams({matchScope:scope}),'GET',undefined,{signal})).assessment},{context:null}]:
    await Promise.all([api(detailPath,'GET',undefined,{signal}),api(path+'/context','GET',undefined,{signal}),
      externalSource(item)?careerRequest('pool-application?opportunity='+encodeURIComponent(item.id),'GET',undefined,signal).catch(()=>null):null]);
  item=review.opportunity;
  if(signal?.aborted||scope!==params.get('matchScope'))return;
  context=loaded.context;currentApplication=applied?.application??null;
  const sameDetail=detailDialog.open&&selected?.id===item.id;
  if(!sameDetail)detailRevision++;
  selected = item; $('opportunity-detail').hidden = false;
  document.dispatchEvent(new CustomEvent('career-job-selected',{detail:{jobOpportunityId:item.id,workspaceId:item.metadata.workspaceId??null}}));
  $('opportunity-detail-title').textContent = item.title;
  $('opportunity-detail-info').textContent=item.company||'公司未说明';
  renderJobFacts($('opportunity-facts'),item,{index:review.jobRadar});
  const hasJobInformation=renderJobInformation(jobContent,item)>0;
  renderJobSource(source,item,hasJobInformation);
  renderRecruitmentFacts(item);renderApplicationActions(item);
  const sourceLink=source.querySelector('a.pool-detail-source-link');
  if(sourceLink)sourceLink.addEventListener('click',()=>{
    if(selected?.id!==item.id||!currentApplication?.canMark)return;
    const state=selected.recruitmentCheck?.status;
    if(['closed','expired','paused'].includes(state))return;
    openedApplicationLinks.add(item.id);renderApplicationActions(selected);
  });
  document.getElementById('pool-similar-sources')?.remove();
  const duplicates=result.suspectedDuplicates?.[item.id]??[];
  if(duplicates.length){const section=add(content,'section');section.id='pool-similar-sources';add(section,'h3','相似来源');add(section,'p','可能属于不同招聘批次，请查看原信息。');for(const duplicate of duplicates){const link=button(section,visibleSourceName(duplicate.sourceName)+'，'+dateLabel(duplicate.publishedAt),()=>run(async()=>show((await api('/'+duplicate.id)).opportunity),'正在读取岗位…'));link.className='secondary';}}
  renderDetailActions();
  $('opportunity-risk-section').hidden=review.riskGroup!=='high';$('opportunity-risk').replaceChildren();
  if(review.riskGroup==='high'){$('opportunity-risk-heading').replaceChildren();warning($('opportunity-risk-heading'),review.risk);renderRisk($('opportunity-risk'),review.risk);}
  const pendingHigh=review.pendingSourceRisk?.findings.some(row=>row.level==='signal'&&row.evidence?.quote);
  $('opportunity-pending-risk').hidden=!pendingHigh;
  if(pendingHigh)renderRisk($('opportunity-pending-risk-content'),review.pendingSourceRisk);
  content.querySelector('.pool-match-evidence')?.remove();
  const assessment=directionSearch()?null:review.matchAssessment;
  if(assessment){
    const section=add(content,'section','','job-information-block pool-match-evidence');
    const heading=add(section,'div','','evidence-head');
    add(heading,'h3','匹配依据').id='pool-match-evidence-heading';
    section.setAttribute('aria-labelledby','pool-match-evidence-heading');
    showGrade(heading,assessment.fitLevel);
    if(assessment.reason)add(section,'p',assessment.reason,'evidence-summary');
    const conflict=item.historicalOnly?null:explicitMatchConflict(review.personalScreening);
    const groups=[
      ['对应经历',assessment.evidence.map(row=>row.quote),'experience'],
      ['明确不满足',conflict?['岗位要求：'+conflict.jobQuote,'我的经历：'+conflict.profileQuote]:[],'conflict'],
      ['待补足项',assessment.gaps,'gap'],
      ['待核实',assessment.unknowns,'unknown']
    ].map(([title,lines,kind])=>({title,lines:lines.filter(line=>typeof line==='string'&&line.trim()),kind})).filter(group=>group.lines.length);
    if(groups.length){
      const columns=add(section,'div','','match-evidence-groups');
      let secondary;
      for(const {title,lines,kind} of groups){
        if(kind!=='experience'&&!secondary)secondary=add(columns,'div','','match-evidence-secondary');
        const group=add(kind==='experience'?columns:secondary,'section','','match-evidence-group');group.dataset.kind=kind;
        add(group,'h4',title);
        const list=add(group,'ul');
        for(const line of lines)add(list,'li',line);
      }
    }
  }
  detailDialog.dataset.noteObject=item.id;
  if(fromCompany||detailDialog.hasAttribute('data-company-picker'))companyView.enterJob();
  ensureDetailDialog();
  if(!sameDetail)detailDialog.scrollTop=0;
}
const riskFieldLabels={description:'职责描述',requirements:'岗位要求',rawContent:'岗位原文',publishedAt:'发布时间','sourceDetails.validThrough':'原记录截止日期',recruitmentStatus:'已记录招聘状态'};
function renderRisk(root,risk){
  root.replaceChildren();if(!risk)return;
  for(const finding of risk.findings){const detail=add(root,'section','','pool-risk-finding');add(detail,'h4',finding.title);
    if(finding.evidence.kind==='missing')add(detail,'p',`${riskFieldLabels[finding.evidence.field]??'对应字段'}未提供。`);
    else{add(detail,'p','依据：'+(riskFieldLabels[finding.evidence.field]??'岗位记录'));add(detail,'blockquote',finding.evidence.quote,'profile-source-text');}
    add(detail,'p','建议核实：'+finding.verify);
  }
  if(risk.information.missing.length)add(root,'p','信息缺口：'+risk.information.missing.join('；'));
  add(root,'p',risk.information.scope);
}
const compareTask=taskDialog({id:'pool-compare-dialog',title:'比较岗位',nodes:[$('job-comparison')]});$('job-comparison').querySelector('h2')?.setAttribute('hidden','');const compareFooter=document.createElement('footer');compareFooter.className='drawer-footer';compareFooter.append($('compare-close'));compareTask.dialog.append(compareFooter);compareTask.body.tabIndex=0;compareTask.body.setAttribute('aria-label','岗位比较，可横向滚动');let comparisonOpener=null;compareTask.dialog.addEventListener('close',()=>comparisonOpener?.isConnected&&comparisonOpener.focus({preventScroll:true}));
$('pool-compare').onclick = event => {comparisonOpener=event.currentTarget;return run(async () => {
  const query = new URLSearchParams(); for (const id of compareIds) query.append('id',id);
  const {jobs} = await api('/compare?' + query);
  const table = $('comparison-table'); table.replaceChildren();table.style.minWidth=(90+jobs.length*220)+'px';
  const heading = add(table,'thead'), header = add(heading,'tr'); add(header,'th','字段');
  for (const {opportunity} of jobs) add(header,'th',opportunity.title).scope='col';
  const body = add(table,'tbody');
  const fields = [ ['岗位名称',item => item.title], ['公司',item => item.company], ['地点',item => item.location],
    ['工作类型',item => item.employmentType], ['薪资',salaryLabel], ['发布时间',item => jobPublishedLabel(item)??'未说明'],
    ['发现时间',item => Number.isFinite(Date.parse(item.discoveredAt)) ? dateLabel(item.discoveredAt) : null], ['来源',jobSourceLabel],
    ['状态',item => labels[item.status]], ['我的标签',(_item,tags) => tags.join('、')],
    ['岗位内容',item => comparisonJobContent(item)] ];
  for (const [label,value] of fields) { const row = add(body,'tr'); add(row,'th',label).scope='row';
    for (const {opportunity,tags} of jobs) { const cell = add(row,'td');add(cell,'div',value(opportunity,tags) || '未提供').className='pool-comparison-text'; }
  }
  const actions=add(body,'tr');actions.className='pool-comparison-actions';add(actions,'th','查看岗位');for(const {opportunity}of jobs){const cell=add(actions,'td');button(cell,'查看完整岗位',event => {detailOpener=event.currentTarget;return run(() => show(opportunity),'正在读取岗位…');});}
  $('job-comparison').hidden = false;compareTask.show();compareTask.dialog.scrollTop=0;
}, '正在读取比较…');};
$('compare-clear').onclick = () => {const restore=document.activeElement===$('compare-clear');compareIds.clear(); render(); updateComparisonSelection();if(restore)$('opportunity-list').focus({preventScroll:true}); };
$('compare-close').onclick = () => compareTask.close();
$('opportunity-create').onsubmit = event => { event.preventDefault(); run(async () => {
  const {opportunity}=await api('', 'POST', { title: $('opportunity-title').value, company: $('opportunity-company').value,
    location: $('opportunity-location').value,sourceName:$('opportunity-source-name').value||'手动录入',sourceUrl: $('opportunity-url').value,
    salary:$('opportunity-salary').value,education:$('opportunity-education').value,experience:$('opportunity-experience').value,employmentType:$('opportunity-type').value,
    externalId:$('opportunity-external-id').value,publishedAt:$('opportunity-published').value||null,
    description: $('opportunity-description').value,requirements:$('opportunity-requirements').value });
  finishManualImport();
  if(await returnToMyJobs([opportunity]))return;
  importTask.close(true);await refresh();await show(opportunity);
}, '正在保存…'); };
$('opportunity-back').onclick = closeDetail;
let linkedRead;
async function openLinkedOpportunity(){
  linkedRead?.abort();linkedRead=null;
  if(addingToMyJobs()||location.hash==='#new'){$('pool-add').click();return;}
  if(['#source-entry','#pool-import-panel','#opportunity-create'].includes(location.hash)){if(location.hash==='#opportunity-create')openManual();else openLink();return;}
 if(['#discovery-heading','#pool-discovery-panel'].includes(location.hash)){poolUpdateCard.openSettings();return;}
  if(!location.hash.startsWith('#opportunity='))return;
  const read=new AbortController();linkedRead=read;
  try{await show({id:decodeURIComponent(location.hash.slice(13))},{signal:read.signal});}
  catch{if(!read.signal.aborted){if(detailDialog.open)await closeDetail();showResultToast('此岗位无法打开，请在岗位池重新选择。',{error:true});}}
  finally{if(linkedRead===read)linkedRead=null;}
}
window.addEventListener('hashchange',()=>{if(result)void openLinkedOpportunity();});
async function load() {
  if(!result)root.dataset.readState='loading';
  // The shared skeleton already owns first-page feedback; later reads keep local feedback.
  const firstRead=document.querySelector('main[data-page-read="loading"]');
  const finishLoad=busy||firstRead?()=>{}:poolWaitingNotice('正在读取岗位…');
  try {
    if(legacyDirectionId)await resolveLegacyDirection();
    if(!result&&usesPoolNavigation()){
      root.hidden=false;settlePageRead(['/opportunities']);
      await navigatePool(new URLSearchParams(params),{initial:true});
      if(poolNavigation)await poolNavigation.promise;
    }else if(!await refresh()&&!result&&!poolNavigation)await refresh();
    root.hidden = false; $('opportunity-beta').hidden = true;sizePoolResultLayout();if(status.textContent==='正在读取岗位…')status.textContent='';
    settlePageRead(['/opportunities']);
    if(wantsAnnouncements())void refreshPoolMetrics(AbortSignal.timeout(8000)).catch(()=>{});
    if(result)await openLinkedOpportunity();
    await loadDiscovery().catch(()=>{showResultToast('岗位更新状态暂时无法读取。',{error:true});});
  }
  catch (error) {
    if (error.message === 'beta_access_required'){root.hidden=true;$('opportunity-beta').hidden = false;}
    else { root.hidden = false; poolReadFailed(error);status.textContent = error.message === 'invalid_opportunity_query' ? '筛选参数无效，请清空筛选后重试。' : error.message==='sqlite_integrity_failed'?'岗位库完整性检查未通过。原数据已保留。':['legacy_job_capacity_invalid','sqlite_missing','sqlite_invalid','sqlite_upgrade_required','migration_data_conflict','storage_recovery_required'].includes(error.message) ? '无法打开岗位数据。请保留原数据并联系维护者。' : ''; }
  } finally { finishLoad();settlePageRead(['/opportunities']); }
}
$('opportunity-beta-form').onsubmit = event => { event.preventDefault(); run(async () => {
  await requestJson('/api/beta-access', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ access_code: $('opportunity-code').value }) });
  $('opportunity-code').value = ''; await load();
}, '正在进入…'); };
let sourcePreview = null,sourceReadVersion=0,sourceReadController=null;
const readActions=document.createElement('div');readActions.className='source-read-actions';const readSubmit=$('source-inspect').querySelector('button');readSubmit.before(readActions);readActions.append(readSubmit);
const sourceStop=button(readActions,'停止读取',()=>{sourceReadVersion++;sourceReadController?.abort();setSourceDetails();status.textContent='';showResultToast('已取消读取，链接仍保留。',{status:'info'});});sourceStop.dataset.readStop='';sourceStop.hidden=true;
const batchPanel=document.createElement('section');batchPanel.id='source-batch-preview';batchPanel.hidden=true;$('source-preview').after(batchPanel);
const materialHost=document.createElement('section');sourceDiagnostics.after(materialHost);
const noticeReader=noticeMaterialReader({host:materialHost,api,onSaved:count=>paintAnnouncementCount(count,++metricReadSequence),table:(text,format)=>{
 if(!$('source-url').reportValidity())return;
 run(async()=>{
   const current=++sourceReadVersion;sourceReadController?.abort();const c=new AbortController();sourceReadController=c;
   sourcePreview=null;$('source-preview').hidden=true;batchPanel.hidden=true;setSourceDetails();
   try{const result=await api('/inspect-table','POST',{url:$('source-url').value.trim(),text,format},{signal:c.signal});
    if(current!==sourceReadVersion)return false;
    if(result.batch)renderSourceBatch(result.batch);else setSourceDetails(result.error||'未识别到岗位表格。');return false;
   }finally{if(sourceReadController===c)sourceReadController=null;}
 },'正在读取表格…');
},manual:(text,name)=>{
 const desc=$('opportunity-description');desc.value=[desc.value.trim(),text].filter(Boolean).join('\n\n');desc.dispatchEvent(new Event('input',{bubbles:true}));
 if(!$('opportunity-source-name').value)$('opportunity-source-name').value=name.slice(0,200);
 if($('source-url').validity.valid&&$('source-url').value)$('opportunity-url').value=$('source-url').value.trim();
 openManual();desc.focus();
}});
$('source-url').addEventListener('input',()=>{noticeReader.reset();sourceReadVersion++;sourceReadController?.abort();sourcePreview=null;$('source-preview').hidden=true;batchPanel.hidden=true;setSourceDetails();});
importTask.dialog.addEventListener('close',()=>{if(!importTask.dialog.open){noticeReader.suspend();sourceReadVersion++;sourceReadController?.abort();}});
function fillSourcePreview(preview){sourcePreview=preview;$('source-preview').hidden=false;sourceExisting.hidden=!preview.existingId;$('source-save').querySelector('button').hidden=!!preview.existingId;$('source-title').value=preview.title??'';$('source-company').value=preview.company??'';$('source-location').value=preview.location??'';$('source-body').textContent=preview.description;$('source-info').textContent=`${preview.parser}（${preview.publishedAt??'发布时间未知'}），原文：${preview.sourceUrl}`;importWizard?.resultsReady();}
function renderSourceBatch(batch,materials,articleUrl,sharedArticle){
  batchPanel.replaceChildren();batchPanel.toggleAttribute('data-no-read',!batch.read);batchPanel.hidden=false;
  add(batchPanel,'h3',batch.read?'选择要保存的岗位':'岗位读取结果');add(batchPanel,'p',`发现候选 ${batch.found}、已读取 ${batch.read}、失败 ${batch.failed}、未处理或不支持 ${batch.unsupported}、已去重 ${batch.duplicates}`,'source-batch-summary');
  if(batch.limited)add(batchPanel,'p','部分候选未能读取，可查看具体原因或单独读取原链接。','source-batch-note');
  if(materials?.length||sharedArticle)noticeReader.show(materials,articleUrl,add(batchPanel,'div'),undefined,sharedArticle);
  const list=add(batchPanel,'div','','source-batch-list'),checks=[];
  for(const row of batch.rows){const card=add(list,'article','','source-batch-item');card.dataset.state=row.status;
    const heading=add(card,'div','','source-batch-heading');
    add(heading,'h4',row.title);
    if(row.preview){const preview=row.preview;add(card,'p',[preview.company||'公司未说明',preview.location||'地点未说明'].join(' · '));const label=add(card,'label');const check=document.createElement('input');check.type='checkbox';check.value=preview.previewToken;check.setAttribute('aria-label','选择岗位：'+row.title);check.disabled=!preview.saveable||!!preview.existingId;check.checked=!check.disabled;label.append(check);
      if(preview.existingId){
        const state=add(heading,'span','已在岗位池','source-batch-state');
        state.id='source-batch-state-'+checks.length;
        check.setAttribute('aria-describedby',state.id);
      }else label.append(document.createTextNode(preview.saveable?'保存此岗位':'信息不完整，请核对补充'));
      checks.push(check);
      const detail=add(card,'details');add(detail,'summary','查看原文');add(detail,'p',preview.description,'source-batch-description');button(card,'核对信息',()=>{fillSourcePreview(preview);$('source-preview').scrollIntoView({block:'start'});}).classList.add('source-batch-inspect');
    }else {add(card,'p',row.reason||'未取得可保存的岗位信息');if(row.evidence){const evidence=add(card,'details');add(evidence,'summary','查看原文');add(evidence,'p',row.evidence);}}
    if(row.noticeUrl)button(card,'读取此公告',()=>readNoticeUrl(row.noticeUrl));
    if(row.preview?.jobUrl&&row.preview.jobUrl!==row.sourceUrl)noticeLink(card,'投递入口',row.preview.jobUrl);
    try{const url=new URL(row.sourceUrl);if(['http:','https:'].includes(url.protocol)){const link=add(card,'a','原始岗位链接','workbench-text-link');link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';}}catch{/* unknown source URL stays unavailable */}
  }
  const actions=add(batchPanel,'div','','source-batch-actions');const selectAll=button(actions,'全选可保存岗位',()=>{for(const c of checks)if(!c.disabled)c.checked=true;sync();});
  button(actions,'清空选择',()=>{for(const c of checks)c.checked=false;sync();});
  const save=button(actions,'保存所选（0）',async()=>{const previewTokens=checks.filter(c=>c.checked&&!c.disabled).map(c=>c.value);if(!previewTokens.length)return;if(!await confirmAction(`保存所选的 ${previewTokens.length} 个岗位到岗位池？重复岗位会按现有规则合并。`,{copyId:"P037",copyValues:{context:[['已选岗位',previewTokens.length+' 个']]},title:'保存所选岗位？',confirmLabel:'确认保存',danger:false,parent:importTask.dialog}))return;void run(async()=>{const result=await api('/save-previews','POST',{previewTokens});finishLinkImport();if(await returnToMyJobs(result.opportunities))return;await linkTask.close(true);await refresh();status.textContent=`已保存所选 ${result.selected} 个岗位。`;return false;},'正在保存岗位…');});
  save.classList.add('source-batch-save');function sync(){const count=checks.filter(c=>c.checked&&!c.disabled).length;save.textContent=`保存所选（${count}）`;save.disabled=!count;selectAll.disabled=!checks.some(c=>!c.disabled);importWizard?.paint();}for(const c of checks)c.onchange=sync;sync();if(batch.read)importWizard?.resultsReady();
}
const sourceExisting=button($('source-preview'),'查看已有岗位',()=>run(async()=>{const id=sourcePreview?.existingId;if(!id)return false;finishLinkImport();if(await returnToMyJobs([{id}]))return;linkTask.close(true);await show({id});},'正在打开已有岗位…'));sourceExisting.hidden=true;
$('source-inspect').onsubmit = event => { event.preventDefault(); run(async () => {
  noticeReader.reset();sourcePreview = null; $('source-preview').hidden = true;
  batchPanel.hidden=true;const controller=new AbortController();sourceReadController=controller;sourceStop.hidden=false;
  const readingVersion=++sourceReadVersion;
  setSourceDetails();
  const readId=crypto.randomUUID();let progressTimer,polling=true;
  const poll=async()=>{if(!polling||controller.signal.aborted)return;try{const {progress}=await api('/read-progress?id='+readId,'GET',undefined,{signal:controller.signal});if(polling&&readingVersion===sourceReadVersion&&progress.status==='running')setSourceDetails('发现 '+progress.found+' 条：已读 '+progress.read+' 条、失败 '+progress.failed+' 条、待处理 '+Math.max(0,progress.found-progress.processed)+' 条');}catch{/* the main request owns errors */}if(polling&&!controller.signal.aborted)progressTimer=setTimeout(poll,500);};progressTimer=setTimeout(poll,400);
  let result;try{result=await api('/inspect-page', 'POST', { url: $('source-url').value,readId },{signal:controller.signal});}catch(error){if(readingVersion!==sourceReadVersion)return false;setSourceDetails(error.message==='invalid_source_url'?'请使用有效的 HTTP 或 HTTPS 来源链接。':'未能读取此公开招聘页面，请重试或手动粘贴。');throw error;}finally{polling=false;clearTimeout(progressTimer);sourceStop.hidden=true;if(sourceReadController===controller)sourceReadController=null;}
  if(readingVersion!==sourceReadVersion)return false;
  setSourceDetails();
  if(!result.batch&&(result.materials?.length||result.sharedArticle))noticeReader.show(result.materials,result.articleUrl,undefined,result.evidence,result.sharedArticle);
  if(result.batch){renderSourceBatch(result.batch,result.materials,result.articleUrl,result.sharedArticle);status.textContent='';batchPanel.scrollIntoView({block:'start',behavior:'instant'});return false;}
  if (!result.preview) { setSourceDetails(result.error||(result.sharedArticle||result.materials?.length?'':'未取得岗位正文，可切换到手动添加。'));if(result.error&&!result.sharedArticle&&!result.materials?.length&&!['source_address_blocked','invalid_source_url'].includes(result.diagnostics?.failureReason))noticeReader.show([],$('source-url').value,undefined,result.evidence);status.textContent='';if(!$('opportunity-url').value)$('opportunity-url').value=$('source-url').value;return false; }
  fillSourcePreview(result.preview);
}, '正在读取岗位…'); };
$('source-save').onsubmit = event => { event.preventDefault(); run(async () => {
  if(!sourcePreview||sourcePreview.existingId)return false;
  const {opportunities:saved}=await api('/save-preview', 'POST', { previewToken: sourcePreview.previewToken, title: $('source-title').value,
    company: $('source-company').value, location: $('source-location').value });
  finishLinkImport();
  if(await returnToMyJobs(saved))return;
  linkTask.close(true);await refresh();const match=saved[0];if(match)await show(match);
}, '正在保存岗位…'); };
$('source-manual').onclick = event => {event.preventDefault();reveal($('opportunity-description'));};
// Discovery has its own progress: cached jobs remain usable while public pages load.
const discoveryAPI=(path,method='GET',value)=>requestJson('/api/profile/opportunity-discovery/'+path,{method,
  headers:{'x-profile-key':key,...(value===undefined?{}:{'content-type':'application/json'})},...(value===undefined?{}:{body:JSON.stringify(value)})});
let discoveryBusy=false,discoveryState=null,discoveryRunId=null,discoveryStopping=false;
function discoveryFeedback(result,{historical=false}={}){
  const feedback=$('discovery-feedback');
  if(!result){feedback.textContent='';return;}
  const previous=historical||result.cached;
  const progress=discoveryResultProgress(result);
  if(historical&&!progress.cacheReused)progress.status='cached';
  if(result.cached===true){progress.metricsKnown={found:false,failed:false,added:false,updated:false};progress.failedSources=[];}
  progressRow.hidden=false;paintDiscoveryProgress(progress,{historical});
  const blocked=result.blockedSources??result.sources?.filter(row=>discoverySourceBlocked(row.error)).map(row=>({reason:row.error}))??[];
  const login=blocked.filter(row=>discoveryLoginBlocked(row.reason)).length;
  const rateLimited=blocked.filter(row=>row.reason==='source_rate_limited').length;
  const localBudget=result.sources?.some(row=>row.error==='discovery_request_budget');
  const cachedFailures=!previous?result.sources?.filter(row=>row.cached&&discoverySourceFailed(row)).length:0;
  const issues=[[login,'来源需登录或验证'],[rateLimited,'原站限流'],[blocked.length-login-rateLimited,'读取受限'],[cachedFailures,'读取失败待重试'],[result.status==='stopped'&&progress.stopReason==='stop_requested'?0:result.unexecutedSources?.length,'本轮未执行']]
    .filter(([count])=>count>0).map(([count,label])=>count+' 个'+label).join('、');
  feedback.toggleAttribute('data-stop-summary',result.status==='stopped'&&progress.stopReason==='stop_requested');
  feedback.textContent=result.status==='stopped'?poolStoppedPanelNote(progress,issues):
    result.status==='no_retryable_failures'?'可在来源管理查看需登录、限流或停用的来源。':
    result.status==='unsupported'?(result.message??'当前来源不覆盖所选招聘类型。'):
    result.status==='disabled'?'请先启用岗位来源。':localBudget?'旧版请求上限已停止读取，可继续获取。'+(issues?' '+issues:''):issues?issues:
    progress.failedSources?.length?'':result.status==='partial'?'部分来源尚未完成。':result.status==='failed'?'获取未完成，请查看来源状态。':'';
}
function setPoolFetchDisabled(disabled){
  $('discovery-refresh').disabled=disabled;
  const emptyFetch=$('pool-empty-fetch');if(emptyFetch)emptyFetch.disabled=disabled;
}
async function discover(force=false,existingTask=null,trigger='manual',scope=existingTask?.input?.scope,{restart=false,failureRunId}={}){
  if(discoveryBusy)return;discoveryBusy=true;setPoolFetchDisabled(true);poolUpdateCard.setCollectionDisabled(true);
  const liveReads=new AbortController();
  let completedResult=null,lastListBatch='',lastMetricBatch='',lastListAt=0,listRead,metricRead,listReadNotice,metricNotice;
  const userStarted=trigger==='manual'&&!existingTask;
  let accepted=false;
  $('discovery-feedback').textContent='';$('discovery-feedback').removeAttribute('data-stop-summary');$('discovery-preferences').setAttribute('aria-busy','true');
  try{
    await jobCapWrite.catch(()=>{});
    if(userStarted&&!scope&&!discoveryState?.preferences.enabled){
      try{discoveryState=(await discoveryAPI('preferences','POST',{...discoveryState.preferences,enabled:true})).state;}
      catch{
        $('discovery-feedback').textContent='无法开始获取，请重试。';
        return;
      }
    }
    const task=existingTask??(await discoveryAPI('refresh','POST',{force,trigger,...(failureRunId?{failureRunId}:{}),...(scope?{scope}:{}),...(restart?{restart:true}:{})})).task;let current=task,polls=0;
    accepted=true;
    poolUpdateCard?.panel.begin(task.started_at??task.created_at,scope,{reattach:!!existingTask,expandOnStart:userStarted});
    progressRow.hidden=false;paintDiscoveryProgress({status:'starting',scope});discoveryStopping=false;$('discovery-stop').disabled=true;
    while(['pending','running'].includes(current.status)){
      await new Promise(resolve=>setTimeout(resolve,polls<5?300:1200));
      const value=await requestJson('/api/profile/tasks?id='+encodeURIComponent(task.task_id),{headers:{'x-profile-key':key}});
      if(value.task?.task_id!==task.task_id)throw Error('discovery_task_changed');current=value.task;
      const {progress}=await discoveryAPI('progress');
      const sameTask=progress.taskId?progress.taskId===task.task_id:progress.trigger!=='scheduled';
      if(progress.runId&&sameTask){discoveryRunId=progress.runId;
        paintDiscoveryProgress(discoveryStopping&&['starting','running'].includes(progress.status)?{...progress,status:'stopping'}:progress);discoveryStopping=discoveryStopping||progress.status==='stopping';$('discovery-stop').disabled=discoveryStopping;
        const batch=progress.runId+':'+(progress.committedBatches??[progress.processed,progress.added,progress.updated].join(':'));
        const metricBatch=batch+':'+poolMetricQuery(metricParams());
        // Both reads follow durable commits. A slow table or its filters cannot block progress or card updates.
        if(!metricRead&&lastMetricBatch!==metricBatch){
          const signal=AbortSignal.any([liveReads.signal,AbortSignal.timeout(8000)]);
          metricRead=refreshPoolMetrics(signal).then(painted=>{if(painted){lastMetricBatch=metricBatch;metricNotice?.dismiss?.();metricNotice=null;}})
            .catch(()=>{if(!liveReads.signal.aborted)metricNotice??=showResultToast('统计暂未刷新，将自动重试。',{error:true});})
            .finally(()=>{metricRead=null;});
        }
        if(!busy&&!listRead&&lastListBatch!==batch&&Date.now()-lastListAt>=2000){
          lastListAt=Date.now();const signal=AbortSignal.any([liveReads.signal,AbortSignal.timeout(12000)]);
          listRead=refresh({background:true,signal}).then(painted=>{if(painted){lastListBatch=batch;listReadNotice?.dismiss?.();listReadNotice=null;}})
            .catch(()=>{if(!liveReads.signal.aborted)listReadNotice??=showResultToast('列表暂未刷新，将自动重试。',{error:true});})
            .finally(()=>{listRead=null;});
        }
      }
      polls++;
    }
    if(current.status!=='completed')throw Error('discovery_task_failed');
    liveReads.abort();completedResult=current.result.discovery;discoveryFeedback(completedResult);
    if(completedResult.status==='no_retryable_failures'){
      poolUpdateCard.setHistory(discoveryState.poolUpdateHistory,{settled:true});
      return;
    }
    const signal=AbortSignal.timeout(12000);
    let refreshFinalList=false;
    const finalCounts=refreshPoolMetrics(signal)
      .then(painted=>{refreshFinalList=painted;if(!painted&&!busy)return refresh({background:true,signal});})
      .catch(()=>refresh({signal}));
    [discoveryState]=await Promise.all([discoveryAPI('preferences'),finalCounts]);
    poolUpdateCard.panel.setRuns(discoveryState.failureRuns);
    poolUpdateCard?.setHistory(discoveryState.poolUpdateHistory,{settled:true});
    if(refreshFinalList&&!busy)void refresh({background:true,signal:AbortSignal.timeout(12000)})
      .catch(()=>showResultToast('列表暂未刷新，可重新读取。',{error:true}));
  }catch(error){
    if(!accepted){
      $('discovery-feedback').textContent=error.message==='task_in_progress'?'另一次岗位获取正在进行，请完成后再试。':'未能开始获取，请重试。';
      return;
    }
    if(completedResult){paintDiscoveryProgress(discoveryResultProgress(completedResult));$('discovery-feedback').textContent='更新结果已保存，部分统计尚未读取完成，请重新读取。';}else{paintDiscoveryProgress({...lastProgress,status:'failed'});if(!lastProgress?.committedBatches)poolUpdateCard.invalidateComparison();$('discovery-feedback').textContent='获取未完成，原有岗位和偏好仍保留，请稍后重试。';}}
  finally{liveReads.abort();metricNotice?.dismiss?.();listReadNotice?.dismiss?.();discoveryBusy=false;discoveryRunId=null;$('discovery-preferences').setAttribute('aria-busy','false');setPoolFetchDisabled(false);poolUpdateCard.setCollectionDisabled(false);}
}
async function loadDiscovery(){
  const read=++metricReadSequence;
  discoveryState=await discoveryAPI('preferences');if(discoveryBusy)return;
  paintAnnouncementCount(discoveryState.announcementCount,read);
  const preferences=discoveryState.preferences;
  poolUpdateCard?.setHistory(discoveryState.poolUpdateHistory);
  poolUpdateCard.panel.setRuntime(discoveryState.poolRuntimeId);
  poolUpdateCard.panel.setRuns(discoveryState.failureRuns);
  const taskState=await requestJson('/api/profile/tasks?scope=collection',{headers:{'x-profile-key':key}}).catch(()=>null),task=taskState?.task;
  const active=['pending','running'].includes(task?.status),last=discoveryState.lastResult,progress=discoveryState.poolProgress;
  const result=task?.result?.discovery;
  if(progress?.runId&&!progress.requestedSourceId&&progress.runId===result?.runId)discoveryFeedback(result,{historical:true});
  else if(progress?.runId&&!progress.requestedSourceId&&progress.runId===last?.runId)discoveryFeedback(last,{historical:true});
  else if(progress?.runId&&!progress.requestedSourceId&&!['starting','running','stopping'].includes(progress.status))paintDiscoveryProgress(progress,{historical:true});
  else if(last?.runId&&!last.requestedSourceId)discoveryFeedback(last,{historical:true});
  else paintDiscoveryProgress({status:'idle'});
  poolUpdateCard.setCollectionDisabled(false);
  setPoolFetchDisabled(false);
  if(active&&task.task_type==='/api/profile/opportunity-discovery/refresh'&&!task.input?.sourceId)void discover(false,task);
  else if(!assistantVisit&&!tutorialPreview&&taskState&&!active&&preferences.enabled&&last?.status!=='stopped'&&!(last?.trigger==='manual'&&['partial','failed'].includes(last.status)))void discover(false,null,'automatic');
}
const jobCapInput=$('discovery-max-jobs');
const saveJobCap=autoSaveSetting(()=>jobCapInput.validity.valid?(jobCapInput.value===''?null:jobCapInput.valueAsNumber):undefined,
 async maxNewJobs=>{const {state}=await discoveryAPI('preferences','PATCH',{maxNewJobs});discoveryState={...discoveryState,preferences:state.preferences};},
 ()=>showResultToast('采集设置未保存，请重试。',{error:true}));
let jobCapWrite=Promise.resolve();
const commitCap=()=>{jobCapWrite=saveJobCap.commit();};
$('discovery-cancel').onclick=()=>poolUpdateCard.closeSettings();
jobCapInput.onchange=commitCap;
preferencePanel.addEventListener('beforetoggle',event=>{if(event.newState==='closed')commitCap();});
$('discovery-preferences').onsubmit=event=>{
 event.preventDefault();if(!jobCapInput.reportValidity())return;commitCap();poolUpdateCard.closeSettings();
};
$('discovery-refresh').onclick=()=>{void discover(true);};
const poolStopControl=$('discovery-stop');poolStopControl.onclick=async event=>{
  // Only native pointer/keyboard activation of this control may stop the task.
  // Navigation, another button's callback, or a synthetic .click() is not intent.
  if(!event?.isTrusted||event.currentTarget!==poolStopControl||!poolStopControl.contains(event.target))return;
  if(discoveryStopping)return;
  if(!discoveryRunId){showResultToast('启动后才能停止',{status:'info'});return;}
  const beforeStop=lastProgress;discoveryStopping=true;$('discovery-stop').disabled=true;paintDiscoveryProgress({...lastProgress,status:'stopping'});
  try{await discoveryAPI('stop','POST',{runId:discoveryRunId,...(lastProgress.stopControlMetadata===true?{control:event.detail===0?'keyboard':'pointer'}:{})});if(lastProgress?.status==='stopping')$('discovery-feedback').textContent='';}
  catch{if(!discoveryBusy||lastProgress?.status!=='stopping')return;showResultToast('停止未完成，请重试。',{error:true,persistent:true});discoveryStopping=false;$('discovery-stop').disabled=false;paintDiscoveryProgress(beforeStop);}
};
const tableLayout=installPoolTableLayout({root,heading:gallery.heading,status,progressRow,pagination,onLayoutResize:sizePoolResultLayout});tableLayout.update(poolView);updatePaging();
poolMatching=installPoolMatching({key,getPreferences:()=>discoveryState?.preferences??{},
 onSelectScope(scope){
   if(scope){
     if(!params.has('matchScope'))priorMatchQuery=new URLSearchParams(params);
     return navigatePool(new URLSearchParams({matchScope:scope,sort:'matchFit',status:'all'}));
   }
   const next=priorMatchQuery??new URLSearchParams();priorMatchQuery=null;return navigatePool(next);
 },
 async onDeleteScope(scope){
   if(params.get('matchScope')===scope){
     const next=priorMatchQuery??new URLSearchParams();priorMatchQuery=null;
     return navigatePool(next,{forceRead:true});
   }
   await poolNavigation?.promise;
   if(!params.has('matchScope'))await refresh();
 },
 onRefreshScope:()=>refresh({background:true})
});
installPoolHeaderA({root,heading:gallery.heading});
poolUpdateCard=installPoolUpdateCard({root,progressRow,settingsPanel:preferencePanel,
 onSettingsOpen:()=>{jobCapInput.max=String(JOB_POOL_CAPACITY);jobCapInput.value=saveJobCap.current(discoveryState?.preferences.maxNewJobs??null)??'';},
 onRestart:()=>void discover(true,null,'manual',undefined,{restart:true}),
 onRetryFailed:failureRunId=>{if(!discoveryState?.preferences.enabled){showResultToast('采集尚未启用，请先获取岗位。',{status:'info'});return;}void discover(true,null,'manual','failed',{failureRunId});}});
poolUpdateCard.element.addEventListener('workbench-notification-in-view',()=>{
 if(!discoveryBusy)void refresh({background:true}).catch(()=>{});
});
importWizard=createImportWizard({task:importTask,importPanel,manualPanel,manualForm:form,sourceEntry,entryTabs,footer:importFooter,manualSubmit:submitImport,batchPanel,sourcePreview:$('source-preview'),sourceSave:$('source-save'),sourceExisting,fallback:importFallback,chooseMode:entryMode});importBaseline=manualDraft();linkBaseline=linkDraft();$('pool-add').onclick=()=>importWizard.start();
updateComparisonSelection();await load();if(location.hash==='#add-job')reveal($('opportunity-title'));
