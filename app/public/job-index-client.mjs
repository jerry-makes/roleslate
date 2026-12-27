// @ts-check
/**
 * @typedef {import('../job-index-search.mjs').IndexSource} IndexSource
 * @typedef {import('../job-index-search.mjs').Opening & {searchPreview:string}} Preview
 * @typedef {{q:string,rows:Preview[],controller:AbortController,message?:string,partial?:boolean}} Attempt
 * @typedef {{
 *   (path:'/index-search'):Promise<{source:IndexSource|null}>;
 *   (path:'/index-search',method:'POST',body:import('../job-index-search.mjs').IndexRequest,
 *     options:{signal:AbortSignal}):Promise<import('../job-index-search.mjs').IndexReply>;
 * }} IndexApi
 */

/** @param {URLSearchParams} query */
function scope(query){
 const copy=new URLSearchParams(query);
 copy.delete('pageSize');
 copy.sort();
 return copy.toString();
}

/** @param {string} name @param {Attempt} task */
function summary(name,task){
 return name+' · 未保存 '+task.rows.length+' 条'+(task.partial?'（部分结果）':'');
}

// Only the form's explicit submit button and the keyword field's Enter key opt in.
// Neither URL restoration nor local filter changes can replay an earlier search.
/**
 * @param {{api:IndexApi, field:HTMLInputElement, submit:HTMLButtonElement, info:HTMLElement, counts:HTMLElement,
 * current:()=>URLSearchParams, append:(items:Preview[])=>void, clear:()=>void}} controls
 */
export function createIndexClient({api,field,submit,info,counts,current,append,clear}){
 /** @type {IndexSource|null|undefined} */
 let provider;
 /** @type {Attempt|null|undefined} */
 let active;
 /** @type {WeakMap<URLSearchParams,Attempt>} */
 const intent=new WeakMap();
 let unavailable=false;
 async function readProvider(){
  try{
   ({source:provider}=await api('/index-search'));
   unavailable=false;
  }catch{unavailable=true;provider=null;}
  submit.hidden=!provider&&!unavailable;
  if(!submit.hidden){
   submit.title=provider?.enabled?'搜索本地岗位和'+provider.name:'搜索岗位';
   if(field.nextElementSibling!==submit)field.after(submit);
  }
 }
 const ready=readProvider();
 /** @param {URLSearchParams} params */
 const applicable=params=>!params.has('matchScope')&&['all',''].includes(params.get('poolMetric')??'all')&&
  ['all','unfollowed'].includes(params.get('userState')??'all')&&
  (!params.get('source')||!!provider&&params.getAll('source').includes(provider.id));
 /** @param {URLSearchParams} params */
 function hint(params,explicit=false){
  if(!field.value.trim()||params.get('poolMetric')==='announcements')return '';
  if(unavailable)return '来源状态读取失败，请重新搜索';
  if(!provider)return '';
  const name=provider.name;
  if(!provider.enabled)return explicit||params.getAll('source').includes(provider.id)?name+' 已停用，仅搜索本地':'';
  if(!applicable(params)){
   if(['saved','my_jobs'].includes(params.get('userState')??''))return '切到“全部岗位”后再搜索'+name;
   if(params.has('source')&&!params.getAll('source').includes(provider.id))return '清除其他来源筛选后再搜索'+name;
   return '当前范围仅含本地岗位，回到全部岗位后再搜索'+name;
  }
  return explicit?'':'按回车或点“搜索”同时查'+name;
 }
 function report(){
  if(counts.querySelector('[data-number=jobs]')){
   /** @type {ChildNode} */(counts.firstChild).nodeValue=active?.message?'本地 ':'共 ';
  }
  // The first external hit may follow a full page of local cards. Never
  // move the reader automatically when a network reply arrives.
  if(active?.rows.length){
   const jump=document.createElement('a');
   jump.href='#opportunity-list';
   jump.className='workbench-text-link';
   jump.textContent='查看'+active.message;
   jump.onclick=event=>{
    event.preventDefault();
    const first=/** @type {HTMLElement|null} */(document.querySelector('#opportunity-list [data-search-preview]'));
    if(!first)return;
    first.focus({preventScroll:true});
    first.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
   };
   info.replaceChildren(jump);
  }else info.textContent=active?active.message??'':hint(current());
  info.hidden=!info.textContent;
 }
 function reset(){
  if(!active)return;
  active.controller.abort();
  const had=active.rows.length>0;
  active=null;
  report();
  if(had)clear();
 }
 /** @param {URLSearchParams} next */
 function arm(next){
  reset();
  const q=field.value.trim();
  if(!q||q!==next.get('q'))return;
  active={q,rows:[],controller:new AbortController()};
  intent.set(next,active);
 }
 /** @param {URLSearchParams} next @param {Promise<boolean>} local */
 async function afterLocal(next,local){
  const task=intent.get(next);
  if(!task)return;
  intent.delete(next);
  const signal=task.controller.signal;
  if(!await local||signal.aborted)return;
  await ready;
  if(signal.aborted)return;
  // A restored pool may predate the user's enable action, or its local
  // metadata read may have failed. Only an explicit submission can query.
  if(!provider?.enabled)await readProvider();
  if(signal.aborted||current().get('q')!==task.q||field.value.trim()!==task.q)return;
  if(next.get('poolMetric')==='announcements')return;
  const reason=hint(next,true);
  if(!provider||reason){task.message=reason;report();return;}
  const filters=new URLSearchParams(next);filters.delete('q');
  task.message='正在搜索'+provider.name+'…';report();
  try{
   const result=await api('/index-search','POST',{q:task.q,filters:filters.toString()},{signal});
   if(signal.aborted||current().get('q')!==task.q||field.value.trim()!==task.q)return;
   if(result.status==='ok'){
    task.rows=result.items.map(item=>({...item,searchPreview:result.token}));
    task.partial=result.partial;
    const reason=!result.matched?' 暂无匹配岗位':result.duplicates===result.matched?' 的匹配岗位已在本地':' 有结果，当前筛选下无新增岗位';
    task.message=task.rows.length?summary(provider.name,task):provider.name+reason+(result.partial?'（部分结果）':'');
    if(task.rows.length)append(task.rows);
   }else if(result.status==='limited')task.message=provider.name+' 请求较多，请稍后再搜';
   else if(result.status==='disabled'){
    provider.enabled=false;task.message=provider.name+' 已停用，仅搜索本地';
   }else if(result.status==='cancelled')task.message='';
   else task.message=provider.name+' 暂时无法读取';
  }catch{
   if(signal.aborted)return;
   task.message=provider.name+' 暂时无法读取';
  }
  report();
 }
 /** @param {Preview} item */
 function saved(item){
  if(!active?.rows.includes(item))return;
  active.rows=active.rows.filter(row=>row!==item);
  active.message=active.rows.length?summary(/** @type {IndexSource} */(provider).name,active):'';
 }
 /** @param {URLSearchParams} next */
 function navigate(next){
  if(intent.has(next)||!active)return;
  // Switching the table/card view may change the local page size only.
  if(scope(next)!==scope(current()))reset();
 }
 window.addEventListener('pagehide',reset);
 return {arm,reset,navigate,afterLocal,report,saved,rows:()=>active?.rows??[]};
}
