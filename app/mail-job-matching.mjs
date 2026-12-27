// @ts-check
import {currentMailText,withoutMailUrls} from './mail-events.mjs';
import {isRecruitmentMail} from './mail-relevance.mjs';

/**
 * @typedef {{id:string, company:string, title:string}} Job
 * @typedef {{body:string, subject?:string}} Letter
 * @typedef {{
 *   career?:{hiddenWorkspaceIds?:string[]},
 *   jobOpportunityContexts?:{inMyJobs?:boolean,jobOpportunityId:string}[],
 *   workspaces?:(Job & {origin_opportunity_id?:string})[],
 *   jobOpportunities?:(Job & {metadata?:{workspaceId?:string}})[]
 * }} Snapshot
 * @typedef {{workspaceId:string; opportunityId?:never}|{workspaceId?:never; opportunityId:string}} Target
 * @typedef {Target & {title:string,company:string,evidence:string[],confidence:'suggested'}} MailJobCandidate
 */
/** @param {unknown} value */
const fold=value=>String(value??'').normalize('NFKC').toLowerCase().replace(/\s+/g,'').trim();
/** @param {string} value */
const escape=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');

// Read an explicit field only on its own line, up to the next label.
/** @param {string} body */
function fields(body){
 const text=withoutMailUrls(currentMailText(body)).normalize('NFKC');
 /** @type {string[]} */
 const company=[];
 /** @type {string[]} */
 const title=[];
 for(const m of text.matchAll(/(?:^|[\s,;|。])(?:应聘|投递|申请)?(岗位|职位|公司|企业)(?:名称)?[ \t]*:[ \t]*(.*?)(?=[\n,。;|]|[ \t]+(?:[\u4e00-\u9fff]{2,8})[ \t]*:|$)/g)){
  const value=m[2].trim();
  if(value.length<2||value.length>100||/[:@<>]|^(?:待定|未知|暂无|保密|请参|未填写)/.test(value))continue;
  (['公司','企业'].includes(m[1])?company:title).push(value);
 }
 return {company:[...new Set(company)],title:[...new Set(title)]};
}

/** @param {Letter} mail */
export function identifyMailJob(mail){
 if(!isRecruitmentMail(mail))return {company:null,title:null};
 const body=currentMailText(mail.body),declared=fields(body);
 const invitation=body.match(/(?:^|\n)[ \t]*([\p{L}\d（）()·& -]{2,70}?(?:股份有限公司|有限责任公司|有限公司|银行|公司|集团))[ \t]*邀请[你您]/u)?.[1]?.trim();
 const names=new Set(declared.company);
 if(invitation)names.add(invitation);
 return {company:names.size===1?[...names][0]:null,title:declared.title.length===1?declared.title[0]:null};
}
/** @param {string} content @param {string} value */
function quote(content,value,role=false){
 const chars=[...String(value).normalize('NFKC').trim()];
 if(!chars.length)return null;
 const match=new RegExp(chars.map(escape).join('\\s*'),'iu').exec(content.normalize('NFKC'));
 if(!match)return null;
 // Latin role names must not match a longer word (Java is not JavaScript).
 const before=content[match.index-1]??'',after=content[match.index+match[0].length]??'';
 if(/[a-z0-9]/i.test(chars[0])&&/[a-z0-9]/i.test(before)||/[a-z0-9]/i.test(chars[chars.length-1])&&/[a-z0-9]/i.test(after))return null;
 if(!role&&/\p{Script=Han}/u.test(before)&&!/(?:来自|应聘|加入|申请|投递|单位|企业|公司|由|在|为|是|的)\s*$/u.test(content.slice(0,match.index)))return null;
 if(role){
  const left=content.slice(0,match.index),right=content.slice(match.index+match[0].length);
  if(/\p{Script=Han}/u.test(before)&&!/(?:应聘|招聘|诚聘|投递|申请|岗位|职位|为|是|的)\s*$/u.test(left))return null;
  if(/\p{Script=Han}/u.test(after)&&!/^(?:岗位|职位|一职|的|面试|笔试|测评|邀请|通知|招聘|申请|应聘)/u.test(right))return null;
 }
 return content.slice(Math.max(0,match.index-28),Math.min(content.length,match.index+match[0].length+50)).replace(/\s+/g,' ').trim();
}

/** @param {Letter} mail @param {Pick<Job,"company"|"title">} item */
export function mailJobEvidence(mail,item){
 if(!isRecruitmentMail(mail)||fold(item.company).length<2||fold(item.title).length<2)return null;
 // Ignore quoted conversation history; old roles are not evidence for this mail.
 const content=withoutMailUrls(currentMailText(mail.body));
 const declared=fields(content);
 /** @type {('company'|'title')[]} */
 const keys=['company','title'];
 for(const key of keys)if(declared[key].some(value=>fold(value)!==fold(item[key])))return null;
 const company=quote(content,item.company),title=quote(content,item.title,true);
 if(!company||!title)return null;
 return ['公司依据：'+company,'岗位依据：'+title];
}

// Removal is recorded on the originating pool job or on its standalone workspace.
/** @param {Snapshot} state */
export function removedMailJobs(state){
 const workspaceIds=new Set(state.career?.hiddenWorkspaceIds??[]);
 const opportunityIds=new Set((state.jobOpportunityContexts??[]).filter(c=>c.inMyJobs===false).map(c=>c.jobOpportunityId));
 const pairs=[];
 for(const w of state.workspaces??[])if(w.origin_opportunity_id)pairs.push([w.id,w.origin_opportunity_id]);
 for(const j of state.jobOpportunities??[])if(j.metadata?.workspaceId)pairs.push([j.metadata.workspaceId,j.id]);
 for(const [workspaceId,opportunityId] of pairs)if(workspaceIds.has(workspaceId))opportunityIds.add(opportunityId);
 for(const [workspaceId,opportunityId] of pairs)if(opportunityIds.has(opportunityId))workspaceIds.add(workspaceId);
 return {workspaceIds,opportunityIds};
}

/**
 * Prefer the workspace when the same job also occurs in the pool. A removed
 * row must not suppress an eligible match with the same company and title.
 * @param {Snapshot} state
 * @param {Letter} mail
 * @param {ReturnType<typeof removedMailJobs>} [removed]
 * @returns {MailJobCandidate[]}
 */
export function mailJobCandidates(state,mail,removed=removedMailJobs(state)){
 /** @type {MailJobCandidate[]} */
 const rows=[];
 const seen=new Set();

 /** @param {Job[]} items @param {Set<string>} excluded @param {(id:string)=>Target} target */
 function collect(items,excluded,target){
  for(const item of items){
   if(excluded.has(item.id))continue;
   const evidence=mailJobEvidence(mail,item);
   if(!evidence)continue;
   const identity=fold(item.company)+'|'+fold(item.title);
   if(seen.has(identity))continue;
   seen.add(identity);
   rows.push({...target(item.id),title:item.title,company:item.company,evidence,confidence:'suggested'});
   if(rows.length===12)return;
  }
 }
 collect(state.workspaces??[],removed.workspaceIds,workspaceId=>({workspaceId}));
 if(rows.length<12)collect(state.jobOpportunities??[],removed.opportunityIds,opportunityId=>({opportunityId}));
 return rows;
}
