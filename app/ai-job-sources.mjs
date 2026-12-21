import {verifiedMatch} from './verified-search-filters.mjs';
import {retiredPlatform,allowCollection} from './recruitment-search-policy.mjs';
import {jobScopeReason} from './ai-job-search-scope.mjs';
import {randomUUID} from 'node:crypto';
import {ncssPublicJobId} from './ncss-jobs-adapter.mjs';
import {withSourceSearchSignal} from './source-search-deadline.mjs';
import {sourceHash,canonicalURL,sourceURL,isPublicAddress} from './job-source.mjs';

const idFor=url=>'ai-source-'+sourceHash(canonicalURL(url)).slice(0,32);
const date=value=>typeof value==='string'&&/^\d{4}-\d\d-\d\d(?:$|T)/.test(value)?Date.parse(value):NaN;
const trim=value=>typeof value==='string'?value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,160):'';
const publicReference=value=>{try{const url=sourceURL(value);const host=url.hostname.replace(/^\[|\]$/g,'');if((/^[\d.]+$/.test(host)||host.includes(':'))&&!isPublicAddress(host))return null;return canonicalURL(url.href);}catch{return null;}};
function claims(text){
 const out=new Map();if(typeof text!=='string'||text.length>250000)return out;
 try{
  const payload=JSON.parse(text.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi,''));
  if(!Array.isArray(payload?.jobs))return out;
  for(const job of payload.jobs){
   const url=publicReference(job?.url);
   if(!url)continue;
   // A single page is treated as one role only when the search identifies it unambiguously.
   if(out.has(url)){out.set(url,null);continue;}
   const evidence={title:trim(job.title),company:trim(job.company),location:trim(job.location),quote:typeof job.quote==='string'?job.quote.trim().slice(0,3000):''};
   out.set(url,evidence.title&&evidence.company&&evidence.quote.length>=24?evidence:null);
  }
 }catch{/* Tool output is optional and never sufficient evidence by itself. */}
 return out;
}
const blank=()=>({new:0,duplicate:0,pending:0,updated:0,failed:0,found:0});
const ttl=30*60000;
const directJobPath=/\/(?:jobs?\/detail\/\d+|(?:job|position)[-_]?detail(?:[/?#]|$)|(?:job|position)s?\/\d+(?:[/?#.]|$))/i;
const candidateRank=(url,claims)=>claims.get(url)||ncssPublicJobId(url)||directJobPath.test(url)?0:/\/(?:sitemap|archivejob|sou|search)(?:[/?#_-]|\.|$)/i.test(new URL(url).pathname)?3:/\/(?:announcement|notice)(?:[/?#]|$)|\.pdf(?:[?#]|$)/i.test(url)?2:1;
// Search providers supply citations and a broader list of pages visited. Only
// literal originals and plausible uncited leads belong in the verification queue.
const nonEvidenceLink=value=>{
 const {pathname,searchParams}=new URL(value);
 return /\.(?:png|jpe?g|gif|svg|webp|ico|css|js|woff2?|mp4|zip)(?:$|\/)/i.test(pathname)||
  /(?:^|\/)(?:sitemap|archivejob|searchresult|jobsearch|sou)(?:[\/_.-]|$)/i.test(pathname)||
  /(?:^|\/)search(?:\/jobs)?\/?$/i.test(pathname)||
  [...searchParams.keys()].some(key=>/^timestamp__\d+$/i.test(key));
};
const VERIFY_CONCURRENCY=3;
function verificationReason(error,httpStatus){
 if(error==='source_timeout')return 'timeout';
 if(error==='source_job_closed')return 'closedJob';
 if(httpStatus===404||httpStatus===410)return 'notFound';
 if(httpStatus===429||error==='source_rate_limited')return 'rateLimited';
 if(httpStatus===401||httpStatus===403||['source_access_required','source_policy_restricted'].includes(error))return 'accessLimited';
 if(error==='source_render_required')return 'needsRendering';
 if(error==='source_multiple_jobs')return 'multipleJobs';
 if(error==='source_identity_conflict')return 'identityConflict';
 if(['source_insufficient','discovery_source_unverified'].includes(error))return 'noEvidence';
 if(['source_address_blocked','invalid_source_url'].includes(error))return 'invalidAddress';
 return 'unreadable';
}
export function createAIJobSources({store,inspector,now=Date.now}){
 const proposals=new Map(),busy=new Set();
 function expire(){const time=now();for(const [id,row] of proposals)if(row.expires<time)proposals.delete(id);}
 const stamp=()=>new Date(now()).toISOString();
 const read=key=>store.readAIJobSources(key);
 async function locked(key,fn){
  if(busy.has(key))throw Error('discovery_source_busy');
  busy.add(key);try{return await fn();}finally{busy.delete(key);}
 }
 const readPage=(key,row,signal)=>withSourceSearchSignal(signal,()=>inspector.inspectAIPage(key,row.sourceUrl,{signal,evidence:row.evidence,checkActive:row.scope?.activeOnly===true,officialPublication:row.officialPublication}));
 async function inspect(key,row,days,signal,{registered=false,page,writeBudget=Infinity,filters}={}){
  const counts=blank(),changes=[];
  signal.throwIfAborted();
  const result=page??await readPage(key,row,signal);
  signal.throwIfAborted();
  const pageRead=result.diagnostics?.fetchStatus==='success';
  if(!pageRead){
   if(registered)counts.failed++;
   return {counts,changes,pageRead:false,announcement:null,reason:verificationReason(result.diagnostics?.failureReason,result.diagnostics?.httpStatus)};
  }
  const verified=item=>Boolean(item.parser==='JSON-LD'||item.noticeRow||item.verifiedAIText);
  const previews=result.preview?[result.preview]:(result.batch?.rows??[]).filter(item=>item.status==='ready').map(item=>item.preview);
  const notice=result.confirmedNotice??null;
  const posted=date(result.publishedAt),eligible=[];
  const recent=d=>Number.isFinite(d)&&d<=now()&&now()-d<=days*86400000;
  let announcement=null,undated=false,outsideWindow=false,active=0,unconfirmed=0,limited=0;
  const excluded=new Map();
  const reject=reason=>excluded.set(reason,(excluded.get(reason)??0)+1);
  if(notice&&row.scope?.omitNotices)reject('noticeExcluded');
  if(notice&&!row.scope?.omitNotices&&days&&!recent(date(notice.publishedAt))){if(Number.isFinite(date(notice.publishedAt)))outsideWindow=true;else undated=true;}
  if(notice&&!verifiedMatch(filters,notice,now()))reject('filtered');
  if(notice&&!row.scope?.omitNotices&&verifiedMatch(filters,notice,now())&&(!days||recent(date(notice.publishedAt)))){await store.saveVerifiedAINotice(key,notice);announcement=notice;}
  const confirmed=Boolean(notice||previews.some(verified));
  for(const item of previews){
   if(!verified(item)||row.match&&!row.match(item))continue;
   const reason=jobScopeReason(row.scope,item);
   if(reason){reject(reason);continue;}
   const availability=item.publisherStatus??'unknown';
   const expiry=Date.parse(/^\d{4}-\d\d-\d\d$/.test(item.validThrough??'')?item.validThrough+'T23:59:59.999+08:00':item.validThrough);
   if(!registered&&(['closed','expired','paused'].includes(availability)||Number.isFinite(expiry)&&expiry<now())){reject('closedJob');continue;}
   if(!registered&&row.scope?.activeOnly&&availability!=='active'){reject('unknownAvailability');continue;}
   const published=date(item.publishedAt),pageDate=result.preview?posted:NaN;
   if(days&&!(Number.isFinite(published)?recent(published):recent(pageDate))){
    if(!Number.isFinite(published)&&!Number.isFinite(pageDate)){undated=true;counts.pending++;changes.push({kind:'pending',title:item.title,url:publicReference(item.sourceUrl)});}else outsideWindow=true;
    continue;
   }
   if(!verifiedMatch(filters,{...item,publishedAt:item.publishedAt??(result.preview?result.publishedAt:undefined)},now())){reject('filtered');continue;}
   if(!item.saveable||item.parser!=='JSON-LD'&&!item.noticeRow&&!item.verifiedAIText){counts.pending++;changes.push({kind:'pending',title:item.title,url:publicReference(item.sourceUrl)});continue;}
   if(row.scope?.omitNotices&&row.scope?.city&&eligible.length>=writeBudget){limited++;continue;}
   eligible.push(item.previewToken);
  }
  if(notice&&!row.scope?.omitNotices&&days&&!Number.isFinite(date(notice.publishedAt))&&!counts.pending&&!eligible.length){counts.pending++;changes.push({kind:'pending',title:notice.title,url:notice.sourceUrl});}
  if(eligible.length){
   const saved=await inspector.saveAIPreviews(key,eligible,row.id,signal,writeBudget);
   for(const change of saved){
    if(change.kind==='limited'){limited++;continue;}
    const field=({added:'new',duplicate:'duplicate',updated:'updated',closed:'updated',expired:'updated',reopened:'updated',unchanged:'duplicate',pending:'pending',failed:'failed'})[change.kind];
    counts[field]++;changes.push(change);
    if(['new','updated'].includes(field)){if(change.availability==='active')active++;else if(!change.availability||change.availability==='unknown')unconfirmed++;}
   }
  }
  counts.found=counts.new+counts.updated+counts.duplicate+counts.pending;
  const rejected=[...excluded].sort((a,b)=>b[1]-a[1])[0]?.[0];
  return {counts,changes,pageRead,confirmed,announcement,active,unconfirmed,limited,reason:undated?'missingDate':outsideWindow?'outsideWindow':rejected??(limited?'jobLimit':'noEvidence')};
 }
 function present(row){const {changes,evidence,scope,...rest}=row;return {...rest,kind:'ai'};}
 return {read:async key=>{const state=await read(key);return {sources:state.sources.filter(r=>!retiredPlatform(r.sourceUrl)).map(present),summary:state.latestUpdate?.counts??state.summary,hasLatestUpdate:!!state.latestUpdate};},
  async latestUpdate(key){return {latestUpdate:(await read(key)).latestUpdate??null};},
  async search(key,{result,ordinary,days,limit,scope,filters,verifiedJobsOnly=false,signal,resolveTarget,probeSample,recordSummary=true,processedUrls=new Set(),remainingWrites=Infinity,onProgress=()=>{}}){
   return locked(key,async()=>{
    expire();
    const counts=blank(),results=[],duplicates=[],known=[],announcements=new Map(),state=await read(key),existing=new Map(state.sources.map(r=>[r.id,r]));
    const jobs=new Map();
    const checkedEntrances=new Set(),skipped={},failures=[];
    let checkedCount=0,passed=0,knownDuplicates=0;
    const jobWrites={added:0,updated:0,active:0,unconfirmed:0,limit:limit||0};
    const byOutcome={sources:0,jobs:0,notices:0,duplicates:0};
    const totals=()=>({checked:checkedCount,passed,byOutcome:{...byOutcome},knownDuplicates,jobWrites:{...jobWrites}});
    const progress=(outcome,detail={})=>{if(signal.aborted)return;checkedCount++;if(outcome){passed++;byOutcome[outcome]++;}onProgress({...totals(),...detail});};
    const skip=(reason,url,name,kind)=>{const failure={reason,url,name:trim(name)||new URL(url).hostname,kind};failures.push(failure);skipped[reason]=(skipped[reason]??0)+1;progress(null,{failure});};
    const rank=new Map();
    const candidates=new Map(),catalogueChecks=new Map();
    const excerpts=claims(result.text);
    for(const r of result.sources??[]){const url=r?.type==='url'&&publicReference(r.url);if(url){if(!candidates.has(url))candidates.set(url,trim(r.title)||new URL(url).hostname);if(typeof r.match==='function')catalogueChecks.set(url,r);}}
    for(const c of result.citations??[]){const url=publicReference(c);if(url&&!candidates.has(url))candidates.set(url,new URL(url).hostname);}
    for(const [url,evidence] of excerpts)if(evidence&&!candidates.has(url))candidates.set(url,evidence.title);
    const snapshot=()=>{
     const sorted=results.slice().sort((a,b)=>(rank.get(a.url)??-1)-(rank.get(b.url)??-1));
     const rows=[...sorted,...duplicates,...announcements.values()];
     rows.push(...(limit?known.slice(0,Math.max(0,limit-rows.length)):known));
     return {results:rows,...(verifiedJobsOnly?{verifiedJobs:[...jobs.values()]}:{}),counts:{...counts},announcementCount:announcements.size,failures,verification:{candidates:candidates.size,...totals(),skipped:{...skipped}}};
    };
    const seen=new Set();
    const recent=value=>{const d=date(value);return Number.isFinite(d)&&d<=now()&&now()-d<=days*86400000;};
    // Verify reusable entrances first. Only rows with evidence take priority over individual jobs.
    for(const standard of (scope?.omitNotices?[]:ordinary)){
     signal.throwIfAborted();if(limit&&results.length>=limit)break;
     const identity=publicReference(standard.url);
     if(!identity||retiredPlatform(identity)||seen.has(identity)||processedUrls.has(identity))continue;
     seen.add(identity);checkedEntrances.add(identity);processedUrls.add(identity);
     if(standard.status==='duplicate'&&!filters&&!days){known.push(standard);knownDuplicates++;continue;}
     let probe;
     try{probe=await withSourceSearchSignal(signal,()=>probeSample(key,standard.url,signal));}catch(error){signal.throwIfAborted();if(error.message==='discovery_source_busy')throw error;skip(verificationReason(error.message,error.httpStatus),identity,standard.name,'source');continue;}
     signal.throwIfAborted();
     if(probe?.status!=='readable'||!probe.sampleJobs){skip(probe?.error?verificationReason(probe.error,probe.httpStatus):'noEvidence',identity,standard.name,'source');continue;}
     if(filters&&!probe.samples?.some(sample=>!jobScopeReason(scope,sample)&&verifiedMatch(filters,sample,now()))){skip('filtered',identity,standard.name,'source');continue;}
     if(scope?.city&&!probe.samples?.some(sample=>!jobScopeReason(scope,sample))){skip('outsideCity',identity,standard.name,'source');continue;}
     if(days&&!probe.samples?.some(sample=>recent(sample.publishedAt)&&!jobScopeReason(scope,sample))){
      if(scope?.city){skip('missingDate',identity,standard.name,'source');continue;}
      const observed=await withSourceSearchSignal(signal,()=>inspector.inspectAIPage(key,standard.url,{signal,entranceOnly:true}));
      signal.throwIfAborted();
      if(!observed.readable||!recent(observed.publishedAt)){
       skip(observed.diagnostics?.fetchStatus==='failed'?verificationReason(observed.diagnostics.failureReason):!observed.readable?'noEvidence':Number.isFinite(date(observed.publishedAt))?'outsideWindow':'missingDate',identity,standard.name,'source');continue;
      }
     }
     const verified={...standard,probe};results.push(verified);progress('sources',{row:verified});
    }
    const cited=new Set((result.citations??[]).map(publicReference).filter(Boolean));
    const queue=[...candidates].filter(([url])=>!checkedEntrances.has(url)&&!processedUrls.has(url));
    for(let i=queue.length-1;i>=0;i--){
     const [url,name]=queue[i];
     if(retiredPlatform(url)||nonEvidenceLink(url)){queue.splice(i,1);processedUrls.add(url);skip('notRecruitmentEvidence',url,name,'link');}
    }
    queue.sort(([a],[b])=>candidateRank(a,excerpts)-candidateRank(b,excerpts)||Number(cited.has(b))-Number(cited.has(a)));
    queue.forEach(([url],index)=>rank.set(url,index));
    const pending=queue.map(([sourceUrl,name])=>({sourceUrl,name,host:new URL(sourceUrl).hostname.replace(/^www\./,'')}));
    const active=new Map(),slowHosts=new Set();
    // Refill free workers without waiting for slower hosts. Writes stay serial and final display keeps ranked order.
    const launch=()=>{
     while(active.size<VERIFY_CONCURRENCY&&(!limit||(verifiedJobsOnly?jobs.size:results.length)+active.size<limit)){
      signal.throwIfAborted();
      let index=pending.findIndex(({host})=>!active.has(host)&&!slowHosts.has(host));
      if(index<0)index=pending.findIndex(({host})=>!active.has(host));if(index<0)break;
      const [{sourceUrl,name,host}]=pending.splice(index,1);
      const kind=candidateRank(sourceUrl,excerpts)===0?'job':'link';
      const run=async()=>{
       try{await withSourceSearchSignal(signal,()=>resolveTarget(sourceUrl));}catch(error){signal.throwIfAborted();return {sourceUrl,name,kind,reason:verificationReason(error.message,error.httpStatus)};}
       signal.throwIfAborted();
       const row={sourceUrl,name,id:idFor(sourceUrl),enabled:true,...(scope&&(scope.city||scope.role||scope.omitNotices||scope.activeOnly)?{scope}:{}),...(excerpts.get(sourceUrl)?{evidence:excerpts.get(sourceUrl)}:{})};
       const official=catalogueChecks.get(sourceUrl);
       if(official?.pace)await official.pace(signal);
       return {sourceUrl,name,kind,row,page:await readPage(key,official?.publication?{...row,officialPublication:official.publication}:row,signal)};
      };
      active.set(host,run().then(value=>({host,value}),error=>({host,error})));
     }
    };
    while(true){
      signal.throwIfAborted();launch();if(!active.size)break;
      const outcome=await Promise.race(active.values());active.delete(outcome.host);
      signal.throwIfAborted();
      if(outcome.error)throw outcome.error;
      const {sourceUrl,name,kind}=outcome.value;
      processedUrls.add(sourceUrl);
      if(outcome.value.reason){if(outcome.value.reason==='timeout')slowHosts.add(outcome.host);skip(outcome.value.reason,sourceUrl,name,kind);continue;}
      const {row,page}=outcome.value;
      const match=catalogueChecks.get(sourceUrl)?.match;
      if(verifiedJobsOnly&&limit&&jobs.size>=limit)continue;
      const writeBudget=verifiedJobsOnly?limit-jobs.size:Math.max(0,Math.min(remainingWrites,limit||Infinity)-jobWrites.added-jobWrites.updated);
      const observed=await inspect(key,match?{...row,match}:row,days,signal,{page,writeBudget,filters});
      jobWrites.added+=observed.counts.new;jobWrites.updated+=observed.counts.updated;
      jobWrites.active+=observed.active??0;jobWrites.unconfirmed+=observed.unconfirmed??0;
      if(observed.reason==='rateLimited'){
       // Honor the publisher response. Unattempted pages are not counted as checked.
       for(let i=pending.length-1;i>=0;i--)if(pending[i].host===outcome.host)pending.splice(i,1);
      }else if(observed.reason==='timeout')slowHosts.add(outcome.host);else if(observed.pageRead)slowHosts.delete(outcome.host);
      if(!observed.confirmed||!observed.announcement&&!observed.counts.found&&!observed.counts.failed){skip(observed.counts.failed?'jobNotSaved':observed.reason,sourceUrl,name,kind);continue;}
      const verified=observed.counts.new+observed.counts.updated+observed.counts.duplicate;
      for(const field of ['new','duplicate','updated','failed'])counts[field]+=observed.counts[field];
      counts.found+=verified;
      if(!verified){
       if(observed.announcement){const {sourceUrl,title}=observed.announcement;const noticeRow={url:sourceUrl,name:title,kind:'ai',status:'announcement'};announcements.set(sourceUrl,noticeRow);progress('notices',{row:noticeRow});}else skip(observed.counts.failed?'jobNotSaved':observed.reason,sourceUrl,name,kind);
       continue;
      }
      if(verifiedJobsOnly){
       for(const change of observed.changes){
        const id=change.opportunityId;
        if(typeof id!=='string'||jobs.has(id)||limit&&jobs.size>=limit)continue;
        jobs.set(id,{id,title:change.title||name,location:scope.city,href:'/opportunities#opportunity='+encodeURIComponent(id)});
       }
       progress('jobs');continue;
      }
      const alreadyRegistered=existing.has(row.id);
      const jobId=observed.changes.find(change=>typeof change.opportunityId==='string')?.opportunityId;
      if(alreadyRegistered||match&&!observed.counts.new&&!observed.counts.updated){const duplicate={url:sourceUrl,name,kind:'ai',status:alreadyRegistered?'duplicate':'job_duplicate',...(jobId?{jobId}:{})};duplicates.push(duplicate);progress('duplicates',{row:duplicate});continue;}
      const token=randomUUID();proposals.set(token,{key,expires:now()+ttl,row,observed});
      const verifiedRow={url:sourceUrl,name,kind:'ai',status:'ai_addable',token,...(jobId?{jobId}:{})};
      results.push(verifiedRow);progress('jobs',{row:verifiedRow});
    }
    signal.throwIfAborted();
    if(recordSummary)await store.editAIJobSources(key,s=>({...s,summary:counts}));return snapshot();
   });
  },
  async register(key,input){
   return locked(key,async()=>{
    expire();const proof=proposals.get(input?.token);
    if(!proof||proof.key!==key||Object.keys(input).join()!=='token')throw Error('invalid_discovery_source');
    const {row,observed}=proof;allowCollection(row.sourceUrl);
    const sources=await store.editAIJobSources(key,s=>{
     if(s.sources.some(r=>r.id===row.id))throw Error('discovery_source_exists');
     return {...s,sources:[...s.sources,{...row,isNew:true,createdAt:stamp(),lastRunAt:stamp(),lastResultSummary:observed.counts,changes:observed.changes,status:observed.counts.pending?'partial':'completed'}]};
    });
    proposals.delete(input.token);return {source:present(sources.sources.find(r=>r.id===row.id))};
   });
  },
  async change(key,id,patch){
   return locked(key,async()=>{
    if(!patch||!(['enabled','removed'].includes(Object.keys(patch).join()))||Object.values(patch).some(v=>typeof v!=='boolean'))throw Error('invalid_discovery_source');
    const state=await store.editAIJobSources(key,s=>{
     const row=s.sources.find(r=>r.id===id);if(!row||row.removedAt&&Object.hasOwn(patch,'enabled'))throw Error('invalid_discovery_source');
     return {...s,sources:s.sources.map(r=>r.id===id?{...r,...(Object.hasOwn(patch,'removed')?{removedAt:patch.removed?stamp():null,enabled:false}:{enabled:patch.enabled})}:r)};
    });
    return {source:present(state.sources.find(r=>r.id===id))};
   });
  },
  async refresh(key,input,signal){
   return locked(key,async()=>{
    if(!input||Object.keys(input).join()!=='ids'||!Array.isArray(input.ids)||!input.ids.length||new Set(input.ids).size!==input.ids.length||input.ids.some(id=>!/^ai-source-[a-f0-9]{32}$/.test(id)))throw Error('invalid_discovery_source');
    const state=await read(key),byId=new Map(state.sources.map(row=>[row.id,row]));
    const rows=input.ids.map(id=>byId.get(id));if(rows.some(row=>!row?.enabled||row.removedAt||retiredPlatform(row.sourceUrl)))throw Error('invalid_discovery_source');
    const counts=blank(),changes=[];
    for(const row of rows){
     signal.throwIfAborted();
     const observed=await inspect(key,row,0,signal,{registered:true});
     if(!observed.changes.length&&observed.pageRead)observed.changes.push({kind:'missing',title:row.name,url:row.sourceUrl});
     for(const field of Object.keys(counts))counts[field]+=observed.counts[field];
     changes.push(...observed.changes.map(r=>({...r,source:row.name})));
     await store.editAIJobSources(key,s=>({...s,sources:s.sources.map(r=>r.id===row.id?{...r,lastRunAt:stamp(),lastResultSummary:observed.counts,changes:observed.changes,status:observed.counts.failed?'failed':observed.counts.pending?'partial':'completed'}:r)}));
    }
    const latestUpdate={counts,changes,completedAt:stamp()};
    await store.editAIJobSources(key,s=>({...s,summary:counts,latestUpdate}));return latestUpdate;
   });
  },
  async changes(key,id){
   const row=(await read(key)).sources.find(r=>r.id===id);if(!row)throw Error('invalid_discovery_source');
   return {changes:row.changes??[]};
  }
 };
}
