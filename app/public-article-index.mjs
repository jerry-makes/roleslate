import {officialArticleUrl,isRecruitingReference} from './public-notice.mjs';

const endpoint='https://api.github.com/search/issues';
// GitHub documents anonymous public issue searches at https://docs.github.com/en/rest/search/search#search-issues-and-pull-requests
const pageSize=5;
const day=86400000;

const utcDay=value=>new Date(value).toISOString().slice(0,10);
const shiftDay=(date,days)=>utcDay(Date.parse(date)+days*day);
function validDay(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
 const stamp=Date.parse(value);
 return Number.isFinite(stamp)&&utcDay(stamp)===value?value:null;
}

export const PUBLIC_ARTICLE_INDEX=Object.freeze({
 id:'public-recruitment-article-index',adapterId:'public_article_index',name:'GitHub 公开索引 · 公众号招聘',
 sourceType:'api',category:'招聘公告',sourceUrl:endpoint,defaultEnabled:false,
 coverage:'公开索引中明确标注招聘的微信原文',limits:{pages:3,details:0,intervalMs:6500,runMs:55000}
});

function issueOrigin(issue){
 if(issue.pull_request||!Number.isSafeInteger(issue.number)||issue.number<=0||typeof issue.repository_url!=='string')return null;
 const repo=issue.repository_url.match(/^https:\/\/api\.github\.com\/repos\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)$/)?.[1];
 const url='https://github.com/'+repo+'/issues/'+issue.number;
 return repo&&issue.html_url===url?url:null;
}

// A literal, standalone linked headline is attributable to this issue. Ignore code,
// quotes and incidental mentions elsewhere in the document.
export function issueRecruitmentArticles(body){
 const result=new Map();let fence='';
 for(const line of (typeof body==='string'?body:'').split(/\r?\n/)){
  const marker=line.match(/^ {0,3}(`{3,}|~{3,})/);
  if(marker){if(!fence)fence=marker[1];else if(marker[1][0]===fence[0]&&marker[1].length>=fence.length)fence='';continue;}
  if(fence)continue;
  const link=line.match(/^ {0,3}(?:(?:[-*+] |\d+\. )(?:\[[ xX]\]\s*)?)?\[([^\[\]\n]+)\]\(<?(https:\/\/mp\.weixin\.qq\.com\/[^\s<>()]+)>?\)\s*$/);
  if(!link)continue;
  const title=link[1].trim(),url=officialArticleUrl(link[2].replaceAll('&amp;','&'));
  if(url&&isRecruitingReference(title)&&!result.has(url))result.set(url,title);
 }
 return result;
}

export function createPublicArticleIndex(){
 return {adapterId:PUBLIC_ARTICLE_INDEX.adapterId,sourceType:'api',parser:'API',fixtureOnly:false,
  canHandle:url=>url===endpoint,validateSource(url){if(url!==endpoint)throw Error('invalid_discovery_source');},normalizeCandidate:item=>item,
  async discover(source,{fetch,now=Date.now,signal,previous,priorAnnouncements,cursor,onBatch}){
   if(source.sourceUrl!==endpoint)throw Error('invalid_discovery_source');
   const records=new Map((previous?.announcements??priorAnnouncements??[]).map(row=>[row.sourceUrl,{...row,origins:[...row.origins??[]]}]));
   const articlesByOrigin=new Map();
   const track=(origin,url)=>{
    if(!articlesByOrigin.has(origin))articlesByOrigin.set(origin,new Set());
    articlesByOrigin.get(origin).add(url);
   };
   for(const record of records.values())for(const origin of record.origins)track(origin.url,record.sourceUrl);
   const stamp=now(),today=utcDay(stamp);
   // Versions without a watermark completed the seven days ending at the start
   // of that run. A partial or failed legacy run is never proof of coverage.
   const legacyEnd=previous?.status==='completed'&&previous.diagnostics?.failed===0&&previous.diagnostics.hasMore===false
    &&typeof previous.startedAt==='string'?validDay(previous.startedAt.slice(0,10)):null;
   const savedDay=validDay(previous?.diagnostics?.completedThrough)??legacyEnd;
   const oldCursorDay=validDay(cursor?.day);
   const resumable=cursor?.order==='asc'&&validDay(cursor.start)&&oldCursorDay&&cursor.start<=oldCursorDay&&
    Number.isSafeInteger(cursor.page)&&cursor.page>0&&cursor.page<=200;
   // Replay old descending cursors from the beginning of their original window.
   let start=resumable?cursor.start:oldCursorDay?shiftDay(oldCursorDay,-6):
    savedDay&&savedDay<=today?shiftDay(savedDay,-1):shiftDay(today,-6);
   let end=oldCursorDay||[shiftDay(start,6),today].sort()[0];
   let page=resumable?cursor.page:1,completedThrough=savedDay,pages=0,failed=0;
   let priorCount=resumable&&Number.isSafeInteger(cursor.total)&&cursor.total>=0?cursor.total:null;
   const checkpoint=()=>({order:'asc',start,day:end,page,...(page>1&&priorCount!==null?{total:priorCount}:{})});
   let next=checkpoint();
   const result=()=>({items:[],announcements:[...records.values()],
    diagnostics:{pages,details:0,failed,hasMore:!!next,nextCursor:next,completedThrough}});
   if(oldCursorDay&&oldCursorDay>today){failed=1;return result();}
   while(next&&pages<source.limits.pages){
    signal?.throwIfAborted();
    const url=new URL(endpoint);url.search=new URLSearchParams({q:'is:issue created:'+start+'..'+end+' "mp.weixin.qq.com" 招聘',sort:'created',order:'asc',per_page:String(pageSize),page:String(page)});
    let reply;
    try{reply=await fetch(url.href,{beforeRead:target=>{if(target.href!==url.href)throw Error('discovery_source_identity_mismatch');}});}
    catch(error){error.articleIndexCheckpoint=result().diagnostics;throw error;}
    if(reply.url!==url.href||reply.type!=='application/json')throw Error('discovery_source_structure_changed');
    const data=JSON.parse(reply.text);
    if(!Array.isArray(data.items)||!Number.isSafeInteger(data.total_count)||typeof data.incomplete_results!=='boolean')throw Error('discovery_source_structure_changed');
    pages++;
    const offset=(page-1)*pageSize;
    if(data.incomplete_results||data.total_count<0){failed=1;break;}
    // Deletions can move unread issues onto earlier pages of this same window.
    if(page>1&&(data.total_count<offset||priorCount!==null&&data.total_count<priorCount)){
     page=1;priorCount=null;next=checkpoint();if(onBatch)await onBatch(result());continue;
    }
    if(data.items.length!==Math.min(pageSize,Math.max(0,data.total_count-offset))){failed=1;break;}
    priorCount=data.total_count;
    // Split saturated windows before reading beyond GitHub's documented 1,000 hits.
    if(data.total_count>1000){
     if(start===end){failed=1;break;}
     end=utcDay((Date.parse(start)+Date.parse(end))/2);page=1;next=checkpoint();
     if(onBatch)await onBatch(result());
     continue;
    }
    for(const issue of data.items){
     const origin=issueOrigin(issue),date=Date.parse(issue.created_at);
     if(!origin||!Number.isFinite(date)||date>stamp+300000||utcDay(date)<start||utcDay(date)>end)continue;
     const current=issueRecruitmentArticles(issue.body);
     for(const key of articlesByOrigin.get(origin)??[]){
      if(current.has(key))continue;
      const record=records.get(key);
      record.origins=record.origins.filter(c=>c.url!==origin);
      if(!record.origins.length)records.delete(key);
      else record.title=record.origins[0].title;
     }
     articlesByOrigin.delete(origin);
     for(const [url,title] of current){
      track(origin,url);
      const origins=(records.get(url)?.origins??[]).filter(c=>c.url!==origin);
      origins.push({url:origin,title,publishedAt:new Date(date).toISOString()});
      origins.sort((a,b)=>a.publishedAt.localeCompare(b.publishedAt)||a.url.localeCompare(b.url));
      records.set(url,{id:url,sourceUrl:url,title:origins[0].title,publishedAt:null,articles:[url],origins,extractedRoles:0});
     }
    }
    if(page*pageSize<data.total_count){
     page++;
     next=checkpoint();
    }else{
     completedThrough=completedThrough&&completedThrough>end?completedThrough:end;
     if(end<today){
      start=shiftDay(end,1);end=[shiftDay(start,6),today].sort()[0];page=1;next=checkpoint();
     }else next=null;
    }
    if(onBatch)await onBatch(result());
   }
   return result();
  }};
}
