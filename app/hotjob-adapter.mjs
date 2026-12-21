// Public read-only ATS contract researched against RecruitOps (MIT); see THIRD_PARTY_NOTICES.md.
import {plainText,sourceHash,sourceURL} from './job-source.mjs';
import {setTimeout as delay} from 'node:timers/promises';
import catalog from './recruitment-sources.json' with {type:'json'};

export const HOTJOB_LIMITS=Object.freeze({pages:12,details:100,intervalMs:600,hostIntervalMs:600,runMs:120000,candidates:300,channels:['1','2']});
export const HOTJOB_SOURCES=Object.freeze(catalog.companies.map(({id,name,url})=>Object.freeze({id,adapterId:'hotjob',name,sourceUrl:identifyHotjobSource(url).sourceUrl,
  sourceType:'api',category:'企业官方招聘',coverage:'公开招聘列表及详情，未完成时下次刷新续采',limits:HOTJOB_LIMITS})));
const fail=()=>{throw Error('discovery_source_structure_changed');};
const id=value=>typeof value==='string'&&/^[\w-]{1,100}$/.test(value);
export function identifyHotjobSource(value){
  const url=sourceURL(value);
  if(url.protocol!=='https:'||!/^([a-z0-9-]+)\.hotjob\.cn$/i.test(url.hostname)||url.search||url.hash||!/^\/(?:SU[\da-f]{24}\/pb\/(?:index|school|social)\.html)?$/i.test(url.pathname))throw Error('discovery_source_unsupported');
  const suite=url.pathname.match(/^\/(SU[\da-f]{24})\//i)?.[1];
  return {adapterId:'hotjob',board:url.hostname.split('.')[0]+(suite?'-'+suite.toLowerCase():''),sourceUrl:url.origin+'/'+(suite?suite+'/pb/index.html':'')};
}
// Only these public website queries may use POST. No cookies/auth or arbitrary payloads.
export function hotjobReadForm(value,form){
  const url=sourceURL(value);identifyHotjobSource(url.origin+'/');
  if(!form||Array.isArray(form)||typeof form!=='object')throw Error('invalid_source_request');
  const keys=Object.keys(form).sort().join(',');let valid=false;
  if(url.pathname==='/wecruit/common/getSLD'&&!url.search)valid=keys==='sld'&&form.sld===url.hostname;
  else if(/^\/wecruit\/positionInfo\/listPosition(?:Detail)?\/SU[\da-f]{24}$/i.test(url.pathname)&&url.search==='?iSaJAx=isAjax&request_locale=zh_CN'){
    valid=url.pathname.includes('listPositionDetail')?keys==='postId'&&id(form.postId):
      keys==='currentPage,isFrompb,pageSize,recruitType'&&form.isFrompb==='true'&&['1','2'].includes(form.recruitType)&&form.pageSize==='20'&&/^[1-9]\d{0,4}$/.test(form.currentPage);
  }
  if(!valid)throw Error('invalid_source_request');return new URLSearchParams(form).toString();
}
function payload(response,url,reject=fail){
  if(response.url!==url)throw Error('discovery_source_identity_mismatch');
  let value;
  try{value=JSON.parse(response.text);}catch{reject({html:response.text});}
  if(String(value?.state)!=='200'||!value.data||typeof value.data!=='object')reject({code:value?.state,message:value?.message??value?.msg});
  return value.data;
}
const string=value=>typeof value==='string'?plainText(value).trim():'';
const integer=value=>Number.isSafeInteger(Number(value))&&Number(value)>=0&&value!==null&&value!==''?Number(value):null;
export function hotjobDate(value){
  if(typeof value!=='string')return null;
  const date=value.trim().replace(' ','T'),iso=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(date)?date+'+08:00':date;
  return /^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(iso)&&Number.isFinite(Date.parse(iso))?iso:null;
}
export function parseHotjobListing(response,url,page,reject){
  const form=payload(response,url,reject).pageForm;
  if(!form||!Array.isArray(form.pageData)||form.pageData.length>100||integer(form.totalPage)===null||integer(form.dataCount)===null)fail();
  const empty=form.pageData.length===0&&integer(form.totalPage)===0&&integer(form.dataCount)===0;
  if(!(integer(form.currentPage)===page||empty&&integer(form.currentPage)===0)||!(integer(form.pageSize)>0||empty&&integer(form.pageSize)===0))fail();
  for(const row of form.pageData)if(!id(row.postId)||!string(row.postName)||row.currentSuiteKey&&url.split('/').at(-1).slice(2).split('?')[0]!==row.currentSuiteKey)fail();
  return {rows:form.pageData,total:integer(form.dataCount),totalPages:integer(form.totalPage),pageSize:integer(form.pageSize)};
}
export function parseHotjobDetail(response,url,row,source,suite,channel,reject){
  const data=payload(response,url,reject);
  if(data.postId!==row.postId||string(data.postName)!==string(row.postName)||data.currentSuiteKey&&data.currentSuiteKey!==suite.slice(2)||data.projectId!=null&&row.projectId!=null&&String(data.projectId)!==String(row.projectId))throw Error('discovery_source_identity_mismatch');
  const description=string(data.workContent),requirements=string(data.serviceCondition),extra=string(data.applyPositionContent);
  if(!description&&!requirements)fail();const company=string(data.company)||string(row.company);if(!company)fail();
  const project=string(data.projectName)||string(row.projectName),workType=string(data.workTypeStr)||string(row.workTypeStr);
  return {title:string(row.postName),company,location:string(data.workPlaceStr)||string(row.workPlaceStr),
    employmentType:[project,workType].filter(Boolean).join(' · '),education:string(data.educationStr)||string(row.educationStr)||null,
    experience:null,salary:null,description,requirements,rawContent:[description,requirements,extra,project].filter(Boolean).join('\n\n'),
    externalId:[suite,row.postId,row.projectId??''].join(':'),publishedAt:hotjobDate(data.publishFirstDate??row.publishFirstDate),
    sourceName:source.name,sourceUrl:`${new URL(source.sourceUrl).origin}/${suite}/pb/posDetail.html?postId=${encodeURIComponent(row.postId)}&postType=${channel==='1'?'campus':'society'}`,
    // canDelivery differs between list/detail on real tenants; it is not a reliable closure signal.
    recruitmentStatus:'unknown',parserStatus:'structured',detailState:description&&requirements?'detail_complete':'detail_incomplete'};
}
export function createHotjobAdapter({limits=HOTJOB_LIMITS}={}){
  return {adapterId:'hotjob',fixtureOnly:false,sourceType:'api',parser:'API',limits,
    canHandle:value=>{try{identifyHotjobSource(value);return true;}catch{return false;}},validateSource:identifyHotjobSource,normalizeCandidate:row=>row,
    async discover(source,{fetch,signal,criteria={},cursor,retryManaged=false,onBatch,probe=false,rejectResponse}){
      const entry=identifyHotjobSource(source.sourceUrl),origin=new URL(entry.sourceUrl).origin;
      const stats={pages:0,listed:0,roles:0,announcements:0,nonJobEntries:0,details:0,detailComplete:0,detailIncomplete:0,duplicates:0,failed:0,retries:0,sourceTotal:null,channelTotals:{},pagination:'partial',hasMore:true,nextCursor:null,concurrency:1};
      const read=async(url,form)=>{for(let attempt=0;;attempt++){
        signal?.throwIfAborted();try{return await fetch(url,form?{form}:{});}catch(error){
          if(retryManaged||attempt||signal?.aborted||!(error.httpStatus>=500||['ECONNRESET','ETIMEDOUT','EAI_AGAIN'].includes(error.code)))throw error;
          stats.retries++;await delay(500,undefined,{signal});
        }
      }};
      try{const robots=await read(origin+'/robots.txt');
        // Conservative: a published blanket restriction is respected; HTML fallbacks are not robots permission.
        if(!/<html|<!doctype/i.test(robots.text)&&/User-agent:\s*\*/i.test(robots.text)&&/^Disallow:\s*\/(?:\s*$|wecruit)/im.test(robots.text))throw Error('source_access_required');
        stats.robotsDecision=/<html|<!doctype/i.test(robots.text)?'not_published':'no_blanket_disallow';
      }catch(error){if(error.httpStatus!==404)throw error;stats.robotsDecision='not_published';}
      const explicit=new URL(entry.sourceUrl).pathname.match(/^\/(SU[\da-f]{24})\//i)?.[1];
      const lookupUrl=origin+'/wecruit/common/getSLD',meta=explicit?null:payload(await read(lookupUrl,{sld:new URL(origin).hostname}),lookupUrl,rejectResponse);
      const linked=sourceURL(explicit?entry.sourceUrl:meta.linkData?.link),suite=linked.pathname.match(/^\/(SU[\da-f]{24})\//i)?.[1];
      if(linked.origin!==origin||!suite)throw Error('discovery_source_identity_mismatch');
      // Resume only a validated same-tenant cursor; missing/changed source starts a fresh bounded pass.
      // The official social.js explicitly maps recruitType=2 to society; project text still decides internship/campus.
      const channels=(limits.channels??['1','2']).filter(c=>criteria.recruitmentType!=='social'||c==='2');
      const validCursor=cursor?.suite===suite&&channels.includes(cursor.channel)&&Number.isInteger(cursor.page)&&cursor.page>0&&cursor.page<=99999&&Number.isInteger(cursor.offset)&&cursor.offset>=0&&cursor.offset<=100;
      let channel=validCursor?cursor.channel:channels[0],page=validCursor?cursor.page:1,offset=validCursor?cursor.offset:0,flushed=0;
      const items=[],seen=new Set(),fingerprints=new Set();
      const flush=async()=>{stats.roles=items.length;stats.nextCursor=stats.hasMore?{suite,channel,page,offset}:null;
        if(onBatch){await onBatch({items:items.slice(flushed),diagnostics:structuredClone(stats)});flushed=items.length;}};
      while(stats.pages<(probe?2:limits.pages)&&stats.details<(probe?1:limits.details)){
        const listUrl=`${origin}/wecruit/positionInfo/listPosition/${suite}?iSaJAx=isAjax&request_locale=zh_CN`;
        let stage='listing';
        try{
          const parsed=parseHotjobListing(await read(listUrl,{isFrompb:'true',recruitType:channel,pageSize:'20',currentPage:String(page)}),listUrl,page,rejectResponse);stats.pages++;stats.listed+=parsed.rows.length;stats.channelTotals[channel]=parsed.total;stats.sourceTotal=Object.values(stats.channelTotals).reduce((a,b)=>a+b,0);
          const fingerprint=channel+':'+sourceHash(JSON.stringify(parsed.rows.map(row=>row.postId)));
          if(fingerprints.has(fingerprint)&&parsed.rows.length)throw Error('discovery_repeated_page');fingerprints.add(fingerprint);
          if(!parsed.rows.length&&page<=parsed.totalPages&&parsed.total>0)throw Error('discovery_empty_page');
          const terms=criteria.directions??criteria.keywords??[];
          parsed.rows.sort((a,b)=>Number(terms.some(t=>b.postName.toLowerCase().includes(t.toLowerCase())))-Number(terms.some(t=>a.postName.toLowerCase().includes(t.toLowerCase()))));
          for(;offset<parsed.rows.length;offset++){
            if(stats.details>=(probe?1:limits.details))break;const row=parsed.rows[offset],identity=[suite,row.postId,row.projectId??''].join(':');
            if(/简历投递池|人才(?:储备)?库|简历库|人才池|通用投递|暂不设具体岗位/.test(row.postName)){stats.nonJobEntries++;continue;}
            if(seen.has(identity)){stats.duplicates++;continue;}seen.add(identity);
            const locations=criteria.cities??criteria.locations??[];
            if(locations.length&&row.workPlaceStr&&!locations.some(city=>row.workPlaceStr.includes(city)))continue;
            stage='detail';
            stats.details++;const detailUrl=`${origin}/wecruit/positionInfo/listPositionDetail/${suite}?iSaJAx=isAjax&request_locale=zh_CN`;
            try{const item=parseHotjobDetail(await read(detailUrl,{postId:row.postId}),detailUrl,row,source,suite,channel,rejectResponse);if(channel==='2'&&!/实习|校招|校园|社招|社会招聘/.test(item.employmentType))item.employmentType=[item.employmentType,'社会招聘'].filter(Boolean).join(' · ');items.push(item);stats[item.detailState==='detail_complete'?'detailComplete':'detailIncomplete']++;}
            catch(error){if(signal?.aborted||[401,403,429].includes(error.httpStatus)||/budget|access_required|timeout/.test(error.message)||rejectResponse&&/rate_limited|sign_in_required|script_required|recruitment_paused/.test(error.message))throw error;stats.failed++;if(rejectResponse)stats.failureStage=stage;stats.failureReason=error.message;}
            if(onBatch&&items.length-flushed>=5){offset++;await flush();offset--;}
          }
          if(offset<parsed.rows.length){await flush();break;}
          offset=0;if(page<parsed.totalPages){page++;await flush();continue;}
          const next=channels[channels.indexOf(channel)+1];if(next){channel=next;page=1;await flush();continue;}
          stats.hasMore=false;stats.pagination='complete';await flush();break;
        }catch(error){stats.failed++;if(rejectResponse)stats.failureStage=stage;stats.failureReason=/^(source_|discovery_)/.test(error.message)?error.message:'source_fetch_failed';break;}
      }
      stats.roles=items.length;if(stats.hasMore)stats.nextCursor={suite,channel,page,offset};
      return {items,diagnostics:stats};
    }};
}
