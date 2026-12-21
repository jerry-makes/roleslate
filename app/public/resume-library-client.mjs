import {highlightSearch} from './search-highlight.mjs';
import {returningToPage} from './session-navigation.mjs';
import {installRadioIndicator} from './radio-indicator.mjs';
import {tutorialPreview} from './product-tour-topics.mjs';
import {updateTourInventory} from './product-tour-examples.mjs';
import {watchActionFeedback} from './action-feedback.mjs';
import {dialogCopy} from './dialog-copy.mjs';
import {removeSurface} from './surface-motion.mjs';
import {emptyState,showResultToast,sizeConfirmation} from './ui-surfaces.mjs';
import {isResumeMother,isSavedResumeMother,resumeHasDraft} from './resume-document-state.mjs';
import {jobResumeDetailHref,readJobResumeEntry,resumeJobMatches} from './resume-edit-transition.mjs';
import {resumeScreenPreview} from './resume-screen-preview.mjs';
import {jobResumeExperiencePicker} from './job-resume-experience-picker.mjs';


import {confirmAction,unsavedChanges,anchoredPopover} from './ui-surfaces.mjs';
export function resumeHistoryRows(item,data){const rows=[...(item.versions??[])].reverse().map(v=>({id:v.id,name:'版本 '+v.revision,date:v.savedAt,version:true})),workspaces=new Set(data.jobs.filter(j=>item.jobKeys.some(key=>resumeJobMatches(j,key))).map(j=>j.workspaceId));if(item.legacySource)workspaces.add(item.legacySource==='general'?null:item.legacySource);for(const a of (data.history??[]).filter(r=>r.id===item.archiveSourceId||workspaces.has(r.workspaceId)))rows.push({id:a.id,name:a.name,date:a.createdAt??a.savedAt,version:false});return rows;}
// One list and one set of records serve both management and save-target selection.
export function createResumeLibrary({api,getDocument,isDirty,settle,onOpen,onEmpty,onMetadata,editGeneration=()=>0,onSavedWithNewEdits,status}){
  let data,active,busy=false,writingVersion=false;
  const node=(p,t,s)=>{const n=document.createElement(t);if(s!==undefined)n.textContent=s;p.append(n);return n;};
  const button=(p,s,fn)=>{const b=node(p,'button',s);b.type='button';b.className='secondary';b.onclick=fn;return b;};
  const dialog=title=>{const opener=document.activeElement,d=node(document.body,'dialog');d.className='round2-shared-dialog resume-versions-dialog resume-library-dialog';const h=node(d,'header'),heading=node(h,'h2',title);heading.id='resume-dialog-'+crypto.randomUUID();heading.title=title;d.setAttribute('aria-labelledby',heading.id);const close=button(h,'',()=>d.close());close.className='drawer-close secondary';close.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>';close.setAttribute('aria-label','关闭'+title);const body=node(d,'section');body.className='resume-versions-body';const result=node(body,'p');result.role='status';watchActionFeedback(result);const footer=node(d,'footer');button(footer,'取消',()=>d.close());d.addEventListener('close',()=>{removeSurface(d);opener?.isConnected&&opener.focus({preventScroll:true});},{once:true});d.showModal();return {d,body,result,footer};};
  const surface=location.pathname==='/resumes'?'resumes':'resume';
  function recordLibrary(library) {
    data.uninitialized=!library;
    data.library=library??{schemaVersion:1,items:[]};
    updateTourInventory(surface,data.library.items?.length,!data.legacyAvailable||!data.uninitialized);
  }
  const refresh=async()=>{
    updateTourInventory(surface,undefined);
    data=await api('/api/profile/resumes');
    recordLibrary(data.library);
    return data;
  };
  const current=()=>data?.library?.items.find(r=>r.id===active);
  const sendResult=async(input)=>{const r=await api('/api/profile/resumes',input);recordLibrary(r.library);const a=current();if(a)onMetadata(a,data);return r;};
  const send=async(input)=>(await sendResult(input)).item;
  const failure=(result,e)=>{result.textContent=({resume_revision_conflict:'该简历已在另一窗口更新。当前输入保留，请关闭后重新读取列表再保存。',resume_draft_conflict:'恢复草稿已在另一窗口变化。当前输入保留，可另存为新简历。',resume_name_required:'请输入简历名称。',resume_save_first_for_job:'请先保存这份简历，再修改关联岗位。',resume_job_not_found:'来源岗位已不存在，请返回我的岗位核对。',resume_mother_required:'请选择一份已保存的简历。',resume_mother_changed:'来源简历已更新，请重新打开并选择。',resume_fact_conflict:'来源简历中有经历与最新事实不一致。请先核对，或选其他开始方式。',resume_sources_changed:'经历已更新，请关闭后重新选择。',resume_job_material_selection_required:'请至少选择一项可带入的资料。'})[e.message]??('未完成：'+e.message);};
  async function choose(item,recover=true){active=item.id;sessionStorage.setItem('resume-current-id',active);const u=new URL(location.href);u.searchParams.set('resume',active);history.replaceState(null,'',u);onOpen(structuredClone(item),data,recover);}
  async function overwrite(item){
    await settle();
    item=data.library.items.find(r=>r.id===item.id)??item;
    return new Promise(resolve=>{const {d,body,result,footer}=dialog(dialogCopy('P127').title);d.classList.add('resume-overwrite-dialog','confirmation-surface');footer.firstElementChild.textContent=dialogCopy('P127').buttons[0];node(body,'p',dialogCopy('P127').message);const name=node(body,'strong',item.name);name.className='resume-overwrite-target';let saved=false;
      const yes=button(footer,dialogCopy('P127').buttons.at(-1),async()=>{if(busy)return;busy=true;yes.disabled=true;try{const value=await getDocument();if(!value)return;const row=await send({operation:'save',id:item.id,expectedRevision:item.revision,expectedDraftRevision:item.draft?.revision??0,confirmed:true,document:structuredClone(value)});saved=true;await choose(row,false);status('已保存“'+row.name+'”。');d.close();}catch(e){failure(result,e);}finally{busy=false;yes.disabled=false;}});yes.className='resume-danger';sizeConfirmation(d);d.addEventListener('close',()=>resolve(saved),{once:true});
    });
  }
  async function saveCurrent(){
    if(busy)return false;
    busy=true;
    try{
      await settle();
      const item=current();
      if(!item)return false;
      if(item.savedAt&&!isDirty())return true;
      const value=await getDocument();
      if(!value||active!==item.id)return false;
      const generation=editGeneration();
      writingVersion=true;
      const row=await send({operation:'save',id:item.id,expectedRevision:item.revision,expectedDraftRevision:item.draft?.revision??0,confirmed:true,document:structuredClone(value)});
      if(active!==item.id)return false;
      if(generation!==editGeneration()&&onSavedWithNewEdits){
        onSavedWithNewEdits(row);
        return false;
      }
      await choose(row,false);
      status('');showResultToast('已保存');
      return true;
    }catch(e){status(({resume_job_content_required:'至少填写一项简历内容再保存。',resume_general_copy_not_available:'已保存的岗位简历不能同时生成通用副本。'})[e.message]??('保存失败：'+e.message));return false;}
    finally{writingVersion=false;busy=false;}
  }
  async function guard(){
    if(busy)return false;
    try{if(await settle()===false)return false;}catch(e){status('草稿同步失败：'+e.message+'；当前内容仍保留。');return false;}if(!isDirty())return true;
    return new Promise(resolve=>{const {d,body,result,footer}=dialog(dialogCopy('P128').title);d.classList.add('confirmation-surface');footer.firstElementChild.textContent='继续编辑';node(body,'p',dialogCopy('P128').message);let proceed=false;
      button(footer,'放弃修改',async()=>{try{const r=current(),item=await send({operation:'discard',id:r.id,expectedRevision:r.revision,expectedDraftRevision:r.draft?.revision??0});await choose(item,false);proceed=true;d.close();}catch(e){failure(result,e);}}).className='resume-danger';
      button(footer,'保存修改',async()=>{if(await saveCurrent()){proceed=true;d.close();}}).className='resume-primary';footer.append(footer.children[1]);sizeConfirmation(d);d.addEventListener('close',()=>resolve(proceed),{once:true});
    });
  }
  async function nameResume(operation,source){
    await settle();
    const pendingSource=operation==='save_as'&&current()?.pendingJobKey?current():null;
    const {d,body,result,footer}=dialog(operation==='rename'?'重命名简历':operation==='duplicate'?'复制简历':operation==='save_as'?'另存为新简历':'新建独立简历');
    const form=node(body,'form');form.id='resume-name-'+crypto.randomUUID();form.noValidate=true;const label=node(form,'label','简历名称'),name=node(label,'input');name.required=true;name.maxLength=200;name.value=operation==='rename'?source.name:operation==='duplicate'?source.name+' 副本':'';name.placeholder='例如：杭州产品运营简历';
    let copyBindings,completed=false,nameLocks=[];
    const lockName=value=>{if(value){nameLocks=[...d.querySelectorAll('button,input,select,textarea')].map(control=>[control,control.disabled]);for(const [control]of nameLocks)control.disabled=true;}else for(const [control,disabled]of nameLocks)control.disabled=disabled;};d.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
    const destination=pendingSource?.pendingJobKey;
    if(destination!==undefined){const job=data.jobs.find(job=>resumeJobMatches(job,destination));const source=node(body,'p',job?'关联岗位：'+[job.title,job.company].filter(Boolean).join(' · '):'来源岗位已不存在，请返回我的岗位核对。');source.className='resume-create-job';form.before(source);}
    d.classList.add('resume-name-dialog');let startMode;if(operation==='create'){const options=node(form,'fieldset');options.className='resume-start-options';node(options,'legend','开始方式');for(const [value,text]of [['blank','空白简历'],['reference','参考结构']]){const l=node(options,'label');const input=node(l,'input');input.type='radio';input.name='resume-start';input.value=value;input.checked=value==='blank';const copy=node(l,'span');node(copy,'strong',value==='reference'?'参考结构（含可编辑示例）':text);}installRadioIndicator(options);startMode={get value(){return options.querySelector('input:checked')?.value??'blank';}};}
    if(operation==='duplicate'&&source.jobKeys.length){const l=node(form,'label');copyBindings=node(l,'input');copyBindings.type='checkbox';l.append('复制岗位关联');}
    const submit=button(footer,operation==='rename'?'保存名称':operation==='duplicate'?'创建副本':operation==='save_as'?'另存并编辑':'创建并编辑',async()=>{if(busy)return;if(!name.value.trim()){result.textContent='请输入简历名称。';name.focus();return;}busy=true;lockName(true);try{const value=operation==='save_as'?await getDocument():undefined;if(operation==='save_as'&&!value)return;const {item,reused}=await sendResult({operation,name:name.value,...(source?{id:source.id,expectedRevision:source.revision}:pendingSource?{id:pendingSource.id,expectedRevision:pendingSource.revision}:{}),...(operation==='save_as'?{document:value}:{}),...(operation==='create'?{template:'standard',startMode:startMode?.value??'blank',legacyReferenceIds:data.library.items.filter(row=>!row.starterMode&&localStorage.getItem('career-resume-reference:'+row.id)==='true').map(row=>row.id)}:{}),copyBindings:copyBindings?.checked===true});
      if(operation!=='rename'&&(surface==='resumes'||!reused||current()?.id!==item.id))await choose(item,!!reused);
      if(reused)showResultToast(resumeHasDraft(item)?'已打开已有草稿':('已打开已有的'+(startMode?.value==='reference'?'示例简历':'空白简历')));completed=true;status(operation==='rename'?'名称已保存。':'');d.close();}catch(e){failure(result,e);}finally{busy=false;lockName(false);}});
    submit.className='resume-primary';submit.type='submit';submit.setAttribute('form',form.id);const saveName=submit.onclick;submit.onclick=null;form.onsubmit=event=>{event.preventDefault();void saveName();};
    return new Promise(resolve=>{d.addEventListener('close',()=>resolve(completed),{once:true});name.focus();});
  }
  async function openJobVariant(target,mode,source,additionalForJob,experienceSelection){
    const name=target.title.slice(0,188)+' · 岗位简历';
    const {item,reused,linkedJobKey}=await sendResult({operation:'create',name,jobKey:target.key,jobStart:mode,...(source?{sourceResumeId:source.id,expectedSourceRevision:source.revision}:{}),...(experienceSelection?{experienceSelection}:{}),additionalForJob});
    if(linkedJobKey){location.replace(jobResumeDetailHref(linkedJobKey));return;}
    if(item.id!==active)await choose(item,!!reused);
  }
  async function prepareForJob(target,additionalForJob){
    if(!await guard())return false;
    target=await readJobResumeEntry(target.key);
    if(target.hasLinkedResume&&!additionalForJob){location.replace(jobResumeDetailHref(target.key));return;}
    if(target.pendingResumeId){
      let draft=data.library.items.find(item=>item.id===target.pendingResumeId);
      if(!draft){await refresh();draft=data.library.items.find(item=>item.id===target.pendingResumeId);}
      if(draft){if(draft.id!==active)await choose(draft);return true;}
    }
    const candidates=data.library.items.filter(item=>item.savedAt);
    const {d,body,result,footer}=dialog('准备岗位简历');
    d.classList.add('resume-name-dialog','resume-job-base-dialog');
    const identity=node(body,'div');identity.className='resume-job-picker-target';result.before(identity);
    const primary=node(identity,'div');primary.className='resume-target-primary';
    node(primary,'strong',target.title);
    node(primary,'span','目标岗位').className='resume-target-label';
    if(target.company)node(identity,'p',target.company).className='resume-target-company';
    const starts=node(body,'fieldset');starts.className='resume-start-options';
    node(starts,'legend','开始方式');
    const choices=[...(candidates.length?[['copy','用已有简历做一份']]:[]),['experience','从我的经历带入'],['blank','直接填写']];
    const copyBlock=node(body,'label','已有简历'),selection=node(copyBlock,'select');
    selection.name='source-resume';selection.setAttribute('aria-label','已有简历');
    for(const item of candidates)selection.add(new Option(item.name+'（'+versionName(item)+'）',item.id));
    if(candidates.some(item=>item.id===active))selection.value=active;
    const method=()=>starts.querySelector('input:checked')?.value;
    for(const [mode,label]of choices){
      const row=node(starts,'label'),radio=node(row,'input');
      radio.type='radio';radio.name='job-resume-start';radio.value=mode;
      const caption=node(row,'span');node(caption,'strong',label);
      if(mode==='blank'){
        radio.setAttribute('aria-label',label);
        const hint=node(caption,'small','手填内容只保存在这份简历里，不会加入“我的经历”。');
        hint.id='resume-blank-note';radio.setAttribute('aria-describedby',hint.id);
      }
    }
    const chooseMode=mode=>starts.querySelector('input[value='+mode+']');
    const picker=jobResumeExperiencePicker(body,footer,data.profile,data.availableExperiences,{
      onChange:()=>syncChoices(),
      openBlank:()=>{const blank=chooseMode('blank');blank.click();blank.focus();}
    });
    chooseMode(candidates.length?'copy':picker.hasChoices?'experience':'blank').checked=true;
    installRadioIndicator(starts);
    let complete=false;
    const apply=button(footer,'开始填写',async()=>{
      if(busy)return;
      const mode=method(),source=mode==='copy'?candidates.find(item=>item.id===selection.value):null;
      const selected=mode==='experience'?picker.state(true):null;
      if(mode==='copy'&&!source||selected&&!selected.valid)return;
      const controls=[...d.querySelectorAll('button,select,input')].map(control=>[control,control.disabled]);
      busy=true;for(const [control]of controls)control.disabled=true;
      try{await openJobVariant(target,mode,source,additionalForJob,selected?.payload);complete=true;d.close();}
      catch(e){failure(result,e);}
      finally{busy=false;for(const [control,disabled]of controls)control.disabled=disabled;}
    });
    apply.className='resume-primary';
    function syncChoices(){
      const mode=method(),fromExperience=mode==='experience';
      starts.querySelector('#resume-blank-note').hidden=mode!=='blank';
      copyBlock.hidden=mode!=='copy';selection.disabled=copyBlock.hidden;
      d.classList.toggle('job-resume-selecting',fromExperience&&picker.hasChoices);
      const {valid}=picker.state(fromExperience);
      apply.disabled=fromExperience&&!valid;
    }
    starts.addEventListener('change',()=>{result.textContent='';syncChoices();});syncChoices();
    d.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
    const heading=d.querySelector('h2');heading.tabIndex=-1;heading.focus({preventScroll:true});
    return new Promise(resolve=>d.addEventListener('close',()=>resolve(complete),{once:true}));
  }
  function versionName(item){
    if(!item.savedAt)return '未保存草稿';
    return '已保存 v'+(item.versions?.at(-1)?.revision??item.revision)+(resumeHasDraft(item)?' · 另有未保存修改':'');
  }
  async function bind(item){
    const {d,body,result,footer}=dialog('关联岗位');d.classList.add('resume-binding-dialog','resume-binding-compact');node(body,'p',item.name+' · '+versionName(item)).className='resume-binding-identity';const toolbar=node(body,'div');toolbar.className='resume-binding-toolbar';const searchLabel=node(toolbar,'label'),search=node(searchLabel,'input');searchLabel.className='resume-binding-search';searchLabel.insertAdjacentHTML('afterbegin','<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="m16 16 5 5" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>');search.type='search';search.placeholder='搜索岗位或公司';search.setAttribute('aria-label','搜索岗位');const filters=node(toolbar,'div');filters.className='resume-binding-filters';filters.role='group';filters.setAttribute('aria-label','岗位范围');let onlySelected=false,reviewChanges=false;
    const all=button(filters,'全部',()=>{onlySelected=false;reviewChanges=false;draw();}),chosen=button(filters,'已选',()=>{onlySelected=true;reviewChanges=false;draw();});
    const changes=button(filters,'',()=>{reviewChanges=!reviewChanges;draw();});const list=node(body,'div');list.className='resume-binding-list';const picks=[];
    const wasBound=job=>item.jobKeys.some(key=>resumeJobMatches(job,key));
    for(const j of [...data.jobs].sort((a,b)=>Number(wasBound(b))-Number(wasBound(a)))){const wrap=node(list,'div');wrap.className='resume-binding-option';const row=node(wrap,'label');row.className='resume-job-choice';const c=node(row,'input');c.type='checkbox';const wasLinked=wasBound(j);c.checked=wasLinked;const info=node(row,'div');const title=node(info,'strong',j.title),meta=node(info,'small',[j.company,j.location].filter(Boolean).join(' · '));const badge=node(row,'small');badge.className='resume-bound-tag';c.setAttribute('aria-label','关联 '+j.title);const full=button(wrap,'全名',()=>{const detail=dialog('岗位详情');node(detail.body,'strong',j.title).style.overflowWrap='anywhere';node(detail.body,'p',[j.company,j.location].filter(Boolean).join(' · '));detail.footer.firstElementChild.textContent='关闭';});full.className='resume-binding-full';full.setAttribute('aria-label','查看完整岗位名：'+j.title);full.hidden=true;picks.push({j,row,c,badge,wasLinked,wrap,title,meta,full});}
    const unavailableKeys=item.jobKeys.filter(key=>!picks.some(p=>resumeJobMatches(p.j,key)));
    const unavailable=unavailableKeys.map(key=>{
      const row=node(list,'div');row.className='resume-binding-option';
      const info=node(row,'div');node(info,'strong',key);node(info,'small','待解除').className='resume-bound-tag';
      row.hidden=true;return row;
    });
    const empty=node(list,'p');empty.className='resume-binding-empty';const before=JSON.stringify([...picks.filter(p=>p.wasLinked).map(p=>p.j.key),...unavailableKeys].sort()),selected=()=>picks.filter(p=>p.c.checked).map(p=>p.j.key),changed=()=>JSON.stringify(selected().sort())!==before;const cancel=footer.querySelector('button'),count=node(footer,'output');count.className='resume-binding-count';count.setAttribute('aria-live','polite');footer.prepend(count);let saved=false;
    const save=button(footer,'保存关联',async()=>{if(busy)return;const targetKeys=selected();busy=true;save.disabled=true;save.textContent='保存中…';setSaving(true);try{await settle();await send({operation:'bind',id:item.id,expectedRevision:item.revision,jobKeys:targetKeys});status('岗位关联已更新。');saved=true;d.close();}catch(e){failure(result,e);}finally{busy=false;setSaving(false);save.textContent='保存关联';if(d.open)draw();}});save.className='resume-primary';
    function setSaving(value){for(const control of [search,all,chosen,changes,cancel,d.querySelector('header>button'),...picks.map(p=>p.c)])control.disabled=value;}
    const measure=()=>{
      const visible=picks.filter(p=>!p.wrap.hidden);
      const clipped=visible.map(({title})=>title.scrollHeight>title.clientHeight+1);
      visible.forEach(({full},i)=>{full.hidden=!clipped[i];});
    };
    const sizing=new ResizeObserver(measure);sizing.observe(list);d.addEventListener('close',()=>sizing.disconnect(),{once:true});
    function draw(){let shown=0;const query=search.value.trim().toLowerCase(),n=selected().length;
      const added=picks.filter(p=>p.c.checked&&!p.wasLinked).length,removed=unavailable.length+picks.filter(p=>!p.c.checked&&p.wasLinked).length;
      changes.hidden=added+removed===0;if(changes.hidden)reviewChanges=false;
      changes.textContent='新增 '+added+' ／ 解除 '+removed;changes.setAttribute('aria-pressed',String(reviewChanges));
      search.disabled=busy||reviewChanges;
      for(const row of unavailable){row.hidden=!reviewChanges;if(!row.hidden)shown++;}
      for(const {j,row,c,badge,wasLinked,wrap,title,meta}of picks){row.dataset.selected=String(c.checked);wrap.hidden=row.hidden=reviewChanges?wasLinked===c.checked:!((!onlySelected||c.checked)&&[j.title,j.company,j.location].join(' ').toLowerCase().includes(query));badge.textContent=wasLinked?(c.checked?'已关联':'待解除'):'待关联';badge.hidden=!wasLinked&&!c.checked;if(!row.hidden){shown++;highlightSearch(title,j.title,reviewChanges?'':query);highlightSearch(meta,[j.company,j.location].filter(Boolean).join(' · '),reviewChanges?'':query);}}count.textContent='已选 '+n+' 个岗位';chosen.textContent='已选 '+n;all.setAttribute('aria-pressed',String(!reviewChanges&&!onlySelected));chosen.setAttribute('aria-pressed',String(!reviewChanges&&onlySelected));empty.textContent=shown?'':!picks.length?'还没有加入我的岗位。':onlySelected&&!n?'还未选择岗位。':'没有符合条件的岗位。';empty.hidden=shown>0;save.disabled=busy||!changed();measure();}
    search.oninput=draw;for(const {c,row}of picks)c.onchange=()=>{const hadFocus=document.activeElement===c;draw();if(hadFocus&&row.hidden)(reviewChanges?changes:onlySelected?chosen:all).focus({preventScroll:true});};if(!picks.length){const actions=node(list,'div');actions.className='resume-job-empty-actions';const a=node(actions,'a','前往岗位池');a.href='/opportunities';}const close=()=>{if(!busy)d.close();};d.querySelector('header>button').onclick=cancel.onclick=close;d.addEventListener('cancel',e=>{e.preventDefault();close();});draw();requestAnimationFrame(()=>requestAnimationFrame(()=>{if(d.open)d.style.height=Math.ceil(d.getBoundingClientRect().height)+'px';}));return new Promise(resolve=>d.addEventListener('close',()=>resolve(saved),{once:true}));
  }

  async function remove(item,{draftOnly=!item.savedAt}={}){
    let removed=false;
    const copy=draftOnly?{title:'删除草稿？',message:'删除「'+item.name+'」的未保存草稿？',buttons:['取消','删除草稿']}:dialogCopy('P129',{context:[['简历',item.name]]});
    const {d,body,result,footer}=dialog(copy.title);
    d.classList.add('resume-delete-dialog','confirmation-surface');
    footer.firstElementChild.textContent=copy.buttons[0];node(body,'p',copy.message);
    const confirm=button(footer,copy.buttons.at(-1),async()=>{
      if(busy)return;busy=true;confirm.disabled=true;
      try{
        const isCurrent=active===item.id;
        if(isCurrent)await settle();
        const snapshot=isCurrent?current():item;
        if(!snapshot||snapshot.revision!==item.revision)throw Error('resume_revision_conflict');
        if(draftOnly&&snapshot.savedAt)throw Error('resume_draft_conflict');
        await send({operation:draftOnly?'delete_draft':'delete',id:item.id,expectedRevision:item.revision,confirmed:true,
          ...(draftOnly?{expectedDraftRevision:snapshot.draft?.revision??0}:{})});
        localStorage.removeItem('career-resume-independent:'+localStorage.getItem('career-profile-local-key')+':'+item.id);
        if(sessionStorage.getItem('resume-current-id')===item.id)sessionStorage.removeItem('resume-current-id');
        if(isCurrent){
          const next=data.library.items[0];
          if(next)await choose(next);
          else{active=null;const u=new URL(location.href);u.searchParams.delete('resume');history.replaceState(history.state,'',u);onEmpty();}
        }
        removed=true;status(draftOnly?'草稿已删除。':'简历已删除。');d.close();
      }catch(e){failure(result,e);}finally{busy=false;confirm.disabled=false;}
    });
    confirm.className='resume-danger';sizeConfirmation(d);
    return new Promise(resolve=>d.addEventListener('close',()=>resolve(removed),{once:true}));
  }
  async function exportPDF(item){
    const {d,body,result,footer}=dialog('导出《'+item.name+'》为 PDF · '+versionName(item).split(' · ')[0]);result.textContent=resumeHasDraft(item)?'导出已保存内容；该简历另有未保存修改。':'正在读取已保存内容…';
    if(!item.savedAt){result.textContent='请先保存这份简历，再导出 PDF。';footer.firstElementChild.textContent='关闭';return;}
    result.textContent=resumeHasDraft(item)?'导出已保存内容；该简历另有未保存修改。':'';body.setAttribute('aria-busy','true');const reading=node(body,'span','正在读取已保存内容…');reading.className='visually-hidden';reading.role='status';const f=node(body,'iframe');f.title='简历打印预览';f.className='resume-library-print';const print=button(footer,'打印 / 保存为 PDF',()=>f.contentWindow.print());print.disabled=true;
    d.classList.add('resume-export-dialog');
    footer.firstElementChild.textContent='关闭';
    const screen=resumeScreenPreview(f,{toolbarHost:footer,panOverflow:true,initialPercent:85,onReady:()=>{print.disabled=false;reading.remove();body.removeAttribute('aria-busy');},onEscape:()=>d.close()});d.addEventListener('close',()=>screen.destroy(),{once:true});
    // Compact equivalents keep the same accessible names and tab order.
    for(const [control,path] of [
      [footer.querySelector('.resume-zoom-presets button'),'M3 5v14M21 5v14M6 12h12m-9-3-3 3 3 3m6-6 3 3-3 3'],
      [print.previousElementSibling,'M6 6l12 12M18 6 6 18'],
      [print,'M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6zM17 11h1']
    ]){
      const label=control.getAttribute('aria-label')||control.textContent;
      control.setAttribute('aria-label',label);control.title=label;
      const caption=document.createElement('span');caption.className='pdf-full-label';
      caption.append(...control.childNodes);control.append(caption);
      control.insertAdjacentHTML('beforeend','<svg class="pdf-compact-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>');
    }
    try{const response=await fetch('/api/profile/resumes?print='+encodeURIComponent(item.id),{headers:{'x-profile-key':localStorage.getItem('career-profile-local-key')}});if(!response.ok)throw Error('导出读取失败');if(!d.open)return;screen.load(await response.text());}catch(e){reading.remove();body.removeAttribute('aria-busy');failure(result,e);}
  }
  let historyRequest=0;
  async function versionHistory(selectedVersionId,trigger=document.activeElement){
    const requestId=++historyRequest,resumeId=active;
    const wanted=()=>requestId===historyRequest&&active===resumeId&&trigger?.isConnected&&!trigger.closest('[hidden],[inert]');
    let historyData;
    try{
      await settle();
      if(!wanted())return;
      historyData=await api('/api/profile/resumes');
    }catch(error){if(wanted())status(error.message);return;}
    if(!wanted())return;
    const item=historyData.library?.items.find(row=>row.id===resumeId);
    if(!item){status('请先打开一份简历。');return;}
    const {d,body,result,footer}=dialog('版本预览');result.remove();d.classList.add('resume-history-dialog','resume-history-compact');footer.firstElementChild.textContent='关闭';const head=d.querySelector('header'),heading=head.querySelector('h2');heading.classList.add('visually-hidden');d.prepend(heading);head.remove();const rows=resumeHistoryRows(item,historyData),detail=node(body,'section');detail.className='resume-history-canvas';let ticket=0,screen,request,currentRow;
    const restoreButton=button(footer,'恢复为新简历',async()=>{const row=currentRow;if(busy||!row)return;const restore=dialog('恢复为新简历');restore.d.classList.add('resume-name-dialog');
      const savedAt=new Date(row.date);const source=[item.name,row.name];if(row.date&&Number.isFinite(savedAt.getTime()))source.push(savedAt.toLocaleString());
      node(restore.body,'p',source.join(' · ')).className='resume-manager-note';
      const label=node(restore.body,'label','新简历名称'),name=node(label,'input');name.value=row.version?item.name+' · '+row.name+' 副本':(historyData.library.items.find(x=>x.archiveSourceId===row.id)?.name??row.name+' · 编辑副本');name.disabled=!row.version;name.maxLength=200;let submitting=false;
      const stillSelected=()=>restore.d.open&&d.open&&active===resumeId&&currentRow?.id===row.id;
      const submit=button(restore.footer,'创建恢复副本',async()=>{
        if(busy||submitting||!stillSelected())return;
        if(!name.value.trim()){restore.result.textContent='请输入简历名称。';name.focus();return;}
        const copyName=name.value;
        submitting=true;submit.disabled=true;
        let ownsWrite=false;
        try{
          if(!await guard()||!stillSelected())return;
          busy=true;ownsWrite=true;await refresh();if(!stillSelected())return;
          const sourceItem=data.library.items.find(x=>x.id===item.id);
          if(row.version&&!sourceItem?.versions?.some(v=>v.id===row.id))throw Error('原简历版本已不可用');
          const copy=await send(row.version?{operation:'from_version',id:item.id,expectedRevision:sourceItem.revision,versionId:row.id,name:copyName}:{operation:'from_archive',archiveId:row.id});
          if(stillSelected()){await choose(data.library.items.find(x=>x.id===copy.id),false);restore.d.close();d.close();}
        }catch(e){if(restore.d.open)failure(restore.result,e);}
        finally{if(ownsWrite)busy=false;submitting=false;submit.disabled=false;}
      });
      submit.className='resume-primary';name.focus();
    });restoreButton.className='secondary';
    const show=async row=>{currentRow=row;d.dataset.versionId=row.id;d.setAttribute('aria-description',row.name);const turn=++ticket;request?.abort();request=new AbortController();screen?.destroy();detail.replaceChildren();detail.setAttribute('aria-busy','true');const loading=node(detail,'span','正在读取版本…');loading.className='visually-hidden';loading.role='status';const frame=node(detail,'iframe');frame.title='历史版本只读预览';frame.className='resume-library-print';screen=resumeScreenPreview(frame,{naturalHeight:true,onEscape:()=>d.close(),workspaceControls:true,minPercent:10,onReady:()=>{loading.remove();detail.removeAttribute('aria-busy');}});detail.querySelector('.resume-preview-identity')?.remove();try{const url=row.version?'/api/profile/resumes?print='+encodeURIComponent(item.id)+'&version='+encodeURIComponent(row.id):'/api/profile/career/print?id='+encodeURIComponent(row.id),response=await fetch(url,{headers:{'x-profile-key':localStorage.getItem('career-profile-local-key')},signal:request.signal});if(!response.ok)throw Error('版本读取失败');const html=await response.text();if(!d.open||turn!==ticket)return;screen.load(html);}catch(e){if(e.name!=='AbortError'&&turn===ticket){loading.className='status';detail.removeAttribute('aria-busy');failure(loading,e);}}};
    if(rows.length)void show(rows.find(r=>r.id===selectedVersionId)??rows[0]);else{restoreButton.disabled=true;node(detail,'p','还没有保存版本。');}
    d.addEventListener('close',()=>{ticket++;request?.abort();screen?.destroy();},{once:true});
  }

  async function manageLibrary(){
    await settle();const {d,body,result,footer}=dialog('我的简历');d.classList.add('resume-manager-dialog','resume-manager-a');footer.firstElementChild.textContent='关闭';
    try{await refresh();if(!d.open)return;const toolbar=node(body,'div');toolbar.className='resume-manager-toolbar';const input=node(node(toolbar,'label','搜索简历'),'input');input.placeholder='名称或关联岗位';button(toolbar,'新建简历',async()=>{if(!await guard())return;if(await nameResume('create'))d.close();}).className='secondary';const layout=node(body,'div');layout.className='resume-manager-layout';const rows=node(layout,'div');rows.className='resume-library-list';const detail=node(layout,'section');detail.className='resume-manager-detail';let selectedId=active;
      const select=item=>{d.dataset.view='detail';selectedId=item.id;rows.hidden=true;toolbar.hidden=true;detail.hidden=false;detail.replaceChildren();button(detail,'返回我的简历',()=>{d.dataset.view='list';detail.hidden=true;rows.hidden=false;toolbar.hidden=false;});for(const b of rows.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.id===item.id));node(detail,'h3',item.name);node(detail,'p',item.id===active?'当前正在编辑':resumeHasDraft(item)?'有未保存修改':'独立简历').className='resume-manager-note';node(detail,'p','已保存 '+(item.versions?.length??0)+' 个版本，关联 '+item.jobKeys.length+' 个岗位');const primary=node(detail,'div');primary.className='resume-manager-actions';button(primary,item.id===active?'返回编辑':'打开编辑',async()=>{if(item.id===active){d.close();return;}if(await guard()){await choose(data.library.items.find(r=>r.id===item.id));d.close();}}).className='secondary';const actions=node(detail,'div');actions.className='resume-manager-actions';button(actions,'重命名',async()=>{if(await nameResume('rename',item))draw();});button(actions,'以此新建',async()=>{if(await guard()&&await nameResume('duplicate',data.library.items.find(r=>r.id===item.id)))d.close();});const danger=node(detail,'div');danger.className='resume-manager-danger';button(danger,'删除简历',async()=>{if(await remove(item)){selectedId=active;draw();}}).className='resume-danger';};
      const draw=()=>{rows.replaceChildren();const matches=data.library.items.filter(item=>[item.name,...item.jobKeys.map(k=>{const j=data.jobs.find(j=>resumeJobMatches(j,k));return j?[j.company,j.title].join(' '):'';})].join(' ').toLowerCase().includes(input.value.trim().toLowerCase()));for(const item of matches){const row=node(rows,'article');row.className='resume-library-row';row.dataset.resumeId=item.id;const info=node(row,'div');info.className='resume-library-info';highlightSearch(node(info,'strong'),item.name,input.value);node(info,'small',(item.id===active?'正在编辑 · ':'')+versionName(item));button(row,item.id===active?'返回编辑':'打开编辑',async()=>{if(item.id===active){d.close();return;}if(await guard()){await choose(data.library.items.find(r=>r.id===item.id));d.close();}});button(row,'详情',()=>select(item));}detail.hidden=true;rows.hidden=false;toolbar.hidden=false;if(!matches.length)node(rows,'p',data.library.items.length?'没有符合条件的简历。':'还没有简历，请先新建。');};input.oninput=draw;draw();
    }catch(e){failure(result,e);}
  }
  async function list(mode='manage'){
    if(mode==='select'){
      await settle();const {d,body,result,footer}=dialog('选择简历');d.classList.add('resume-selector-dialog');footer.hidden=true;
      try{await refresh();if(!d.open)return;const search=node(node(body,'label','搜索简历'),'input');search.type='search';search.placeholder='输入简历名称';const rows=node(body,'div');rows.className='resume-selector-list';
        function renderName(open,name){highlightSearch(node(open,'strong'),name,search.value);}
        const draw=()=>{rows.replaceChildren();const items=data.library.items.filter(item=>item.name.toLowerCase().includes(search.value.trim().toLowerCase()));for(const item of items){const row=node(rows,'article');row.className='resume-selector-row';row.dataset.resumeId=item.id;const open=button(row,'',async()=>{if(item.id===active){d.close();return;}if(await guard()){await choose(data.library.items.find(r=>r.id===item.id));d.close();}});open.className='resume-selector-open';open.setAttribute('aria-current',String(item.id===active));renderName(open,item.name);node(open,'small',(item.id===active?'当前简历 · ':'')+versionName(item));const del=button(row,'删除',async()=>{if(await remove(item))draw();});del.className='resume-selector-delete';del.setAttribute('aria-label','删除简历：'+item.name);}const hasChoices=data.library.items.length>0;search.parentElement.hidden=!hasChoices;
          if(!items.length)emptyState(rows,hasChoices?{title:'没有符合条件的简历',secondary:{label:'清空搜索',onClick:()=>{search.value='';draw();search.focus();}}}:{icon:'resume',title:'先新建一份简历',primary:{label:'新建简历',onClick:async()=>{if(await guard()&&await nameResume('create'))d.close();}}});};search.oninput=draw;
        body.addEventListener('keydown',e=>{
          if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey||!['ArrowDown','ArrowUp'].includes(e.key))return;
          const choices=[...rows.querySelectorAll('.resume-selector-open')],current=choices.indexOf(e.target);
          if(!choices.length||(current<0&&e.target!==search))return;
          e.preventDefault();
          const next=e.key==='ArrowDown'?(current+1)%choices.length:(current<0?choices.length-1:(current+choices.length-1)%choices.length);
          choices[next].focus();
        });
        draw();
      }catch(e){failure(result,e);}return;
    }
    if(mode==='manage')return manageLibrary();
    await settle();const {d,body,result,footer}=dialog(mode==='save'?'保存当前简历内容':'我的简历');
    try{await refresh();if(!d.open)return;result.textContent=mode==='save'?'选择覆盖目标，或另存为新的独立简历。':'';const input=node(node(body,'label','搜索简历'),'input');input.placeholder='搜索名称或关联岗位…';const rows=node(body,'div');rows.className='resume-library-list';
      const draw=()=>{rows.replaceChildren();for(const item of data.library.items){const jobs=item.jobKeys.map(k=>{const j=data.jobs.find(j=>resumeJobMatches(j,k));return j?[j.title,j.company].filter(Boolean).join(' · '):'原岗位已移除';}).join('、')||'未关联岗位';if(![item.name,jobs].join(' ').includes(input.value))continue;const row=node(rows,'article');row.className='resume-library-row';row.dataset.resumeId=item.id;

        const info=node(row,'div');info.className='resume-library-info';highlightSearch(node(info,'strong'),item.name,input.value,{trim:false,caseSensitive:true});if(item.id===active){row.setAttribute('aria-current','true');node(info,'span','当前正在编辑').className='resume-current-label';}highlightSearch(node(info,'small'),jobs,input.value,{trim:false,caseSensitive:true});node(info,'small',versionName(item)+' · '+new Date(item.updatedAt).toLocaleString());
        if(mode==='save')button(row,'覆盖',async()=>{if(await overwrite(item))d.close();}).className='resume-danger resume-overwrite';
        if(mode==='manage'){const actions=node(row,'div');actions.className='resume-library-actions';button(actions,'打开',async()=>{if(item.id===active){d.close();return;}if(await guard()){await choose(data.library.items.find(r=>r.id===item.id));d.close();}});button(actions,'重命名',async()=>{await nameResume('rename',item);draw();});button(actions,'复制',async()=>{if(await guard()){if(await nameResume('duplicate',data.library.items.find(r=>r.id===item.id)))d.close();}});const more=button(actions,'更多',()=>popup.toggle());more.setAttribute('aria-label',item.name+'的更多操作');const menu=node(actions,'div');const popup=anchoredPopover(more,menu,{width:210,above:false,menu:true});button(menu,'关联 / 解绑岗位',async()=>{popup.hide();await bind(item);draw();});button(menu,'导出 PDF',()=>{popup.hide();void exportPDF(item);});button(menu,'删除',async()=>{popup.hide();await remove(item);draw();});}
      }if(!rows.children.length)node(rows,'p',data.library.items.length?'没有符合搜索条件的简历。':'还没有独立简历。');};input.oninput=draw;draw();
      button(footer,mode==='save'?'另存为新简历':'＋ 新建简历',async()=>{if(mode==='manage'&&!await guard())return;if(await nameResume(mode==='save'?'save_as':'create'))d.close();}).className='secondary';

    }catch(e){failure(result,e);button(footer,'重试',()=>{d.close();void list(mode);});}
  }
  return {get writingVersion(){return writingVersion;},setActive:id=>{active=id;},rename:item=>nameResume('rename',item),duplicate:item=>nameResume('duplicate',item),remove,bind,exportPDF,saveAs:()=>nameResume('save_as'),list,guard,current,prepareForJob,history:versionHistory,async bindCurrent(){await settle();await refresh();const item=current();if(item)return bind(item);},async exportCurrent(){await settle();await refresh();let item=current();if(!item)return;if(isDirty()||!item.savedAt){if(!await saveCurrent())return;item=current();}return exportPDF(item);},async create(options={}){if(await guard())return nameResume('create',undefined,options);},async load(workspaceId,{directJob=false}={}){await refresh();if(data.uninitialized&&data.legacyAvailable&&!tutorialPreview){await send({operation:'initialize'});await refresh();}if(directJob){onEmpty();return;}const explicit=new URLSearchParams(location.search).get('resume'),requested=explicit??sessionStorage.getItem('resume-current-id');const requestedItem=data.library.items.find(r=>r.id===requested);if(explicit&&!requestedItem){if(!returningToPage()){onEmpty();status('这份简历已不存在。');return;}const u=new URL(location.href);u.searchParams.delete('resume');history.replaceState(history.state,'',u);if(sessionStorage.getItem('resume-current-id')===explicit)sessionStorage.removeItem('resume-current-id');}const row=requestedItem??data.library.items.find(r=>workspaceId&&r.legacySource===workspaceId)??data.library.items[0];if(row)await choose(row);else onEmpty();},
    async draft(document,expectedDraftRevision){const r=current();const item=await send({operation:'draft',id:r.id,expectedRevision:r.revision,expectedDraftRevision,document});return item;},
    async save(){return saveCurrent();},async discardDraft(){const r=current();return send({operation:'discard',id:r.id,expectedRevision:r.revision,expectedDraftRevision:r.draft?.revision??0});},sources:refresh};
}
