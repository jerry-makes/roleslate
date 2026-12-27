// @ts-check
/** @typedef {import('../ui/board-pages.ts').Page} Page */
import {plainText} from './job-source.mjs';
import {authorizedBoardReader} from './licensed-public-board.mjs';
import {htmlElement,collectPublicPages} from './public-page-collection.mjs';
const origin='https://www.gdrc.com';
export const GDRC_SOURCE=Object.freeze({id:'gdrc-jobs',adapterId:'gdrc_jobs',name:'广东人才网',sourceUrl:origin+'/index.php?m=&c=jobs&a=jobs_list',sourceType:'html',category:'省属人才服务平台',policyUrl:'https://www.gdrc.com/data/gdrcw-ypy-yhxy.pdf',coverage:'可在原站浏览招聘岗位',limits:{pages:25,details:200,intervalMs:800,runMs:220000}});
/** @param {string} html @param {string} name */
const scope=(html,name)=>htmlElement(html,new RegExp(`<(div|span)\\b[^>]*class=["'][^"']*\\b${name}\\b[^"']*["'][^>]*>`,'i'));
/** @param {string} html */
const clean=html=>html.replace(/<!--[\s\S]*?-->/g,'');
/** @param {Page} response */
export function parseGdrcListing(response){const html=scope(clean(response.text),'positionListBorder');if(!html)throw Error('discovery_source_structure_changed');
 const rows=[];for(const a of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
  const url=new URL(plainText(a[1]),origin),id=url.searchParams.get('id');if(url.origin!==origin||url.searchParams.get('a')!=='jobs_show'||!/^\d{1,12}$/.test(id??''))continue;
  const name=plainText(scope(a[2],'title')),company=plainText(scope(a[2],'companyName'));if(!name||!company)continue;
  // The digit check above has rejected both missing and malformed identifiers.
  rows.push({id:/** @type {string} */(id),title:name.replace(/\s*\[[^\]]*\]\s*$/,''),company,location:name.match(/\[([^\]]*)\]/)?.[1]??'',salary:plainText(scope(a[2],'wages'))||null,sourceUrl:url.href});
 }
 const next=[...clean(response.text).matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>\s*下一页\s*<\/a>/gi)].map(m=>new URL(plainText(m[1]),origin)).find(u=>u.origin===origin&&u.searchParams.get('a')==='jobs_list');
 return {rows:[...new Map(rows.map(row=>[row.id,row])).values()],complete:!next};
}
/** @param {Page} response @param {ReturnType<typeof parseGdrcListing>['rows'][number]} row */
export function parseGdrcDetail(response,row){if(response.url!==row.sourceUrl)throw Error('discovery_source_identity_mismatch');const html=clean(response.text),header=scope(html,'position-name-wages'),title=plainText(scope(header,'name'));
 const companyBlock=scope(html,'companyDetails'),company=plainText(scope(scope(companyBlock,'company-info'),'name'));
 if(title!==row.title||company!==row.company)throw Error('discovery_source_identity_mismatch');
 const jd=plainText(scope(html.slice(html.indexOf('职位描述')),'rc-pre-html'))||'来源未提供职位描述。';
 const marker=/任职(?:资格|要求)|岗位要求|职位要求/.exec(jd),description=marker?jd.slice(0,marker.index).trim():jd,requirements=marker?jd.slice(marker.index):'';
 const demand=plainText(scope(html,'demand')),field=/** @param {string} name */name=>demand.match(new RegExp(name+'[：:]\\s*([^|]+)'))?.[1].trim()??'';
 return {title,company,location:field('工作地点')||row.location,salary:plainText(scope(header,'wages'))||row.salary,education:field('学历')||null,experience:field('工作年限')||null,
  employmentType:/<meta\b[^>]*name=["']keywords["'][^>]*content=["'][^"']*全职/i.test(html)?'全职':'',description,requirements,rawContent:jd,sourceName:GDRC_SOURCE.name,sourceUrl:row.sourceUrl,externalId:row.id,publishedAt:null,recruitmentStatus:'unknown',detailState:requirements?'detail_complete':'detail_incomplete'};
}
export function createGdrcJobsAdapter({limits=GDRC_SOURCE.limits}={}){return {adapterId:'gdrc_jobs',fixtureOnly:false,sourceType:'html',parser:'HTML',canHandle:/** @param {string} url */url=>url===GDRC_SOURCE.sourceUrl,validateSource:/** @param {string} url */url=>{if(url!==GDRC_SOURCE.sourceUrl)throw Error('invalid_discovery_source');},normalizeCandidate:/** @template T @param {T} row */row=>row,
 /**
     * @param {import('../ui/board-pages.ts').Board} source
     * @param {import('../ui/board-pages.ts').Reader<ReturnType<typeof parseGdrcDetail>>} context
     */
    async discover(source,{fetch,signal,cursor,onBatch,committedDetails,now,probe=false}){
 if(source.sourceUrl!==GDRC_SOURCE.sourceUrl)throw Error('invalid_discovery_source');
 fetch=await authorizedBoardReader(source,fetch);
 return collectPublicPages({source,limits:probe?{...limits,pages:1,details:1}:limits,cursor,onBatch,committedDetails,signal,now,pageSize:8,fetchPage:async page=>{
  const url=source.sourceUrl+(page>1?'&page='+page:''),response=await fetch(url);if(response.url!==url)throw Error('discovery_source_identity_mismatch');return parseGdrcListing(response);
 },hydrate:async row=>{const response=await fetch(row.sourceUrl);return {job:parseGdrcDetail(response,row),verifiedDetail:response};}});}};}
