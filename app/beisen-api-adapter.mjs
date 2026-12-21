// Anonymous public portal API, verified against official portal bundles. No browser session or credentials.
import {plainText,sourceURL,sourceHash} from './job-source.mjs';
import {hotjobDate} from './hotjob-adapter.mjs';
import catalog from './recruitment-sources.json' with {type:'json'};
export const BEISEN_API_LIMITS=Object.freeze({pages:15,details:250,intervalMs:800,hostIntervalMs:800,runMs:90000,candidates:300});
export const BEISEN_API_SOURCES=Object.freeze(catalog.beisenCompanies.map(({name,url})=>{
 const entry=identifyBeisenApiSource(url);
 return Object.freeze({...entry,id:entry.adapterId+':'+entry.board,name,sourceType:'api',category:'企业官方招聘',
  defaultEnabled:false,manualOnly:true,coverage:'企业官网岗位，仅手动同步。',limits:BEISEN_API_LIMITS});
}));
const fields=['Category','Kind','LocId','PostDate','Degree','YearsOfWorking','Duty','Require'];
const uuid=value=>typeof value==='string'&&/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value);
export function identifyBeisenApiSource(value){const url=sourceURL(value);
 if(url.protocol!=='https:'||!/^[-a-z\d]+\.zhiye\.com$/i.test(url.hostname)||!/^\/(?:(?:campus|social|intern)(?:\/jobs)?)?\/?$/i.test(url.pathname)||url.search||url.hash)throw Error('discovery_source_unsupported');
 return {adapterId:'beisen_api',board:url.hostname.split('.')[0],sourceUrl:url.origin+'/'};
}
export function beisenReadRequest(value,body){const url=sourceURL(value);identifyBeisenApiSource(url.origin+'/');
 if(url.pathname!=='/api/Jobad/GetJobAdPageList'||url.search||!body||Object.keys(body).sort().join()!=='Category,DisplayFields,KeyWords,PageIndex,PageSize,PortalId,SpecialType'||
  !Number.isInteger(body.PageIndex)||body.PageIndex<0||body.PageIndex>9999||body.PageSize!==20||JSON.stringify(body.Category)!=='["1","2","3"]'||body.KeyWords!==''||body.SpecialType!==0||body.PortalId!==''||JSON.stringify(body.DisplayFields)!==JSON.stringify(fields))throw Error('invalid_source_request');
 return JSON.stringify(body);
}
function unsupported(){throw Error('discovery_source_structure_changed');}
function data(response,url,reject=unsupported){
 if(response.url!==url)throw Error('discovery_source_identity_mismatch');
 let value;
 try{value=JSON.parse(response.text);}catch{reject({html:response.text});}
 if(Number(value?.Code)!==200||!value.Data)reject({code:value?.Code,message:value?.Message});
 return value;
}
export function beisenPortal(html,reject=unsupported){const marker=/\b(?:var\s+)?BSGlobal\s*=\s*\{/.exec(html);if(!marker)reject({html});
 const start=marker.index+marker[0].lastIndexOf('{');let depth=0,quoted=false,escaped=false;
 for(let i=start;i<html.length;i++){const c=html[i];if(quoted){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')quoted=false;}
  else if(c==='"')quoted=true;else if(c==='{')depth++;else if(c==='}'&&!--depth){
   let value;
   try{value=JSON.parse(html.slice(start,i+1));}catch{break;}
   const name=value.tenantInfo?.Alias||value.tenantInfo?.Abbreviation;
   if(typeof name!=='string'||!name.trim()||(reject!==unsupported&&!plainText(name)))reject({message:value.Message,code:value.Code,html});
   return {name:plainText(name),value};
  }
 }
 throw Error('discovery_source_structure_changed');
}
function beisenTenant(value){
 const id=value.tenantInfo?.TenantId??value.tenantInfo?.TenantID;
 return (typeof id==='string'||Number.isSafeInteger(id))&&/^[a-zA-Z0-9-]{1,80}$/.test(String(id))?String(id):null;
}
export function createBeisenApiAdapter({limits=BEISEN_API_LIMITS}={}){return {
 adapterId:'beisen_api',fixtureOnly:false,sourceType:'api',parser:'API',limits,
 canHandle:url=>{try{identifyBeisenApiSource(url);return true;}catch{return false;}},validateSource:identifyBeisenApiSource,normalizeCandidate:row=>row,
 async discover(source,{fetch,signal,cursor,onBatch,previous,now=Date.now,probe=false,rejectResponse,listingSample=false,retryManaged=false}={}){
  const entry=identifyBeisenApiSource(source.sourceUrl),origin=new URL(entry.sourceUrl).origin;
  const read=async(url,options={})=>{for(let n=0;;n++)try{signal?.throwIfAborted();return await fetch(url,options);}catch(error){if(n||retryManaged||signal?.aborted||!(error.httpStatus>=500||['ECONNRESET','EAI_AGAIN'].includes(error.code)))throw error;}};
  try{const robots=await read(origin+'/robots.txt');if(!/<html|<!doctype/i.test(robots.text)&&/User-agent:\s*\*/i.test(robots.text)&&/^Disallow:\s*\/(?:\s*$|api)/im.test(robots.text))throw Error('source_policy_restricted');}catch(error){if(error.httpStatus!==404)throw Object.assign(error,{discoveryStage:'policy'});}
  const descriptionText=v=>rejectResponse&&typeof v!=='string'?'':plainText(v);
  let portal;
  try{const html=await read(entry.sourceUrl);if(new URL(html.url).origin!==origin)throw Error('discovery_source_identity_mismatch');portal=beisenPortal(html.text,rejectResponse);}
  catch(error){throw Object.assign(error,{discoveryStage:'entry'});}
  if(source.migration&&(portal.name!==source.migration.employer||source.migration.tenantId&&beisenTenant(portal.value)!==source.migration.tenantId))throw Error('discovery_source_identity_mismatch');
  let page=cursor?.board===entry.board&&Number.isInteger(cursor.page)&&cursor.page>=0&&cursor.page<=9999?cursor.page:0;
  let offset=cursor?.board===entry.board&&Number.isInteger(cursor.offset)&&cursor.offset>=0&&cursor.offset<=100?cursor.offset:0,flushed=0;
  const items=[],seen=new Set(),prints=new Set(),stats={pages:0,listed:0,roles:0,details:0,detailComplete:0,detailIncomplete:0,failed:0,nonJobEntries:0,sourceTotal:0,pagination:'partial',hasMore:true,nextCursor:null,companyName:portal.name,tenantId:beisenTenant(portal.value)};
  const sameBoard=previous?.source?.sourceUrl===source.sourceUrl;
  const prior=sameBoard?previous.diagnostics?.detailCache??{}:{},cache={};
  stats.detailCache=cache;
  const checkpoint=async()=>{stats.roles=items.length;stats.nextCursor=stats.hasMore?{board:entry.board,page,offset}:null;
   if(onBatch){await onBatch({items:items.slice(flushed),diagnostics:structuredClone(stats)});flushed=items.length;}};
  while(stats.pages<(probe?1:limits.pages)&&stats.details<(probe?1:limits.details)){
   let failureStage='listing';
   try{
    const url=origin+'/api/Jobad/GetJobAdPageList',result=data(await read(url,{json:{PageIndex:page,PageSize:20,Category:['1','2','3'],KeyWords:'',SpecialType:0,PortalId:'',DisplayFields:fields}}),url,rejectResponse);
    if(!Array.isArray(result.Data)||result.Data.length>100||!Number.isInteger(result.Count)||result.Count<0)throw Error('discovery_source_structure_changed');
    const rows=result.Data;if(rows.length>Math.min(20,Math.max(0,result.Count-page*20)))throw Error('discovery_source_structure_changed');
    stats.pages++;stats.listed+=rows.length;stats.sourceTotal=result.Count;
    const fingerprint=sourceHash(JSON.stringify(rows.map(row=>row?.Id)));if(rows.length&&prints.has(fingerprint))throw Error('discovery_repeated_page');prints.add(fingerprint);
    if(!rows.length&&page*20<result.Count)throw Error('discovery_empty_page');
    for(;offset<rows.length;offset++){
     if(stats.details>=(probe?1:limits.details))break;const row=rows[offset];
     if(!row||!uuid(row.Id)||typeof row.JobAdName!=='string'||(rejectResponse&&!plainText(row.JobAdName))||!Number.isSafeInteger(row.JobAdId))throw Error('discovery_source_structure_changed');
     if(!['1','2','3'].includes(String(row.CategoryId))||/简历投递池|人才(?:储备)?库|简历库|人才池|通用投递/.test(row.JobAdName)){stats.nonJobEntries++;continue;}
     if(seen.has(row.Id))continue;seen.add(row.Id);stats.details++;
     failureStage='detail';
     try{const query=new URLSearchParams({jobAdId:row.Id,category:String(row.CategoryId),displayFields:JSON.stringify(fields)}),detailUrl=origin+'/api/JobAd/GetJobAdInfo?'+query;
      // A current-URL trial may use the same first-party fields as sync. A new
      // registration or employer replacement still needs the independent detail check.
      const inline=(!probe||listingSample)&&(descriptionText(row.Duty)||descriptionText(row.Require));
      const old=!probe&&prior[row.Id],stamp=now(),fingerprint=sourceHash(JSON.stringify(row));
      const updated=row.LastModifiedTime??row.UpdateTime;
      const period=typeof updated==='string'&&Number.isFinite(Date.parse(updated))?7*86400000:3600000;
      if(!inline&&old?.fingerprint===fingerprint&&stamp>=old.checked&&stamp-old.checked<period){cache[row.Id]=old;continue;}
      const response=inline?null:await read(detailUrl,old?.fingerprint===fingerprint?old.validator??{}:{});
      if(response?.status===304){if(!old||old.fingerprint!==fingerprint)throw Error('discovery_source_structure_changed');cache[row.Id]={...old,checked:stamp};continue;}
      const detail=inline?row:data(response,detailUrl,rejectResponse).Data;
      if(detail.Id!==row.Id||detail.JobAdId!==row.JobAdId||detail.JobAdName!==row.JobAdName||String(detail.CategoryId)!==String(row.CategoryId))throw Error('discovery_source_identity_mismatch');
      if(response&&!probe)cache[row.Id]={fingerprint,checked:stamp,validator:{url:detailUrl,etag:response.headers?.etag??null,lastModified:response.headers?.lastModified??null}};
      const duties=descriptionText(detail.Duty),requirements=descriptionText(detail.Require),description=duties||(!requirements?'来源未提供职位描述。':'');
      if(rejectResponse&&!duties&&!requirements)throw Error('discovery_incomplete_jd');
      const route={'1':'social','2':'campus','3':'intern'}[String(detail.CategoryId)];
      items.push({title:plainText(detail.JobAdName),company:portal.name,sourceName:source.name,externalId:detail.Id,sourceUrl:origin+'/'+route+'/detail?jobAdId='+encodeURIComponent(detail.Id),
       location:Array.isArray(detail.LocNames)?detail.LocNames.filter(v=>typeof v==='string').join('、'):'',employmentType:[detail.Category,detail.Kind].filter(v=>typeof v==='string').join(' · '),
       education:typeof detail.Degree==='string'?plainText(detail.Degree):null,experience:typeof detail.YearsOfWorking==='string'?plainText(detail.YearsOfWorking):null,salary:typeof detail.Salary==='string'?plainText(detail.Salary):null,
       description,requirements,rawContent:description+'\n\n'+requirements,publishedAt:Number.isSafeInteger(detail.PostDateInt)&&detail.PostDateInt>0?new Date(detail.PostDateInt).toISOString():hotjobDate(detail.PostDate),
       detailState:duties&&requirements?'detail_complete':'detail_incomplete',parserStatus:'structured',recruitmentStatus:'unknown'});stats[duties&&requirements?'detailComplete':'detailIncomplete']++;
     }catch(error){if(signal?.aborted||[401,403,429].includes(error.httpStatus)||/budget|timeout|access_required|sign_in_required|script_required|recruitment_paused/.test(error.message)||['source_network_failed','source_fetch_failed','source_rate_limited'].includes(error.message))throw error;stats.failed++;stats.detailIncomplete++;stats.failureStage=failureStage;stats.failureReason=error.message;}
     if(onBatch&&(flushed===0&&items.length===1||items.length-flushed>=20)){offset++;await checkpoint();offset--;}
    }
    if(offset<rows.length){await checkpoint();break;}offset=0;page++;
    if(page*20>=result.Count){stats.hasMore=false;stats.pagination='complete';await checkpoint();break;}await checkpoint();
   }catch(error){stats.failed++;stats.failureStage=failureStage;stats.failureReason=/^(source_|discovery_)/.test(error.message)?error.message:'source_fetch_failed';break;}
  }
  stats.roles=items.length;if(stats.hasMore)stats.nextCursor={board:entry.board,page,offset};return {items,diagnostics:stats};
 }
};}
