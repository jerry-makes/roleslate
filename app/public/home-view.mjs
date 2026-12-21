import {pageState} from './session-navigation.mjs';
import {showReadPlaceholder} from './read-state.mjs';
import {updateTourInventory} from './product-tour-examples.mjs';

import {removeSurface} from './surface-motion.mjs';
import {scheduleForm} from './calendar-client.mjs';
import {createDrawer} from './workbench-drawer.mjs';
import {requestJson,checkedProfileKey} from './request-json.mjs';
import {homeStages,homeLimits,projectHome} from './home-data.mjs';
const node=(parent,tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;parent?.append(n);return n;};
const icons={compass:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M16 8l-3 5-5 3 3-5z',resume:'M5 3h10l4 4v14H5ZM14 3v5h5M8 12h8M8 16h6',job:'M3 7h18v14H3zM8 7V3h8v4M3 12h18',arrow:'M5 12h14M14 7l5 5-5 5',close:'m6 6 12 12M18 6 6 18'};
function icon(parent,key){const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('class','icon');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');const p=document.createElementNS(s.namespaceURI,'path');p.setAttribute('d',icons[key]);s.append(p);parent.append(s);return s;}
const jobStart='/opportunities#new',resumeStart='/resume#new-resume';
const link=(parent,text,href,cls='home-action')=>{const a=node(parent,'a',text,cls);a.href=href;return a;};
export async function renderHome(root,get){
 const profileKey=localStorage.getItem('career-profile-local-key');
 const currentFilter=root.homeView?.filter;
 root.homeView?.dispose();let disposed=false,opener,openerKey,detail;
 const remembered=pageState('overview',()=>({filter}));
 let filter=currentFilter??remembered.filter??'all';
 const endpoints={career:'/api/profile/career',profile:'/api/profile',resumes:'/api/profile/resumes',workbench:'/api/profile/workbench'},values={},state={},versions={};
 root.className='home-overview';root.replaceChildren();
 const header=document.querySelector('.content.page>header');if(header)header.hidden=true;
 
 const valid=()=>!disposed&&root.isConnected;
 const openButton=(parent,text,key,cls='')=>{const b=node(parent,'button',text,cls);b.type='button';b.dataset.homeOpen=key;b.onclick=()=>open(key,b);return b;};
 function empty(parent,title,text,cta,href){const box=node(parent,'div',undefined,'empty compact-empty');icon(node(box,'span',undefined,'empty-icon'),'compass');node(box,'h3',title);if(text)node(box,'p',text);if(cta)link(box,cta,href,'home-action secondary');}
 function unavailable(parent,key){if(state[key]==='loading'){showReadPlaceholder(node(parent,'p','','home-loading'),'正在读取…');return;}const box=node(parent,'div',undefined,'home-read-error');node(box,'p','暂时无法读取','status').role='status';const retry=node(box,'button','重新读取');retry.type='button';retry.onclick=()=>void read(key);}
 const row=(parent,heading,text)=>{const r=node(parent,'div',undefined,'dialog-row'),copy=node(r,'div',undefined,'grow');node(copy,'h3',heading);node(copy,'p',text||'未说明');return r;};
 function block(parent,title,key,cta,href){const section=node(parent,'section',undefined,'surface');section.dataset.block=key;const head=node(section,'div',undefined,'section-head');node(head,'h3',title);const actions=node(head,'div',undefined,'row');if(cta)link(actions,cta,href);return section;}
 function more(parent,items,key,unit){if(items.length<=homeLimits[key])return;const foot=node(parent,'div',undefined,'collection-more');openButton(foot,'查看全部 '+items.length+' '+unit,key);}
 function mailExcerpt(text,limit){
  const clean=String(text??'').split(/\r?\n/).filter(line=>!/^\s*(?:>|发件人[:：]|收件人[:：]|From:|To:|On .+ wrote:)/i.test(line)).join(' ')
   .replace(/(?:https?:\/\/|www\.)[^\s<>，。；！？]+/gi,'').replace(/<?[\w.!#$%&'*+/=?^_`{|}~-]+@[\w.-]+\.[a-z]{2,}>?/gi,'')
   .replace(/(?:^|\s)["'“”‘’]+(?=\s|$)/g,' ').replace(/\s+/g,' ').trim();
  const chars=Array.from(clean);return chars.length>limit?chars.slice(0,limit-1).join('').trimEnd()+'…':clean;
 }
 function draw(){
  if(!valid())return;const focus=document.activeElement?.dataset.homeFilter,data=projectHome(values),scroller=document.getElementById('main-scroll'),top=scroller?.scrollTop??0;
  const firstSteps=data.jobs?.length===0&&data.resumes?.length===0;
  const needsExperience=data.experiences?.length===0;
  root.replaceChildren();root.toggleAttribute('data-first-steps',firstSteps);root.setAttribute('aria-busy',String(Object.values(state).some(s=>s==='loading')));
  const intro=node(root,'header',undefined,'overview-intro');node(intro,'h2','你的求职全景');link(intro,'进入会话中心','/assistant');
  if(firstSteps||needsExperience){
   const start=node(root,'section',undefined,'surface home-first-steps');
   const copy=node(start,'div',undefined,'home-first-steps-copy');node(copy,'h3',needsExperience?'先填写一段经历':'从这里开始');node(copy,'p',needsExperience?'先到「我的经历」保存一段实习、项目或工作经历，探索方向和 AI 智能匹配才有依据。':'先记录一个感兴趣的岗位，或创建一份简历。');
   const actions=node(start,'div',undefined,'home-first-steps-actions');
   const steps=needsExperience?[['去填写经历','/profile','compass','primary'],['浏览岗位池','/opportunities','job','secondary']]:[['添加岗位',jobStart,'job','primary'],['新建简历',resumeStart,'resume','secondary']];
   for(const [label,href,key,style] of steps){
    const action=link(actions,'',href,'home-action '+style);icon(action,key);node(action,'span',label);
   }
  }
  const stats=node(root,'div',undefined,'overview-stats');for(const [key,value,label]of [['jobs',data.jobs?.length,'跟进岗位'],['events',data.events?.length,'近期安排'],['mail',data.mail===null?undefined:!data.mailConnected&&!data.mail.length?undefined:data.mail.length,data.mail!==null&&!data.mailConnected&&!data.mail.length?'邮箱未连接':'待处理邮件']]){const cell=node(stats,'div',undefined,'overview-stat');node(cell,'strong',value===undefined?'—':String(value)).dataset.metric=key;node(cell,'span',label);}
  const stage=node(root,'section',undefined,'surface stage-panel'),stageHead=node(stage,'div',undefined,'section-head');node(stageHead,'h3','岗位进展分布');const stageActions=node(stageHead,'div',undefined,'row');
  function filterButton(parent,label,key,cls){const b=node(parent,'button',undefined,cls);b.type='button';b.dataset.homeFilter=key;b.setAttribute('aria-pressed',String(filter===key));b.disabled=data.jobs===null;b.onclick=()=>{filter=key;draw();root.querySelector('[data-home-filter="'+key+'"]')?.focus({preventScroll:true});};if(cls){node(b,'span',label);node(b,'strong',data.jobs===null?'—':String(data.jobs.filter(j=>j.type===key).length));}else b.textContent=label;return b;}
  if(data.closed.length)filterButton(stageActions,'已结束 '+data.closed.length,'closed');filterButton(stageActions,'全部岗位','all');const stages=node(stage,'nav',undefined,'stage-grid');stages.setAttribute('aria-label','按阶段查看岗位');for(const [key,label]of homeStages)filterButton(stages,label,key,'stage-tile');
  const columns=node(root,'div',undefined,'b-content-columns'),left=node(columns,'div',undefined,'b-left-stack'),right=node(columns,'aside',undefined,'b-right-stack');
  updateTourInventory('home',data.jobs?.length,filter==='all');
  const jobs=data.jobs===null?null:filter==='all'?data.jobs:data.jobs.filter(j=>j.type===filter),name=homeStages.find(([k])=>k===filter)?.[1]??'已结束';
  const jobPanel=block(left,filter==='all'?'跟进快照':name+'的岗位','jobs','我的岗位','/my-jobs');jobPanel.classList.add('overview-jobs');
  if(jobs===null)unavailable(jobPanel,'career');else if(!jobs.length){empty(jobPanel,data.jobs.length?'这个阶段还没有岗位':'还没有跟进岗位',null,data.jobs.length?null:(firstSteps?'查看岗位池':'添加岗位'),firstSteps?'/opportunities':jobStart);if(data.jobs.length){const reset=node(jobPanel.querySelector('.compact-empty'),'button','查看全部','secondary');reset.onclick=()=>{filter='all';draw();root.querySelector('[data-home-filter=all]').focus({preventScroll:true});};}}else{
   const head=node(jobPanel,'div',undefined,'snapshot-head');for(const text of ['岗位 / 公司','当前阶段','最近进展','操作'])node(head,'span',text);
   for(const job of jobs.slice(0,homeLimits.jobs)){const r=node(jobPanel,'article',undefined,'snapshot-row');r.dataset.item='job';const identity=node(r,'div',undefined,'job-identity');node(identity,'h4',job.title||'未命名岗位','clamp-two');node(identity,'p',(job.company||'公司未提供')+' · '+job.city,'truncate');const tag=node(r,'span',job.stage,'tag');tag.dataset.status=job.type;const next=node(r,'span',job.next,'next clamp-two');if(job.blocked)next.classList.add('home-blocked');openButton(r,'查看','job:'+job.id).setAttribute('aria-label','查看岗位 '+job.title);}
   if(jobs.length>homeLimits.jobs){const foot=node(jobPanel,'div',undefined,'collection-more');openButton(foot,'查看全部 '+jobs.length+' 个岗位',filter==='all'?'jobs':'filtered-jobs');}
  }
  const materials=block(left,'我的材料','materials','查看材料','/profile');materials.classList.add('materials-panel');
  for(const [key,label,unit,kind]of [['resumes','简历','份','resume'],['experiences','经历','段','experience']]){const items=data[key],group=node(materials,'div',undefined,'material-group');group.dataset.block=key;const caption=node(group,'span',label+' ','material-label');node(caption,'b',items===null?'—':String(key==='resumes'?items.filter(r=>r.savedAt).length:items.length));const content=node(group,'div',undefined,'material-items');if(items===null)unavailable(content,key==='resumes'?'resumes':'profile');else if(!items.length){if(key==='resumes'&&!firstSteps)link(content,'新建简历',resumeStart,'home-action secondary');else node(content,'span','还没有'+label,'inline-empty');}else{for(const item of items.slice(0,homeLimits[key])){const b=openButton(content,'',kind+':'+item.id);b.dataset.item=kind;b.setAttribute('aria-label','查看'+label+' '+(item.name||item.title));icon(b,kind==='resume'?'resume':'job');node(b,'span',(item.name||item.title)+(item.version?' · '+item.version:''),'truncate');}if(items.length>homeLimits[key])openButton(content,key==='resumes'?'查看全部':'全部 '+items.length+' '+unit,key,'material-more');}}
  const events=block(right,'近期日程','events','全部日程','/organizer');events.id='career-home-upcoming';events.classList.add('upcoming-panel');
  if(data.events===null)unavailable(events,'career');else if(!data.events.length)empty(events,'暂时没有日程');else{for(const item of data.events.slice(0,homeLimits.events)){const b=openButton(events,'','event:'+item.id,'event-row');b.dataset.item='event';const time=node(b,'span',undefined,'event-time');node(time,'strong',item.time);const date=node(time,'small'),dateValue=node(date,'time',item.fullDate??item.date);if(item.fullDate)dateValue.dateTime=item.fullDate;const copy=node(b,'span',undefined,'grow');node(copy,'strong',item.title,'clamp-two');if(item.company)node(copy,'small',item.company,'truncate');icon(b,'arrow');}more(events,data.events,'events','项日程');}
  const mails=block(right,'招聘邮件','mail','查看邮箱','/mailbox');mails.classList.add('mail-preview-panel');
  if(data.mail===null)unavailable(mails,'workbench');else if(!data.mail.length)empty(mails,data.mailConnected?'没有待处理邮件':'邮箱尚未连接');else{for(const item of data.mail.slice(0,homeLimits.mail)){const b=openButton(mails,'','message:'+item.id,'mail-row');b.dataset.item='mail';const copy=node(b,'span',undefined,'grow');node(copy,'strong',mailExcerpt(item.title,48)||'无主题邮件','truncate');node(copy,'small',mailExcerpt(item.summary,80),'clamp-two');node(b,'span',item.displayStatus,'tag amber');}more(mails,data.mail,'mail','封邮件');}
  if(focus)root.querySelector('[data-home-filter="'+focus+'"]')?.focus({preventScroll:true});if(scroller)scroller.scrollTop=top;
 }
 function ensureDetail(){if(detail)return detail;const d=node(document.body,'dialog',undefined,'home-detail-dialog');const head=node(d,'header',undefined,'dialog-head'),title=node(head,'h2');title.id='home-detail-title';d.setAttribute('aria-labelledby',title.id);const close=node(head,'button',undefined,'close-icon');close.type='button';close.setAttribute('aria-label','关闭');icon(close,'close');close.onclick=()=>d.close();const body=node(d,'section',undefined,'dialog-body');body.tabIndex=0;body.setAttribute('aria-label','完整内容');const footer=node(d,'footer',undefined,'dialog-foot');d.addEventListener('close',()=>{if(opener?.isConnected)opener.focus({preventScroll:true});else if(openerKey)root.querySelector('[data-home-open="'+CSS.escape(openerKey)+'"]')?.focus({preventScroll:true});});detail={dialog:d,title,body,footer,close};return detail;}
 async function open(key,source,step=0){
  const d=ensureDetail(),data=projectHome(values);if(!d.dialog.open){opener=source;openerKey=key;}d.requestKey=Symbol();d.body.replaceChildren();d.footer.replaceChildren();let heading='',destination,label,stepFocus;
  const list=(items,kind)=>{for(const item of items??[]){const record=node(d.body,'div',undefined,'dialog-row');record.dataset.detailItem=kind;const copy=node(record,'div',undefined,'grow');node(copy,'h3',item.title||item.name);node(copy,'p',kind==='job'?(item.company||'公司未提供')+' · '+item.city+' · '+item.stage:kind==='event'?item.date+' '+item.time+' · '+item.company:kind==='mail'?item.company:kind==='resume'?item.version+'（'+item.status+'）':item.detail);if(kind==='job')node(copy,'p',item.next);else if(kind==='mail')node(copy,'p',item.summary);const prefix={job:'job',event:'event',mail:'message',resume:'resume',experience:'experience'}[kind];openButton(record,'查看',prefix+':'+item.id);}};
  if(key.startsWith('job:')){const item=data.jobs?.find(x=>x.id===key.slice(4));if(!item)return;heading='岗位详情';row(d.body,'岗位名称',item.title);row(d.body,'公司与地点',(item.company||'公司未提供')+' · '+item.city);row(d.body,'当前阶段',item.stage);row(d.body,'当前进展',item.next);if(item.progressRecordedAt)row(d.body,'记录时间',new Date(item.progressRecordedAt).toLocaleString('zh-CN'));destination=item.href;label='管理此岗位';}
  else if(key==='jobs'||key==='filtered-jobs'){heading='我的跟进岗位';list(key==='jobs'?data.jobs:data.jobs?.filter(j=>j.type===filter),'job');destination='/my-jobs';label='打开我的岗位';}
  else if(key==='events'||key.startsWith('event:')){heading=key==='events'?'近期日程':'日程详情';const entries=key==='events'?data.events:data.events?.filter(e=>e.id===key.slice(6));if(key==='events')list(entries,'event');else for(const e of entries??[]){row(d.body,e.title,[e.date+' '+e.time,e.company].filter(Boolean).join(' · '));if(e.note)row(d.body,'安排内容',e.note);if(e.dueAt)row(d.body,'安排时间',e.dueAt.includes('T')?new Date(e.dueAt).toLocaleString('zh-CN'):e.dueAt+' 全天');}destination=key==='events'?'/organizer':entries?.[0]?.href;label=key==='events'?'打开日程':'查看或编辑日程';
    if(key!=='events'&&entries?.length&&data.events.length>1){
      const index=data.events.findIndex(e=>e.id===entries[0].id);
      const nav=node(d.footer,'div',undefined,'home-event-pager');
      const move=(label,offset)=>{
        const b=node(nav,'button',label,'secondary');b.type='button';
        const target=data.events[index+offset];b.disabled=!target;
        b.onclick=()=>{if(target)void open('event:'+target.id,source,offset);};
        return b;
      };
      const previous=move('上一项',-1);
      node(nav,'span',(index+1)+' / '+data.events.length);
      const next=move('下一项',1);
      if(step)stepFocus=step<0&&!previous.disabled||next.disabled?previous:next;
    }
    if(key==='events'){const add=node(d.footer,'button','添加日程');add.type='button';add.onclick=()=>{d.dialog.close();void addSchedule();};}}
  else if(key==='mail'||key.startsWith('message:')){heading='招聘邮件';if(key==='mail')list(data.mail,'mail');else{const item=data.mail?.find(m=>m.id===key.slice(8));if(!item)return;const text=row(d.body,item.company+'：'+item.title,item.summary).querySelector('p');text.classList.add('home-mail-body');row(d.body,'处理状态',item.displayStatus);destination=item.href;label='到邮箱处理';const requestKey=Symbol();d.requestKey=requestKey;void get('/api/profile/workbench/mail?id='+encodeURIComponent(item.id)).then(full=>{if(valid()&&d.dialog.open&&d.requestKey===requestKey)text.textContent=full.body||item.summary;}).catch(()=>{if(d.dialog.open&&d.requestKey===requestKey)node(d.body,'p','完整邮件暂时无法读取，可到邮箱重试。','status');});}destination??='/mailbox';label??='打开招聘邮箱';}
  else{heading='我的材料';const kind=key.startsWith('resume:')?'resume':key.startsWith('experience:')?'experience':null;const rs=kind==='experience'||key==='experiences'?[]:kind==='resume'?data.resumes?.filter(r=>r.id===key.slice(7)):data.resumes,xs=kind==='resume'||key==='resumes'?[]:kind==='experience'?data.experiences?.filter(x=>x.id===key.slice(11)):data.experiences;if(!kind){list(rs,'resume');list(xs,'experience');}else if(kind==='resume'){for(const r of rs??[]){row(d.body,r.name+' · '+r.version,r.status);if(r.updatedAt)row(d.body,'更新时间',new Date(r.updatedAt).toLocaleString('zh-CN'));destination=r.href;label='打开简历';}}else for(const x of xs??[]){row(d.body,x.name,x.detail);for(const fact of x.facts??[])row(d.body,'经历内容',fact.text);if(x.raw_text)row(d.body,'原始内容',x.raw_text);destination=x.href;label='管理经历';}destination??=key==='resumes'?'/resume':'/profile';label??=key==='resumes'?'打开简历制作':'打开我的经历';}
  if(key==='materials'&&(data.resumes===null||data.experiences===null))row(d.body,'部分材料暂时无法读取','请返回首页重新读取，已有内容仍保留。');
  d.title.textContent=heading;if(!d.body.children.length){const titles={events:'暂时没有日程',jobs:'还没有跟进岗位',mail:data.mailConnected?'没有待处理邮件':'邮箱尚未连接',materials:'还没有材料',resumes:'还没有简历',experiences:'还没有经历'};empty(d.body,titles[key]??'还没有内容');}if(destination)link(d.footer,label,destination);const close=node(d.footer,'button','关闭');close.type='button';close.onclick=()=>d.dialog.close();if(!d.dialog.open)d.dialog.showModal();d.body.scrollTop=0;(stepFocus??d.close).focus({preventScroll:true});
 }
 async function addSchedule(){
  let saving=false,form,baseline='',save;const snapshot=()=>form?JSON.stringify(form.readValues()):'';
  const feedback=document.createElement('p');feedback.role='status';const drawer=createDrawer('添加日程',()=>{},feedback,{unsavedCopyId:"P110",centered:true,contextTools:true,saveOnClose:false,isDirty:()=>snapshot()!==baseline,canClose:()=>!saving});drawer.dialog.classList.add('suite-schedule-editor');const panel=document.createElement('section');drawer.open(panel);drawer.dialog.addEventListener('close',()=>removeSurface(drawer.dialog),{once:true});panel.append(feedback);
  try{checkedProfileKey(profileKey);const data=await get('/api/profile/career');if(!drawer.dialog.open)return;form=scheduleForm(panel,{...data,profileKey,save:async body=>{await requestJson('/api/profile/career/edit',{method:'POST',headers:{'x-profile-key':checkedProfileKey(profileKey),'content-type':'application/json'},body:JSON.stringify(body)});baseline=snapshot();saving=false;drawer.close();document.dispatchEvent(new Event('career-data-changed'));}},async work=>{if(saving)return;saving=true;save.disabled=true;try{await work();}catch(error){feedback.textContent=error.profileChanged?error.message:'日程未保存，输入已保留，请重试。';}finally{saving=false;save.disabled=false;}});form.id='home-schedule-'+crypto.randomUUID();form.querySelector('button[type=submit]').hidden=true;save=node(drawer.footer,'button','保存安排','primary');save.type='submit';save.setAttribute('form',form.id);baseline=snapshot();}catch{feedback.textContent='无法读取安排，请关闭后重试。';}
 }
 // Several top-level reads usually complete in the same frame. Keep slow
 // sections independent without rebuilding the dashboard for every response.
 let pendingDraw;
 function showUpdates(){
  if(!Object.values(state).includes('loading')){
   cancelAnimationFrame(pendingDraw);pendingDraw=undefined;draw();
  }else pendingDraw??=requestAnimationFrame(()=>{pendingDraw=undefined;draw()});
 }
 async function read(key){const version=versions[key]=(versions[key]??0)+1;if(state[key]!=='loading'){state[key]='loading';showUpdates();}try{const value=await get(endpoints[key]);if(!valid()||versions[key]!==version)return;values[key]=value;state[key]='ready';}catch{if(!valid()||versions[key]!==version)return;delete values[key];state[key]='error';}showUpdates();}
 const refresh=()=>void Promise.all(Object.keys(endpoints).map(read));document.addEventListener('career-data-changed',refresh);document.addEventListener('profile-data-changed',refresh);
  root.homeView={get filter(){return filter;},dispose(){disposed=true;cancelAnimationFrame(pendingDraw);document.removeEventListener('career-data-changed',refresh);document.removeEventListener('profile-data-changed',refresh);if(detail){if(detail.dialog.open)detail.dialog.close();removeSurface(detail.dialog);}}};
 for(const key of Object.keys(endpoints))state[key]='loading';draw();await Promise.all(Object.keys(endpoints).map(read));if(valid())root.classList.add('home-ready');
}
