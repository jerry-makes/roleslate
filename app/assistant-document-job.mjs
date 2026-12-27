// @ts-check
/**
 * @typedef {import('../ui/src/agent-store-contract').StoredSession} StoredSession
 * @typedef {Pick<StoredSession,'messages'|'context'>} History
 * @typedef {Pick<ReturnType<typeof import('./profile-store.mjs').createProfileStore>,'queryJobOpportunities'|'snapshotWorkflow'>} JobStore
 * @typedef {(prompt:{role:string;content:string}[])=>Promise<{text:string;outputLimited?:boolean}>} Ask
 * @typedef {{jobOpportunityId?:string; workspaceId?:string|null}} Target
 * @typedef {{jd:string;version:string;jdPage:{nextOffset:number|null};
 *   job:{title:string;company?:string;sourceUrl?:string|null;href:string}}} JobPage
 * @typedef {{get: {
 *   (name:'search_jobs'):{read(key:string,filter:Record<string,string>):Promise<{total:number;items:{id:string}[]}>};
 *   (name:'read_job'):{read(key:string,args:{jobId?:string;offset?:number;version?:string},target:Target):Promise<JobPage>}
 * }}} DocumentTools
 */
import {createAgentTools} from './agent-tools.mjs';
import {redactAgentText} from './agent-state.mjs';
import {sessionContext} from './public/agent-scenes.mjs';

const jobLink='/opportunities#opportunity=';
const workspaceLink='/my-jobs?job=';
const referenceWords=/\b[a-z]{1,12}[-_]?\d{2,}\b/ig;
const directJob=/(?:岗位|职位|招聘编号|实习生|\bJD\b)/i;
const interview=/面试.{0,12}(?:问答|面试题|问题|文档)/;
const pointing=/(?:这|那|该|当前|上述|刚[才刚]|前面|上面|之前)(?:个|份|条|一|查过的|提到的|的)*\s*(?:岗位|职位)|再(?:找找|查查|查一下)\s*(?:[,，然就后]|$)/;
const carryDiscussion=/刚才|刚刚|上述|本次|上面|刚查|刚聊|这段对话|前面的讨论/;
const namedTarget=/(?:给|为|针对|围绕|查找|找找|根据)(?!我|用户|这|那|该|当前).+?(?:制作|准备|整理|生成).{0,18}面试/;
/** @param {string} text */
function references(text){
 return [...new Set([...text.normalize('NFKC').matchAll(referenceWords)].map(m=>m[0].toUpperCase()))];
}
/** @param {unknown} href */
function fromLink(href){
 if(typeof href!=='string')return;
 if(href.startsWith(jobLink)){try{const id=decodeURIComponent(href.slice(jobLink.length));if(id)return {jobOpportunityId:id}}catch{return}}
 if(href?.startsWith(workspaceLink))return {workspaceId:new URLSearchParams(href.split('?')[1]).get('job')};
}
/** @param {History} session */
function latestVerified(session){
 for(let i=session.messages.length-1;i>=0;i--){
  const m=session.messages[i];
  if(m.role==='event'&&m.tool==='search_jobs'){
   if(m.jobSearch)return {index:i,target:m.jobSearch.total===1&&m.jobSearch.uniqueId?{jobOpportunityId:m.jobSearch.uniqueId}:null};
   // Older searches only logged this page's links. Verify the original query before using one.
   const links=(m.links??[]).map(link=>fromLink(link.href)).filter(target=>target?.jobOpportunityId);
   const request=session.messages.slice(0,i).findLast(row=>row.role==='user');
   return {index:i,legacy:links.length===1&&request?{id:/** @type {{jobOpportunityId:string}} */ (links[0]).jobOpportunityId,text:request.text}:null};
  }
  if(!(m.role==='event'&&m.tool==='read_job'||m.role==='assistant'&&m.documentId))continue;
  if(m.tool==='read_job'){
   // A model reading one row from an ambiguous search does not confirm the user's choice.
   for(let j=i-1;j>=0&&session.messages[j].role!=='user';j--){
    const search=session.messages[j];if(search.tool!=='search_jobs')continue;
    if(search.jobSearch?search.jobSearch.total!==1:(search.links??[]).length>1)return {index:i,target:null};
    break;
   }
  }
  for(const link of m.links??[]){const target=fromLink(link.href);if(target)return {target,index:i}}
  if(m.tool==='read_job')return {index:i,target:null};
 }
}
const priorChoice=/^\s*(?:第[一二三四五六七八九十0-9]+[个项条]|选[择]?第?[一二三四五六七八九十0-9]+项)/u;
/** @param {string} text */
function continuing(text){return pointing.test(text)||carryDiscussion.test(text)||priorChoice.test(text)}
/** @param {string} instruction @param {History} session */
export function needsDocumentJob(instruction,session) {
 if(/(?:不要|不用|无需|别)(?:再|去|重新)?(?:查找|查询|查|读取|检索).{0,6}(?:岗位|职位|JD)/i.test(instruction))return false;
 if(references(instruction).length||namedTarget.test(instruction)||pointing.test(instruction)||priorChoice.test(instruction)&&interview.test(instruction)&&latestVerified(session))return true;
 if(directJob.test(instruction)&&/查|找|读|针对|结合|根据|职位要求|岗位要求|岗位描述|岗位详情|招聘编号|实习生|\bJD\b/i.test(instruction))return true;
 const context=sessionContext(session);
 return interview.test(instruction)&&carryDiscussion.test(instruction)&&!!(context?.jobOpportunityId||context?.workspaceId||latestVerified(session));
}
function missing(){throw Error('document_job_missing')}
/** @param {string} text @param {Ask} ask */
async function namedFilters(text,ask) {
 const reply=await ask([{role:'system',content:'从当前用户指令提取要查的岗位名称、公司原文。只返回 JSON {"query":"岗位名","company":"公司"}。未知项用空字符串，不推测公司或岗位，不回答文档内容。'},{role:'user',content:redactAgentText(text)}]);
 let plan;try{plan=JSON.parse(reply.text)}catch{missing()}
 if(reply.outputLimited||!plan)missing();
 /** @type {Record<string,string>} */
 const filters={};
 for(const key of ['query','company']){
  const value=plan[key];if(value===undefined||value==='')continue;
  if(typeof value!=='string'||!value.trim()||!text.includes(value.trim()))missing();
  filters[key]=value.trim();
 }
 if(!Object.keys(filters).length)missing();
 return filters;
}
/** @param {JobStore} store @param {string} key @param {History} session @param {string} instruction @param {Ask} ask @param {AbortSignal} [signal] */
export async function documentJob(store,key,session,instruction,ask,signal) {
 const tools=/** @type {DocumentTools} */ (createAgentTools(store)),context=sessionContext(session);
 let searchText=instruction,target,expectedId;
 const explicit=references(instruction).length||namedTarget.test(instruction)||/(?:改查|换到|另查|换查)|(?:换成|改为)[^，。；]+(?:岗位|职位)/.test(instruction);
 if(!explicit&&continuing(instruction)){
  const previous=latestVerified(session);
  const newer=session.messages.slice((previous?.index??-1)+1).findLast(m=>m.role==='user'&&(references(m.text).length||directJob.test(m.text)&&!pointing.test(m.text)));
  if(newer)searchText=newer.text;
  else if(previous?.target)target=previous.target;
  else if(previous?.legacy){searchText=previous.legacy.text;expectedId=previous.legacy.id}
  else if(previous)missing();
  else if(context?.jobOpportunityId||context?.workspaceId)target=context;
  else missing();
 }
 if(!target){
  const ids=references(searchText);if(ids.length>1)missing();
  const filters=ids.length?{reference:ids[0]}:await namedFilters(searchText,ask);
  signal?.throwIfAborted();
  const matches=await tools.get('search_jobs').read(key,filters);
  if(matches.total!==1||!matches.items[0]?.id||expectedId&&matches.items[0].id!==expectedId)missing();
  target={jobOpportunityId:matches.items[0].id};
 }
 signal?.throwIfAborted();
 const read=tools.get('read_job').read,args=target.jobOpportunityId?{jobId:target.jobOpportunityId}:{};
 let first;
 try{first=await read(key,args,target)}catch(error){if(['job_opportunity_not_found','agent_job_required','agent_context_missing'].includes(/** @type {Error} */ (error).message))missing();throw error}
 const chunks=[first.jd];
 let offset=first.jdPage.nextOffset;
 while(offset!=null){
  signal?.throwIfAborted();
  const page=await read(key,{...args,offset,version:first.version},target);
  chunks.push(page.jd);offset=page.jdPage.nextOffset;
 }
 const jd=chunks.join('');if(!jd.trim())missing();
 const {title,company,sourceUrl,href}=first.job;
 return {title,company,jd,sourceUrl,href,version:first.version};
}
