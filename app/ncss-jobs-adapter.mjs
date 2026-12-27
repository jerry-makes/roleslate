// @ts-check
/** @typedef {import('../ui/board-pages.ts').Page} Page */
import { plainText } from './job-source.mjs';
import {authorizedBoardReader} from './licensed-public-board.mjs';
import {collectPublicPages} from './public-page-collection.mjs';

export const NCSS_SOURCE = Object.freeze({id:'ncss-jobs',adapterId:'ncss_jobs',name:'国家大学生就业服务平台',
  sourceUrl:'https://job.ncss.cn/student/jobs/index.html',sourceType:'html',category:'全国公共就业平台',policyUrl:'https://job.ncss.cn/student/connectUser.html',coverage:'可在原站查看岗位及发布方信息',
  recruitmentTypes:['campus','social','internship'],limits:{pages:6,details:120,intervalMs:1000,runMs:150000}});
const origin='https://job.ncss.cn';
/** @param {number} value */
const date=value=>Number.isFinite(value)&&value>0?new Date(value).toISOString():null;
/** @param {number} page */
export function ncssListUrl(page){
  if(!Number.isInteger(page)||page<1||page>10000)throw Error('invalid_source_request');
  return `${origin}/student/jobs/jobslist/ajax/?offset=${page}&limit=20`;
}
/** @param {Page} response */
export function parseNcssListing(response){
  let json;try{json=JSON.parse(response.text);}catch{throw Error('discovery_source_structure_changed');}
  if(json.flag===false&&/登录|权限/.test(JSON.stringify(json.global??{})))throw Error('source_access_required');
  if(json.flag!==true||!Array.isArray(json.data?.list)||json.data.list.length>100)throw Error('discovery_source_structure_changed');
  return [...new Map(/** @type {import('../ui/board-pages.ts').NcssInput[]} */(json.data.list).map(row=>{
    if(!/^[A-Za-z0-9]{5,64}$/.test(row.jobId)||typeof row.jobName!=='string'||!row.jobName.trim()||typeof row.recName!=='string'||!row.recName.trim()||!['0','1'].includes(row.recruitType))throw Error('discovery_source_structure_changed');
    return [row.jobId,{id:row.jobId,title:plainText(row.jobName),company:plainText(row.recName),location:plainText(row.areaCodeName),
      education:plainText(row.degreeName),major:plainText(row.major),publishedAt:date(row.publishDate),sourceUpdatedAt:date(row.updateDate),
      salary:typeof row.lowMonthPay==='number'&&typeof row.highMonthPay==='number'&&row.highMonthPay>=row.lowMonthPay&&row.lowMonthPay>=0&&row.highMonthPay>0?`${row.lowMonthPay}-${row.highMonthPay}K/月`:null,
      announcement:row.recruitType==='1'||/(?:招聘公告|校园招聘|届.*招聘|招聘简章)/.test(row.jobName)||row.jobName.split(/[\/／]/).filter(Boolean).length>=4,
      sourceUrl:`${origin}/student/jobs/${row.jobId}/detail.html`}];
  })).values()];
}
/** @param {string} html @param {RegExp} pattern */
function element(html,pattern){
  const start=pattern.exec(html);if(!start)return '';
  const tag=start[1],content=start.index+start[0].length;let depth=1;
  const tags=new RegExp(`<\\/?${tag}\\b[^>]*>`,'gi');
  for(const next of html.slice(content).matchAll(tags)){depth+=/^<\//.test(next[0])?-1:1;if(!depth)return html.slice(content,content+next.index);}
  throw Error('discovery_source_structure_changed');
}
/** @param {string} html @param {ReturnType<typeof parseNcssListing>[number]} row */
export function parseNcssDetail(html,row){
  const title=plainText(element(html,/<(li)\b[^>]*id=["']jobName["'][^>]*>/i));
  const company=plainText(element(html,/<(span)\b[^>]*id=["']realCorpName["'][^>]*>/i));
  if(title!==row.title||company!==row.company)throw Error('discovery_source_identity_mismatch');
  const content=plainText(element(html,/<(div)\b[^>]*class=["'][^"']*\bmainContent\b[^"']*["'][^>]*>/i));
  if(content.length>50000||!content&&row.announcement)throw Error('discovery_source_structure_changed');
  if(row.announcement)return {announcement:{id:row.id,title:row.title,sourceUrl:row.sourceUrl,publishedAt:row.publishedAt,content,extractedRoles:0}};
  const address=plainText(element(html,/<(div)\b[^>]*class=["']site-tag["'][^>]*>/i));
  // Only explicit 实习/全职 labels are retained; a graduate platform is not itself a 校招 requirement.
  const work=html.match(/<li>\s*\[<span>([^<]+)<\/span>\]<\/li>/i)?.[1];
  return {job:{title:row.title,company:row.company,location:address||row.location,education:row.education||null,salary:row.salary,
    employmentType:plainText(work),description:content||'来源未提供职位描述。',requirements:row.major?`专业要求：${row.major}`:'',rawContent:content||'来源未提供职位描述。',
    sourceName:NCSS_SOURCE.name,sourceUrl:row.sourceUrl,externalId:row.id,publishedAt:row.publishedAt,sourceUpdatedAt:row.sourceUpdatedAt,
    recruitmentStatus:'unknown',parserStatus:'structured',detailState:content?'detail_complete':'detail_incomplete'}};
}
/** @param {string} value */
export function ncssPublicJobId(value){
  try{const url=new URL(value);return url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&['job.ncss.cn','hzpt.ncss.cn'].includes(url.hostname)?url.pathname.match(/^\/student\/jobs\/([A-Za-z0-9]{5,64})\/detail\.html$/)?.[1]??null:null;}catch{return null;}
}
// Public HTML details do not require a model quote. Require the exact detail URL, visible title, employer, description and active apply control.
/** @param {string} html */
export function parseNcssPublicJob(html){
  const details=html.match(/<div\b[^>]*class=["\x27]jobdetail-box["\x27][^>]*>/i);
  const header=html.match(/<div\b[^>]*class=["\x27][^"\x27]*\bjob clearfix\b[^"\x27]*["\x27][^>]*>/i);
  if(!details||!header||/** @type {number} */(header.index)>/** @type {number} */(details.index))return null;
  const section=html.slice(header.index,details.index);
  if(/职位已下线|职位已关闭|招聘已结束|已停止招聘/.test(plainText(section)))throw Error('source_job_closed');
  if(!/<div\b[^>]*class=["\x27][^"\x27]*\bapply\b[^"\x27]*["\x27][^>]*>\s*<a\b[^>]*>\s*投递简历\s*<\/a>/i.test(section))return null;
  const title=plainText(element(section,/<(li)\b[^>]*id=["\x27]jobName["\x27][^>]*>/i));
  const company=plainText(element(html,/<(span)\b[^>]*id=["\x27]realCorpName["\x27][^>]*>/i));
  const location=plainText(element(section,/<(div)\b[^>]*class=["\x27]site-tag["\x27][^>]*>/i));
  const description=plainText(element(html.slice(details.index),/<(pre|div)\b[^>]*class=["\x27][^"\x27]*\bmainContent\b[^"\x27]*["\x27][^>]*>/i));
  if(!title||!company||description.length<24||description.length>50000||/招聘公告|招聘简章|招聘计划/.test(title))return null;
  return {title,company,location,description};
}
export function createNcssJobsAdapter({limits=NCSS_SOURCE.limits}={}){
  return {adapterId:NCSS_SOURCE.adapterId,fixtureOnly:false,sourceType:'html',parser:'HTML',canHandle:/** @param {string} url */url=>url===NCSS_SOURCE.sourceUrl,
    validateSource:/** @param {string} url */url=>{if(url!==NCSS_SOURCE.sourceUrl)throw Error('invalid_discovery_source');},normalizeCandidate:/** @template T @param {T} row */row=>row,
    /**
     * @param {import('../ui/board-pages.ts').Board} source
     * @param {import('../ui/board-pages.ts').Reader<NonNullable<ReturnType<typeof parseNcssDetail>['job']>>} context
     */
    async discover(source,{fetch,signal,cursor,onBatch,committedDetails,now,probe=false}){
      if(source.sourceUrl!==NCSS_SOURCE.sourceUrl)throw Error('invalid_discovery_source');
      fetch=await authorizedBoardReader(source,fetch);
      return collectPublicPages({source,limits:probe?{...limits,pages:1,details:1}:limits,cursor,onBatch,committedDetails,signal,now,pageSize:20,fetchPage:async page=>{
        const url=ncssListUrl(page),response=await fetch(url);if(response.url!==url)throw Error('discovery_source_identity_mismatch');
        const rows=parseNcssListing(response),sample=probe&&(rows.find(row=>!row.announcement)??rows[0]);
        return {rows:probe?(sample?[sample]:[]):rows,total:JSON.parse(response.text).data?.pagenation?.count};
      },hydrate:async row=>{const response=await fetch(row.sourceUrl);if(response.url!==row.sourceUrl)throw Error('discovery_source_identity_mismatch');const parsed=parseNcssDetail(response.text,row);return {...parsed,verifiedDetail:response};}});
    }};
}
