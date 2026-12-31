// @ts-check
/** @import {Conditions, MatchControls, Active, Preview, HistoryItem, MatchingApi, LegacyPage} from '../matching-client-contract.ts' */
/** @import {Pair} from '../../ui/src/ChoiceRows.tsx' */
import {mountMatchingScope,mountCompanyFilter,mountMatchQuota} from './appearance-page.mjs';
import {revealPanelContent} from './panel-motion.mjs';
import {taskDialog} from './task-dialog.mjs';
import {gearPreferences} from './gear-preferences.mjs';
import {highlightSearch} from './search-highlight.mjs';
import {matchingRecordName as label,matchingNameSummary} from './matching-record-name.mjs';
import {watchActionFeedback} from './action-feedback.mjs';
import {choiceMenu} from './choice-menu.mjs';
import {showReadPlaceholder} from './read-state.mjs';
import {showResultToast,anchoredPopover,closeIcon,confirmAction,dialogTitleHelp,emptyState,mountExperienceNudge} from './ui-surfaces.mjs';
import {afterSurfaceExit,reducedSurfaceMotion} from './surface-motion.mjs';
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
/** @type {Record<string,string>} */
const errors={ai_matching_context_exceeded:'本批材料超过当前模型的上下文容量',ai_matching_request_size:'服务商拒绝了本批请求大小',ai_matching_output_required:'当前服务商要求指定输出长度，无法按此设置匹配',ai_invalid_response:'未收到可读取的匹配结果',match_output_limit:'服务商截断了本批输出，匹配未完成',match_no_remaining:'没有可继续匹配的在库岗位',match_input_budget:'岗位资料超出本批输入限额',match_scope_too_large:'上次匹配未完成，可重试当前范围。',match_profile_required:'请先在「我的经历」保存一项技能或经历，再进行匹配。',ai_capability_required:'匹配需要结构化输出。请在 AI 服务配置验证该能力，仍可浏览和筛选岗位。',match_preview_changed:'岗位或个人资料已改变，请重新筛选并核对范围。',match_preview_required:'请先筛选并核对范围。',match_busy:'已有匹配正在运行，请先停止当前任务。',match_inputs_changed:'岗位、个人资料或模型已变化，请重新开始。',match_incomplete_ranking:'全局排序未完成，已保存分析结果，可继续。',match_invalid_result:'模型未提供有效依据，请检查模型后继续。',match_invalid_response:'模型未返回可读取的岗位评估，已保留有效结果。',match_stopped:'已停止；已发出的请求仍可能计费。',match_interrupted:'运行已中断，可继续剩余分析。',match_running:'请先停止此任务再删除。',match_name_required:'请输入名称（最多100字）。'};
/** @param {{message:string}} e */
const errorText=e=>errors[e.message]??aiError(e);
import {matchTaskState} from './matching-progress.mjs';
export {installMatchingProgress} from './matching-progress.mjs';
// The dot leaves and lands inside the two rings so it never crosses the option text.
/** @param {MatchControls} config */
export function installPoolMatching({key,onSelectScope,onRefreshScope,onDeleteScope,getPreferences=()=>({})}){
 /** @type {MatchingApi} @param {string} path @param {unknown} [input] @param {AbortSignal} [signal] */
 const api=(path,input,signal)=>requestJson('/api/profile/'+path,{signal,method:input===undefined?'GET':'POST',headers:{'x-profile-key':key,...(input===undefined?{}:{'content-type':'application/json'})},...(input===undefined?{}:{body:JSON.stringify(input)})});
 /** @template {keyof HTMLElementTagNameMap} K @param {Element} p @param {K} t @param {string} [s] */
 const make=(p,t,s)=>{const n=document.createElement(t);if(s!==undefined)n.textContent=s;p.append(n);return n;};
 /** @param {Element} p @param {string} s @param {(event:MouseEvent)=>void} fn */
 const button=(p,s,fn)=>{const b=make(p,'button',s);b.type='button';b.className='secondary';b.onclick=fn;return b;};
 const search=/** @type {HTMLInputElement} */(document.getElementById('pool-q'));
 void mountExperienceNudge(search.closest('.pool-search'),()=>requestJson('/api/profile',{method:'GET',headers:{'x-profile-key':key}}),"可用已保存的技能或经历进行匹配，岗位浏览和筛选不受影响。");
 const line=make(/** @type {HTMLElement} */(search.parentElement),'div');line.className='pool-search-line';search.before(line);line.append(search);
 const panel=make(line,'div');panel.className='pool-matching-panel';panel.setAttribute('role','group');panel.setAttribute('aria-label','AI 智能匹配');
 const head=make(panel,'div');head.className='pool-matching-actions';
 const entry=button(head,'AI 智能匹配',()=>open());entry.className='primary pool-matching-start';entry.id='pool-ai-match';entry.setAttribute('aria-haspopup','dialog');entry.setAttribute('aria-controls','pool-match-dialog');const glyph=document.createElementNS('http://www.w3.org/2000/svg','svg');glyph.setAttribute('viewBox','0 0 24 24');glyph.setAttribute('aria-hidden','true');glyph.innerHTML='<path d="m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4Z"/>';entry.prepend(glyph);
 entry.title='用我的经历对照岗位要求';
 const d=make(document.body,'dialog');d.className='round2-match-dialog suite-dialog workbench-drawer edit-modal';d.id='pool-match-dialog';const header=make(d,'header');header.className='drawer-heading';const heading=make(header,'h2','AI 智能匹配');
 const help=dialogTitleHelp(heading,'根据我的经历匹配岗位',{label:'匹配依据',id:'match-basis-tip'});
 heading.id='pool-match-title';d.setAttribute('aria-labelledby',heading.id);const close=button(header,'×',()=>d.close());close.className='secondary drawer-close';close.autofocus=true;closeIcon(close,'关闭匹配');const tabs=make(d,'nav');tabs.className='round2-config-tabs match-mode-tabs';tabs.setAttribute('aria-label','匹配方式');const newMatch=button(tabs,'新建匹配',()=>open()),historyMatch=button(tabs,'历史匹配',()=>historyView());
 for(const [control,path] of /** @type {const} */([[newMatch,'M12 5v14M5 12h14'],[historyMatch,'M3 12a9 9 0 1 1 2.7 6.4M3 12V6m0 6h6m3-4v5l3 2']])){const icon=/** @type {SVGElement} */(glyph.cloneNode(false));icon.innerHTML='<path d="'+path+'"/>';control.prepend(icon);}
 const body=make(d,'div');body.className='round2-match-body drawer-body';const message=make(d,'p');message.role='status';message.className='pool-task-status';watchActionFeedback(message);const footer=make(d,'footer');footer.className='drawer-footer';let busy=false;
 /** @type {Conditions|null} */
 let draft=null;
 let viewGeneration=0;
 /** @type {{criteria:Conditions|null,controller:AbortController,finish():void}|null} */
 let previewRead=null;
 let searchTerm='';
 /** @type {string|null} */
 let historyFocus=null;
 let historyScroll=0;
 // Keep the form and its native controls through dialog exit. Replace them only with the next view.
  /** @type {ReturnType<typeof import('./appearance-page.mjs').mountMatchHistory>|undefined} */
 let historyRows;
 /** @type {ReturnType<typeof mountMatchingScope>|undefined} */
 let scopeView;
 function releaseScope(){scopeView?.release();scopeView=undefined;}
 function releaseHistory(){
   historyRows?.release();
   historyRows=undefined;
 }
 function cancelPreview(){const read=previewRead;if(!read)return;previewRead=null;read.controller.abort();read.finish();}
 d.addEventListener('close',()=>{
   if(d.open)return;
   const rows=historyRows;
   viewGeneration++;cancelPreview();operation?.abort();
   if(rows)afterSurfaceExit(d,()=>{if(!d.open&&rows===historyRows)releaseHistory();});
 });

 /** @param {string} name */
 const show=(name,showHelp=false,view=name==='历史匹配'?'history':'new')=>{
   const changed=d.open&&body.dataset.view!==view;
   releaseHistory();releaseScope();
   viewGeneration++;cancelPreview();footer.hidden=false;body.dataset.view=view;d.dataset.matchView=view;tabs.hidden=view!=='new'&&view!=='history';newMatch.setAttribute('aria-pressed',String(view==='new'));historyMatch.setAttribute('aria-pressed',String(view==='history'));for(const cls of ['analysis-history-dialog','resume-history-dialog'])d.classList.toggle(cls,view==='history');body.oninput=body.onchange=null;heading.textContent=name;help.setVisible(showHelp);body.replaceChildren();footer.replaceChildren();message.textContent='';
   if(!d.open)d.showModal();
   else if(changed&&view!=='history')revealPanelContent(body);
   if(changed||view==='history')d.scrollTop=0;
   return changed;
 };
 /** @param {()=>Promise<void>} fn */
 const act=async fn=>{if(busy)return;busy=true;d.setAttribute('aria-busy','true');try{await fn();}catch(e){message.textContent=errorText(/** @type {Error} */(e));}finally{busy=false;d.removeAttribute('aria-busy');}};
 /** @param {HistoryItem} r */
 const bounded=r=>r?.ruleVersion==='bounded-match-v1';
 const matchPrefs=gearPreferences(key);
 /** @type {Promise<unknown>} */
 let limitWrite=Promise.resolve();
 async function readLimit(){await limitWrite.catch(()=>{});return (await api('global-matching?settings=explicit')).limit;}
 const limitError=()=>{message.textContent='匹配额度读取或保存失败，请重试';};

 /** @param {HTMLElement} parent @param {{reassess:boolean}} options @param {{value:string|null}|null} [localLimit] */
 function addGear(parent,options,localLimit=null){
   return mountMatchQuota(parent,{
     dialog:d,options,localLimit,preferences:matchPrefs,readLimit,limitError,anchoredPopover,dialogTitleHelp,
     writeLimit(limit,failed){
       limitWrite=limitWrite.catch(()=>{}).then(()=>api('global-matching',{action:'saveLimit',limit})).catch(error=>{failed();throw error;});
       void limitWrite.catch(()=>{});
     }
   });
 }
 /** @param {Preview} plan @param {AbortSignal} signal @param {string} [id] */
 async function startRound(plan,signal,id){
   const signature=await bindAIRequest((path,input)=>api(path.replace('/api/profile/',''),input,signal),'matching',undefined,signal);
   if(signal.aborted)return null;
   return (await api('global-matching',{action:'startRound',id,previewFingerprint:plan.previewFingerprint,configurationSignature:signature})).record;
 }
 /** @param {HistoryItem} r */
 const status=r=>bounded(r)&&r.status==='completed'&&r.reviewed<r.eligible?'本轮结束':r.status==='completed'?'已完成':r.status==='running'?'运行中':r.status==='paused'?'已暂停':'失败';
 /** @param {HistoryItem} r */
 const date=r=>r.createdAt?new Date(r.createdAt).toLocaleString('zh-CN',{hour12:false}):'';
 /** @type {Active|null} */
 let active=null;
 /** @type {AbortController|null} */
 let operation=null;
 let polling=false;
 const filterScope=document.createElement('span');filterScope.className='pool-match-scope pool-match-filter';
 const exit=button(filterScope,'',()=>{selectScope(null);entry.focus({preventScroll:true});});
 const task=button(filterScope,'继续匹配',event=>{if(event.detail>1&&active?.status==='running')return;void dispatchTask();});task.id='pool-match-task';task.hidden=true;
 let pointerCancel=false;
 /** @type {string|null} */
 let stopping=null;
 /** @type {string|null} */
 let starting=null;
 task.onpointerenter=e=>{if(e.pointerType!=='touch'&&active?.status==='running'){pointerCancel=true;paintTask(active);}};
 task.onpointerleave=()=>{pointerCancel=false;if(active)paintTask(active);};
 /** @param {Active} record */
 function paintTask(record){
   const {text,label,cancel,failed,ratio,disabled}=matchTaskState(record,pointerCancel,starting,stopping);
   if(task.textContent!==text)task.textContent=text;
   task.dataset.state=record.status;task.dataset.cancel=String(cancel);
   task.setAttribute('aria-label',label);task.title=failed&&record.error?errorText({message:record.error}):label;
   task.style.setProperty('--match-progress',(ratio*100)+'%');
   task.disabled=disabled;
 }
 async function dispatchTask(){
   const record=active;if(!record||task.hidden||task.disabled)return;
   if(record.status==='running'){
     if(stopping)return;
     stopping=record.key;paintTask(record);
     try{await api('global-matching',{action:'stop',id:record.id});if(active?.key===record.key)await onRefreshScope();}
     catch(e){if(active?.key===record.key)showResultToast(errorText(/** @type {Error} */(e)),{error:true});}
     finally{stopping=null;if(active?.key===record.key)paintTask(active);}
     return;
   }
   if(operation||busy||!record.canContinue||resume.dialog.open)return;
   if(record.status!=='failed'){await continueRound(record);return;}
   const controller=new AbortController();operation=controller;starting=record.key;paintTask(record);
   const current=()=>!controller.signal.aborted&&active?.key===record.key;
   try{
     await limitWrite;
     if(!current())return;
     const plan=await api('global-matching',{action:'prepareRound',id:record.id,allSelected:true},controller.signal);
     if(!current())return;
     if(!plan.batchCount)throw Error('match_no_remaining');
     if(!plan.profileReady)throw Error('match_profile_required');
     const started=await startRound(plan,controller.signal,record.id);
     if(started&&current()){bindScope({...started,key:record.key,canContinue:record.canContinue});await onRefreshScope();}
   }catch(e){if(current())showResultToast(errorText(/** @type {Error} */(e)),{error:true});}
   finally{if(operation===controller)operation=null;if(starting===record.key)starting=null;if(active?.key===record.key)paintTask(active);}
 }
 /** @param {string|null} key */
 function selectScope(key){operation?.abort();if(d.open)d.close();return onSelectScope(key);}
 /** @param {Active|null} record */
 function bindScope(record){
   const changed=record?.key!==active?.key;
   if(changed){operation?.abort();pointerCancel=false;}
   if(resume.dialog.open&&(changed||record?.status==='running'||record?.reviewed!==active?.reviewed))resume.dialog.close();
   if(record?.status!=='running'||active?.status!=='running')pointerCancel=false;
   active=record;
   if(!record){if(filterScope.contains(document.activeElement))entry.focus({preventScroll:true});filterScope.remove();return;}
   const chips=/** @type {HTMLElement} */(document.getElementById('pool-filter-chips'));
   if(chips.lastElementChild!==filterScope)chips.append(filterScope);
   const label='当前匹配：'+record.name+' ×';
   if(exit.textContent!==label){exit.textContent=label;exit.title=record.name;exit.setAttribute('aria-label','退出匹配范围：'+record.name);}
   const hide=!record.id||record.key.startsWith('legacy:')||(record.status!=='running'&&(!record.canContinue||record.reviewed>=record.eligible));
   if(hide&&document.activeElement===task)exit.focus({preventScroll:true});
   task.hidden=hide;if(!hide)paintTask(record);
 }
 /** @param {string} id @param {string} title @param {string} field @param {string} action */
 function matchInput(id,title,field,action){
   const task=taskDialog({id,title,nodes:[]});
   const label=make(task.body,'label',field),input=make(label,'input');
   const actions=make(task.dialog,'footer');
   button(actions,'取消',()=>task.dialog.close());
   const submit=button(actions,action,()=>{});submit.className='primary';
   input.required=true;
   input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();submit.click();}};
   return {...task,input,submit};
 }
 const resume=matchInput('pool-resume-dialog','继续匹配','本轮匹配数量','开始匹配');
 const remainingLine=make(resume.body,'p');resume.body.prepend(remainingLine);
 remainingLine.id='pool-resume-remaining';resume.input.setAttribute('aria-describedby',remainingLine.id);
 resume.input.id='pool-resume-count';resume.input.inputMode='numeric';resume.input.pattern='[0-9]+';
 let resumeGeneration=0;
 resume.dialog.addEventListener('close',()=>{
   if(!resume.dialog.open){resumeGeneration++;operation?.abort();}
 });
 /** @param {Active} record */
 async function continueRound(record){
   const {dialog,input,submit,status}=resume,remaining=record.eligible-record.reviewed;
   if(remaining<=0)return;
   const generation=++resumeGeneration;
   const current=()=>generation===resumeGeneration&&dialog.open&&active?.key===record.key;
   remainingLine.textContent='剩余 '+remaining+' 个岗位';
   status.textContent='';input.value='';submit.removeAttribute('aria-busy');submit.disabled=input.disabled=true;
   resume.show();
   try{
     const [prefs,limit]=await Promise.all([matchPrefs.read(),readLimit()]);
     if(!current())return;
     const previous=prefs.resumeMatchLimit??limit??remaining;
     input.value=String(Math.min(remaining,Number(previous)));
     input.disabled=submit.disabled=false;input.focus();input.select();
     input.oninput=()=>{input.setCustomValidity('');status.textContent='';};
     submit.onclick=async()=>{
       if(operation||!current())return;
       const n=Number(input.value);
       if(!/^[0-9]+$/.test(input.value)||!Number.isSafeInteger(n)||n<1){
         input.setCustomValidity('请输入正整数');input.reportValidity();return;
       }
       const resumeLimit=Math.min(n,remaining);
       input.value=String(resumeLimit);
       const controller=new AbortController();operation=controller;
       input.disabled=submit.disabled=true;submit.setAttribute('aria-busy','true');status.textContent='';
       try{
         const plan=await api('global-matching',{action:'prepareRound',id:record.id,allSelected:true,resumeLimit,reassess:false},controller.signal);
         if(!current()||controller.signal.aborted)return;
         if(!plan.batchCount)throw Error('match_no_remaining');
         if(plan.batchCount>resumeLimit)throw Error('match_preview_changed');
         if(!plan.profileReady)throw Error('match_profile_required');
         const started=await startRound(plan,controller.signal,record.id);
         if(!started)return;
         if(resumeLimit!==Number(prefs.resumeMatchLimit)&&!(resumeLimit===remaining&&Number(previous)>remaining)){
           void matchPrefs.save({resumeMatchLimit:String(resumeLimit)}).catch(()=>showResultToast('本轮数量未记住，下次请重新核对。',{error:true}));
         }
         if(current())dialog.close();
         if(active?.key===record.key){
           bindScope({...started,key:record.key,canContinue:record.canContinue});
           await onRefreshScope().catch(()=>showResultToast('岗位列表刷新失败，请重试。',{error:true}));
         }
       }catch(e){if(current())status.textContent=errorText(/** @type {Error} */(e));}
       finally{
         if(operation===controller)operation=null;
         if(generation===resumeGeneration){submit.removeAttribute('aria-busy');input.disabled=submit.disabled=false;}
       }
     };
   }catch{if(current())status.textContent='匹配数量读取失败，请关闭后重试。';}
 }
 /** @param {HTMLElement} parent @param {HistoryItem} r @param {()=>void} removed */
 function historyActions(parent,r,removed){
   /** @type {ReturnType<typeof showResultToast>|undefined} */
   let failureToast;
   const more=button(parent,'更多',()=>popup.show());more.classList.add('small');more.dataset.reserveLabel='删除中…';more.setAttribute('aria-haspopup','true');
   const panel=make(parent,'div'),popup=anchoredPopover(more,panel,{width:150,menu:true});
   button(panel,'重命名',()=>{popup.hide();rename(r);});
   if(r.status!=='running')button(panel,'删除',()=>act(async()=>{
     popup.hide();
     if(!await confirmAction('删除匹配历史？岗位池原始岗位和用量账本保留。',{copyId:'P029',opener:more}))return;
     failureToast?.dismiss?.();
     const view=/** @type {HTMLButtonElement} */(parent.querySelector('[data-history-id]'));
     more.disabled=view.disabled=true;more.textContent='删除中…';parent.setAttribute('aria-busy','true');
     try{
       const receipt=await api('global-matching',{action:'delete',id:r.id,confirmed:true,receiptOnly:true});
       if(receipt?.deleted!==r.id)throw Error('match_delete_receipt_missing');
     }catch{
       // A lost reply can follow a committed deletion. Check the same id without repeating the write.
       const state=await api(/** @type {`global-matching?roundStatus=${string}`} */('global-matching?roundStatus='+encodeURIComponent(r.id))).catch(()=>null);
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
 const renameTask=matchInput('pool-match-rename','重命名匹配记录','名称','保存名称');
 /** @param {HistoryItem} r */
 function rename(r){
   const {dialog,input,submit,status}=renameTask;
   status.textContent='';input.value=label(r);input.maxLength=100;
   submit.onclick=async()=>{
     if(busy||!input.reportValidity())return;
     busy=true;input.disabled=submit.disabled=true;
     try{
       await api('global-matching',{action:'rename',id:r.id,name:input.value});
       dialog.close();await onRefreshScope();
       if(d.open&&body.dataset.view==='history')await historyView();
     }catch(e){
       if(dialog.open)status.textContent=errorText(/** @type {Error} */(e));
       else showResultToast(errorText(/** @type {Error} */(e)),{error:true});
     }finally{busy=false;input.disabled=submit.disabled=false;}
   };
   renameTask.show();input.focus();input.select();
 }
 /** @param {()=>boolean} current */
 async function legacyHistory(current) {
   /** @type {HistoryItem[]} */
   const history=[];
   /** @type {number|null} */
   let offset=0;
   /** @type {number|undefined} */
   let total;
   do {
     /** @type {LegacyPage} */
     const page=await api(/** @type {`job-search/history?offset=${string}`} */('job-search/history?offset='+offset+(total===undefined?'':'&until='+total)));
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
     const [modern,legacy,views]=await Promise.all([
       api('global-matching?summaries=1'),legacyHistory(current),import('./appearance-page.mjs')
     ]);
     if(!current())return;
     if(!Array.isArray(modern.history)||!Array.isArray(legacy.history))throw Error('match_history_unavailable');
     const records=modern.history;
     const showEmpty=()=>{body.replaceChildren(region);region.replaceChildren();emptyState(region,{title:'还没有匹配记录',icon:'job',heading:'h3',compact:true});};
     if(!records.length&&!legacy.history.length){showEmpty();return;}
     region.remove();
     const search=make(body,'input');search.type='search';search.placeholder='搜索历史记录';search.setAttribute('aria-label',search.placeholder);search.value=searchTerm;
     const list=make(body,'div');list.className='resume-history-list';
     const noHits=make(body,'div');noHits.className='pool-history-state';
     emptyState(noHits,{title:'没有符合条件的匹配记录',heading:'h3',secondary:{label:'清空搜索',onClick:()=>{search.value='';filter();search.focus();}}});
     const rows=views.mountMatchHistory(list,search,noHits,records,legacy.history,{
       label,date,status,summary:matchingNameSummary,menu:historyActions,highlight:highlightSearch,
       open(id,scope){
         historyFocus=id;historyScroll=d.scrollTop;selectScope(scope);
       },
       onRemoved(id,empty){
         if(historyFocus===id)historyFocus=null;
         if(empty){
           searchTerm='';historyScroll=0;releaseHistory();showEmpty();close.focus({preventScroll:true});
           return;
         }
         historyScroll=d.scrollTop;
       }
     });
     historyRows=rows;
     function filter(){searchTerm=search.value;rows.filter();}
     search.oninput=filter;filter();
     d.scrollTop=historyScroll;const selected=[...list.querySelectorAll('button')].find(b=>b.dataset.historyId===historyFocus&&!/** @type {HTMLElement} */(b.parentElement).hidden);
     if(selected){/** @type {HTMLElement} */(selected.parentElement).setAttribute('aria-current','true');selected.focus({preventScroll:true});}
   }catch{
     if(!current())return;releaseHistory();body.replaceChildren(region);region.replaceChildren();
     emptyState(region,{title:'匹配历史读取失败',heading:'h3',secondary:{label:'重试',onClick:historyView}});
   }finally{if(changed&&current())revealPanelContent(body);}
 }
 /** @param {string} v */
 const split=v=>v.split(/[,，、\n]/).map(v=>v.trim()).filter(Boolean);

 async function open(){
   show('AI 智能匹配',true);const p=getPreferences();
   /** @param {HTMLElement} parent @param {string} label @param {string|undefined} value */
   const field=(parent,label,value,type='text')=>{const n=make(make(parent,'label',label),'input');n.type=type;n.value=value??'';return n;};
    const scopeSection=make(body,'fieldset');scopeSection.className='match-scope';
    const view=scopeView=mountMatchingScope(scopeSection,draft?.scope??'all',reducedSurfaceMotion);
    /** @param {string} title */
    const group=title=>{const section=make(body,'section');section.className='match-condition-group';make(section,'h3',title);const fields=make(section,'div');fields.className='pool-match-fields';return fields;};
    const basics=group('地点与岗位类型'),hard=group('薪资与关键词');
   /** @param {HTMLElement} parent @param {string} label @param {Pair[]} choices @param {number|null|undefined} value */
   const select=(parent,label,choices,value)=>choiceMenu(parent,{label,options:choices,selected:[String(value??'')],onChange:()=>rememberConditions()});
   /** @param {HTMLElement} parent @param {string} label @param {string[]} choices @param {string[]} [values] @param {Record<string,string>} [typeahead] */
   const multi=(parent,label,choices,values=[],typeahead)=>choiceMenu(parent,{label,typeahead,options:[...new Set([...values,...choices])].map(v=>[v,v]),selected:values,multiple:true,onChange:()=>rememberConditions()});
    /** @param {HTMLElement} parent @param {string} label @param {string[]} [values] */
    function cityChooser(parent,label,values=[]){
     const selected=values.map(v=>canonicalCity(v));
     const extras=[...new Set(['远程',...(p.cities??[]).map(v=>canonicalCity(v)),...selected])].filter(v=>v&&!GEOGRAPHY_CITIES.includes(v));
     /** @param {string[]} names @returns {Pair[]} */
     const pairs=names=>names.map(name=>[name,name]);
     const groups=GEOGRAPHY_REGIONS.map(region=>({label:region.province,options:pairs(region.cities)}));
     groups.push({label:'其他地点',options:pairs(extras)});
     return choiceMenu(parent,{label,groups,options:pairs([...new Set([...selected,...GEOGRAPHY_CITIES,...extras])]),selected,multiple:true,onChange:()=>rememberConditions()});
    }
    const cities=cityChooser(basics,'工作城市',draft?.cities);
    const types=multi(basics,'工作性质',['全职','实习','兼职','劳务派遣','合同制'],draft?.employmentTypes,{'全职':'qz quanzhi','实习':'sx shixi','兼职':'jz jianzhi','劳务派遣':'lwpq laowupaiqian','合同制':'htz hetongzhi'});
   const currentScope=/** @type {()=>Conditions['scope']} */(view.read);
   const companies=mountCompanyFilter(hard,draft?.excludeCompanies??[],{
     scope:currentScope,changed:()=>rememberConditions(),
     request:(query,signal)=>requestJson('/api/profile/opportunities/companies?'+query,{headers:{'x-profile-key':key},signal}),
   });
   for(const input of view.inputs)input.addEventListener('change',companies.refresh);
   const salary=select(hard,'月薪底线（元）',[['','不限'],...[...new Set([3000,5000,8000,10000,12000,15000,20000,30000,50000,...(draft?.minimumSalary?[draft.minimumSalary]:[])])].sort((a,b)=>a-b).map(n=>/** @type {Pair} */([String(n),n+' 元']))],draft?.minimumSalary);
   const required=field(hard,'必含关键词',draft?.requiredKeywords?.join('，')),excluded=field(hard,'排除关键词',draft?.excludeKeywords?.join('，'));
    const expiredLabel=make(body,'label');expiredLabel.className='match-check';const expired=make(expiredLabel,'input');expired.type='checkbox';expired.checked=draft?.excludeExpired!==false;expiredLabel.append('排除已结束招聘');
    const softFields=group('排序偏好');
    const preferredCities=cityChooser(softFields,'优先城市',draft?.preferredCities??p.cities??[]);
   const selectedRoles=draft?.preferredRoles??p.keywords??[];
   /** @type {{label:string,options:Pair[]}[]} */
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
     const criteria=/** @type {Conditions} */(draft),generation=viewGeneration,controller=new AbortController();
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
         await limitWrite;
         if(!current())return;
         const plan=await api('global-matching',{action:'prepareRound',criteria,...roundOptions,allSelected:true},controller.signal);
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
       if(current())message.textContent=reading?(/** @type {Error} */(error).message==='match_invalid_criteria'?'筛选条件无效，请修改后重试':'筛选范围读取失败，请重试'):errorText(/** @type {Error} */(error));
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
     const {record:next}=await api(/** @type {`global-matching?roundStatus=${string}`} */('global-matching?roundStatus='+encodeURIComponent(record.id)));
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
