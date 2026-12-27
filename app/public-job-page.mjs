// @ts-check
/** @import {PageCandidate, Posting} from '../ui/source-transport' */
/** @typedef {Posting & {itemListElement?:unknown[];numberOfItems?:string|number;about?:Posting;name?:unknown;item?:string|{url?:string;'@id'?:string;name?:unknown;identifier?:string|{value?:unknown};hiringOrganization?:{name?:unknown}}}} ListNode */
import {canonicalURL,plainText,sourceURL} from './job-source.mjs';
import {parsePublicJob} from './public-job-parser.mjs';
export const PAGE_READ_POLICY=Object.freeze({concurrency:3});
/** @param {string} raw @param {string} type @returns {unknown[]} */
function documents(raw,type){if(/json/.test(type)){try{return [JSON.parse(raw)];}catch{return [];}}const rows=[];for(const m of raw.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi))if(/type\s*=\s*["']application\/ld\+json["']/i.test(m[1]))try{rows.push(JSON.parse(m[2]));}catch{/* no repair or execution */}return rows;}
/** @param {string} raw @param {string} type @param {string} url */
export function publicPageCandidates(raw,type,url){
 const jobs=/** @type {Posting[]} */ ([]),links=/** @type {(Omit<PageCandidate,'url'> & {url:string})[]} */ ([]),stack=documents(raw,type),visited=new WeakSet();let explicitlyEmpty=false;
 /** @param {unknown} s */
 const jobListLabel=s=>typeof s==='string'&&/招聘(岗位|职位)|岗位(列表|清单)|职位(列表|清单)|job (openings|listings|vacancies)|open positions/i.test(s);
 const pageLabel=plainText(raw.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]??'');
 while(stack.length){
   const v=/** @type {ListNode|undefined} */ (stack.pop());
   if(!v||typeof v!=='object'||visited.has(v))continue;
   visited.add(v);
   if(Array.isArray(v)){
     for(const x of v)stack.push(x);
     continue;
   }
   const kinds=[v['@type']].flat();
   if(kinds.includes('ItemList')&&(v.numberOfItems==='0'||v.numberOfItems===0)&&
      (jobListLabel(v.name)||jobListLabel(pageLabel)||v.about?.['@type']==='JobPosting')&&
      Array.isArray(v.itemListElement)&&!v.itemListElement.length)explicitlyEmpty=true;
   if(kinds.includes('JobPosting')){
     jobs.push(v);
     continue;
   }
   if(kinds.includes('ListItem')){
     const item=typeof v.item==='string'?undefined:v.item;
     const link=typeof v.item==='string'?v.item:item?.url??item?.['@id']??v.url;
     if(link)links.push({
       url:link,title:plainText(item?.name??v.name??''),
       expectedId:typeof item?.identifier==='string'?item.identifier:item?.identifier?.value,
       expectedCompany:typeof item?.hiringOrganization?.name==='string'?item.hiringOrganization.name:null
     });
   }
   for(const [k,x]of Object.entries(v))if(['@graph','itemListElement','item'].includes(k))stack.push(x);
 }
 /** @type {PageCandidate[]} */
 const rows=[],seen=/** @type {Map<string,PageCandidate>} */ (new Map());let duplicates=0;
 /** @param {PageCandidate} row */
 const add=row=>{
  const identity=row.url?canonicalURL(row.url):JSON.stringify(row.posting),old=seen.get(identity);
  if(!old){seen.set(identity,row);rows.push(row);return;}
  /** @param {PageCandidate} r */
  const facts=r=>[r.parsed?.job?.externalId??r.expectedId,r.parsed?.job?.company??r.expectedCompany];
  const previous=facts(old),next=facts(row);
  if(previous.some((v,i)=>v&&next[i]&&String(v)!==String(next[i]))){old.conflict=true;row.conflict=true;rows.push(row);return;}
  old.expectedId??=row.expectedId;old.expectedCompany??=row.expectedCompany;duplicates++;
 };
 for(const posting of jobs){let parsed;try{parsed=parsePublicJob(JSON.stringify(posting),'application/ld+json',url);}catch{continue;}const job=parsed.job;let link=job?.jobUrl;try{if(!link&&typeof posting.url==='string')link=sourceURL(new URL(posting.url,url).href).href;}catch{}
  add({url:link??null,title:job?.title??plainText(posting.title??''),posting,parsed,
    expectedId:typeof posting.identifier==='object'?posting.identifier?.value:posting.identifier,expectedCompany:posting.hiringOrganization?.name});
 }
 for(const m of raw.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)){const href=m[1].match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i);if(!href)continue;const value=href[1]??href[2],title=plainText(m[2]);if(!title||/^(首页|上一页|下一页|更多|登录|注册|home|next|previous|careers?|jobs?)$/i.test(title))continue;try{const target=sourceURL(new URL(value.replaceAll('&amp;','&'),url).href);if(/(?:^|\/)(?:apply|application|applicant|submit|login|register)(?:\/|$)/i.test(target.pathname)||/^(?:apply(?: now| for this (?:job|position))?|\u7533\u8bf7\u804c\u4f4d|\u7acb\u5373\u7533\u8bf7|\u7acb\u5373\u6295\u9012|\u6295\u9012\u7b80\u5386)$/i.test(title))continue;if(/(?:\/(?:jobs?|positions?|vacanc(?:y|ies)|recruit(?:ment)?|careers?)\/(?:[^/?]+)|[?&](?:job|position|recruit)(?:id|_id|code)=)/i.test(target.pathname+target.search)&&canonicalURL(target.href)!==canonicalURL(url))links.push({url:target.href,title});}catch{/* invalid links are not fetched */}}
 for(const row of links)try{const target=sourceURL(new URL(row.url,url).href).href;if(canonicalURL(target)!==canonicalURL(url))add({...row,url:target});}catch{/* no guessed URLs */}
 return {rows,duplicates,explicitlyEmpty};
}
