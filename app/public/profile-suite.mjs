import {organizationButton} from './profile-organization.mjs';
import {confirmAction,unsavedChanges,emptyState,fieldStack} from './ui-surfaces.mjs';
import {createDrawer,drawerFormAction} from './workbench-drawer.mjs';
const $=id=>document.getElementById(id);
const n=(parent,tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;parent?.append(e);return e;};
const button=(parent,text,run,cls='secondary')=>{const b=n(parent,'button',text,cls.includes('secondary')?cls:cls+' secondary');b.type='button';b.onclick=run;return b;};
const link=(parent,text,href)=>{const a=n(parent,'a',text,'suite-link workbench-text-link');a.href=href;return a;};

// Move the real controls, keeping their IDs, handlers and API contracts intact.
export function installProfileSuite({personal,openExperience,refresh,resetPersonal,isBusy,saveSkills}){
 const main=document.querySelector('main');main.classList.add('suite-page','suite-data',personal?'suite-personal':'suite-profile');
 const heading=main.querySelector('h1');heading.textContent=personal?'个人资料':'我的经历';document.title=heading.textContent+' · 求职工作台';

 main.querySelector('.eyebrow')?.remove();
 const drawers=new Map();let query='',kind='',personalDrawer,personalBoundForm;
 function personalFooter(){const form=$('profile-personal-information').querySelector('form');if(!personalDrawer||!form||personalBoundForm===form)return;personalBoundForm=form;fieldStack(form);drawerFormAction(personalDrawer,form,form.querySelector('button[type=submit]'));personalDrawer.footer.querySelector('[data-form-primary]').classList.add('primary');if(form.dataset.dirty!=='true')personalDrawer.markFormSaved(form);}
 const experienceGroup=kind=>({organization:'other',campus:'other'}[kind]??kind);
 const visibleExperiences=profile=>{const q=query.trim().toLowerCase();return profile.experiences.filter(e=>(!kind||experienceGroup(e.kind)===experienceGroup(kind))&&(!q||(e.title+' '+profile.evidence.filter(f=>f.experienceId===e.id&&f.state!=='inactive').map(f=>f.text).join(' ')).toLowerCase().includes(q)));};
 let categories,categoryAll,adjacent,selectedExperienceId=null,personalEntry,initialPersonal=new URLSearchParams(location.search).get('panel')==='personal';
 const parking=n(document.body,'div');parking.hidden=true;
 const surface=(key,title,panel,{wide=false}={})=>{
   if(!panel.isConnected)parking.append(panel);
   const feedback=n(null,'p','');feedback.role='status';
   const drawer=createDrawer(title,()=>{},feedback,{unsavedCopyId:({'personal':'P116','source':'P117','import':'P118','experience':'P140','skill':'P141','certificate':'P142','exceptions':'P143'})[key]??'P116',centered:!wide,contextTools:true,saveOnClose:false,preserveScroll:true,canClose:()=>!isBusy()});
   drawer.dialog.id='profile-suite-'+key;drawer.dialog.classList.add('suite-data-dialog');if(wide)drawer.dialog.classList.add('suite-wide-drawer');
   const open=()=>{for(const f of panel.querySelectorAll('form'))fieldStack(f);panel.hidden=false;if(panel.tagName==='DETAILS')panel.open=true;drawer.open(panel,title);};
   drawers.set(key,{...drawer,panel,feedback,open});return drawers.get(key);
 };
 const source=$('profile-resume-source'),archive=$('profile-restore').closest('details'),archivePanel=n(null,'section');archivePanel.append(archive,$('profile-delete'));
 const sourceView=surface('source','当前简历来源',source,{wide:true}),archiveView=surface('archive','档案数据管理',archivePanel);
 archive.open=true;
 const importView=surface('import','导入简历与原文核对',$('profile-import'),{wide:true});
 for(const card of $('profile-import').querySelectorAll('.input-card'))fieldStack(card);
 fieldStack(source);
 $('profile-add-experience').closest('section').hidden=true;
 const add=surface('experience','新增经历',$('profile-add-experience'));
 const newExperienceForm=$('profile-experience-form');newExperienceForm.classList.add('suite-new-experience');add.panel.querySelector(':scope>summary').hidden=true;
 if(!$('profile-experience-kind').querySelector('option[value=competition]'))$('profile-experience-kind').add(new Option('竞赛','competition'));
 for(const id of ['profile-experience-title','profile-experience-kind']){const input=$(id),label=newExperienceForm.querySelector('label[for="'+id+'"]');label.append(input);}
 for(const [field,title,example]of [['institution','学校 / 公司 / 组织','例如：某大学 / 某科技有限公司'],['role','角色 / 职位','例如：项目负责人 / 产品运营实习生'],['major','专业（教育）','例如：电子信息科学与技术'],['degree','学历（教育）','例如：本科'],['start','开始年月',''],['end','结束年月','']]){const label=n(null,'label',title),input=n(label,'input');input.dataset.experienceDetail=field;input.setAttribute('aria-label',title);if(['start','end'].includes(field))input.type='month';else input.placeholder=example;newExperienceForm.querySelector('button[type=submit],button:not([type])').before(label);}
 const paintExperienceType=()=>{const education=$('profile-experience-kind').value==='education';for(const input of newExperienceForm.querySelectorAll('[data-experience-detail]'))if(['major','degree'].includes(input.dataset.experienceDetail)){input.closest('label').hidden=!education;input.disabled=!education;}};newExperienceForm.querySelector('#profile-experience-kind').addEventListener('change',paintExperienceType);newExperienceForm.addEventListener('reset',()=>queueMicrotask(paintExperienceType));paintExperienceType();
 const skillPanel=n(null,'section'),skillForm=n(skillPanel,'form'),skillLabel=n(skillForm,'label','技能与工具（每行一项）'),skillText=n(skillLabel,'textarea');skillText.setAttribute('aria-label','技能与工具');skillText.rows=8;skillText.maxLength=10000;skillForm.onsubmit=async event=>{event.preventDefault();if(isBusy()||skillSave.disabled||!skillForm.reportValidity())return;const names=skillText.value.split(/\r?\n/).map(v=>v.trim()).filter(Boolean);skillText.disabled=true;skillSave.disabled=true;try{await saveSkills(names);}finally{skillText.disabled=false;paintSkillSave();}};const linkedSkill=n(skillPanel,'details');n(linkedSkill,'summary','添加有经历依据的技能');linkedSkill.append($('profile-skill-form'));const skill=surface('skill','技能与工具',skillPanel);
 const certificatePanel=n(null,'section'),certificate=surface('certificate','新增证书或荣誉',certificatePanel);
 for(const panel of [add.panel,skillPanel,certificatePanel])panel.classList.add('suite-simple-form');
 const retry=$('profile-task-retry'),retryAnchor=document.createComment('task retry origin');retry.before(retryAnchor);
 for(const d of drawers.values())d.dialog.addEventListener('close',()=>{if(!d.dialog.open&&d.dialog.contains(retry)&&retryAnchor.isConnected)retryAnchor.after(retry);});
 $('profile-import').querySelector('.notice p').textContent='整理会将已核对的简历原文发送给当前 AI 服务，可能产生费用。可先移除无关的联系方式、住址和证件信息；手动录入不调用 AI。';
 const statusObserver=new MutationObserver(records=>{
   const top=[...drawers.values()].find(d=>d.dialog.open);if(!top||top===personalDrawer)return;
   const source=[$('profile-status'),$('profile-experience-status')].find(n=>n.contains(records.at(-1)?.target));
   if(source)top.feedback.textContent=top.body.contains(source)?'':source.textContent;
 });
 for(const id of ['profile-status','profile-experience-status'])statusObserver.observe($(id),{childList:true,subtree:true,characterData:true});
 add.dialog.querySelector('.drawer-footer').append(button(null,'保存经历',()=>$('profile-experience-form').requestSubmit(),'suite-primary'));
 const skillSave=button(null,'保存技能',()=>skillForm.requestSubmit(),'suite-primary');skill.footer.append(skillSave);function paintSkillSave(){const names=skillText.value.split(/\r?\n/).map(v=>v.trim()).filter(Boolean);skillText.setCustomValidity(names.length>200||names.some(n=>n.length>200)?'最多200项技能，每项最多200字。':'');skillSave.disabled=isBusy()||JSON.stringify(names)===JSON.stringify((lastProfile?.skills??[]).map(s=>s.name));}skillText.oninput=paintSkillSave;document.addEventListener('profile-action-finished',paintSkillSave);
 certificate.footer.append(button(null,'新增证书或荣誉',()=>certificatePanel.querySelector('form')?.requestSubmit(),'suite-primary'));
 function show(d){d.feedback.textContent='';if(d===skill){skillText.value=(lastProfile?.skills??[]).map(s=>s.name).join('\n');paintSkillSave();}d.open();}
 const importResume=()=>show(profileHasContent()?sourceView:importView);
 let lastProfile,initialTask=new URLSearchParams(location.search).get('panel');
 const profileHasContent=()=>!!(lastProfile?.resumeText||lastProfile?.experiences.length);
 const tools=n(null,'div',undefined,'suite-page-tools');
 if(!personal){
   const pageHead=n(null,'div',undefined,'page-head');$('profile-dashboard').before(pageHead);n(pageHead,'p','保留原文与事实，供不同简历按需引用。');tools.className='page-tools';pageHead.append(tools);
   button(tools,'粘贴简历',importResume,'small');organizationButton(importView.header);button(tools,'添加经历',()=>show(add),'secondary small').id='profile-add-experience-open';
   const layout=n(null,'div',undefined,'evidence-layout workspace-fill'),list=n(layout,'section',undefined,'evidence-main'),aside=n(layout,'aside',undefined,'evidence-side');pageHead.after(layout);
   categories=n(list,'nav',undefined,'experience-filters');categories.setAttribute('aria-label','经历分类');categoryAll=n(categories,'span');list.append($('profile-experiences'));$('profile-experiences').className='evidence-list';
   const personalPanel=n(aside,'section',undefined,'panel'),ph=n(personalPanel,'header',undefined,'panel-head');n(ph,'h2','个人资料');const pb=n(personalPanel,'div',undefined,'panel-body');n(pb,'p','联系方式和意向可单独填写。','muted');
   const personalBody=n(null,'section',undefined,'profile-personal-stack');personalBody.append($('profile-personal-information'),$('profile-personal-status'));const personalView=surface('personal','个人资料',personalBody);personalDrawer=personalView;const personalStatus=$('profile-personal-status');personalStatus.hidden=true;new MutationObserver(()=>{if(personalView.dialog.open)personalView.feedback.textContent=personalStatus.textContent;}).observe(personalStatus,{childList:true,subtree:true,characterData:true});personalEntry=button(pb,'填写个人资料',()=>{const form=$('profile-personal-information').querySelector('form');personalBoundForm=null;personalFooter();if(form)for(const label of form.querySelectorAll(':scope>label')){const control=label.nextElementSibling;if(control?.matches('input,select,textarea'))label.append(control);}show(personalView);},'small');
   const skills=n(aside,'section',undefined,'panel section-space'),sh=n(skills,'header',undefined,'panel-head');n(sh,'h2','技能与工具');const sb=n(skills,'div',undefined,'panel-body');sb.append($('profile-skills'));const sa=n(sb,'div',undefined,'row wrap section-space');button(sa,'编辑技能',()=>show(skill),'small');button(sa,'核对原文',importResume,'small');
   const cert=n(aside,'section',undefined,'panel section-space');cert.id='v3-certificate-panel';const ch=n(cert,'header',undefined,'panel-head');n(ch,'h2','证书与荣誉');const cb=n(cert,'div',undefined,'panel-body');cb.append($('profile-certificates'));button(cb,'添加证书',()=>show(certificate),'small');
   button(personalBody,'添加证书或荣誉',()=>show(certificate),'small');const low=n(personalBody,'div',undefined,'row wrap section-space');button(low,'待核对',()=>show(exceptions),'small');button(low,'档案管理',()=>show(archiveView),'small');
   const exceptionBody=n(null,'section');exceptionBody.append($('profile-exceptions'));const exceptions=surface('exceptions','待核对事项',exceptionBody);
   $('profile-summary-grid').hidden=true;$('profile-dashboard').querySelector('.profile-heading').hidden=true;
   list.addEventListener('click',event=>{const card=event.target.closest('[data-experience-id]');if(!card||event.target.closest('button,a,input,textarea,select')||getSelection()?.toString())return;selectedExperienceId=card.dataset.experienceId;document.dispatchEvent(new CustomEvent('workbench-agent-context',{detail:{experienceId:selectedExperienceId}}));openExperience(selectedExperienceId);});
   list.addEventListener('keydown',event=>{const card=event.target.closest('[data-experience-id]');if(event.target!==card||!['Enter',' '].includes(event.key))return;event.preventDefault();card.click();});
 }else{
   const page=$('profile-personal-page'),resumeEntry=page.firstElementChild,strip=n(null,'div',undefined,'suite-personal-intro');
   const title=n(strip,'div');n(title,'strong','共享基础资料，供新简历复用');n(title,'p','历史版本与投递快照独立保留。');strip.append(resumeEntry.querySelector('a'));resumeEntry.remove();page.prepend(strip);
   const layout=n(page,'div',undefined,'suite-personal-layout'),left=n(layout,'section',undefined,'suite-data-panel suite-personal-main'),aside=n(layout,'aside',undefined,'suite-stack');
   n(left,'h2','个人信息');left.append($('profile-personal-information'),$('profile-personal-status'));
   const education=n(aside,'section',undefined,'suite-data-panel');education.id='suite-education';
   const cert=n(aside,'section',undefined,'suite-data-panel'),ch=n(cert,'div',undefined,'suite-section-heading');n(ch,'h2','证书与荣誉');button(ch,'新增',()=>show(certificate),'suite-text');cert.append($('profile-certificates'));
   const original=n(aside,'section',undefined,'suite-data-panel');n(original,'h2','原始资料与档案');const row=n(original,'div',undefined,'actions');button(row,'当前简历来源',()=>show(sourceView));button(row,'导出 / 恢复',()=>show(archiveView),'suite-text');
   for(const section of [...page.children])if(section!==strip&&section!==layout)section.hidden=true;
 }
 const refreshPersonal=profile=>{
   const form=$('profile-personal-information').querySelector('form');if(!form)return;
   for(const label of form.querySelectorAll(':scope>label')){const control=label.nextElementSibling;if(control?.matches('input,select,textarea'))label.append(control);}
   if(!form.querySelector('.suite-personal-actions')){const row=n(form,'div',undefined,'suite-personal-actions'),save=form.querySelector('button[type=submit]');row.append(save);button(row,'取消修改',async()=>{if(form.dataset.dirty==='true'&&!await unsavedChanges({copyId:"P099",save:()=>form.requestSubmit()}))return;resetPersonal();});}
   const education=$('suite-education');education.replaceChildren();const head=n(education,'div',undefined,'suite-section-heading');n(head,'h2','教育经历');link(head,'维护经历','/profile');
   const rows=profile.experiences.filter(e=>e.kind==='education');if(!rows.length)n(education,'p','尚未填写教育经历。','hint');
   for(const e of rows){const row=n(education,'article',undefined,'suite-education-row');row.dataset.educationId=e.id;n(row,'h3',e.resumeDetails?.institution||e.title);n(row,'p',[e.resumeDetails?.major,e.resumeDetails?.degree].filter(Boolean).join(' · '));n(row,'p',[e.resumeDetails?.start,e.resumeDetails?.end].filter(Boolean).join(' — '),'hint');button(row,'编辑教育',()=>openExperience(e.id),'suite-text');}
   const certificates=$('profile-certificates'),newForm=certificates.querySelector('form');if(newForm)certificatePanel.replaceChildren(newForm);
   if(!profile.certificates?.length)n(certificates,'p','尚未添加证书或荣誉。','hint');
 };
 function paintAdjacent(){if(!lastProfile||personal)return;if(personalDrawer?.dialog.open)personalFooter();const certificateForm=$('profile-certificates').querySelector('form');if(certificateForm)certificatePanel.replaceChildren(certificateForm);const list=$('profile-experiences');
  const certificates=$('profile-certificates'),certSection=$('v3-certificate-panel');certSection.hidden=true;
  for(const old of list.querySelectorAll('.experience-certificate-list,.certificate-empty-action'))old.remove();
  if(!kind||kind==='certificate'){if(kind==='certificate'||!lastProfile.experiences.length)list.replaceChildren();if((lastProfile.certificates??[]).length){const group=n(list,'section',undefined,'experience-certificate-list');n(group,'h3','证书与荣誉');for(const item of lastProfile.certificates??[]){const card=n(group,'article',undefined,'list-row'),copy=n(card,'div',undefined,'grow');n(copy,'h3',item.name);n(copy,'p',[item.issuer,item.date].filter(Boolean).join(' · '),'muted');if(item.description)n(copy,'p',item.description);button(card,'删除',()=>certificates.querySelector('[data-certificate-id="'+CSS.escape(item.id)+'"] button')?.click(),'small');}}else if(kind==='certificate'){emptyState(list,{title:'还没有证书或荣誉',icon:'profile',primary:{label:'添加证书',onClick:()=>show(certificate)}});}if(kind==='certificate'&&(lastProfile.certificates??[]).length)button(list,'添加证书',()=>show(certificate),'primary small certificate-empty-action');}if(!kind&&!lastProfile.experiences.length&&!(lastProfile.certificates??[]).length)emptyState(list,{title:'还没有保存经历',description:'可以先记录一件自己做过的事。',icon:'profile',primary:{label:'添加经历',onClick:()=>show(add)}});
  for(const c of list.querySelectorAll('[data-experience-id]')){c.classList.add('list-row','tap-surface');c.tabIndex=0;c.role='button';c.setAttribute('aria-label','查看'+(c.querySelector('h3')?.textContent??'经历'));const kind=c.querySelector('.suite-kind');if(kind){kind.classList.add('badge');kind.setAttribute('aria-hidden','true');const paths={education:'M3 9l9-6 9 6-9 6zM6 12v6h12v-6',work:'M3 7h18v14H3zM8 7V3h8v4M3 12h18',internship:'M3 7h18v14H3zM8 7V3h8v4M3 12h18',project:'M3 7h7l2 2h9v12H3zM3 7V3h7l2 4',competition:'M8 3h8v7a4 4 0 0 1-8 0zM8 5H4v3a4 4 0 0 0 4 4M16 5h4v3a4 4 0 0 1-4 4M12 14v6M8 21h8'};kind.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+(paths[c.dataset.kind]??'M5 3h14v18H5zM8 8h8M8 12h8M8 16h5')+'" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';}c.querySelector('.suite-experience-copy')?.classList.add('grow');}}

 return {
   filter(profile){lastProfile=profile;queueMicrotask(paintAdjacent);return visibleExperiences(profile);},
   render(profile){lastProfile=profile;if(['experience','import'].includes(initialTask)){const task=initialTask;initialTask=null;queueMicrotask(()=>show(task==='experience'?add:profileHasContent()?sourceView:importView));}if(initialPersonal&&personalEntry){initialPersonal=false;queueMicrotask(()=>personalEntry.click());}if(personal&&profile)refreshPersonal(profile);if(categories&&profile){categories.replaceChildren(categoryAll);categoryAll.replaceChildren();const all=button(categoryAll,'全部 '+(profile.experiences.length+(profile.certificates??[]).length),()=>{kind='';refresh();this.render(lastProfile);});all.setAttribute('aria-pressed',String(!kind));for(const [key,title,color]of [['education','教育','#315db8'],['work','工作','#287a5a'],['project','项目','#7356aa'],['internship','实习','#526780'],['competition','竞赛','#86572e'],['certificate','证书','#86572e'],['other','其他','#526780']]){const count=key==='certificate'?(profile.certificates??[]).length:profile.experiences.filter(e=>experienceGroup(e.kind)===key).length,b=button(categories,title+' '+count,()=>{kind=key;refresh();this.render(lastProfile);});b.style.setProperty('--category-color',color);b.dataset.category=key;b.setAttribute('aria-pressed',String(experienceGroup(kind)===key));b.classList.add('small');}queueMicrotask(paintAdjacent);}},
   addExperience(){show(add);},
   focusEducation(id){if(!personal)return false;const row=[...$('suite-education').querySelectorAll('[data-education-id]')].find(e=>e.dataset.educationId===id);const target=row?.querySelector('button')??$('suite-education').querySelector('a');target?.focus({preventScroll:true});return true;},
   recover(task){const d=task.task_type==='/api/profile/import'?importView:task.task_type==='/api/profile/replace-resume'?sourceView:null;if(!d)return;if(!d.dialog.open)show(d);d.feedback.textContent=$('profile-status').textContent;if(!retry.hidden)d.footer.append(retry);},
   committed(operation,profile){if(operation==='add_skill'){const names=skillText.value.split(/\r?\n/).map(v=>v.trim()).filter(Boolean),old=lastProfile?.skills??[],pending=JSON.stringify(names)!==JSON.stringify(old.map(s=>s.name));if(pending){const existing=new Set(names.map(v=>v.toLocaleLowerCase()));for(const item of profile.skills.filter(s=>!old.some(o=>o.id===s.id)))if(!existing.has(item.name.toLocaleLowerCase())){skillText.value+=(skillText.value&&!skillText.value.endsWith('\n')?'\n':'')+item.name;existing.add(item.name.toLocaleLowerCase());}}else{skillText.value=profile.skills.map(s=>s.name).join('\n');skill.markFormSaved(skillForm);}skill.markFormSaved($('profile-skill-form'));lastProfile=profile;paintSkillSave();return;}const target={add_experience:add,add_skill:skill,set_skills:skill,add_certificate:certificate,replace_resume:sourceView,import:importView}[operation];target?.close();},
   close(){for(const d of drawers.values())d.close();},
   error(text){for(const d of drawers.values())if(d.dialog.open){d.feedback.textContent=[...d.body.querySelectorAll('[role=status]')].some(n=>n!==d.feedback&&n.textContent===text)?'':text;if(!retry.hidden)d.footer.append(retry);}},
 };
}
