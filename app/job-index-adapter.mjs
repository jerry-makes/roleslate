export const approvedEndpoint = 'https://www.ruyuejian.com/api/mcp';
const protocol='2025-06-18';
const failed=()=>{throw Error('job_index_unavailable');};
const pageLimit=10;
const text=(v,max=200)=>typeof v==='string'&&v.length<=max?v.trim():'';
const date=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\d(?:T|$)/.test(v)&&Number.isFinite(Date.parse(v))?v:null;

async function readMessage(response,id){
  const type=response.headers.get('content-type')?.split(';')[0].trim();
  if(!response.body||!['application/json','text/event-stream'].includes(type))failed();
  const reader=response.body.getReader(),decoder=new TextDecoder();
  let body='',bytes=0;
  try{
    for(;;){
      const {value,done}=await reader.read();
      if((bytes+=value?.byteLength??0)>1024*1024)failed();
      body+=decoder.decode(value,{stream:!done});
      if(type==='text/event-stream'){
        const events=body.split(/\r?\n\r?\n/);
        body=done?'':events.pop();
        for(const event of events){
          const data=event.split(/\r?\n/).filter(l=>l.startsWith('data:')).map(l=>l.slice(5)).join('\n');
          if(data&&JSON.parse(data)?.id===id)return JSON.parse(data);
        }
      }
      if(done)return JSON.parse(body);
    }
  }finally{await reader.cancel().catch(()=>{});}
}

async function connect(fetchMcp,parent,query,offset){
  const signal=AbortSignal.any([parent,AbortSignal.timeout(25000)]);
  const headers={'Content-Type':'application/json',Accept:'application/json, text/event-stream'};
  async function send(method,params,id){
    signal.throwIfAborted();
    const response=await fetchMcp(approvedEndpoint,{method:'POST',credentials:'omit',redirect:'error',cache:'no-store',
      headers:{...headers},signal,body:JSON.stringify({jsonrpc:'2.0',id,method,params})});
    if(!response.ok||!id){
      await response.body?.cancel().catch(()=>{});
      if(response.status===429)throw Object.assign(Error('source_rate_limited'),{retryAfter:response.headers.get('retry-after')});
      if(!response.ok)throw Object.assign(Error('source_fetch_failed'),{retryAfter:response.headers.get('retry-after')});
      return;
    }
    const msg=await readMessage(response,id);
    if(msg?.jsonrpc!=='2.0'||msg.id!==id||msg.error||!msg.result)failed();
    if(method==='initialize'){
      if(msg.result.protocolVersion!==protocol)failed();
      headers['MCP-Protocol-Version']=protocol;
      const session=response.headers.get('mcp-session-id');
      if(session)headers['Mcp-Session-Id']=session;
    }
    return msg.result;
  }
  await send('initialize',{protocolVersion:protocol,clientInfo:{name:'JobWorkbench',version:'1.0'},capabilities:{}},1);
  await send('notifications/initialized',{});
  const result=await send('tools/call',{name:'search_jobs',arguments:{query,limit:pageLimit,offset}},2);
  // Never execute server suggestions, follow redirects or fetch any returned URL.
  const payload=result.structuredContent??JSON.parse(result.content?.find(row=>row.type==='text')?.text);
  const code=payload?.error?.code??payload?.code;
  if(code==='RATE_LIMITED')throw Error('source_rate_limited');
  if(code==='NO_RESULTS'||payload?.status==='no_results'){
    if(payload.data?.jobs?.length)failed();
    return {jobs:[],upstreamTotal:payload.data?.upstreamTotal??0,partial:!!payload.partial||!!payload.data?.partial};
  }
  if(result.isError||!['ok','partial'].includes(payload?.status)||!payload.data)failed();
  return {...payload.data,partial:payload.status==='partial'||!!payload.partial||!!payload.data.partial};
}

// Only public-looking HTTPS links. Links are for the user, never backend fetch targets.
export function cleanJobLinks(id,official,site){
  if(typeof id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id))return null;
  function parse(value){
    if(typeof value!=='string'||value.length>2000||!/^https:\/\//i.test(value)||/[\s\\]/.test(value))return null;
    try{
      const url=new URL(value);
      if(url.username||url.password||url.port||!/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(url.hostname)||
        /\.(localhost|lan|local|internal|home|corp|test|onion)$/.test(url.hostname))return null;
      return url;
    }catch{return null;}
  }
  const a=parse(official),b=parse(site);
  const officialUrl=a&&!/(^|\.)ruyuejian\.com$/.test(a.hostname)?a.href:null;
  const siteUrl=b?.origin==='https://www.ruyuejian.com'&&b.pathname==='/job/'+id?b.href:null;
  return officialUrl||siteUrl?{officialUrl,siteUrl}:null;
}

// Compare only identity that survives URL normalization. Some company hubs and
// hash-routed detail pages share the same canonical URL, even without the listing flag.
export function identifiesOpening(url){
 const {pathname,searchParams,hash}=new URL(url);
 if(/^#\/job\/[\w-]+$/i.test(hash))return true;
 for(const [key,value]of searchParams){
  if(/^(?:job(?:ad)?|post|position|requisition|vacancy)[_-]?id$/i.test(key)&&/^[\w-]+$/.test(value))return true;
  if(/^id$/i.test(key)&&/\/(?:jobs?|vacancy|position)(?:\/detail)?\/?$/i.test(pathname)&&/^[\w-]+$/.test(value))return true;
 }
 return /\/(?:jobs?|vacancies|positions?|requisitions?)\/(?:detail\/)?(?=[\w-]*\d)[\w-]+(?:\/|$)/i.test(pathname)||
   /\/(?:\d{5,}|[\da-f-]{20,})\/(?:detail\/?)?$/i.test(pathname);
}

function listing(job){
  const id=text(job?.id),title=text(job?.title),company=text(job?.company);
  const links=cleanJobLinks(id,job?.source?.officialUrl,job?.siteUrl);
  if(!links||!title||!company)return null;
  const location=text(job.location,2000),education=text(job.educationRequired),experience=text(job.experienceRequired);
  const official=links.officialUrl&&new URL(links.officialUrl);
  const listingOnly=!!job.source?.urlDowngradedToListing||!!official&&official.pathname==='/'&&!official.search;
  const employmentType=({__proto__:null,campus:'校招',social:'社招',intern:'实习'})[text(job.recruitmentType)];
  return {id,title,company,location,education,experience,employmentType:typeof employmentType==='string'?employmentType:'',
    ...links,listingOnly,publishedAt:date(job.source?.publishedAt),firstSeenAt:date(job.source?.firstSeenAt)};
}

function toJob(sourceName,{officialUrl,siteUrl,firstSeenAt,listingOnly,id,...facts}){
  const sourceUrl=(!listingOnly&&officialUrl)||siteUrl;
  const summary=[facts.company,facts.title,facts.location,facts.employmentType,facts.education,facts.experience].filter(Boolean).join(' · ');
  return {...facts,sourceUrl,sourceName,externalId:id,description:'岗位摘要\n'+summary,
    detailState:'detail_incomplete',indexRecord:{siteUrl,officialUrl,listingOnly,firstSeenAt}};
}

// Only the explicit pool search calls this adapter. A cursor never starts another request.
export function createJobIndex({fetchMcp}){
  return {async search(query,signal,offset=0){
    if(typeof query!=='string'||!query.trim())throw Error('invalid_opportunity_query');
    if(!Number.isSafeInteger(offset)||offset<0)throw Error('invalid_opportunity_query');
    const data=await connect(fetchMcp,signal,query,offset);
    signal.throwIfAborted();
    if(!Array.isArray(data.jobs)||data.jobs.length>pageLimit)failed();
    const jobs=new Map();
    for(const job of data.jobs){
      const row=listing(job);
      if(row&&(row.siteUrl||!row.listingOnly)&&!jobs.has(row.id))jobs.set(row.id,toJob(this.source.name,row));
    }
    if(data.jobs.length&&!jobs.size)failed();
    // Only continue at the immediately adjacent offset. Never interpret
    // arbitrary URLs, tools or a skipped range as a continuation.
    const end=offset+data.jobs.length;
    const more=data.hasMore===true||data.upstreamTotal>end;
    const canAdvance=data.jobs.length>0&&data.hasMore!==false&&Number.isSafeInteger(end)&&
      (data.nextOffset==null?more&&data.jobs.length===pageLimit:data.nextOffset===end);
    const partial=!!data.partial||jobs.size!==data.jobs.length||data.nextOffset!=null||more;
    return {items:[...jobs.values()],partial,...(canAdvance?{nextOffset:end}:{}),
      ...(canAdvance&&(data.partial||jobs.size!==data.jobs.length)?{incomplete:true}:{})};
  }};
}
