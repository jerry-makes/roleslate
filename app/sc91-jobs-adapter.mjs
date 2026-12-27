// @ts-check
/** @typedef {import('../ui/board-pages.ts').Page} Page */
import {plainText, sourceDate} from './job-source.mjs';
import {collectPublicPages} from './public-page-collection.mjs';

export const SC91_ENDPOINT='https://www.sc91.org.cn/app/search/jobSearchAction!searchJob.do';
export const SC91_SOURCE=Object.freeze({id:'sichuan-public',adapterId:'sichuan_public',name:'四川公共招聘网',
  sourceUrl:'https://www.sc91.org.cn/app/search/jobSearch.shtml',sourceType:'html',category:'公共就业岗位',coverage:'四川公开职位，连续分页，未完成时下次续采',
  recruitmentTypes:['campus','social','internship'],limits:{pages:20,details:200,intervalMs:800,runMs:200000}});

// These are the public site's own anonymous, read-only search form fields.
// No resume, login, application, tracking or contact endpoints are accepted.
/** @param {string} url @param {Record<string,string>} form */
export function sc91ReadForm(url,form){
  const fixed={city:'51',zwlb:'1',dwlx:'1',acc210:'',gzxz:'0',gzjy:'0',xl:'0',xz:'1',keyword:''};
  if(url!==SC91_ENDPOINT||!form||Object.keys(form).sort().join(',')!==[...Object.keys(fixed),'page'].sort().join(',')||
    Object.entries(fixed).some(([key,value])=>form[key]!==value)||!(/^[1-9]\d{0,3}$/).test(form.page))throw Error('invalid_source_request');
  return new URLSearchParams(form).toString();
}
/** @param {number} page */
const formForPage=page=>({city:'51',zwlb:'1',dwlx:'1',acc210:'',gzxz:'0',gzjy:'0',xl:'0',xz:'1',page:String(page),keyword:''});
/** @param {Page} response */
export function parseSc91Listing(response){
  let body;try{body=JSON.parse(response.text);}catch{throw Error('discovery_source_structure_changed');}
  if(!Array.isArray(body.datalist)||body.datalist.length>100)throw Error('discovery_source_structure_changed');
  return /** @type {import('../ui/board-pages.ts').Sc91Input[]} */(body.datalist).map(row=>{
    const id=String(row.acb210??''),postId=String(row.aca111??''),title=plainText(row.acb213),company=plainText(row.aab004);
    if(!/^[1-9]\d{0,12}$/.test(id)||!/^\d{1,12}$/.test(postId)||!title||!company||title.length>200||company.length>200)throw Error('discovery_source_structure_changed');
    return {id,postId,title,company,sourceUpdatedAt:sourceDate(row.aae044?.slice(0,10)),
      url:`https://www.sc91.org.cn/app/home/jobdetail/${id}.shtml?comptype=1&post_id=${postId}`};
  });
}
/** @param {string} html @param {string} label */
function field(html,label){
  const escaped=label.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  return plainText(html.match(new RegExp(`<span[^>]*class=["']title_th_name["'][^>]*>\\s*${escaped}[：:]?\\s*</span>\\s*<span[^>]*>([\\s\\S]*?)</span>`))?.[1]);
}
/** @param {Page} response @param {ReturnType<typeof parseSc91Listing>[number]} row */
export function parseSc91Detail(response,row){
  if(response.url!==row.url)throw Error('discovery_source_identity_mismatch');
  // Scope before recommendations/contact scripts: unrelated positions and recruiter PII are never stored.
  const html=response.text.split(/<div[^>]*id=["']current_recommend_jobs["']/)[0];
  const title=plainText(html.match(/class=["']title_one["'][^>]*>\s*<span[^>]*>([\s\S]*?)<\/span>/)?.[1]);
  const company=plainText(html.match(/class=["']title_time["'][^>]*>([\s\S]*?)<\/span>/)?.[1]);
  if(title!==row.title||company!==row.company)throw Error('discovery_source_identity_mismatch');
  const sections=new Map([...html.matchAll(/class=["']info_title["'][^>]*>([^<]*)<\/div>\s*<div[^>]*class=["']info_detail["'][^>]*>([\s\S]*?)<\/div>/g)]
    .map(match=>[plainText(match[1]),plainText(match[2])]));
  const detail=sections.get('职位描述')??'',body=/^[.。\s]*$/.test(detail)?'':detail,location=sections.get('工作地点')??'';
  const salary=plainText(html.match(/class=["']title_th_money["'][^>]*>([\s\S]*?)<\/span>/)?.[1]);
  const publishedAt=sourceDate(html.match(/发布时间[：:]\s*(\d{4}-\d{2}-\d{2})/)?.[1]);
  const education=field(html,'学历要求'),experience=field(html,'经验要求'),employmentType=field(html,'工作性质')||field(html,'工作方式');
  // A published concrete role can have no duties text. Retain only its actual structured facts,
  // explicitly distinguish that absence, and never fill it with an inferred job description.
  const description=body||['来源未提供职位描述；以下为原页基础信息。',`岗位名称：${title}`,`招聘公司：${company}`,
    location?`工作地点：${location}`:'',salary?`薪资待遇：${salary}`:'',education?`学历要求：${education}`:'',experience?`经验要求：${experience}`:'',employmentType?`工作方式：${employmentType}`:''].filter(Boolean).join('\n');
  return {title,company,location,salary:salary||null,education:education||null,experience:experience||null,
    employmentType,description,requirements:'',rawContent:description,
    publishedAt,sourceUpdatedAt:row.sourceUpdatedAt,sourceName:SC91_SOURCE.name,externalId:row.id,sourceUrl:row.url,
    recruitmentStatus:/正在招聘/.test(html)?'active':'unknown',parserStatus:'structured'};
}
export function createSc91JobsAdapter({limits=SC91_SOURCE.limits}={}){
  return {adapterId:SC91_SOURCE.adapterId,fixtureOnly:false,sourceType:'html',parser:'HTML',
    canHandle:/** @param {string} url */url=>url===SC91_SOURCE.sourceUrl,validateSource:/** @param {string} url */url=>{if(url!==SC91_SOURCE.sourceUrl)throw Error('invalid_discovery_source');},normalizeCandidate:/** @template T @param {T} row */row=>row,
    /**
     * @param {import('../ui/board-pages.ts').Board} source
     * @param {import('../ui/board-pages.ts').Reader<ReturnType<typeof parseSc91Detail>>} context
     */
    async discover(source,{fetch,signal,cursor,onBatch,committedDetails}){
      if(source.sourceUrl!==SC91_SOURCE.sourceUrl)throw Error('invalid_discovery_source');
      return collectPublicPages({source,limits,cursor,onBatch,committedDetails,signal,pageSize:10,fetchPage:async page=>{
        const response=await fetch(SC91_ENDPOINT,{form:formForPage(page)});if(response.url!==SC91_ENDPOINT)throw Error('discovery_source_identity_mismatch');
        return {rows:parseSc91Listing(response),total:Number(JSON.parse(response.text).datecount)};
      },hydrate:async row=>({job:parseSc91Detail(await fetch(row.url),row)})});
    }};
}
