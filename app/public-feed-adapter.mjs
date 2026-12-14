import {canonicalURL,sourceHash,sourceURL} from './job-source.mjs';
import {announcementLinks,isRecruitingReference,isNonRecruitmentReference,feedCandidates,noticeParts,officialArticleUrl,requiresAccess} from './public-notice.mjs';
import {groupFeedPosters,pendingNoticeViews,syncFeedPosters} from './feed-poster-review.mjs';
import {parsePublicJob} from './public-job-parser.mjs';

const limits={pages:1,details:24,intervalMs:1000,runMs:90000};
const recheck=24*3600000;
function isExpired(value,stamp){
 if(!value)return false;
 if(value.length===10){
  const local=new Date(stamp),day=[local.getFullYear(),String(local.getMonth()+1).padStart(2,'0'),String(local.getDate()).padStart(2,'0')].join('-');
  return value<day;
 }
 return Date.parse(value)<=stamp;
}
function conditional(response){return {url:response.url,etag:response.headers?.etag??null,lastModified:response.headers?.lastModified??null};}

// A subscription grants access to the advertised feed. Do not cross sites to crawl syndicated items.
async function publicRules(origin,fetch){
 let response;
 try{response=await fetch(origin+'/robots.txt');}catch(error){if(error.httpStatus===404)return ()=>true;throw error;}
 if(new URL(response.url).origin!==origin||requiresAccess(response.text))throw Error('source_rules_unverified');
 if(/<html|<!doctype/i.test(response.text))throw Error('source_rules_unverified');
 const blocked=[];let applies=false,hasRule=false;
 for(const line of response.text.split(/\r?\n/)){
  const m=line.replace(/#.*$/,'').match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/);if(!m)continue;
  if(m[1].toLowerCase()==='user-agent'){applies=(!hasRule&&applies)||m[2]==='*'||/jobworkbench/i.test(m[2]);hasRule=false;}
  else{hasRule=true;if(applies&&m[1].toLowerCase()==='disallow'&&m[2])blocked.push(m[2]);if(applies&&m[1].toLowerCase()==='crawl-delay'&&Number(m[2])>limits.intervalMs/1000)throw Error('source_policy_restricted');}
 }
 return url=>!blocked.some(rule=>{const path=new URL(url).pathname+new URL(url).search;return path.startsWith(rule.split('*')[0].replace(/\$$/,''));});
}
function documentedListingFeed(url){
 const u=new URL(url);
 return u.protocol==='https:'&&(
  (u.hostname==='career.teamtailor.com'||u.hostname.endsWith('.teamtailor.com'))&&u.pathname==='/jobs.rss'||
  u.hostname==='weworkremotely.com'&&/^\/(?:remote-jobs|categories\/[\w-]+-jobs)\.rss$/.test(u.pathname));
}
export function createFeedAdapter({posterOcr}={}){return {
 adapterId:'public_feed',sourceType:'html',parser:'JSON-LD',fixtureOnly:false,limits,normalizeCandidate:item=>item,
 canHandle:url=>/\/(?:rss|atom|feed)\/?$|\.(?:xml|atom|rss)$/i.test(sourceURL(url).pathname),
 validateSource(url){if(sourceURL(url).protocol!=='https:'||!this.canHandle(url))throw Error('invalid_discovery_source');},
 async discover(source,{fetch,signal,previous,priorAnnouncements,now=Date.now,probe=false,onBatch}){
  const origin=new URL(source.sourceUrl).origin;
  const locked=(url,options={})=>fetch(url,{...options,beforeRead:next=>{if(next.origin!==origin)throw Error('discovery_source_identity_mismatch');}});
  const allowed=await publicRules(origin,locked);
  if(!allowed(source.sourceUrl))throw Error('source_policy_restricted');
  const before=previous?.diagnostics?.feedCache,stamp=now();
  const fresh=before&&!previous?.error&&!before.failed&&stamp-before.fullRead<recheck;
  const posterDue=before?.posterCheck!=null&&before.posterCheck<=stamp;
  const response=await locked(source.sourceUrl,{...(fresh&&!posterDue?before.validator:{}),publicFeed:true});
  if(response.status===304){
   if(!fresh||posterDue)throw Error('discovery_source_structure_changed');
   return {items:[],announcements:previous.announcements??[],diagnostics:{pages:1,details:0,failed:0,posterReads:0,posterOcr:0,posterFailures:0,hasMore:false,feedCache:before}};
  }
  if(requiresAccess(response.text))throw Error('source_access_required');
  if(!['application/rss+xml','application/atom+xml','text/xml','application/xml'].includes(response.type)||!/<(?:rss|feed)(?:\s|>)/i.test(response.text))throw Error('discovery_source_structure_changed');
  const rows=feedCandidates(response.text,response.type,response.url,{metadata:true}),feedHash=sourceHash(response.text);
  const cache={validator:conditional(response),fullRead:fresh?before.fullRead:stamp,entries:{},failed:false};
  const notices=new Map((previous?.announcements??priorAnnouncements??[]).map(a=>[officialArticleUrl(a.sourceUrl)??a.sourceUrl,{...a}]));
  const listingOnly=documentedListingFeed(source.sourceUrl);
  const noticeKey=row=>officialArticleUrl(row.url)??row.url;
  const pageMedia=new Map();
  let posterGroups=null;
  const currentGroups=()=>posterGroups??=groupFeedPosters(rows.map(row=>pageMedia.has(row.url)?{...row,media:[...row.media??[],...pageMedia.get(row.url)]}:row),noticeKey);
  function setPageMedia(row,images){
   if(!images?.length&&!pageMedia.has(row.url))return;
   if(images?.length)pageMedia.set(row.url,images);else pageMedia.delete(row.url);
   posterGroups=null;
  }
  const priorNotices=previous?.announcements??priorAnnouncements??[];
  const seen=new Set(),pending=[],items=[];let details=0,failed=0,failureReason=null;
  function rememberNotice(row,links,extractedRoles){
   const article=officialArticleUrl(row.url),url=article??row.url,prior=notices.get(url);
   if(article&&isNonRecruitmentReference(row.title)){notices.delete(url);return;}
   if(!listingOnly&&!prior&&!extractedRoles&&!row.embedded?.length&&!links?.articles?.length&&!(article?isRecruitingReference(row.title):/(招聘|校招|招募|招考|职位|岗位|hiring|career|vacanc)/i.test(row.title)))return;
   const articles=[...new Set([...(article?[article]:[]),...row.embedded??[],...(links?.articles??prior?.articles??[])])];
   notices.set(url,{id:sourceHash(url),sourceUrl:url,title:row.title,publishedAt:row.published??prior?.publishedAt??null,
    extractedRoles:extractedRoles??prior?.extractedRoles??0,...(prior?.posterChecks?{posterChecks:prior.posterChecks}:{}),articles,applications:links?.applications??prior?.applications??[]});
  }
  for(const row of rows){
   const key=sourceHash(canonicalURL(row.url));if(seen.has(key))continue;seen.add(key);
   if(row.media?.length||row.embedded?.length)rememberNotice(row);
   if(listingOnly||new URL(row.url).origin!==origin||!allowed(row.url)){rememberNotice(row,{articles:row.embedded??[]});continue;}
   const old=before?.entries?.[key];
   cache.entries[key]=old??null;
   const reusable=old&&stamp-old.checked<recheck&&old.title===row.title&&old.updated===row.updated&&old.id===row.id;
   if(old?.id===row.id&&old.title===row.title&&old.updated===row.updated)setPageMedia(row,old.images);
   if(!probe&&reusable&&(row.updated||old.feedHash===feedHash&&stamp-old.checked<3600000))continue;
   pending.push({row,key,old});
  }
  const visibleNotices=()=>pendingNoticeViews(notices,currentGroups(),allowed);
  let published=priorNotices;
  async function publishOriginals(){
   if(probe||!onBatch)return;
   const announcements=visibleNotices();
   if(JSON.stringify(announcements)===JSON.stringify(published))return;
   await onBatch({items:[],announcements,diagnostics:{pages:1,details,failed}});
   published=announcements;
  }
  if([...currentGroups().values()].some(group=>group.media.size))await publishOriginals();
  // Unseen entries first, then revalidate the oldest. A rolling feed is never an inventory of closed jobs.
  pending.sort((a,b)=>(a.old?.checked??0)-(b.old?.checked??0));
  for(const {row,key,old} of pending){
   if(details>=limits.details||probe&&items.length)break;
   signal?.throwIfAborted();details++;
   try{
    const page=await locked(row.url,old?.validator??{});
    if(page.status===304&&!old)throw Error('discovery_source_structure_changed');
    if(page.status===304)setPageMedia(row,old.images);
    if(page.status!==304){
     if(new URL(page.url).origin!==origin)throw Error('discovery_source_identity_mismatch');
     if(requiresAccess(page.text))throw Error('source_access_required');
     const parts=noticeParts(page.text,page.type,page.url,{imageGrants:!probe});
     setPageMedia(row,parts.licensedImages);
     const links=announcementLinks(page.text,page.url,{recruitmentTitle:row.title});
     const recordRoles=count=>{
      if(links.articles.length||row.embedded?.length||officialArticleUrl(row.url)||row.media?.length||pageMedia.has(row.url))rememberNotice(row,links,count);
      else notices.delete(row.url);
     };
     const tableJobs=parts.rows.filter(r=>!r.conflict&&r.parsed?.job?.company);
     if(parts.hasJobTable&&tableJobs.length){
      const jobs=tableJobs.map(r=>({...r.parsed.job,sourceUrl:page.url,sourceName:source.name,externalId:'table:'+r.key,
       rawContent:r.rawContent,description:r.rawContent,publishedAt:row.published??row.updated??null,parserStatus:'structured',detailState:'detail_complete',recruitmentStatus:'unknown'}));
      recordRoles(jobs.length);
      if(onBatch){for(let i=0;i<jobs.length;i+=100)await onBatch({items:jobs.slice(i,i+100),announcements:visibleNotices(),diagnostics:{pages:1,details,failed}});}
      else items.push(...jobs);
     }else{
     let parsed;
     try{parsed=parsePublicJob(page.text,page.type,page.url);}catch(error){
      if(!links.articles.length&&!parts.resources.length)throw error;
     }
     const job=parsed?.job;
     if(parsed?.parser==='JSON-LD'&&parsed.status==='structured'&&job&&!isExpired(job.validThrough,stamp)&&(!job.jobUrl||canonicalURL(job.jobUrl)===canonicalURL(page.url))){
      const item={...job,title:job.title,sourceUrl:page.url,sourceName:source.name,externalId:job.externalId||row.id||canonicalURL(page.url),
       rawContent:job.description,detailState:'detail_complete',parserStatus:'structured',recruitmentStatus:'unknown'};
      recordRoles(1);
      if(onBatch)await onBatch({items:[item],announcements:visibleNotices(),diagnostics:{pages:1,details,failed}});else items.push(item);
     }else rememberNotice(row,links,0);
     }
    }
    cache.entries[key]={title:row.title,id:row.id,updated:row.updated,checked:stamp,feedHash,validator:page.status===304?old.validator:conditional(page),...(pageMedia.has(row.url)?{images:pageMedia.get(row.url)}:{})};
   }catch(error){
    if(signal?.aborted||error.httpStatus===429||error.message==='source_rate_limited')throw error;
    setPageMedia(row,[]);failed++;failureReason=error.message;rememberNotice(row);
   }
  }
  let posters={reads:0,recognized:0,failures:0};
  if(!probe){
   const groups=currentGroups();
   if(pageMedia.size)await publishOriginals();
   posters=await syncFeedPosters({groups,notices,fetch:locked,allowed,signal,stamp,budget:Math.max(0,limits.details-details),ocr:posterOcr});
   cache.posterCheck=posters.nextCheck;
  }
  cache.failed=failed>0||pending.length>details;
  return {items,announcements:[...notices.values()],diagnostics:{pages:1,details,listed:rows.length,failed,failureReason,posterReads:posters.reads,posterOcr:posters.recognized,posterFailures:posters.failures,
   hasMore:!probe&&pending.length>details,feedCache:cache}};
 }
};}
