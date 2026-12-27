// @ts-check
/**
 * @typedef {import('../../ui/src/managed-route').RouteOptions} RouteOptions
 * @typedef {import('../../ui/src/managed-route').JobData} JobData
 * @typedef {import('../../ui/src/managed-route').ManagedJob} ManagedJob
 * @typedef {import('../../ui/src/managed-route').Action} Action
 * @typedef {{job:ManagedJob,item:Action}} Row
 * @typedef {{job:ManagedJob,item:Action & {dueAt:string}}} Dated
 */
import {searchTextParts} from './search-highlight.mjs';
import {pageState,returningToPage} from './session-navigation.mjs';
import {overflowTitle} from './text-overflow-title.mjs';
import {journeyStatus,journeyProgressRecords} from './job-journey.mjs';
import {dayKey} from './stage-time.mjs';
import {emptyState} from './ui-surfaces.mjs';
import {revealJobPanel} from './job-panel-read.mjs';
import {navigationIcons} from './shell-view.mjs';
// Node also imports the pure scheduling projections. In the browser the
// controller and the tutorial use the same synchronous, already loaded views.
const views=/** @type {typeof import('./appearance-page.mjs')} */ (typeof document==='undefined'?null:await import('./appearance-page.mjs'));
/** @param {HTMLElement|null} parent @param {string} tag @param {string} [text] @param {string} [cls] */
const make=(parent,tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;parent?.append(e);return e;};
/** @param {string} path */
export function careerViewIcon(path){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),shape=document.createElementNS(svg.namespaceURI,'path');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('width','16');svg.setAttribute('height','16');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.7');svg.setAttribute('aria-hidden','true');svg.classList.add('mj-icon');shape.setAttribute('d',/** @type {Record<string,string>} */ (navigationIcons)[path]??navigationIcons['/my-jobs']);svg.append(shape);return svg;}
/** @param {string} path */
export function careerPanelSymbol(path){const badge=make(null,'span',undefined,'career-panel-symbol');badge.append(careerViewIcon(path));return badge;}
/** @param {unknown} value */
const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}(T|$)/.test(value)&&Number.isFinite(Date.parse(value));
/** @param {string | null | undefined} value */
export const actionTime=value=>!value?'未定日期':dayKey(value).replaceAll('-','.')+' · '+(value.includes('T')?new Date(value).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):'全天');
/** @param {JobData} data */
export function projectJobActions(data){
  /** @type {Map<string|null|undefined,ManagedJob>} */
  const byOpportunity=new Map();
  /** @type {Map<string|null|undefined,ManagedJob>} */
  const byWorkspace=new Map();
  for(const job of data.jobs){if(job.opportunity)byOpportunity.set(job.opportunity.id,job);if(job.workspace)byWorkspace.set(job.workspace.id,job);}
  /** @type {Dated[]} */
  const dated=[];
  /** @type {Row[]} */
  const pending=[];
  const seen=new Set(),recorded=new Set();
  for(const item of data.calendar??[]){const job=byOpportunity.get(item.jobOpportunityId)??byWorkspace.get(item.workspaceId);if(!job)continue;recorded.add(job.key);if(item.completed)continue;seen.add(job.key);const row={job,item};if(validDate(item.dueAt))dated.push(/** @type {Dated} */(row));else pending.push(row);}
  for(const job of data.jobs)if(!seen.has(job.key)&&job.application?.status!=='closed')pending.push({job,item:{id:'unplanned:'+job.key,title:recorded.has(job.key)?'暂无待处理行动':job.application?.next_action||'尚未设置下一步',dueAt:null,unplanned:true}});
  dated.sort((a,b)=>dayKey(a.item.dueAt).localeCompare(dayKey(b.item.dueAt))||(a.item.dueAt.includes('T')?Date.parse(a.item.dueAt):-Infinity)-(b.item.dueAt.includes('T')?Date.parse(b.item.dueAt):-Infinity));
  return {dated,pending};
}
/** @param {JobData} data @param {ManagedJob} job @returns {Partial<Action> | undefined} */
export function jobProgress(data,job){
 if(job.application?.status==='closed'){
  const last=journeyProgressRecords(job.application).at(-1);
  return {ended:true,title:last?.title||journeyStatus(job.application).label,dueAt:last?.occurred_at};
 }
 const projection=projectJobActions({...data,jobs:[job]});
 return projection.dated[0]?.item??(projection.pending.find(r=>r.item.id==='next:'+job.application?.id)??projection.pending[0])?.item;
}
/** @param {JobData} data @param {ManagedJob} job */
export function primaryJobAction(data,job){
  const projection=projectJobActions({...data,jobs:[job]});
  return [...projection.dated,...projection.pending].find(r=>r.item.id==='next:'+job.application?.id)??projection.dated[0]??projection.pending[0]??null;
}
export function prepareTimeRouteHeader(){
  const header=/** @type {HTMLElement} */(document.querySelector('.page>header'));
  const tools=header.querySelector(':scope>.time-header-actions')??make(header,'div',undefined,'time-header-actions');
  const launcher=document.getElementById('context-rail-launcher');if(launcher&&launcher.parentElement!==tools)tools.append(launcher);
  const total=header.querySelector(':scope>.time-route-total')??make(header,'p','','time-route-total');
  document.dispatchEvent(new Event('context-rail-layout'));return total;
}
/** @param {HTMLElement} parent @param {string} selected @param {(key:string)=>void} choose @param {(dispose:()=>void)=>void} [retain] */
export function jobContentTabs(parent,selected,choose,retain=()=>{}){
  const nav=make(parent,'nav',undefined,'mj-tabs');
  nav.setAttribute('aria-label','岗位内容');nav.role='group';
  retain(views.mountJobTabs(nav,selected,choose,navigationIcons));
  return nav;
}
/** @param {HTMLElement} root @param {RouteOptions} options */
export function mountTimeRoute(root,options){
  return views.mountManagedRoute(root,options,{
    pageState,returningToPage,searchTextParts,overflowTitle,journeyStatus,emptyState,
    revealJobPanel,jobProgress,actionTime,prepareTimeRouteHeader,navigationIcons
  });
}
