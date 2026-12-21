import {revealPanelContent} from './panel-motion.mjs';
import {gearPreferences} from './gear-preferences.mjs';
import {highlightSearch} from './search-highlight.mjs';
import {matchingRecordName as label,matchingNameSummary} from './matching-record-name.mjs';
import {watchActionFeedback} from './action-feedback.mjs';
import {historyRecordRow} from './analysis-history-client.mjs';
import {choiceMenu} from './choice-menu.mjs';
import {showReadPlaceholder} from './read-state.mjs';
import {showResultToast,anchoredPopover,closeIcon,confirmAction,dialogTitleHelp,emptyState,mountExperienceNudge} from './ui-surfaces.mjs';
import {reducedSurfaceMotion} from './surface-motion.mjs';
import {requestJson} from './request-json.mjs';
import {bindAIRequest,aiError} from './ai-models-client.mjs';
import {GEOGRAPHY_CITIES,GEOGRAPHY_REGIONS,canonicalCity} from '/geography-catalog.mjs';
const roleFamilies={
  "软件与信息技术": "前端开发 后端开发 全栈开发 移动开发 软件测试 运维与云计算 网络安全",
  "人工智能与数据": "算法研发 大模型应用 机器学习 数据开发 数据分析 数据工程 商业分析",
  "产品与设计": "AI产品 数据产品 硬件产品 用户产品 企业产品 交互设计 用户研究 视觉设计 工业设计",
  "运营与市场": "内容运营 电商运营 用户运营 产品运营 数据策略 品牌营销 活动策划 广告投放",
  "销售与服务": "企业销售 渠道销售 跨境销售 售前解决方案 技术支持 客户成功 客户服务",
  "财务与金融": "会计核算 财务分析 审计 税务 投融资 风险管理",
  "人力与企业职能": "招聘 培训与发展 薪酬绩效 员工关系 行政管理 法务合规 项目管理",
  "硬件与通信": "芯片设计 嵌入式开发 硬件研发 电子测试 通信研发 射频工程",
  "工程与制造": "机械设计 自动化控制 工艺工程 质量工程 生产管理 汽车研发 新能源工程 土木工程",
  "供应链与物流": "供应链计划 采购管理 物流运营 仓储管理 外贸跟单",
  "医药与生命科学": "药物研发 临床运营 医疗器械 注册事务",
  "教育与专业服务": "教育教学 教研课程 咨询顾问 编辑出版 建筑设计",
  "综合方向": "产品 运营 开发 测试 设计 市场 销售 人事 财务 行政 研究 工程"
};
export const matchLabels={extreme:'极高',high:'高',medium:'中',low:'低',potential_fit:'潜在适配（旧记录）',needs_verification:'待核实（旧记录）',lower_priority:'暂不优先（旧记录）',not_screened:'未分析',screening_failed:'分析未完成'};
const errors={ai_matching_context_exceeded:'本批材料超过当前模型的上下文容量',ai_matching_request_size:'服务商拒绝了本批请求大小',ai_matching_output_required:'当前服务商要求指定输出长度，无法按此设置匹配',ai_invalid_response:'未收到可读取的匹配结果',match_output_limit:'服务商截断了本批输出，匹配未完成',match_no_remaining:'没有可继续匹配的在库岗位',match_input_budget:'岗位资料超出本批输入限额',match_scope_too_large:'符合条件的岗位超过1000个。请缩小城市、关键词或收藏范围后重试。',match_profile_required:'请先到我的经历补充资料，再进行 AI 匹配。',match_preview_changed:'岗位或个人资料已改变，请重新筛选并核对范围。',match_preview_required:'请先筛选并核对范围。',match_busy:'已有匹配正在运行，请先停止当前任务。',match_inputs_changed:'岗位、个人资料或模型已变化，请重新开始。',match_incomplete_ranking:'全局排序未完成，已保存分析结果，可继续。',match_invalid_result:'模型未提供有效依据，请检查模型后继续。',match_invalid_response:'模型未返回可读取的岗位评估，已保留有效结果。',match_stopped:'已停止；已发出的请求仍可能计费。',match_interrupted:'运行已中断，可继续剩余分析。',match_running:'请先停止此任务再删除。',match_name_required:'请输入名称（最多100字）。'};
const errorText=e=>errors[e.message]??aiError(e);
export {installMatchingProgress} from './matching-progress.mjs';
// The dot leaves and lands inside the two rings so it never crosses the option text.
function installScopeIndicator(fieldset) {
  const selected = fieldset.querySelector('input:checked');
  if (!selected || !CSS.supports('anchor-scope: --scope-ring')) return;

  const dot = document.createElement('i');
  dot.className = 'match-scope-dot';
  dot.setAttribute('aria-hidden', 'true');
  let frame, size = 1, offset = 0, shape = 1;

  function paint(radio, scale = 1, dx = 0, squash = 1) {
    if (dot.parentElement !== radio.parentElement) radio.parentElement.append(dot);
    size = scale;
    offset = dx;
    shape = squash;
    dot.style.transform = `translateX(${dx}px) scale(${scale * squash}, ${scale * (1 + (1 - squash) * 0.6)})`;
  }
  function smooth(progress) {
    const t = Math.max(0, Math.min(1, progress));
    return t * t * (3 - 2 * t);
  }

  paint(selected);
  fieldset.classList.add('has-scope-dot');
  fieldset.addEventListener('change', ({target}) => {
    const from = dot.parentElement.querySelector('input');
    cancelAnimationFrame(frame);
    if (target === from || reducedSurfaceMotion()) {
      paint(target);
      return;
    }

    const direction = Math.sign(target.getBoundingClientRect().x - from.getBoundingClientRect().x);
    const start = performance.now(), startSize = size, startOffset = offset, startShape = shape;
    function tick(now) {
      if (!fieldset.isConnected) return;
      const elapsed = (now - start) / 285;
      if (elapsed >= 1 || reducedSurfaceMotion()) {
        paint(target);
        return;
      }
      if (elapsed < 0.27) {
        const p = smooth(elapsed / 0.27);
        paint(from, startSize * (1 - p), startOffset * (1 - p) + direction * 1.2 * p, startShape + (1 - startShape) * p);
      } else {
        const p = (elapsed - 0.27) / 0.73;
        const contact = smooth(p / 0.45) * (1 - smooth((p - 0.60) / 0.40));
        paint(target, smooth(p / 0.55), -direction * 2.4 * (1 - smooth(p / 0.62)), 1 - 0.17 * contact);
      }
      frame = requestAnimationFrame(tick);
    }
    tick(start);
  });
}

export function installPoolMatching({key,onSelectScope,onRefreshScope,onDeleteScope,getPreferences=()=>({})}){
 const api=(path,input,signal)=>requestJson('/api/profile/'+path,{signal,method:input===undefined?'GET':'POST',headers:{'x-profile-key':key,...(input===undefined?{}:{'content-type':'application/json'})},...(input===undefined?{}:{body:JSON.stringify(input)})});
 const make=(p,t,s)=>{const n=document.createElement(t);if(s!==undefined)n.textContent=s;p.append(n);return n;},button=(p,s,fn)=>{const b=make(p,'button',s);b.type='button';b.className='secondary';b.onclick=fn;return b;};
 const search=document.getElementById('pool-q');
 void mountExperienceNudge(search.closest('.pool-search'),()=>requestJson('/api/profile',{method:'GET',headers:{'x-profile-key':key}}),"请在「我的经历」中添加相关经历，AI 将结合岗位要求评估匹配度。");
 const line=make(search.parentElement,'div');line.className='pool-search-line';search.before(line);line.append(search);
 const panel=make(line,'div');panel.className='pool-matching-panel';panel.setAttribute('role','group');panel.setAttribute('aria-label','AI 智能匹配');
 const head=make(panel,'div');head.className='pool-matching-actions';
 const entry=button(head,'AI 智能匹配',()=>open());entry.className='primary pool-matching-start';entry.id='pool-ai-match';entry.setAttribute('aria-haspopup','dialog');entry.setAttribute('aria-controls','pool-match-dialog');const glyph=document.createElementNS('http://www.w3.org/2000/svg','svg');glyph.setAttribute('viewBox','0 0 24 24');glyph.setAttribute('aria-hidden','true');glyph.innerHTML='<path d="m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4Z"/>';entry.prepend(glyph);
 entry.title='用我的经历对照岗位要求';
 const d=make(document.body,'dialog');d.className='round2-match-dialog suite-dialog workbench-drawer edit-modal';d.id='pool-match-dialog';const header=make(d,'header');header.className='drawer-heading';const heading=make(header,'h2','AI 智能匹配');
 const help=dialogTitleHelp(heading,'根据我的经历匹配岗位',{label:'匹配依据',id:'match-basis-tip'});
 heading.id='pool-match-title';d.setAttribute('aria-labelledby',heading.id);const close=button(header,'×',()=>d.close());close.className='secondary drawer-close';close.autofocus=true;closeIcon(close,'关闭匹配');const tabs=make(d,'nav');tabs.className='round2-config-tabs match-mode-tabs';tabs.setAttribute('aria-label','匹配方式');const newMatch=button(tabs,'新建匹配',()=>open()),historyMatch=button(tabs,'历史匹配',()=>historyView());
 for(const [control,path] of [[newMatch,'M12 5v14M5 12h14'],[historyMatch,'M3 12a9 9 0 1 1 2.7 6.4M3 12V6m0 6h6m3-4v5l3 2']]){const icon=glyph.cloneNode(false);icon.innerHTML='<path d="'+path+'"/>';control.prepend(icon);}
 const body=make(d,'div');body.className='round2-match-body drawer-body';const message=make(d,'p');message.role='status';message.className='pool-task-status';watchActionFeedback(message);const footer=make(d,'footer');footer.className='drawer-footer';let busy=false,draft=null,viewGeneration=0,previewRead=null;
 let searchTerm='',historyFocus=null,historyScroll=0,resumeScope=null;
 function cancelPreview(){const read=previewRead;if(!read)return;previewRead=null;read.controller.abort();read.finish();}
 d.addEventListener('close',()=>{if(!d.open){viewGeneration++;cancelPreview();operation?.abort();resumeScope=null;}});

 const show=(name,showHelp=false,view=name==='历史匹配'?'history':'new')=>{
   const changed=d.open&&body.dataset.view!==view;
   viewGeneration++;cancelPreview();footer.hidden=false;body.dataset.view=view;d.dataset.matchView=view;tabs.hidden=view!=='new'&&view!=='history';newMatch.setAttribute('aria-pressed',String(view==='new'));historyMatch.setAttribute('aria-pressed',String(view==='history'));for(const cls of ['analysis-history-dialog','resume-history-dialog'])d.classList.toggle(cls,view==='history');body.oninput=body.onchange=null;heading.textContent=name;help.setVisible(showHelp);body.replaceChildren();footer.replaceChildren();message.textContent='';
   if(!d.open)d.showModal();
   else if(changed&&view!=='history')revealPanelContent(body);
   if(changed||view==='history')d.scrollTop=0;
   return changed;
 };
 const act=async fn=>{if(busy)return;busy=true;d.setAttribute('aria-busy','true');try{await fn();}catch(e){message.textContent=errorText(e);}finally{busy=false;d.removeAttribute('aria-busy');}};
 const bounded=r=>r?.ruleVersion==='bounded-match-v1';
 const matchPrefs=gearPreferences(key);
 let limitWrite=Promise.resolve();
 async function readLimit({forStart=false}={}){if(forStart)await limitWrite;else await limitWrite.catch(()=>{});return (await api('global-matching?settings')).limit;}
 const limitError=()=>{message.textContent='匹配额度读取或保存失败，请重试';};

 function addGear(parent,options,localLimit=null){
   const gear=button(parent,'',async()=>{if(panel.matches(':popover-open')){popup.hide();return;}try{const [settings,limit]=await Promise.all([matchPrefs.read(),readLimit()]);const value=localLimit?(settings.resumeMatchLimit??limit):limit;if(!gear.isConnected||gear.disabled||!d.open)return;field.value=String(value);reassess.checked=settings.reassess??false;options.reassess=reassess.checked;if(localLimit)localLimit.value=settings.resumeMatchLimit??null;saved=field.value;popup.show();field.focus();field.select();}catch{limitError();}});gear.className='secondary small pool-collection-settings';
   gear.setAttribute('aria-label','匹配额度');gear.title='匹配额度';gear.setAttribute('aria-haspopup','dialog');
   gear.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3.3h4l.5 2.5 1.8 1 2.4-.8 2 3.5-1.9 1.7v2l1.9 1.7-2 3.5-2.4-.8-1.8 1-.5 2.5h-4l-.5-2.5-1.8-1-2.4.8-2-3.5 1.9-1.7v-2L3.3 9.5l2-3.5 2.4.8 1.8-1z"/><circle cx="12" cy="12" r="3"/></svg>';
   const panel=make(parent,'div');panel.setAttribute('role','dialog');panel.setAttribute('aria-label','匹配额度');
   panel.classList.add('match-quota-popover');
   const label=make(panel,'label',localLimit?'本次匹配岗位数':'每轮匹配岗位数'),field=make(panel,'input');
   field.id='pool-match-round-limit';label.htmlFor=field.id;
   const quotaHelp=dialogTitleHelp(label,localLimit?'只调整本次继续匹配的岗位数。剩余岗位可下次继续匹配。':'每轮最多交给 AI 评估的岗位数。其余候选岗位可在「历史匹配」中继续匹配。',{label:label.textContent+'说明'});
   panel.addEventListener('beforetoggle',event=>quotaHelp.setVisible(event.newState==='open'));
   field.type='text';field.inputMode='numeric';field.pattern='0*[1-9][0-9]*';field.required=true;field.value='30';
   const reassessLabel=make(panel,'label');reassessLabel.className='match-check';
   const reassess=make(reassessLabel,'input');reassess.type='checkbox';reassessLabel.append('重新评估已匹配岗位');
   reassess.onchange=()=>{options.reassess=reassess.checked;void matchPrefs.save({reassess:reassess.checked}).catch(limitError);};
   let saved;
   const save=()=>{
     if(!field.validity.valid)return false;
     const limit=field.value;
     if(saved===limit)return true;saved=limit;
     if(localLimit){localLimit.value=limit;void matchPrefs.save({resumeMatchLimit:limit}).catch(()=>{saved=undefined;limitError();});return true;}
     limitWrite=limitWrite.catch(()=>{}).then(()=>api('global-matching',{action:'saveLimit',limit})).catch(error=>{saved=undefined;limitError();throw error;});
     void limitWrite.catch(()=>{});return true;
   };
   field.onchange=save;
   panel.addEventListener('beforetoggle',event=>{if(event.newState==='closed')save();});
   field.onkeydown=e=>{
     if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey)return;
     if(e.key==='Enter'){e.preventDefault();if(field.reportValidity()&&save()){popup.hide();gear.focus();}return;}
     if(!['ArrowUp','ArrowDown'].includes(e.key)||!field.validity.valid)return;
     e.preventDefault();
     const current=BigInt(field.value);
     if(current===1n&&e.key==='ArrowDown')return;
     field.value=String(current+(e.key==='ArrowUp'?1n:-1n));
     field.select();field.dispatchEvent(new Event('input',{bubbles:true}));
     save();
   };
   panel.addEventListener('keydown',event=>{
     if(event.key==='Escape'&&!event.isComposing){event.preventDefault();event.stopPropagation();popup.hide();gear.focus({preventScroll:true});}
   });
   const popup=anchoredPopover(gear,panel,{width:210});
   return ()=>{if(field.validity.valid)return true;popup.show();field.focus();field.reportValidity();return false;};
 }
 async function startRound(plan,signal,id){
   const signature=await bindAIRequest((path,input)=>api(path.replace('/api/profile/',''),input,signal),'matching',undefined,signal);
   if(signal.aborted)return null;
   return (await api('global-matching',{action:'startRound',id,previewFingerprint:plan.previewFingerprint,configurationSignature:signature})).record;
 }
 const status=r=>bounded(r)&&r.status==='completed'&&r.reviewed<r.eligible?'本轮结束':r.status==='completed'?'已完成':r.status==='running'?'运行中':r.status==='paused'?'已暂停':'失败';
 const date=r=>r.createdAt?new Date(r.createdAt).toLocaleString('zh-CN',{hour12:false}):'';
 let active=null,operation=null,polling=false;
 const filterScope=document.createElement('span');filterScope.className='pool-match-scope pool-match-filter';
 const exit=button(filterScope,'',()=>{selectScope(null);entry.focus({preventScroll:true});});
 const task=button(filterScope,'继续匹配',event=>{if(event.detail>1&&active?.status==='running')return;void dispatchTask();});task.id='pool-match-task';task.hidden=true;
 let pointerCancel=false,stopping=null,starting=null;
 task.onpointerenter=e=>{if(e.pointerType!=='touch'&&active?.status==='running'){pointerCancel=true;paintTask(active);}};
 task.onpointerleave=()=>{pointerCancel=false;if(active)paintTask(active);};
 function paintTask(record){
   const running=record.status==='running',failed=record.status==='failed',cancel=running&&pointerCancel;
   const waiting=starting===record.key&&!running,ending=stopping===record.key&&running;
   const stage=record.stage==='ranking'?'排序中':record.stage==='evaluating'?'分析中':'匹配中';
   const counted=Number.isInteger(record.roundReviewed)&&Number.isInteger(record.roundSize)&&record.roundSize>0;
   const progress=stage+(counted?' '+record.roundReviewed+'/'+record.roundSize:'');
   const text=ending?'正在取消…':waiting?'准备匹配…':running?(cancel?'取消匹配':progress):failed?'重试匹配':'继续匹配';
   const label=ending||waiting?text:running?'取消匹配，'+progress:text;
   if(task.textContent!==text)task.textContent=text;
   task.dataset.state=record.status;task.dataset.cancel=String(cancel);
   task.setAttribute('aria-label',label);task.title=failed&&record.error?errorText({message:record.error}):label;
   const ratio=running&&counted?Math.max(0,Math.min(1,record.roundReviewed/record.roundSize)):0;
   task.style.setProperty('--match-progress',(ratio*100)+'%');
   task.disabled=waiting||ending;
 }
 async function dispatchTask(){
   const record=active;if(!record||task.hidden||task.disabled)return;
   if(record.status==='running'){
     if(stopping)return;
     stopping=record.key;paintTask(record);
     try{await api('global-matching',{action:'stop',id:record.id});if(active?.key===record.key)await onRefreshScope();}
     catch(e){if(active?.key===record.key)showResultToast(errorText(e),{error:true});}
     finally{stopping=null;if(active?.key===record.key)paintTask(active);}
     return;
   }
   if(operation||busy||!record.canContinue)return;
   const controller=new AbortController();operation=controller;starting=record.key;paintTask(record);
   const current=()=>!controller.signal.aborted&&active?.key===record.key;
   try{
     const preferences=await matchPrefs.read();
     const limits=preferences.resumeMatchLimit==null?{limit:await readLimit({forStart:true})}:{resumeLimit:preferences.resumeMatchLimit};
     if(!current())return;
     const plan=await api('global-matching',{action:'prepareRound',id:record.id,...limits,reassess:preferences.reassess??false},controller.signal);
     if(!current())return;
     if(!plan.batchCount)throw Error('match_no_remaining');
     if(!plan.profileReady)throw Error('match_profile_required');
     const started=await startRound(plan,controller.signal,record.id);
     if(started&&current()){bindScope({...started,key:record.key,canContinue:record.canContinue});await onRefreshScope();}
   }catch(e){if(current())showResultToast(errorText(e),{error:true});}
   finally{if(operation===controller)operation=null;if(starting===record.key)starting=null;if(active?.key===record.key)paintTask(active);}
 }
 function selectScope(key){operation?.abort();if(d.open)d.close();return onSelectScope(key);}
 function bindScope(record){
   const changed=record?.key!==active?.key;
   if(changed){operation?.abort();pointerCancel=false;}
   if(resumeScope&&resumeScope!==record?.key&&d.open&&body.dataset.view==='continue')d.close();
   if(record?.status!=='running'||active?.status!=='running')pointerCancel=false;
   active=record;
   if(!record){if(filterScope.contains(document.activeElement))entry.focus({preventScroll:true});filterScope.remove();return;}
   const chips=document.getElementById('pool-filter-chips');
   if(chips.lastElementChild!==filterScope)chips.append(filterScope);
   const label='当前匹配：'+record.name+' ×';
   if(exit.textContent!==label){exit.textContent=label;exit.title=record.name;exit.setAttribute('aria-label','退出匹配范围：'+record.name);}
   const hide=!record.id||record.key.startsWith('legacy:')||(record.status!=='running'&&(!record.canContinue||record.reviewed>=record.eligible));
   if(hide&&document.activeElement===task)exit.focus({preventScroll:true});
   task.hidden=hide;if(!hide)paintTask(record);
 }
 function continueRound(record){
   if(operation||busy)return;
   show(record.status==='failed'?'重试匹配':'继续匹配',false,'continue');
   resumeScope=record.key;
   const generation=viewGeneration,localLimit={value:null},roundOptions={reassess:false};
   make(body,'strong',record.name);
   button(footer,'取消',()=>{operation?.abort();d.close();});
   const start=button(footer,'开始匹配',async()=>{
     if(operation||!validLimit())return;
     const controller=new AbortController();operation=controller;
     const current=()=>!controller.signal.aborted&&d.open&&generation===viewGeneration&&active?.key===record.key;
     start.disabled=gear.disabled=true;start.setAttribute('aria-busy','true');message.textContent='';
     try{
       const prefs=await matchPrefs.read();roundOptions.reassess=prefs.reassess??false;
       const resumeLimit=localLimit.value??prefs.resumeMatchLimit;
       const options=resumeLimit==null?{limit:await readLimit()}:{resumeLimit};
       if(!current())return;
       const plan=await api('global-matching',{action:'prepareRound',id:record.id,...options,...roundOptions},controller.signal);
       if(!current())return;
       if(!plan.batchCount)throw Error('match_no_remaining');
       if(!plan.profileReady)throw Error('match_profile_required');
       const started=await startRound(plan,controller.signal,record.id);
       if(started&&current()){
         d.close();
         await onRefreshScope().catch(()=>showResultToast('岗位列表刷新失败，请重试。',{error:true}));
       }
     }catch(e){if(current())message.textContent=errorText(e);}
     finally{if(operation===controller)operation=null;start.disabled=gear.disabled=false;start.removeAttribute('aria-busy');}
   });
   const validLimit=addGear(footer,roundOptions,localLimit),gear=footer.querySelector('.pool-collection-settings');
 }
 function historyActions(parent,r,removed){
   let failureToast;
   const more=button(parent,'更多',()=>popup.show());more.classList.add('small');more.dataset.reserveLabel='删除中…';more.setAttribute('aria-haspopup','true');
   const panel=make(parent,'div'),popup=anchoredPopover(more,panel,{width:150,menu:true});
   button(panel,'重命名',()=>{popup.hide();rename(r);});
   if(r.canContinue&&r.status!=='running')button(panel,'匹配设置',async()=>{popup.hide();await selectScope('match:'+r.id);if(active?.id===r.id)continueRound(active);});
   if(r.status!=='running')button(panel,'删除',()=>act(async()=>{
     popup.hide();
     if(!await confirmAction('删除匹配历史？岗位池原始岗位和用量账本保留。',{copyId:'P029',opener:more}))return;
     failureToast?.dismiss?.();
     const view=parent.querySelector('[data-history-id]');
     more.disabled=view.disabled=true;more.textContent='删除中…';parent.setAttribute('aria-busy','true');
     try{
       const receipt=await api('global-matching',{action:'delete',id:r.id,confirmed:true,receiptOnly:true});
       if(receipt?.deleted!==r.id)throw Error('match_delete_receipt_missing');
     }catch{
       // A lost reply can follow a committed deletion. Check the same id without repeating the write.
       const state=await api('global-matching?roundStatus='+encodeURIComponent(r.id)).catch(()=>null);
       if(state?.record!==null){
         more.disabled=view.disabled=false;more.textContent='更多';parent.removeAttribute('aria-busy');
         if(more.isConnected&&d.open)more.focus({preventScroll:true});
         failureToast=showResultToast('匹配记录删除失败，请重试。',{error:true});return;
       }
     }
     showResultToast('已删除匹配记录');
     if(parent.isConnected&&d.open)removed();
     else if(d.open&&body.dataset.view==='history')void historyView();
     void onDeleteScope('match:'+r.id).catch(()=>showResultToast('岗位列表刷新失败，请重试。',{error:true}));
   }));
 }
 function rename(r){
   show('重命名匹配记录',false,'edit');const input=make(make(body,'label','名称'),'input');input.value=label(r);input.maxLength=100;
   button(footer,'取消',historyView);button(footer,'保存名称',()=>act(async()=>{await api('global-matching',{action:'rename',id:r.id,name:input.value});await onRefreshScope();await historyView();}));input.focus();
 }
 async function legacyHistory(current) {
   const history=[];
   let offset=0, total;
   do {
     const page=await api('job-search/history?offset='+offset+(total===undefined?'':'&until='+total));
     if(!current())return {history:[]};
     if(!Array.isArray(page.history))throw Error('match_history_unavailable');
     history.push(...page.history);
     total??=page.total;
     if(page.nextOffset!=null&&(!Number.isSafeInteger(page.nextOffset)||page.nextOffset<=offset))throw Error('match_history_unavailable');
     offset=page.nextOffset;
   } while(offset!=null);
   return {history};
 }
 async function historyView(){
   const changed=show('历史匹配');footer.hidden=true;const generation=viewGeneration,current=()=>generation===viewGeneration&&d.open;
   const region=make(body,'div');region.className='pool-history-state';showReadPlaceholder(region,'正在读取历史匹配');
   try{
     const [modern,legacy]=await Promise.all([api('global-matching?summaries=1'),legacyHistory(current)]);
     if(!current())return;
     if(!Array.isArray(modern.history)||!Array.isArray(legacy.history))throw Error('match_history_unavailable');
     const records=modern.history;
     const showEmpty=()=>{body.replaceChildren(region);region.replaceChildren();emptyState(region,{title:'还没有匹配记录',icon:'job',heading:'h3',compact:true});};
     if(!records.length&&!legacy.history.length){showEmpty();return;}
     region.remove();
     const search=make(body,'input');search.type='search';search.placeholder='搜索历史记录';search.setAttribute('aria-label',search.placeholder);search.value=searchTerm;
     const list=make(body,'div');list.className='resume-history-list';
     const entries=[];
     for(const [group,old] of [[records,false],[legacy.history,true]])for(const r of [...group].reverse()){
       const name=old?(r.name??'历史初筛'):label(r);
       const button=historyRecordRow(list,{id:r.id,title:name,secondary:old?'':status(r),time:date(r)});
       const row=button.parentElement,info=button.querySelector('.resume-library-info');
       const state=old?null:info.querySelector('small');
       if(state){state.className='match-history-status';state.dataset.state=r.status;}
       const stamp=info.querySelector('small:last-child');
       if(stamp&&stamp!==state)stamp.className='match-history-date';
       row.prepend(info);button.classList.add('small');button.setAttribute('aria-label','查看 '+name);
       info.onclick=()=>button.click();
       const summary=old?null:matchingNameSummary(r.criteria);
       if(summary?.conditions.length){
         const toggle=make(info,'details');toggle.className='match-history-criteria';
         toggle.onclick=event=>event.stopPropagation();
         make(toggle,'summary',summary.extra>0&&r.nameOrigin!=='manual'?'另有 '+summary.extra+' 项条件':'查看筛选条件');
         const details=make(toggle,'dl');
         const groups=new Map();
         for(const {field,value} of summary.conditions)groups.set(field,[...groups.get(field)??[],value]);
         for(const [field,values] of groups){make(details,'dt',field);make(details,'dd',values.join('、'));}
       }
       const conditions=summary?.conditions.flatMap(x=>[x.field,x.value,x.title])??[];
       const entry={row,title:info.querySelector('strong'),stamp,name,time:date(r),text:[name,date(r),r.name,...conditions].join(' ').normalize('NFKC').toLocaleLowerCase()};entries.push(entry);
       button.onclick=()=>{historyFocus=r.id;historyScroll=d.scrollTop;selectScope((old?'legacy:':'match:')+r.id);};
       if(!old)historyActions(row,r,()=>{
         const index=entries.indexOf(entry);entries.splice(index,1);row.remove();
         if(historyFocus===r.id)historyFocus=null;
         if(!entries.length){searchTerm='';historyScroll=0;showEmpty();close.focus({preventScroll:true});return;}
         filter();
         const visible=entries.filter(e=>!e.row.hidden);
         const next=entries.slice(index).find(e=>!e.row.hidden)??visible.at(-1);
         (next?.row.querySelector('[data-history-id]')??search).focus({preventScroll:true});
         historyScroll=d.scrollTop;
       });
     }
     const noHits=make(body,'div');noHits.className='pool-history-state';
     emptyState(noHits,{title:'没有符合条件的匹配记录',heading:'h3',secondary:{label:'清空搜索',onClick:()=>{search.value='';filter();search.focus();}}});
     function filter(){
       searchTerm=search.value;const q=searchTerm.trim().normalize('NFKC').toLocaleLowerCase();
       for(const e of entries){e.row.hidden=!e.text.includes(q);if(!e.row.hidden){highlightSearch(e.title,e.name,q);highlightSearch(e.stamp,e.time,q);}}
       const any=entries.some(e=>!e.row.hidden);list.hidden=!any;noHits.hidden=any;
     }
     search.oninput=filter;filter();
     d.scrollTop=historyScroll;const selected=[...list.querySelectorAll('button')].find(b=>b.dataset.historyId===historyFocus&&!b.parentElement.hidden);
     if(selected){selected.parentElement.setAttribute('aria-current','true');selected.focus({preventScroll:true});}
   }catch{
     if(!current())return;body.replaceChildren(region);region.replaceChildren();
     emptyState(region,{title:'匹配历史读取失败',heading:'h3',secondary:{label:'重试',onClick:historyView}});
   }finally{if(changed&&current())revealPanelContent(body);}
 }
 const split=v=>v.split(/[,，、\n]/).map(v=>v.trim()).filter(Boolean);

 function exclusionPicker(parent,selected,scope,changed){
   const values=new Set(selected),field=make(parent,'div');field.className='matching-company-field';
   make(field,'span','排除公司');
   const details=make(field,'details'),summary=make(details,'summary');
   const panel=make(details,'div');panel.className='matching-company-panel';
   const search=make(panel,'input');search.type='search';search.placeholder='搜索公司名';search.setAttribute('aria-label','搜索公司名');search.maxLength=200;
   const chosen=make(panel,'div'),list=make(panel,'div');list.className='matching-company-list';
   const status=make(panel,'span');status.role='status';
   const actions=make(panel,'div');actions.className='matching-company-actions';
   const manual=button(actions,'添加输入的全名',()=>{const name=search.value.trim();if(name){values.add(name);search.value='';update();void read(1);changed();search.focus();}});
   const prev=button(actions,'上一页',()=>read(page-1)),next=button(actions,'下一页',()=>read(page+1)),retry=button(actions,'重试',()=>read(page));
   let page=1,serial=0,timer,controller;
   function update(){
     summary.textContent=values.size?[...values].join('、'):'不限';
     chosen.replaceChildren();
     for(const name of values){const remove=button(chosen,name+' ×',()=>{values.delete(name);update();search.focus();changed();});remove.setAttribute('aria-label','移除 '+name);}
     for(const input of list.querySelectorAll('input'))input.checked=values.has(input.value);
     manual.hidden=!search.value.trim()||values.has(search.value.trim());
   }
   function cancel(){clearTimeout(timer);controller?.abort();serial++;}
   async function read(number){
     cancel();page=number;const ticket=serial;controller=new AbortController();
     list.replaceChildren();prev.hidden=next.hidden=retry.hidden=true;status.textContent='';
     const query=new URLSearchParams({companyView:'directory',q:search.value.trim(),page:String(page),pageSize:'20',userState:({saved:'saved',followed:'my_jobs'})[scope()]??'all'});
     try{
       const data=await requestJson('/api/profile/opportunities/companies?'+query,{headers:{'x-profile-key':key},signal:controller.signal});
       if(serial!==ticket||!details.open||!panel.isConnected)return;
       for(const name of data.names){const row=make(list,'label'),input=make(row,'input');input.type='checkbox';input.value=name;input.checked=values.has(name);highlightSearch(make(row,'span'),name,query.get('q'));
         input.onchange=()=>{input.checked?values.add(name):values.delete(name);update();changed();};}
       if(!data.names.length)status.textContent='没有匹配的公司';
       prev.hidden=page<=1;next.hidden=!data.hasMore;
     }catch{if(serial===ticket&&details.open&&panel.isConnected){status.textContent='公司列表读取失败';retry.hidden=false;}}
   }
   search.oninput=()=>{cancel();list.replaceChildren();status.textContent='';prev.hidden=next.hidden=retry.hidden=true;update();timer=setTimeout(()=>read(1),180);};
   details.onkeydown=event=>{if(event.key==='Escape'&&details.open){event.preventDefault();event.stopPropagation();details.open=false;summary.focus();}};
   details.ontoggle=()=>{if(details.open){search.focus({preventScroll:true});void read(1);}else cancel();};
   update();return {read:()=>[...values],refresh:()=>{if(details.open)void read(1);}};
 }

 async function open(){
   show('AI 智能匹配',true);const p=getPreferences(),field=(parent,label,value,type='text')=>{const n=make(make(parent,'label',label),'input');n.type=type;n.value=value??'';return n;};
    const scopeSection=make(body,'fieldset');scopeSection.className='match-scope';make(scopeSection,'legend','筛选范围');const scopes=new Map();for(const [value,label]of [['all','全部岗位'],['saved','已收藏'],['followed','跟进中']]){const item=make(scopeSection,'label'),input=make(item,'input');input.type='radio';input.name='match-scope';input.value=value;input.checked=(draft?.scope??'all')===value;make(item,'span',label);scopes.set(value,input);}
    installScopeIndicator(scopeSection);
    const group=title=>{const section=make(body,'section');section.className='match-condition-group';make(section,'h3',title);const fields=make(section,'div');fields.className='pool-match-fields';return fields;};
    const basics=group('地点与岗位类型'),hard=group('薪资与关键词');
   const select=(parent,label,choices,value)=>choiceMenu(parent,{label,options:choices,selected:[String(value??'')],onChange:()=>rememberConditions()});
   const multi=(parent,label,choices,values=[],typeahead)=>choiceMenu(parent,{label,typeahead,options:[...new Set([...values,...choices])].map(v=>[v,v]),selected:values,multiple:true,onChange:()=>rememberConditions()});
    function cityChooser(parent,label,values=[]){
     const selected=values.map(v=>canonicalCity(v));
     const extras=[...new Set(['远程',...(p.cities??[]).map(v=>canonicalCity(v)),...selected])].filter(v=>v&&!GEOGRAPHY_CITIES.includes(v));
     const pairs=names=>names.map(name=>[name,name]);
     const groups=GEOGRAPHY_REGIONS.map(region=>({label:region.province,options:pairs(region.cities)}));
     groups.push({label:'其他地点',options:pairs(extras)});
     return choiceMenu(parent,{label,groups,options:pairs([...new Set([...selected,...GEOGRAPHY_CITIES,...extras])]),selected,multiple:true,onChange:()=>rememberConditions()});
    }
    const cities=cityChooser(basics,'工作城市',draft?.cities);
    const types=multi(basics,'工作性质',['全职','实习','兼职','劳务派遣','合同制'],draft?.employmentTypes,{'全职':'qz quanzhi','实习':'sx shixi','兼职':'jz jianzhi','劳务派遣':'lwpq laowupaiqian','合同制':'htz hetongzhi'});
   const currentScope=()=>[...scopes].find(([,input])=>input.checked)?.[0]??'all';
   const companies=exclusionPicker(hard,draft?.excludeCompanies??[],currentScope,()=>rememberConditions());
   for(const input of scopes.values())input.addEventListener('change',companies.refresh);
   const salary=select(hard,'月薪底线（元）',[['','不限'],...[...new Set([3000,5000,8000,10000,12000,15000,20000,30000,50000,...(draft?.minimumSalary?[draft.minimumSalary]:[])])].sort((a,b)=>a-b).map(n=>[String(n),n+' 元'])],draft?.minimumSalary);
   const required=field(hard,'必含关键词',draft?.requiredKeywords?.join('，')),excluded=field(hard,'排除关键词',draft?.excludeKeywords?.join('，'));
    const expiredLabel=make(body,'label');expiredLabel.className='match-check';const expired=make(expiredLabel,'input');expired.type='checkbox';expired.checked=draft?.excludeExpired!==false;expiredLabel.append('排除已结束招聘');
    const softFields=group('排序偏好');
    const preferredCities=cityChooser(softFields,'优先城市',draft?.preferredCities??p.cities??[]);
   const selectedRoles=draft?.preferredRoles??p.keywords??[];
   const roleGroups=Object.entries(roleFamilies).map(([label,names])=>({label,options:names.split(' ').map(name=>[name,name])}));
   const known=new Set(roleGroups.flatMap(group=>group.options.map(([v])=>v)));
   const extra=[...new Set([...selectedRoles,...(p.keywords??[])])].filter(name=>!known.has(name));
   if(extra.length)roleGroups.unshift({label:'我的方向',options:extra.map(name=>[name,name])});
   const roles=choiceMenu(softFields,{label:'优先方向',groups:roleGroups,backLabel:'返回分类',options:roleGroups.flatMap(group=>group.options),multiple:true,selected:selectedRoles,onChange:()=>rememberConditions()});
    let submitting=false;
    function rememberConditions(){draft={scope:currentScope(),cities:cities.read(),employmentTypes:types.read(),excludeCompanies:companies.read(),requiredKeywords:split(required.value),excludeKeywords:split(excluded.value),minimumSalary:salary.value===''?null:Number(salary.value),excludeExpired:expired.checked,preferredCities:preferredCities.read(),preferredRoles:roles.read()};
     if(previewRead&&!submitting&&JSON.stringify(previewRead.criteria)!==JSON.stringify(draft))cancelPreview();
     message.textContent='';
   }
   body.onchange=body.oninput=rememberConditions;
   const roundOptions={reassess:false};
   async function startMatching(){
     if(previewRead||busy||!validLimit())return;
     rememberConditions();
     const criteria=draft,generation=viewGeneration,controller=new AbortController();
     const request={controller,criteria,finish:()=>{
       start.disabled=false;start.textContent='开始匹配';start.removeAttribute('aria-busy');
     }};
     const current=()=>previewRead===request&&generation===viewGeneration&&d.open;
     let reading=false,restoreFocus=false;
     previewRead=request;start.disabled=true;start.setAttribute('aria-busy','true');
     profileLink.hidden=true;
     try{
       if(current()){
         start.textContent='正在筛选';reading=true;
         const prefs=await matchPrefs.read();roundOptions.reassess=prefs.reassess??false;
         const plan=await api('global-matching',{action:'prepareRound',criteria,...roundOptions,limit:await readLimit({forStart:true})},controller.signal);
         if(!current())return;
         reading=false;
         if(!plan.batchCount){message.textContent=plan.eligible?errors.match_no_remaining:'此范围内暂无符合条件的岗位';return;}
         if(!plan.profileReady){profileLink.hidden=false;message.textContent=errors.match_profile_required;return;}
         start.textContent='正在开始';
         restoreFocus=true;submitting=true;busy=true;
         const record=await startRound(plan,controller.signal);if(!record)return;
         if(current())selectScope('match:'+record.id);
         return;
       }
     }catch(error){
       if(current())message.textContent=reading?(error.message==='match_invalid_criteria'?'筛选条件无效，请修改后重试':'筛选范围读取失败，请重试'):errorText(error);
     }finally{
       if(submitting){busy=false;submitting=false;}
       if(previewRead===request){request.finish();previewRead=null;if(restoreFocus&&d.open)start.focus({preventScroll:true});}
     }
   }
   button(footer,'取消',()=>d.close());
   const profileLink=make(footer,'a','完善我的经历');profileLink.href='/profile';profileLink.className='ui-action-link';profileLink.hidden=true;
   const start=button(footer,'开始匹配',()=>void startMatching());
   const validLimit=addGear(footer,roundOptions);
 }
 async function poll(){
   if(polling||active?.status!=='running')return;
   const record=active;polling=true;
   try{
     const {record:next}=await api('global-matching?roundStatus='+encodeURIComponent(record.id));
     if(active?.key!==record.key)return;
     if(!next||next.status!==record.status||next.stage!==record.stage||next.reviewed!==record.reviewed||next.roundReviewed!==record.roundReviewed){
       await onRefreshScope();
     }
   }catch{/* The next progress read can recover from a transient connection failure. */}
   finally{polling=false;}
 }
 if(location.hash==='#match')void open();
 if(location.hash==='#match-history')void historyView();
 const timer=setInterval(poll,800);addEventListener('pagehide',()=>{clearInterval(timer);operation?.abort();},{once:true});
 return {bindScope};
}
