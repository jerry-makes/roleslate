import {createHash} from 'node:crypto';
import {isRecruitingReference,officialArticleUrl} from './public-notice.mjs';

// The publisher maintains the directory and licenses it under CC BY-SA 4.0:
// https://github.com/lazyparser/weloveinterns/blob/master/LICENSE
// Store attributed links only. Never fetch the referenced articles or turn a
// directory listing into a claim about an article's publication date or status.
const repo='lazyparser/weloveinterns';
const path='open-internships.md';
const api='https://api.github.com/repos/'+repo+'/contents/'+path;
const blobRoot='https://github.com/'+repo+'/blob/';
export const JIACHEN_ARTICLES=Object.freeze({
 id:'jiachen-recruitment-articles',adapterId:'jiachen_recruitment_articles',name:'甲辰计划 · 开源岗位公告',
 sourceType:'api',category:'招聘公告',sourceUrl:api,defaultEnabled:false,
 coverage:'甲辰计划开放岗位目录中明确引用的招聘微信原文',limits:{pages:1,details:0,intervalMs:6500,runMs:18000}
});

function directoryArticles(markdown){
 const result=new Map();
 let section=false,hasDirectory=false,inRole=false,fence='';
 for(const line of markdown.split(/\r?\n/)){
  const marker=line.match(/^ {0,3}(\x60{3,}|~{3,})/);
  if(marker){if(!fence)fence=marker[1];else if(marker[1][0]===fence[0]&&marker[1].length>=fence.length)fence='';continue;}
  if(fence||/^(?: {4}|\t| {0,3}>)/.test(line))continue;
  if(/^#{1,2}\s+/.test(line)){
   section=/^##\s+开放岗位列表\s*$/.test(line);
   hasDirectory||=section;inRole=false;continue;
  }
  if(/^###\s+/.test(line)){inRole=section;continue;}
  if(!inRole)continue;
  for(const link of line.matchAll(/(?<!!)\[([^\[\]\n]{1,180})\]\(<?(https:\/\/mp\.weixin\.qq\.com\/[^\s<>()]+)>?\)/g)){
   const title=link[1].trim();
   const url=officialArticleUrl(link[2].replaceAll('&amp;','&'));
   if(url&&isRecruitingReference(title)&&!result.has(url))result.set(url,title);
  }
 }
 if(!hasDirectory)throw Error('discovery_source_structure_changed');
 return result;
}

export function createJiachenArticles(){
 return {adapterId:JIACHEN_ARTICLES.adapterId,sourceType:'api',parser:'API',fixtureOnly:false,
  canHandle:url=>url===api,validateSource(url){if(url!==api)throw Error('invalid_discovery_source');},normalizeCandidate:item=>item,
  async discover(source,{fetch,previous,priorAnnouncements}){
   if(source.sourceUrl!==api)throw Error('invalid_discovery_source');
   const saved=previous?.diagnostics;
   const reusable=Array.isArray(previous?.announcements)&&/^[a-f0-9]{40}$/.test(saved?.directorySha??'');
   const etag=reusable&&typeof saved.etag==='string'&&saved.etag.length>0?saved.etag:null;
   const response=await fetch(api,{...(etag?{etag}:{}),beforeRead:target=>{if(target.href!==api)throw Error('discovery_source_identity_mismatch');}});
   if(response.url!==api)throw Error('discovery_source_identity_mismatch');
   const diagnostics={pages:1,details:0,failed:0,hasMore:false,nextCursor:null};
   if(response.status===304){
    if(!etag)throw Error('discovery_source_structure_changed');
    return {items:[],announcements:previous.announcements,diagnostics:{...diagnostics,directorySha:saved.directorySha,etag:response.headers?.etag??saved.etag}};
   }
   if(response.type!=='application/json')throw Error('discovery_source_structure_changed');
   const file=JSON.parse(response.text);
   // The Contents endpoint follows the publisher's default branch, including
   // a rename. Only attribute links inside this repository and exact file.
   const html=typeof file.html_url==='string'?file.html_url:'';
   const ref=html.startsWith(blobRoot)&&html.endsWith('/'+path)?html.slice(blobRoot.length,-path.length-1):'';
   if(!/^[A-Za-z0-9._/-]+$/.test(ref)||ref.split('/').some(part=>!part||part==='.'||part==='..')||
     file.type!=='file'||file.path!==path||file.encoding!=='base64'||typeof file.content!=='string'||
     !Number.isSafeInteger(file.size)||file.size<1||!/^[a-f0-9]{40}$/.test(file.sha))throw Error('discovery_source_structure_changed');
   const bytes=Buffer.from(file.content,'base64');
   const hash=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
   if(bytes.length!==file.size||hash!==file.sha)throw Error('discovery_source_structure_changed');
   const articles=directoryArticles(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
   // The live directory can roll over. Previously cited announcements remain
   // available without asserting that their underlying positions are open.
   const known=new Map((previous?.announcements??priorAnnouncements??[]).map(notice=>[notice.sourceUrl,notice]));
   for(const [url,title] of articles)known.set(url,{id:url,sourceUrl:url,title,publishedAt:null,articles:[url],
    origins:[{url:html,title:source.name,publishedAt:null}],extractedRoles:0});
   return {items:[],announcements:[...known.values()],diagnostics:{...diagnostics,directorySha:file.sha,etag:response.headers?.etag??null}};
  }};
}
