import {setTimeout as delay} from 'node:timers/promises';
import {sourceURL} from './job-source.mjs';
import {rejectRecruitmentResponse} from './recruitment-response.mjs';

const adapters=new Set(['beisen_api','hotjob','public_feed']);
export const supportsPublicSourceProbe=source=>!source.platform&&!source.catalogDisabled&&!source.policyUrl&&(adapters.has(source.adapterId)||source.authorizedPublicRead===true&&['ncss_jobs','gdrc_jobs'].includes(source.adapterId));
const visibleErrors=new Set(['source_access_required','source_policy_restricted','source_rules_unverified','source_timeout','source_network_failed',
 'source_recruitment_paused','source_sign_in_required','source_script_required',
 'source_rate_limited','source_address_blocked','source_redirect_limit','source_page_unavailable','source_content_type','source_too_large',
 'discovery_source_structure_changed','discovery_source_identity_mismatch','discovery_incomplete_jd','source_fetch_failed']);
const stages={policy:'读取规则',entry:'招聘入口',list:'岗位列表',listing:'岗位列表',detail:'岗位详情',details:'岗位详情'};
function sampleJob(item,origin){
 const clean=value=>typeof value==='string'?value.replace(/<[^>]*>/g,' ').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim():'';
 const title=clean(item?.title);if(!title)return null;
 let url='';try{const target=sourceURL(item.sourceUrl);if(target.origin===origin)url=target.href;}catch{}
 return {title,company:clean(item.company),location:clean(item.location),url,...(item.publishedAt?{publishedAt:item.publishedAt}:{}),
  ...(item.validThrough?{validThrough:item.validThrough}:{}),...(item.remote===true?{remote:true}:{}),
  ...(item.country?{country:clean(item.country)}:{}),...(Array.isArray(item.workLocations)?{workLocations:item.workLocations.map(clean)}:{})};
}
function retryTime(value,now){
 const at=typeof value==='string'&&value.length<120?(/^\d+$/.test(value)?now+Number(value)*1000:Date.parse(value)):NaN;
 return new Date(Number.isFinite(at)&&at<=8640000000000000?Math.max(at,now+1000):now+900000).toISOString();
}

export function createSourceProbe({fetcher,registry,now=Date.now}){
 const hostCooldown=new Map();
 async function probe(source,{signal:outer,includeSample=false}={}){
  if(!supportsPublicSourceProbe(source))throw Error('discovery_source_probe_unsupported');
  const adapter=registry.discovery(source.adapterId),origin=sourceURL(source.sourceUrl).origin;
  if(adapter.fixtureOnly)throw Error('discovery_source_probe_unsupported');
  adapter.validateSource(source.sourceUrl);
  const signal=AbortSignal.any([AbortSignal.timeout(18000),...[outer].filter(Boolean)]);
  const checkedAt=()=>new Date(now()).toISOString();
  const host=new URL(origin).hostname;
  for(const [host,until] of hostCooldown)if(Date.parse(until)<=now())hostCooldown.delete(host);
  const cleared=hostCooldown.get(host),nextRetryAt=[source.nextRetryAt,cleared].filter(value=>Date.parse(value)>now()).sort().at(-1);
  if(nextRetryAt)return {status:'blocked',error:cleared===nextRetryAt?'source_rate_limited':source.cooldownError??'source_rate_limited',nextRetryAt,checkedAt:checkedAt()};
  let phase='entry',httpStatus=null,rateLimit=null,lastRequest=0;
  const fetch=async (url,options={})=>{
   signal.throwIfAborted();
   if(rateLimit)throw Error('source_rate_limited');
   const target=sourceURL(url);
   if(target.origin!==origin)throw Error('discovery_source_identity_mismatch');
   if(target.pathname==='/robots.txt')phase='policy';
   else if(phase==='policy')phase='entry';
   const wait=lastRequest+Math.max(800,adapter.limits?.intervalMs??800)-Date.now();
   if(wait>0)await delay(wait,undefined,{signal});
   lastRequest=Date.now();httpStatus=null;
   try{return await fetcher(url,{...options,signal,beforeRead:next=>{if(next.origin!==origin)throw Error('discovery_source_identity_mismatch');return options.beforeRead?.(next);}});}
   catch(error){
    httpStatus=Number.isInteger(error.httpStatus)?error.httpStatus:null;
    if(httpStatus===429||error.message==='source_rate_limited'){
     rateLimit=retryTime(error.retryAfter,now());hostCooldown.set(host,rateLimit);
     throw Error('source_rate_limited');
    }
    if([401,403].includes(httpStatus))throw Error('source_access_required');
    if([404,410].includes(httpStatus)&&phase!=='policy')throw Error('source_page_unavailable');
    // Normalise transport failures before adapters reduce them to a diagnostic code.
    const code=error.code??error.cause?.code;
    if(code==='ETIMEDOUT'||error.name==='TimeoutError')throw Error('source_timeout');
    if(['ENOTFOUND','EAI_AGAIN','ECONNRESET','ECONNREFUSED','EHOSTUNREACH','ENETUNREACH'].includes(code))throw Error('source_network_failed');
    throw error;
   }
  };
  const report=(error,stage,count)=>{
   if(error==='source_rate_limited'&&!rateLimit){rateLimit=retryTime(null,now());hostCooldown.set(host,rateLimit);}
   return {status:!error?(count?'readable':'empty'):['source_access_required','source_sign_in_required','source_policy_restricted','source_rate_limited'].includes(error)?'blocked':'failed',
   checkedAt:checkedAt(),sampleJobs:count,...(error?{error,stage:stages[stage]??'来源读取'}:{}),
   ...(error&&httpStatus?{httpStatus}:{}),...(rateLimit?{nextRetryAt:rateLimit}:{})};
  };
  try{
   // Only a URL trial interprets site notices. A sync or directory check
   // must retain its existing error codes, priority and retry policy.
   const result=await adapter.discover(source,{
    fetch,signal,probe:true,listingSample:!includeSample,rejectResponse:rejectRecruitmentResponse,retryManaged:true
   });
   signal.throwIfAborted();
   const count=Math.min(result.items.length,1),diagnostics=result.diagnostics;
   const reason=rateLimit?'source_rate_limited':diagnostics?.failed?diagnostics.failureReason??'source_fetch_failed':!count&&diagnostics?.hasMore?'discovery_source_unverified':null;
   const outcome=report(reason&&(visibleErrors.has(reason)?reason:reason==='discovery_source_unverified'?reason:'source_fetch_failed'),diagnostics?.failureStage??phase,count);
   if(source.adapterId==='public_feed'&&outcome.status==='empty'&&result.announcements?.length){
    outcome.status='announcements';outcome.sampleAnnouncements=result.announcements.length;
   }
   if(includeSample&&outcome.status==='readable'){
    const sample=sampleJob(result.items[0],origin);
    outcome.samples=result.items.slice(0,20).map(item=>sampleJob(item,origin)).filter(Boolean);
    if(source.adapterId==='beisen_api'&&sample&&result.items[0]?.externalId)outcome.employerProof={
     employer:sample.company,tenantId:diagnostics.tenantId??null,externalId:result.items[0].externalId,title:sample.title,location:sample.location};
   }
   return outcome;
  }catch(error){
   const reason=rateLimit?'source_rate_limited':signal.aborted?'source_timeout':visibleErrors.has(error.message)?error.message:
    ['ENOTFOUND','EAI_AGAIN','ECONNRESET','ECONNREFUSED','ETIMEDOUT'].includes(error.code??error.cause?.code)?'source_network_failed':'source_fetch_failed';
   return report(reason,error.discoveryStage??phase,0);
  }
 }
 return {probe,retryAtFor:value=>hostCooldown.get(sourceURL(value).hostname)};
}
