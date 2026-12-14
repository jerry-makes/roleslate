import {platformContentText} from './job-platform-content.mjs';
import {createPlatformDiscoveryAdapter} from './boss-adapter.mjs';
import {hasBossPrivateGlyphs} from './boss-source.mjs';
const limits=Object.freeze({pages:5,details:50,runMs:150000,intervalMs:1200});
export const JOB_PLATFORMS=Object.freeze({
 zhilian:{id:'zhilian',name:'智联招聘',domain:'zhaopin.com',sourceUrl:'https://www.zhaopin.com/jobs/',title:'.job-name,h1',company:'.company-name,.company__title',description:'.job-summary__container,.job-summary,.describtion__detail-content,.job-description',location:'.job-address,.job-area,.summary-plane__info',card:'.joblist-box__item,.jobinfo__item,.job-card,article,li'},
 '51job':{id:'51job',name:'前程无忧',domain:'51job.com',sourceUrl:'https://we.51job.com/pc/search',title:'.job-name,.cn h1,h1',company:'.company-name,.cname a,.company-info .name',description:'.job_msg,.job-description,.job-describe,.job-desc',location:'.job-area,.job-address,.msg',card:'.joblist-item,.job-card,.el,article,li'},
 liepin:{id:'liepin',name:'猎聘',domain:'liepin.com',sourceUrl:'https://www.liepin.com/zhaopin/',title:'.job-title,h1',company:'.company-name,.company-info .name',description:'.job-intro-content,.job-description,.job-section .paragraph',location:'.job-area,.job-properties,.job-address',card:'.job-card-pc-container,.job-card,article,li'}
});
export const PLATFORM_SOURCES=Object.freeze(Object.values(JOB_PLATFORMS).map(config=>Object.freeze({id:config.id,platform:config.id,publicRead:true,name:config.name,adapterId:config.id+'_platform',sourceUrl:config.sourceUrl,sourceType:'html',category:'招聘平台',defaultEnabled:false,manualOnly:true,limits,coverage:'优先读取公开岗位；需要登录时可连接独立本机会话。'})));
const text=(value,max=50000)=>typeof value==='string'&&value.length<=max?value.trim():'';
export function platformJobIdentity(id,value){
 const config=JOB_PLATFORMS[id];if(!config)throw Error('invalid_discovery_source');let url;try{url=new URL(value);}catch{throw Error('source_identity_mismatch');}
 if(url.protocol!=='https:'||url.username||url.password||url.port||!(url.hostname===config.domain||url.hostname.endsWith('.'+config.domain)))throw Error('source_identity_mismatch');
 let match,externalId,sourceUrl;
 if(id==='zhilian'&&(match=/^\/jobdetail\/([A-Za-z0-9_-]{6,160})\.html?$/.exec(url.pathname))){externalId=match[1];sourceUrl='https://www.zhaopin.com/jobdetail/'+externalId+'.htm';}
 if(id==='liepin'&&(match=/^\/job\/(\d{5,30})\.shtml$/.exec(url.pathname))){externalId=match[1];sourceUrl='https://www.liepin.com/job/'+externalId+'.shtml';}
 if(id==='51job'){
  if(url.hostname==='jobs.51job.com'&&(match=/^\/[^/]+\/(\d{5,30})\.html$/.exec(url.pathname))){externalId=match[1];sourceUrl=url.origin+url.pathname;}
  else if(url.hostname==='we.51job.com'&&/^\/pc\/jobDetail\/?$/i.test(url.pathname)&&/^\d{5,30}$/.test(url.searchParams.get('jobId')??'')){externalId=url.searchParams.get('jobId');sourceUrl='https://we.51job.com/pc/jobDetail?jobId='+externalId;}
 }
 if(!externalId)throw Error('source_identity_mismatch');return {externalId,sourceUrl};
}
export function normalizePlatformCandidate(id,listed,detail){
 const identity=platformJobIdentity(id,detail.sourceUrl),same=value=>text(value,200).replace(/\s+/g,'').toLocaleLowerCase();
 if(detail.declaredURL&&platformJobIdentity(id,detail.declaredURL).externalId!==listed.externalId)throw Error('source_identity_mismatch');
 if(identity.externalId!==listed.externalId||detail.externalId!==listed.externalId||!text(detail.title,200)||!text(detail.company,200)||(listed.title&&same(listed.title)!==same(detail.title))||(listed.company&&same(listed.company)!==same(detail.company)))throw Error('source_identity_mismatch');
 const description=platformContentText(detail.description),requirements=platformContentText(detail.requirements);if(!description||hasBossPrivateGlyphs(description+requirements)||detail.gated)throw Error(detail.gated?'source_login_required':'source_incomplete_details');
 let salary=[detail.salary,listed.salary].map(v=>text(v,200)).find(v=>v&&!hasBossPrivateGlyphs(v)&&!/^[-—–*\s]+(?:元|[kK])?$/.test(v))||null;
 return {...identity,sourceName:JOB_PLATFORMS[id].name,title:text(detail.title,200),company:text(detail.company,200),location:text(detail.location||listed.location,200),salary,education:text(detail.education||listed.education,200)||null,experience:text(detail.experience||listed.experience,200)||null,employmentType:text(detail.employmentType||listed.employmentType,100),description,requirements,rawContent:[description,requirements].filter(Boolean).join('\n\n'),detailState:detail.detailState==='detail_incomplete'?'detail_incomplete':'detail_complete',recruitmentStatus:'unknown'};
}
export function parse51jobPublicResponse(body,{page=1,pageSize=10}={}){
 if(!body||String(body.status)!=='1'){const message=String(body?.message??'');throw Error(/验证|captcha|verify|security/i.test(message)?'source_verification_required':/登录|login/i.test(message)?'source_login_required':'source_access_required');}
 const block=body.resultbody?.job;if(!block||!Array.isArray(block.items))throw Error('source_structure_changed');const total=Number(block.totalCount??block.total);if(!Number.isSafeInteger(total)||total<0)throw Error('source_structure_changed');if(!block.items.length&&total>0)throw Error('source_pagination_unconfirmed');
 const items=[];for(const raw of block.items){
  let identity;try{const url=new URL(raw.jobHref);if(url.protocol==='http:')url.protocol='https:';identity=platformJobIdentity('51job',url.href);}catch{throw Error('source_identity_mismatch');}
  if(String(raw.jobId)!==identity.externalId)throw Error('source_identity_mismatch');
  items.push({...identity,title:text(raw.jobName,200),company:text(raw.companyName,200),location:text(raw.jobAreaString,200),salary:text(raw.provideSalaryString,200),education:text(raw.degreeString,200),experience:text(raw.workYearString,200),employmentType:raw.isIntern===true?'实习':text(raw.termStr,100),description:platformContentText(raw.jobDescribe),detailState:'detail_incomplete'});
 }
 return {items,loaded:true,hasMore:page*pageSize<total,total};
}
export const createJobPlatformAdapter=(definition,service)=>createPlatformDiscoveryAdapter({definition,sessionService:service,limits:definition.limits,allowGuest:true,normalizeCandidate:(listed,detail)=>normalizePlatformCandidate(definition.platform,listed,detail)});
