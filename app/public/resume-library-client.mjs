import {highlightSearch} from './search-highlight.mjs';
import {returningToPage} from './session-navigation.mjs';
import {openLibraryDialog,requestResumeName,createResumeSave,mountResumeBindings,startJobResume,mountVersionPreview} from './appearance-page.mjs';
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
export function createResumeLibrary({api,getDocument,isDirty,settle,onOpen,onEmpty,onMetadata,editGeneration=()=>0,onSavedWithNewEdits,onConflict,status}){
  let data,active,busy=false,writingVersion=false;
  const node=(p,t,s)=>{const n=document.createElement(t);if(s!==undefined)n.textContent=s;p.append(n);return n;};
  const button=(p,s,fn)=>{const b=node(p,'button',s);b.type='button';b.className='secondary';b.onclick=fn;return b;};
  const dialog=title=>openLibraryDialog(title,{watchActionFeedback,removeSurface});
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
  const failure=(result,e)=>{result.textContent=({resume_revision_conflict:'这份简历已更新。请先保留本次修改，再关闭窗口并刷新简历列表。',resume_draft_conflict:'这份简历的草稿已更新。你未保存的修改仍可另存为新简历。',resume_name_required:'请输入简历名称。',resume_save_first_for_job:'请先保存这份简历，再修改关联岗位。',resume_job_not_found:'来源岗位已不存在，请返回我的岗位核对。',resume_mother_required:'请选择一份已保存的简历。',resume_mother_changed:'来源简历已更新，请重新打开并选择。',resume_fact_conflict:'来源简历中有经历与最新事实不一致。请先核对，或选其他开始方式。',resume_sources_changed:'经历已更新，请关闭后重新选择。',resume_job_material_selection_required:'请至少选择一项可带入的资料。'})[e.message]??('未完成：'+e.message);};
  async function choose(item,recover=true){active=item.id;sessionStorage.setItem('resume-current-id',active);const u=new URL(location.href);u.searchParams.set('resume',active);history.replaceState(null,'',u);onOpen(structuredClone(item),data,recover);}
  async function overwrite(item){
    await settle();
    item=data.library.items.find(r=>r.id===item.id)??item;
    return new Promise(resolve=>{const {d,body,result,footer}=dialog(dialogCopy('P127').title);d.classList.add('resume-overwrite-dialog','confirmation-surface');footer.firstElementChild.textContent=dialogCopy('P127').buttons[0];node(body,'p',dialogCopy('P127').message);const name=node(body,'strong',item.name);name.className='resume-overwrite-target';let saved=false;
      const yes=button(footer,dialogCopy('P127').buttons.at(-1),async()=>{if(busy)return;busy=true;yes.disabled=true;try{const value=await getDocument();if(!value)return;const row=await send({operation:'save',id:item.id,expectedRevision:item.revision,expectedDraftRevision:item.draft?.revision??0,confirmed:true,document:structuredClone(value)});saved=true;await choose(row,false);status('已保存“'+row.name+'”。');d.close();}catch(e){failure(result,e);}finally{busy=false;yes.disabled=false;}});yes.className='resume-danger';sizeConfirmation(d);d.addEventListener('close',()=>resolve(saved),{once:true});
    });
  }
  const saveCurrent=createResumeSave({
    busy:()=>busy,lock:value=>{busy=value;},writing:value=>{writingVersion=value;},
    settle,current,isDirty,getDocument,editGeneration,send,onSavedWithNewEdits,choose,
    isActive:id=>active===id,
    success(){status('');showResultToast('已保存');},
    failure(e){if(onConflict?.(e))return;status(({resume_job_content_required:'至少填写一项简历内容再保存。',resume_general_copy_not_available:'已保存的岗位简历不能同时生成通用副本。'})[e.message]??('保存失败：'+e.message));}
  });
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
    const destination=pendingSource?.pendingJobKey;
    const job=destination===undefined?undefined:data.jobs.find(job=>resumeJobMatches(job,destination));
    return requestResumeName({
      open:dialog,operation,source,indicate:installRadioIndicator,failure,
      destination:destination===undefined?undefined:job?'关联岗位：'+[job.title,job.company].filter(Boolean).join(' · '):'来源岗位已不存在，请返回我的岗位核对。',
      busy:()=>busy,lock:value=>{busy=value;},
      async save(name,startMode,copyBindings){
        const value=operation==='save_as'?await getDocument():undefined;
        if(operation==='save_as'&&!value)return false;
        const target=source??pendingSource;
        const {item,reused}=await sendResult({
          operation,name,
          ...(target?{id:target.id,expectedRevision:target.revision}:{}),
          ...(operation==='save_as'?{document:value}:{}),
          ...(operation==='create'?{template:'standard',startMode,
            legacyReferenceIds:data.library.items.filter(row=>!row.starterMode&&localStorage.getItem('career-resume-reference:'+row.id)==='true').map(row=>row.id)}:{}),
          copyBindings
        });
        if(operation!=='rename'&&(surface==='resumes'||!reused||current()?.id!==item.id))await choose(item,!!reused);
        if(reused)showResultToast(resumeHasDraft(item)?'已打开已有草稿':('已打开已有的'+(startMode==='reference'?'示例简历':'空白简历')));
        status(operation==='rename'?'名称已保存。':'');
        return true;
      }
    });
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
    return startJobResume({
      open:(title,introduction)=>openLibraryDialog(title,{watchActionFeedback,removeSurface},introduction),
      target,active,versionName,indicate:installRadioIndicator,failure,
      candidates:data.library.items.filter(item=>item.savedAt),
      busy:()=>busy,lock:value=>{busy=value;},
      picker:({body,footer},onChange,openBlank)=>jobResumeExperiencePicker(body,footer,data.profile,data.availableExperiences,{onChange,openBlank}),
      save:(mode,source,selection)=>openJobVariant(target,mode,source,additionalForJob,selection)
    });
  }
  function versionName(item){
    if(!item.savedAt)return '未保存草稿';
    return '已保存 v'+(item.versions?.at(-1)?.revision??item.revision)+(resumeHasDraft(item)?' · 另有未保存修改':'');
  }
  async function bind(item){
    const host=dialog('关联岗位'),{d,result}=host;
    d.classList.add('resume-binding-dialog','resume-binding-compact');
    let saved=false;
    mountResumeBindings(host,{
      identity:item.name+' · '+versionName(item),
      keys:item.jobKeys,jobs:data.jobs,matches:resumeJobMatches,busy:()=>busy,
      detail(job){
        const detail=dialog('岗位详情');
        node(detail.body,'strong',job.title).style.overflowWrap='anywhere';
        node(detail.body,'p',[job.company,job.location].filter(Boolean).join(' · '));
        detail.footer.firstElementChild.textContent='关闭';
      },
      async save(jobKeys){
        if(busy)return;
        busy=true;
        try{
          if(await settle()===false){result.textContent='草稿同步失败，当前选择仍保留。请先核对简历。';return;}
          await send({operation:'bind',id:item.id,expectedRevision:item.revision,jobKeys});
          status('岗位关联已更新。');
          saved=true;
          d.close();
        }catch(e){failure(result,e);}
        finally{busy=false;}
      },
    });
    return new Promise(resolve=>d.addEventListener('close',()=>resolve(saved),{once:true}));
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
    mountVersionPreview(resumeHistoryRows(item,historyData),selectedVersionId,{
      dialog, source:item, items:historyData.library.items, screen:resumeScreenPreview,
      guard, refresh, current, send, failure,
      isActive:()=>active===resumeId,
      busy:()=>busy,
      lock:value=>{busy=value;},
      choose:id=>choose(data.library.items.find(entry=>entry.id===id),false),
      async read(url,signal){
        const response=await fetch(url,{headers:{'x-profile-key':localStorage.getItem('career-profile-local-key')},signal});
        if(!response.ok)throw Error('版本读取失败');
        return response.text();
      },
    });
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
  return {get writingVersion(){return writingVersion;},setActive:id=>{active=id;},rename:item=>nameResume('rename',item),duplicate:item=>nameResume('duplicate',item),remove,bind,exportPDF,saveAs:()=>nameResume('save_as'),list,guard,current,prepareForJob,history:versionHistory,async bindCurrent(){if(await settle()===false)return;const item=current();if(item)return bind(item);},
    async exportCurrent(){
      const target=current();
      if(!target||busy||await settle()===false||current()?.id!==target.id)return;
      // Save against the editor's revision, never a freshly fetched replacement.
      if((isDirty()||!target.savedAt)&&!await saveCurrent())return;
      const saved=current();
      if(saved?.id===target.id&&saved.savedAt&&!isDirty())return exportPDF(saved);
    },async create(options={}){if(await guard())return nameResume('create',undefined,options);},async load(workspaceId,{directJob=false}={}){await refresh();if(data.uninitialized&&data.legacyAvailable&&!tutorialPreview){await send({operation:'initialize'});await refresh();}if(directJob){onEmpty();return;}const explicit=new URLSearchParams(location.search).get('resume'),requested=explicit??sessionStorage.getItem('resume-current-id');const requestedItem=data.library.items.find(r=>r.id===requested);if(explicit&&!requestedItem){if(!returningToPage()){onEmpty();status('这份简历已不存在。');return;}const u=new URL(location.href);u.searchParams.delete('resume');history.replaceState(history.state,'',u);if(sessionStorage.getItem('resume-current-id')===explicit)sessionStorage.removeItem('resume-current-id');}const row=requestedItem??data.library.items.find(r=>workspaceId&&r.legacySource===workspaceId)??data.library.items[0];if(row)await choose(row);else onEmpty();},
    async draft(document,expectedDraftRevision){const r=current();const item=await send({operation:'draft',id:r.id,expectedRevision:r.revision,expectedDraftRevision,document});return item;},
    async save(){return saveCurrent();},async discardDraft(){const r=current();return send({operation:'discard',id:r.id,expectedRevision:r.revision,expectedDraftRevision:r.draft?.revision??0});},sources:refresh};
}
