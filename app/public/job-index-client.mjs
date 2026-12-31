// @ts-check
/**
 * @typedef {import('../job-index-search.mjs').IndexSource} IndexSource
 * @typedef {import('../job-index-search.mjs').Opening & {searchPreview:string}} Preview
 * @typedef {{q:string,rows:Preview[],controller:AbortController,message?:string,seen:Set<string>,cursors:Set<string>,matched:number,duplicates:number,incomplete?:boolean,retry?:boolean,filters?:string,cursor?:string|null,pending?:AbortController,localOnly?:boolean}} Attempt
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
  return '';
 }
 const jump=document.createElement('a');
 jump.href='#opportunity-list';
 jump.className='workbench-text-link';
 jump.onclick=event=>{
  event.preventDefault();
  const first=/** @type {HTMLElement|null} */(document.querySelector('#opportunity-list [data-search-preview]'));
  if(!first)return;
  first.focus({preventScroll:true});
  first.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
 };
 const control=document.createElement('button');
 control.type='button';control.className='workbench-text-link';
 control.onclick=()=>{
  if(active?.pending)active.pending.abort();
  else if(active?.retry)void readPage(active);
 };
 function report(){
  const task=active,rows=task?.rows.length??0;
  if(counts.querySelector('[data-number=jobs]')){
   /** @type {ChildNode} */(counts.firstChild).nodeValue=task?.message||rows?'本地 ':'共 ';
  }
  // Keep the jump and cancel controls stable as the next batch arrives.
  if(rows&&provider){
   jump.textContent='查看'+provider.name+' · 未保存 '+rows+' 条';
   if(jump.parentNode!==info)info.prepend(jump);
  }else jump.remove();
  const label=task?task.message??'':hint(current());
  status.textContent=label&&rows?' · '+label:label;
  if(status.parentNode!==info)info.append(status);
  if(task?.pending||task?.retry){
   control.textContent=task.pending?'取消读取':'重试读取';
   if(control.parentNode!==info)info.append(control);
  }else control.remove();
  info.hidden=!info.textContent;
 }
 const status=document.createTextNode('');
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
  active={q,rows:[],seen:new Set(),cursors:new Set(),matched:0,duplicates:0,controller:new AbortController()};
  intent.set(next,active);
 }
 /** @param {URLSearchParams} next @param {Promise<boolean>} local */
 async function afterLocal(next,local){
  const task=intent.get(next);
  if(!task)return;
  intent.delete(next);
  const signal=task.controller.signal;
  const loaded=await local;
  if(signal.aborted)return;
  if(!loaded){
   if(current().get('q')===task.q&&field.value.trim()===task.q){
    task.localOnly=true;
    task.message='本地岗位未读取成功，已保留筛选。点“重新读取”仅重试本地。';report();
   }
   return;
  }
  if(task.localOnly){task.message='已恢复本地列表，未发起外部搜索。';report();return;}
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
  task.filters=filters.toString();
  await readPage(task);
 }
 // A cursor can only advance the current, explicitly submitted search.
 // Stop on an invalid/repeated cursor or runaway replies, even from a faulty source.
 const maxPages=100;
 /** @param {Attempt} task */
 async function readPage(task){
  if(!provider||task.pending||task!==active||task.filters===undefined)return;
  const name=provider.name,filters=task.filters;
  const pending=task.pending=new AbortController();
  const signal=AbortSignal.any([task.controller.signal,pending.signal]);
  const currentQuery=()=>task===active&&current().get('q')===task.q&&field.value.trim()===task.q;
  task.retry=false;
  task.message='正在读取'+name+'…';report();
  try{
   while(!signal.aborted&&currentQuery()){
    const cursor=task.cursor;
    const result=await api('/index-search','POST',{q:task.q,filters,...(cursor?{cursor}:{})},{signal});
    if(signal.aborted||!currentQuery())return;
    if(result.status!=='ok'){
     if(result.status==='limited'){
      task.message='来源方“'+name+'”限制了请求，'+(result.retrySeconds?result.retrySeconds+' 秒后再搜':'请稍后再搜');
     }else if(result.status==='disabled'||result.status==='expired'){
      if(result.status==='disabled')provider.enabled=false;
      task.cursor=null;
      task.message=result.status==='disabled'?name+' 已停用，仅搜索本地':'预览已失效，请重新搜索';
      if(result.status==='disabled'&&task.rows.length){task.rows=[];clear();}
     }else{
      task.message=result.status==='cancelled'?'已取消读取':name+' 暂时无法读取';
      task.retry=true;
     }
     return;
    }
    const fresh=result.items.filter(item=>{
     const id='id:'+item.id;
     const remote=item.externalId?'source:'+item.externalId:id;
     if(task.seen.has(id)||task.seen.has(remote))return false;
     task.seen.add(id);task.seen.add(remote);
     return true;
    }).map(item=>({...item,searchPreview:result.token}));
    task.rows.push(...fresh);
    task.matched+=result.matched;
    task.duplicates+=result.duplicates;
    if(fresh.length)append(fresh);
    const next=result.nextCursor;
    if(!result.hasMore||!next||task.cursors.has(next)||task.cursors.size+1>=maxPages){
     task.cursor=null;
     const reason=!task.matched?' 暂无匹配岗位':task.duplicates===task.matched?' 的匹配岗位已在本地':' 有结果，当前筛选下无新增岗位';
     if(result.hasMore&&task.cursors.size+1>=maxPages)task.message='已达本次读取上限，仍有结果未读取';
     else if(result.hasMore||result.partial||task.incomplete)task.message=name+' 未返回完整结果';
     else task.message=task.rows.length?'':name+reason;
     return;
    }
    task.incomplete ||= !!result.incomplete;
    task.cursors.add(next);
    task.cursor=next;
    report();
   }
  }catch{
   if(!signal.aborted){task.message=name+' 暂时无法读取';task.retry=true;}
  }finally{
   task.pending=undefined;
   if(task===active){
    if(signal.aborted){task.message='已取消读取';task.retry=true;}
    report();
   }
  }
 }
 /** @param {Preview} item */
 function saved(item){
  if(!active?.rows.includes(item))return;
  active.rows=active.rows.filter(row=>row!==item);
  report();
 }
 /** @param {URLSearchParams} next */
 function navigate(next){
  if(intent.has(next)||!active)return;
  // Switching the table/card view may change the local page size only.
  if(active.localOnly||scope(next)!==scope(current()))reset();
 }
 window.addEventListener('pagehide',reset);
 return {localRetry(){if(active)active.localOnly=true;},arm,reset,navigate,afterLocal,report,saved,owns:(/** @type {Preview} */ item)=>!!active&&!active.controller.signal.aborted&&active.q===field.value.trim()&&active.q===current().get("q")&&active.rows.includes(item),rows:()=>active?.rows??[]};
}
