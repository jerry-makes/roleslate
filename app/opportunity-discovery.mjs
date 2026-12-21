import {indexSearch} from './job-index-search.mjs';
import {retiredPlatform,allowCollection} from './recruitment-search-policy.mjs';
import {supportsPublicSourceProbe} from './source-connection-probe.mjs';
import {activateLicensedPublicBoard} from './licensed-public-board.mjs';
import {createSourceSyncControls} from './source-sync-control.mjs';
import {createHash,randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {lookup} from 'node:dns/promises';
import {readPublicPoster} from './public-poster-reader.mjs';
import {createPublicHttpFetcher} from './public-source.mjs';
import {readPublicPage,resolveSourceTarget} from './job-source.mjs';
import {createSourceRegistry} from './source-adapters.mjs';
import {JIACHEN_ARTICLES} from './jiachen-recruitment-articles.mjs';
import {PUBLIC_ARTICLE_INDEX} from './public-article-index.mjs';
import {OFFERBIU_DIRECTORY} from './offerbiu-directory-adapter.mjs';
import {HUST_SOURCE,HUST_LIMITS} from './hust-campus-adapter.mjs';
import {USTC_SOURCE,USTC_ENDPOINT,ustcReadForm} from './ustc-jobs-adapter.mjs';
import {NCSS_SOURCE} from './ncss-jobs-adapter.mjs';
import {SC91_SOURCE,SC91_ENDPOINT,sc91ReadForm} from './sc91-jobs-adapter.mjs';
import {CMB_SOURCE,cmbReadRequest} from './cmb-jobs-adapter.mjs';
import {HOTJOB_SOURCES,hotjobReadForm} from './hotjob-adapter.mjs';
import {normalizeJobOpportunity} from './job-opportunities.mjs';
import {discoveryRecommendation,MAX_NEW_JOBS_PER_SYNC} from './discovery-preferences.mjs';
import {recruitmentKind} from './job-pool.mjs';
import {inspectJobRisk} from './job-risk.mjs';
import {BEISEN_API_LIMITS,BEISEN_API_SOURCES,beisenReadRequest,identifyBeisenApiSource} from './beisen-api-adapter.mjs';
import {MOKA_WEBSITE_SOURCES,mokaWebsiteRequest} from './moka-website-adapter.mjs';
import {JOBRADAR_SOURCE,JOBRADAR_FRESHNESS_MS,JOBRADAR_OBSERVATION_VERSION} from './jobradar-snapshot.mjs';
import entryCatalog from './job-entry-catalog.json' with {type:'json'};
import {automaticSourceId} from './discovery-source.mjs';
import {createRecruitmentDirectory,DIRECTORY_LIMITS,recruitmentResponseEntries} from './recruitment-directory.mjs';
import {GDRC_SOURCE} from './gdrc-jobs-adapter.mjs';
import {BROWSER_ATS_SOURCES} from './browser-ats-adapter.mjs';
import {BOSS_MESSAGES,BOSS_RECONNECTABLE_ERRORS} from './boss-source.mjs';
import {discoveryLoginBlocked,discoveryMetricKnown,discoverySourceBlocked,discoverySourceFailed} from './pool-progress.mjs';
import {JOB_PLATFORMS} from './job-platforms.mjs';

export const OPPORTUNITY_DISCOVERY_ACTION='/api/profile/opportunity-discovery/refresh';
const BEISEN_ENTRY_SOURCES=entryCatalog.beisen.map(({name,url})=>{
  const entry=identifyBeisenApiSource(url);
  return {...entry,id:`${entry.adapterId}:${entry.board}`,name,sourceType:'api',category:'企业官方招聘',
    manualOnly:true,catalogManaged:true,limits:BEISEN_API_LIMITS};
});
const ENTRY_SOURCES=BEISEN_ENTRY_SOURCES.flatMap((source,index)=>MOKA_WEBSITE_SOURCES[index]?[source,MOKA_WEBSITE_SOURCES[index]]:[source]);
export const OPPORTUNITY_SOURCES=Object.freeze([
 ...ENTRY_SOURCES,
 NCSS_SOURCE,SC91_SOURCE,GDRC_SOURCE,CMB_SOURCE,{...HUST_SOURCE,category:'校招公告',coverage:'最多三页列表、二十四篇公告',recruitmentTypes:['campus'],limits:HUST_LIMITS},USTC_SOURCE,PUBLIC_ARTICLE_INDEX,JIACHEN_ARTICLES,OFFERBIU_DIRECTORY,...HOTJOB_SOURCES,...BROWSER_ATS_SOURCES,...BEISEN_API_SOURCES
]);
// Preserve every DNS answer for public-address validation; prefer IPv4 without
// bypassing TLS or DNS pinning. POST is restricted to the official read-only forms.
export function createDiscoveryFetcher({resolve=async(...args)=>(await lookup(...args)).sort((a,b)=>a.family-b.family),read=readPublicPage}={}){
  const get=createPublicHttpFetcher({resolve,read});
  return (url,options={})=>{
    allowCollection(url);
    const prior=options.beforeRead;options={...options,beforeRead:target=>{allowCollection(target);return prior?.(target);}};
    if(options.feedPoster===true){
      return readPublicPoster(url,{resolve:value=>resolveSourceTarget(value,resolve),read,signal:options.signal,validator:options.validator,beforeRead:options.beforeRead});
    }
    if(options.mokaWebsite===true){
      const target=new URL(url);
      const robots=['https://app.mokahr.com/robots.txt','https://api.mokahr.com/robots.txt'].includes(target.href);
      const list=target.origin==='https://api.mokahr.com'&&/^\/api-platform\/v1\/jobs\/[\w-]+$/.test(target.pathname);
      if((!robots&&!list)||options.form!==undefined||options.json!==undefined)throw Error('invalid_source_request');
      return createPublicHttpFetcher({resolve,read:async(target,readOptions)=>{
        const response=await read(target,readOptions);
        if(response.status>=300&&response.status<400)throw Error('discovery_source_identity_mismatch');
        return response;
      }})(url,options);
    }
    if(options.publicIndex!==undefined){
      const page=new URL(options.publicIndex),target=new URL(url);
      if(page.href!=='https://docs.qq.com/smartsheet/DY3pHYkNvb0ZRSHdi?tab=t0gmEC&viewId=vUQPXH'||target.origin!==page.origin||target.pathname!==page.pathname&&target.pathname!=='/dop-api/opendoc'||target.searchParams.get('xsrf'))throw Error('invalid_source_request');
      return createPublicHttpFetcher({resolve,maxBytes:1024*1024,read:async(target,readOptions)=>{const result=await read(target,{...readOptions,resource:target.url.pathname==='/dop-api/opendoc',headers:{...readOptions.headers,referer:page.href}});
        return target.url.pathname==='/dop-api/opendoc'&&['application/javascript','text/javascript'].includes(result.type)?{...result,type:'text/plain'}:result;}})(url,options);
    }
    if(options.form===undefined&&options.json===undefined)return get(url,options);
    if(options.form!==undefined&&options.json!==undefined)throw Error('invalid_source_request');
    const json=options.json!==undefined;
    const beisen=new URL(url).hostname.endsWith('.zhiye.com');
    const body=json?(beisen?beisenReadRequest(url,options.json):cmbReadRequest(url,options.json)):new URL(url).hostname.endsWith('.hotjob.cn')?hotjobReadForm(url,options.form):url===SC91_ENDPOINT?sc91ReadForm(url,options.form):ustcReadForm(url,options.form);
    return createPublicHttpFetcher({resolve,read:(target,readOptions)=>{
      if(target.url.href!==url)throw Error('discovery_source_identity_mismatch');
      return read(target,{...readOptions,method:'POST',body,
        headers:{...readOptions.headers,...(beisen?{origin:target.url.origin,referer:target.url.origin+'/'}:{}),'content-type':json?'application/json':'application/x-www-form-urlencoded','content-length':String(Buffer.byteLength(body))}});
    }})(url,options);
  };
}
export function sourceFailureLabel(code,sourceId){
  if(code==='source_snapshot_stale')return '公开岗位索引还未更新，请稍后获取。';
  if(code==='source_snapshot_integrity')return '岗位库与正文库未通过完整性校验。';
  if(code==='source_snapshot_cache_invalid')return '本地快照缓存无法校验。';
  if(code==='source_snapshot_rollback')return '本轮快照早于已保存的快照。';
  if(code==='source_snapshot_space')return '本地空间不足，快照更新未完成。';
  if(sourceId===JOBRADAR_SOURCE.id&&code==='discovery_source_structure_changed')return '公开索引清单或数据库结构不兼容。';
  if(code==='source_policy_restricted')return '已检测到限制自动读取的站点规则。';
  if(code==='source_rules_unverified')return '暂时无法确认适用的站点读取规则。';
  if(code==='source_network_failed')return '未能连接招聘网站，请检查网络后再试。';
  if(code==='source_address_blocked')return '招聘入口指向本地或内部地址，已停止读取。';
  if(code==='source_redirect_limit')return '招聘入口多次跳转，请核对最终招聘网址。';
  if(code==='source_http_gone')return '原招聘入口返回 HTTP 410，可核验新的官方入口。';
  if(code==='source_page_unavailable')return '招聘页面未能正常载入，请稍后重试或查看原站。';
  if(code==='discovery_request_budget')return '上次因旧版工作台请求预算停止，可继续获取。';
  if(code==='discovery_repeated_page')return '来源重复返回同一页，已停止读取。已保存岗位保留。';
  if(code==='source_rate_limited')return '原站限流，请在可重试时间后再试。';
  if(sourceId==='boss'&&BOSS_MESSAGES[code])return BOSS_MESSAGES[code];
  if(JOB_PLATFORMS[sourceId]&&BOSS_MESSAGES[code])return BOSS_MESSAGES[code].replaceAll('BOSS',JOB_PLATFORMS[sourceId].name);
  if(code==='source_browser_unavailable')return '未能启动本机 Microsoft Edge，请检查浏览器后重试。';
  if(/timeout/.test(code??''))return '来源响应超时，请稍后刷新。';
  if(code==='job_capacity_limit')return '岗位池已达到容量上限，未删除已有岗位。';
  if(/rate|budget/.test(code??''))return '来源暂时限制读取，请稍后刷新。';
  if(code==='source_access_required')return '原站未接受本次读取，具体原因待核对。';
  if(/login_required|verification_required/.test(code??''))return '来源需要登录或验证。';
  if(/structure|identity/.test(code??''))return '来源页面内容发生变化，暂时无法可靠读取。';
  if(code==='discovery_source_unsupported')return '工作台尚未接入此来源的读取方式。';
  return '来源暂时无法读取，已有岗位仍保留。';
}
// Legacy single-source runs had no per-source results array.
function legacySingleSourceResult(result,sourceId){
  return !Array.isArray(result?.sources)&&result?.source?.id===sourceId?result:null;
}
const publicSource=source=>({id:source.id,name:source.name,type:source.category??'校招公告',sourceUrl:source.displaySourceUrl??source.sourceUrl,...(source.platform?{platform:source.platform,publicRead:!!source.publicRead}:{})});
const sourceEnabled=(source,state)=>source.enabled!==false&&state.sourceEnabled?.[source.id]!==false&&(source.defaultEnabled!==false||state.sourceEnabled?.[source.id]===true);
const noticeOnlySource=source=>['public_article_index','jiachen_recruitment_articles',OFFERBIU_DIRECTORY.adapterId].includes(source.adapterId);
function sourceReadCursor(last,revision,source){
 if(!last||(!noticeOnlySource(source)&&last.preferenceRevision!==revision)||last.error==='discovery_repeated_page'||last.status==='completed')return null;
 const cursor=last.diagnostics?.nextCursor;
 if(!cursor||typeof cursor!=='object'||Array.isArray(cursor)||!Object.keys(cursor).length)return undefined;
 if(cursor.source&&cursor.source!==last.source?.id)return undefined;
 if(['page','offset'].some(key=>key in cursor&&(!Number.isSafeInteger(cursor[key])||cursor[key]<0)))return undefined;
 return cursor;
}
const sourceResultReason=(source,last)=>{
 const reasons=[];
 if(last?.error)reasons.push(sourceFailureLabel(last.error,source.id));
 if(last?.diagnostics?.limitReason)reasons.push(sourceFailureLabel(last.diagnostics.limitReason,source.id));
 if(last?.stopReason&&last.stopReason!=='stop_requested')reasons.push(({job_limit:'已达本轮新增岗位上限，可继续下一轮。',request_budget:sourceFailureLabel('discovery_request_budget'),run_budget:'本轮总读取时间已用完，当前来源尚未完成；已保存岗位保留。'})[last.stopReason]);
 return [...new Set(reasons.filter(Boolean))].join(' ')||(last?.diagnostics?.hasMore?null:last?.status==='partial'?'部分岗位详情未能读取。':last?.status==='unsupported'?'当前来源不覆盖所选招聘类型。':null);
};
const deferredLabel=reason=>reason==='source_rate_limited'?sourceFailureLabel(reason):({manual_required:'点击“获取岗位”或“同步岗位”时读取。',catalog_covered:'本轮岗位由公开招聘索引提供。',source_limit:'本轮来源数量已达上限，此来源尚未执行，下次更新继续。',request_budget:'此来源上次因旧版工作台请求预算未执行。',run_budget:'未读取（更新已到时间上限）',job_limit:'已达本轮新增岗位上限，此来源留待下一轮。',user_stopped:'本轮已停止，此来源尚未执行。'}[reason]??'此来源本轮尚未执行，下次更新继续。');
const rateDelay=15*60000;
function retryAt(value,now){
 if(typeof value!=='string'||value.length>120)return null;
 const time=/^\d+$/.test(value)?now+Number(value)*1000:Date.parse(value);
 return Number.isFinite(time)&&Math.abs(time)<=8.64e15?Math.max(now+1000,time):null;
}
function sourceFailureStage(source,result){
 const code=result?.error,stage=result?.failureStage??result?.diagnostics?.failureStage;
 if(!code&&!stage)return null;
 if(code==='job_capacity_limit'||result.failureStage==='storage')return '岗位入库';
 if(code==='source_snapshot_stale')return '索引时效校验';
 if(code==='source_snapshot_space')return '索引缓存写入';
 if(['source_snapshot_integrity','source_snapshot_cache_invalid','source_snapshot_rollback'].includes(code)||
    source.id===JOBRADAR_SOURCE.id&&code==='discovery_source_structure_changed')return '索引快照校验';
 if(source.id===JOBRADAR_SOURCE.id)return '索引读取';
 if(discoveryLoginBlocked(code))return '登录或验证';
 if(['source_policy_restricted','source_rules_unverified'].includes(code))return '来源规则检查';
 if(stage==='policy')return '读取规则';
 if(stage==='entry')return '招聘入口';
 if(['detail','details'].includes(stage)||code==='source_identity_mismatch'&&result.diagnostics?.mismatched>0)return '岗位详情';
 if(['list','listing'].includes(stage))return '岗位列表';
 return '来源读取';
}
export function discoveryCollectionBudget(env=process.env){const number=(key,fallback,min,max)=>{const value=env[key]===undefined?fallback:Number(env[key]);if(!Number.isInteger(value)||value<min||value>max)throw Error('invalid_discovery_budget');return value;};
 return {runMs:number('JOB_DISCOVERY_MAX_RUN_MS',720000,1000,720000),sources:number('JOB_DISCOVERY_MAX_SOURCES',40,1,100)};
}
export const CATALOG_COLLECTION_BUDGET=Object.freeze({runMs:4*3600000});
const MANUAL_CATALOG_SITE_LANES=5,DEFAULT_SITE_LANES=3;
export const isManualCatalogRequest=input=>input?.force===true&&!input.sourceId&&!input.scope&&(input.trigger??'manual')==='manual';
function cursorKey(cursor){
 return JSON.stringify(cursor,(_key,value)=>value&&typeof value==='object'&&!Array.isArray(value)?
   Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]])):value);
}
const catalogIdentity=source=>createHash('sha256').update(JSON.stringify([source.adapterId,source.sourceUrl,source.policyUrl??null,source.authorizedPublicRead===true,source.migration?.at??null])).digest('hex');
const resultFields=['imported','updated','unchanged','conflicts','protected'];
const publicPageAdapters=new Set(['beisen_api','hotjob','moka_website_api','moka_public','feishu_public',
 'ncss_jobs','gdrc_jobs','sichuan_public','jobradar_snapshot',PUBLIC_ARTICLE_INDEX.adapterId,OFFERBIU_DIRECTORY.adapterId]);
const transientCatalogFailure=new Set(['source_timeout','source_network_failed','source_fetch_failed','discovery_unavailable']);
function recoveredConnection(source,connection,last){
 if(connection?.status!=='connected'||!last?.error)return false;
 if(source.id==='boss'&&connection.transport==='normal-edge-bridge'&&BOSS_RECONNECTABLE_ERRORS.has(last.error))return true;
 return discoveryLoginBlocked(last.error)&&Date.parse(connection.connectedAt)>=Date.parse(last.finishedAt);
}
export function createOpportunityDiscovery({store,jobIndex,fetcher=createDiscoveryFetcher(),registry,bossService,platformServices={},sources=OPPORTUNITY_SOURCES,now=Date.now,intervalMs,directoryOptions,collectionBudget=discoveryCollectionBudget(),catalogBudget=CATALOG_COLLECTION_BUDGET,jobRadar,sourceCatalog,logEvent=()=>{},getProbeCooldown,beginCollection,licensedPublicBoards,sourceReads}={}){
  registry??=createSourceRegistry(undefined,undefined,{bossService,platformServices});
 const activeFeeds=new Map();
 const flights=new Map(),running=new Map(),controls=new Map(),progress=new Map(),sourceSync=createSourceSyncControls();
  const audit=event=>{try{logEvent(event);}catch{}};
  const directory=(directoryOptions?.enabled??(sources===OPPORTUNITY_SOURCES&&registry.discoveryList?.().includes('beisen_api')))?
    createRecruitmentDirectory({store,registry,fetcher,now,...directoryOptions}):null;
  const defaultSources=sources===OPPORTUNITY_SOURCES,curated=new Set([...BEISEN_API_SOURCES,...BEISEN_ENTRY_SOURCES,...MOKA_WEBSITE_SOURCES].map(source=>source.id));
  const available=async key=>{
    const saved=defaultSources?await store.readDiscoverySources(key,{includeRemoved:true}):undefined;
    const registered=new Set();
    for(const source of saved??[]){
      try{registered.add(automaticSourceId(source));}catch{ /* Keep other registered source families separate. */ }
    }
    const configured=defaultSources?(await sourceCatalog?.load())?.sources??[]:[];
    const byId=new Map(sources.map(source=>[source.id,source]));
    for(const source of configured)byId.set(source.id,source);
    const builtins=defaultSources?[...byId.values()].filter(source=>!registered.has(source.id)||!curated.has(source.id)&&!source.catalogManaged):[...sources];
    if(defaultSources&&jobRadar)builtins.splice(2,0,JOBRADAR_SOURCE);
    const runtime=directory?await directory.runtimeSources(key,saved):[];
    if(jobIndex&&!byId.has(jobIndex.source.id)&&!runtime.some(row=>row.id===jobIndex.source.id))builtins.push(jobIndex.source);
    const replacements=new Set(runtime.filter(row=>row.migration).map(row=>row.id));
    const remaining=builtins.filter(row=>!replacements.has(row.id)),known=new Set(remaining.map(row=>row.id));
    const merged=[...remaining,...runtime.filter(row=>!known.has(row.id))].map(source=>
      activateLicensedPublicBoard(source,[NCSS_SOURCE,GDRC_SOURCE].find(row=>row.id===source.id),licensedPublicBoards));
    const priority=source=>source.registrationId?0:source.preferredCatalog||['beisen_api','moka_website_api','moka_public','feishu_public'].includes(source.adapterId)?1:2;
    return defaultSources?merged.filter(source=>!source.platform&&!retiredPlatform(source.sourceUrl)).sort((a,b)=>priority(a)-priority(b)):merged;};
  const jobSearch=indexSearch({store,provider:jobIndex,now,enabled:async key=>{
    if(!(await available(key)).includes(jobIndex.source))return null;
    const state=await store.readDiscoveryPreferences(key);
    return state.sourceRemoved?.[jobIndex.source.id]?null:sourceEnabled(jobIndex.source,state);
  }});
  return {
    source:HUST_SOURCE,
    jobSearch,
    async sourceForMigration(key,id){if(controls.has(key))throw Error('discovery_source_busy');return (await available(key)).find(row=>row.id===id&&!row.removed);},
    async sourceUrls(key){return (await available(key)).flatMap(source=>[source.sourceUrl,...source.migration?.urls??[]]);},
    async probeTarget(key,id,url){
      const source=(await available(key)).find(row=>row.id===id||url&&row.sourceUrl===url);
      if(!source)return null;
      if(source.policyUrl)throw Error('source_policy_restricted');
      if(!supportsPublicSourceProbe(source))throw Error('discovery_source_probe_unsupported');
      const state=await store.readDiscoveryPreferences(key),last=state.sourceStates?.[source.id];
      if(source.removed||state.sourceRemoved?.[source.id])throw Error('discovery_source_removed');
      if(['source_policy_restricted','source_rules_unverified'].includes(last?.error))throw Error(last.error);
      const nextRetryAt=last?.nextRetryAt??(last?.error==='source_rate_limited'&&Number.isFinite(Date.parse(last.finishedAt))?new Date(Date.parse(last.finishedAt)+rateDelay).toISOString():null);
      return {...source,nextRetryAt,cooldownError:last?.error};
    },
    requestStop(key,taskId,sourceId){const result=sourceSync.stop(key,taskId,sourceId);const live=progress.get(key);if(live?.taskId===taskId&&live.requestedSourceId===sourceId){live.status="stopping";live.stopReason='stop_requested';}audit({event:'discovery_stop_requested',stage:'source_control',taskId,requestId:live?.runId});return result;},
    progress(key){const value=progress.get(key);return structuredClone(value?{...value,stopControlMetadata:true}:{status:'idle'});},
    stop(key,runId,{control:inputControl='api'}={}){const current=progress.get(key);if(!current||current.runId!==runId||!controls.has(key))throw Error('discovery_task_changed');
      const control=controls.get(key);if(control.signal.aborted)return this.progress(key);current.status='stopping';current.stopReason='stop_requested';audit({event:'discovery_stop_requested',stage:'pool_control',state:['pointer','keyboard'].includes(inputControl)?inputControl+'_control':'api_control',requestId:runId,taskId:current.taskId});control.abort(Error('discovery_stop_requested'));return this.progress(key);},
    async listSources(key,snapshot){
      const state=snapshot??await store.readDiscoveryPreferences(key);
      return Promise.all((await available(key)).map(async source=>{
        const last=state.sourceStates?.[source.id]??state.lastResult?.sources?.find(row=>row.source.id===source.id)??
          legacySingleSourceResult(state.lastResult,source.id);
        const runRow=state.lastResult?.sources?.find(row=>row.source.id===source.id);
        const currentRun=Date.parse(state.lastResult?.finishedAt)>=(Date.parse(last?.finishedAt)||0);
        const skipped=currentRun&&(runRow?.status==='skipped'||['catalog_covered','manual_required'].includes(runRow?.deferredReason))?runRow:null;
        const cancelled=state.lastResult?.status==='stopped'&&['user_stopped','stop_requested'].includes(runRow?.deferredReason);
        const deferred=currentRun&&runRow?.status==='deferred'&&!skipped&&!(cancelled&&last?.finishedAt)?runRow:null;
        const service=source.id==='boss'?bossService:platformServices[source.platform];
        const loginSupported=typeof service?.beginLogin==='function'&&typeof service?.finishLogin==='function';
        const connection=source.platform?await service?.status(key).catch(()=>({status:'not_connected',secure:false,error:'source_connection_unavailable'}))??{status:'not_connected',persistent:false,secure:true}:undefined;
        const needsLogin=source.platform&&!source.publicRead||discoveryLoginBlocked(last?.error)||['expired','verification_required','login_pending'].includes(connection?.status);
        const lastTime=Date.parse(last?.finishedAt);
        const lastRetryAt=deferred?.nextRetryAt??last?.nextRetryAt??(last?.error==='source_rate_limited'&&Number.isFinite(lastTime)?new Date(lastTime+rateDelay).toISOString():null);
        const probeRetryAt=getProbeCooldown?.(source.sourceUrl),nextRetryAt=Date.parse(probeRetryAt)>(Date.parse(lastRetryAt)||0)?probeRetryAt:lastRetryAt;
        const observations=last?.diagnostics?.observationVersion===JOBRADAR_OBSERVATION_VERSION?last.diagnostics:null;
        const retained=observations?.retainedSnapshot,at=now();
        const snapshotStatus=value=>{
          const time=Date.parse(value);
          return Number.isFinite(time)&&time<=at+300000?(time<at-JOBRADAR_FRESHNESS_MS?'expired':'recent'):'unknown';
        };
        const attempted=retained&&last.error!=='source_snapshot_stale'?null:observations;
        const asOf=attempted?.asOf??null;
        const freshness=source.id===JOBRADAR_SOURCE.id?{publishedAt:attempted?.publishedAt??null,asOf,status:snapshotStatus(asOf),
          ...(retained?{retained:{...retained,status:snapshotStatus(retained.asOf)}}:{})}:null;
        const reading=running.get(key)?.has(source.id)??false;
        const history=last?.finishedAt&&!['deferred','skipped','running'].includes(last.status)?last:null;
        const enabled=sourceEnabled(source,state),activationState=enabled?'enabled':source.enabled===false||state.sourceEnabled?.[source.id]===false?'disabled':source.defaultEnabled===false?'setup':'disabled';
        return {...publicSource(source),...(source.searchOnly?{searchOnly:true,searchStats:source.searchStats,defaultPinned:source.defaultPinned===true}:{}),probeSupported:supportsPublicSourceProbe(source),...(source.policyUrl?{policyUrl:source.policyUrl}:{}),registrationId:source.registrationId??null,verification:source.verification??null,jobCount:source.jobCount??null,removed:!!source.removed||state.sourceRemoved?.[source.id]===true,enabled:!source.removed&&state.sourceRemoved?.[source.id]!==true&&enabled,activationState,automaticEnabled:state.preferences.enabled,loginSupported,needsLogin:!!needsLogin,...(connection?{connection}:{}),
          lastReadStatus:history?.status??null,lastReadError:history?.error??null,lastReadReason:sourceResultReason(source,history),lastReadHasMore:history?.diagnostics?.hasMore===true,canResume:!!sourceReadCursor(history,state.revision,source),
          status:reading?'running':source.policyUrl?'blocked':skipped?'skipped':deferred?'deferred':last?.status??'never',lastSyncAt:last?.finishedAt??null,lastSuccessAt:last?.lastSuccessAt??(last?.status==='completed'?last.finishedAt:null),
          ...(source.policyUrl?{failureCode:'source_policy_restricted'}:!skipped&&last?.error?{failureCode:last.error}:{}),...(skipped?{skipReason:skipped.skipReason??skipped.deferredReason}:{}),...(deferred?{deferredReason:deferred.deferredReason}:{}),
          failureReason:reading?null:source.policyUrl?'网站协议限制自动读取。':skipped?null:deferred?(deferred.deferredReason==='source_retry_later'?sourceResultReason(source,history):deferredLabel(deferred.deferredReason)):needsLogin&&!loginSupported?'请在原站处理，工作台暂未接入此登录流程。':sourceResultReason(source,last),
          ...(enabled&&!source.removed&&state.sourceRemoved?.[source.id]!==true&&recoveredConnection(source,connection,last)?{connectionRestored:true}:{}),
          nextRetryAt,waitingForRetry:Date.parse(nextRetryAt)>at,failureStage:skipped?null:sourceFailureStage(source,last),...(source.catalogDisabled?{catalogDisabled:true}:{}),...(freshness?{freshness}:{}),
          found:last?.found??0,matched:last?.matched??0,...(source.id===OFFERBIU_DIRECTORY.id&&last?{discoveredEntries:last.discoveredEntries??0}:{}),diagnostics:last?.diagnostics??null,coverage:source.coverage??'有界读取近期招聘信息'};
      }));
    },
    async reviewJobRadar(key,items,state){
      const indexed=items.filter(item=>item.source===JOBRADAR_SOURCE.id);
      if(!indexed.length)return null;
      const result=state.sourceStates?.[JOBRADAR_SOURCE.id],diagnostics=result?.diagnostics;
      const complete=result?.status==='completed'&&diagnostics?.observationVersion===JOBRADAR_OBSERVATION_VERSION&&
        diagnostics.fullCoverage===true&&!diagnostics.failed&&!running.get(key)?.has(JOBRADAR_SOURCE.id)&&
        state.sourceEnabled?.[JOBRADAR_SOURCE.id]!==false&&!state.sourceRemoved?.[JOBRADAR_SOURCE.id];
      const reviewed=complete?(await jobRadar?.review?.(indexed,diagnostics))??{}:{};
      return Object.fromEntries(indexed.map(item=>[item.id,{
        state:'unconfirmed',lastSeenAt:item.jobRadarObservation?.lastSeenAt??item.sourceUpdatedAt??null,
        sourceLastSuccessAt:item.jobRadarObservation?.lastSeenAt??null,
        ...reviewed[item.id],textObservedAt:item.jobRadarObservation?.textObservedAt??null
      }]));
    },
    async requireSource(key,id){const source=(await this.listSources(key)).find(s=>s.id===id);if(!source)throw Error('invalid_discovery_source');if(source.removed)throw Error('discovery_source_removed');if(!source.enabled||source.searchOnly)throw Error('discovery_source_disabled');if(source.policyUrl)throw Error('source_policy_restricted');return source;},
    async setSource(key,id,input){
      const registered=(await available(key)).find(s=>s.id===id);
      if(!registered||!input||!['enabled','removed'].includes(Object.keys(input).join())||typeof Object.values(input)[0]!=='boolean')throw Error('invalid_discovery_source');
      if(input.enabled===true&&registered.catalogDisabled)throw Error('discovery_source_catalog_disabled');
      if('enabled' in input&&(await this.listSources(key)).find(s=>s.id===id)?.removed)throw Error('discovery_source_removed');
      if(registered.registrationId){await store.editDiscoverySources(key,rows=>rows.map(r=>r.id===registered.registrationId?{...r,...('removed' in input?{removedAt:input.removed?(r.removedAt??new Date(now()).toISOString()):null,enabled:false}:{enabled:input.enabled}),updatedAt:new Date(now()).toISOString()}:r));}
      else if('removed' in input)await store.setDiscoverySourceRemoved(key,id,input.removed);
      else await store.setDiscoverySourceEnabled(key,id,input.enabled);
      if(registered.searchOnly&&(input.enabled===false||input.removed===true))jobSearch.cancel(key);
      if(input.enabled===false||input.removed===true)activeFeeds.get(key+'|'+id)?.abort(Error('discovery_source_disabled'));
      return {sources:await this.listSources(key)};
    },
    async refresh(key,{force=false,sourceId,taskId,signal:taskSignal,trigger='manual',catalogSession=false,scope,failureRunId,restart=false,newJobLimit}={}){
      if(newJobLimit!==undefined&&(trigger!=='scheduled'||!Number.isSafeInteger(newJobLimit)||newJobLimit<1||newJobLimit>MAX_NEW_JOBS_PER_SYNC))throw Error('invalid_discovery_preferences');
      const retryFailed=scope==='failed';
      const autoPageOfferBiu=force&&trigger==='manual'&&sourceId===OFFERBIU_DIRECTORY.id;
      if(!['manual','automatic','scheduled'].includes(trigger)||scope!==undefined&&(!retryFailed||sourceId!==undefined||trigger!=='manual'))throw Error('invalid_discovery_preferences');
      const manualCatalog=catalogSession&&isManualCatalogRequest({force,sourceId,trigger,scope});
      const continuePublicPages=source=>force&&trigger==='manual'&&!source.platform&&
        (sourceId===source.id||manualCatalog)&&publicPageAdapters.has(source.adapterId);
      if(restart&&!manualCatalog)throw Error('invalid_discovery_preferences');
      if(sourceId)await this.requireSource(key,sourceId);
      const identity=JSON.stringify([trigger,sourceId,newJobLimit,force,taskId,scope,failureRunId,manualCatalog,restart]);
      const current=flights.get(key);
      if(current){
        if(restart||retryFailed||current.identity!==identity||current.signal!==taskSignal)throw Error('task_in_progress');
        return current.work;
      }
      const continuous=manualCatalog&&sources.some(source=>source.catalogManaged);
      const budget=continuous?catalogBudget:collectionBudget;
      const control=sourceSync.begin(key,taskId,sourceId);
      // A stop for the previous run may arrive while reading preferences.
      // Never expose the old run ID beside the next controller.
      progress.delete(key);
      controls.set(key,control);
      let stopReason=null,collectionRequests=0;
      const noteStop=()=>{if(!stopReason&&['discovery_stop_requested','discovery_source_stop_requested'].includes(control.signal.reason?.message))stopReason='stop_requested';};control.signal.addEventListener('abort',noteStop,{once:true});if(control.signal.aborted)noteStop();
      const timer=setTimeout(()=>{stopReason='run_budget';control.abort();},budget.runMs);
      let releaseCollection;
      const markReading=()=>{if(!releaseCollection&&!control.signal.aborted&&!taskSignal?.aborted)releaseCollection=beginCollection?.();};
      const work=(async()=>{
        const state=await store.readDiscoveryPreferences(key),preferences=state.preferences,maxNewJobs=newJobLimit??preferences.maxNewJobs??Infinity;
        if(!preferences.enabled)throw Error('discovery_subscription_disabled');
        const total={runId:randomUUID(),source:HUST_SOURCE,trigger,...(retryFailed?{scope}:{}),startedAt:new Date(now()).toISOString(),status:'completed',requests:0,found:0,matched:0,
          imported:[],updated:[],unchanged:[],conflicts:[],protected:[],sources:[]};
        const hosts=new Map(),hostRetryAt=new Map(),observed=[],live={runId:total.runId,startedAt:total.startedAt,taskId,requestedSourceId:sourceId,trigger,...(retryFailed?{scope}:{}),status:control.signal.aborted?'stopping':'running',phase:'discovering',source:null,completedSources:0,totalSources:0,requests:0,found:0,processed:0,added:0,updated:0,duplicates:0,committedBatches:0,highRisk:0,failedSources:[],metricsKnown:{found:false,failed:false,added:false,updated:false}};progress.set(key,live);
        const scanDirectory=async()=>{try{markReading();total.directory=await directory.scan(key,{force,signal:taskSignal?AbortSignal.any([control.signal,taskSignal]):control.signal,onProgress:r=>{live.phase='discovering';live.requests=collectionRequests+r.requests;}});}catch(error){if(!control.signal.aborted&&!taskSignal?.aborted)total.directory={failed:1,reason:'discovery_directory_unavailable'};}};
        // Give explicitly added sources their existing verification step before processing the catalog.
        const pendingUserSource=!retryFailed&&defaultSources&&directory&&!sourceId&&trigger==='manual'&&
          (await store.readDiscoverySources(key)).some(row=>row.automatic&&row.enabled&&!row.foundFrom&&row.verification?.status==='pending');
        const scanAfterKnown=defaultSources&&trigger==='manual'&&!pendingUserSource;
        if(!retryFailed&&directory&&!sourceId&&!scanAfterKnown)await scanDirectory();
        const batch=failureRunId&&state.failureRuns?.find(x=>x.runId===failureRunId);
        if(failureRunId&&(!retryFailed||!batch))throw Error('invalid_discovery_preferences');
        const fromBatch=batch&&new Set(batch.failures.map(x=>x.id));
        const retryIds=retryFailed?new Set((await this.listSources(key)).filter(row=>
          (!fromBatch||fromBatch.has(row.id))&&!discoveryLoginBlocked(row.failureCode)&&
          row.id!==JOBRADAR_SOURCE.id&&row.enabled&&!row.removed&&!row.catalogDisabled&&!row.waitingForRetry&&
          (!row.needsLogin||row.connection?.status==='connected')&&row.failureStage!=='岗位入库'&&
          ['failed','partial','blocked'].includes(row.status)&&
          (transientCatalogFailure.has(row.failureCode)||row.failureCode==='source_rate_limited')).map(row=>row.id)):null;
        // Search-only sources never participate in sync, restart or retry.
        const all=(await available(key)).filter(source=>
          !source.searchOnly&&(!sourceId||source.id===sourceId)&&!source.removed&&state.sourceRemoved?.[source.id]!==true&&sourceEnabled(source,state)&&
          (!retryIds||retryIds.has(source.id))&&(sourceId||trigger==='manual'||!source.catalogManaged));
        const rotations=state.lastResult?.nextSourceOffsets??{};
        const legacyOffset=!defaultSources&&state.lastResult?.trigger===trigger?state.lastResult.nextSourceOffset:0;
        const rotation=sourceId||retryFailed||restart?0:(rotations[trigger]??legacyOffset??0)%Math.max(1,all.length);
        // Preserve rotation across runs; re-prioritizing slow platforms can starve later sources.
        // Task IDs are process-specific. This catalog checkpoint outlives a stopped or interrupted task.
        const catalog=manualCatalog&&(continuous||restart||state.catalogResume?.restart===true)?
           await store.beginDiscoveryCatalog(key,total.runId,state.revision,all[rotation]?.id??null,{restart}):null;
        const first=catalog?.firstSourceId?all.findIndex(source=>source.id===catalog.firstSourceId):-1;
        const offset=first>=0?first:rotation,rotated=[...all.slice(offset),...all.slice(0,offset)];
        const alreadyComplete=source=>catalog&&Object.hasOwn(catalog.completed,source.id)&&catalog.completed[source.id]===catalogIdentity(source);
        const selected=[],resumedSourceNames=[];
        for(const source of (sourceId?all:rotated)){
          if(!sourceId&&alreadyComplete(source))resumedSourceNames.push(source.name||source.id);
          else selected.push(source);
        }
        if(resumedSourceNames.length){
          total.resumedSourceCount=live.resumedSourceCount=resumedSourceNames.length;
          total.resumedSourceNames=live.resumedSourceNames=resumedSourceNames;
        }
        const stoppedSources=new Set(state.lastResult?.status==='stopped'?
          (state.lastResult.sources??[]).map(row=>row?.source?.id):[]);
        const sourceLimit=sourceId?1:Math.min(directoryOptions?.limits?.sourcesPerRun??collectionBudget.sources,collectionBudget.sources);let attempted=0;
        const queue=[...selected],sessions=new Map(),retries=new Set(),latest=new Map(),attemptedSources=new Set(),visitedCursors=new Map(),pageReadSessions=new Map();
        if(continuous){
          const preferred=queue.findIndex(source=>source.preferredCatalog);
          if(preferred>0){
            const [source]=queue.splice(preferred,1);
            const saved=state.sourceStates?.[source.id];
             const resume=(!catalog?.restart||saved?.catalogReadId===catalog.id)&&saved?.diagnostics?.nextCursor;
            queue.splice(resume?0:Math.min(2,preferred),0,source);
          }
        }
        const report=row=>{
          const earlier=sessions.get(row.source.id);
          if(!earlier){sessions.set(row.source.id,row);return;}
          const merged={...row,requests:earlier.requests+row.requests,found:earlier.found+row.found,matched:earlier.matched+row.matched,
            metricsKnown:Object.fromEntries(['found','failed','added','updated'].map(key=>[key,!!(earlier.metricsKnown?.[key]||row.metricsKnown?.[key])]))};
          for(const field of resultFields)merged[field]=[...earlier[field],...row[field]];
          if(row.source.id===OFFERBIU_DIRECTORY.id){
            merged.discoveredEntries=(earlier.discoveredEntries??0)+(row.discoveredEntries??0);
            if(row.diagnostics)merged.diagnostics={...row.diagnostics,
              ...Object.fromEntries(['pages','listed','entryCandidates'].map(key=>[key,(earlier.diagnostics?.[key]??0)+(row.diagnostics[key]??0)]))};
          }
          sessions.set(row.source.id,merged);
        };
        const cooldownEnd=row=>Date.parse(row?.nextRetryAt)||(row?.error==='source_rate_limited'?Date.parse(row?.finishedAt)+rateDelay:0);
        let mokaRetryAt=Object.values(state.sourceStates??{}).filter(row=>row?.source?.id?.startsWith('moka_public:')&&row.error==='source_rate_limited').reduce((until,row)=>Math.max(until,cooldownEnd(row)||0),0);
        if(catalog&&catalog.id!==total.runId){
          // Respect server cooldowns even when the process (and host map) was restarted.
          for(const source of all){
            const row=state.sourceStates?.[source.id];
            if(row?.source?.sourceUrl!==publicSource(source).sourceUrl||!['source_rate_limited','source_fetch_failed'].includes(row?.error))continue;
            const host=new URL(source.sourceUrl).hostname,until=cooldownEnd(row);
            if(until>now()&&until>(hostRetryAt.get(host)?.until??0))hostRetryAt.set(host,{until,error:row.error});
          }
        }
        const defer=(source,reason,until)=>{
          const skipped=['manual_required','catalog_covered'].includes(reason);
          report({source:publicSource(source),status:skipped?'skipped':'deferred',...(skipped?{skipReason:reason}:{deferredReason:reason}),
            ...(until?{nextRetryAt:new Date(until).toISOString()}:{}),requests:0,found:0,matched:0,imported:[],updated:[],unchanged:[],conflicts:[],protected:[]});
          live.completedSources++;
        };
        total.availableSources=all.length;total.nextSourceOffset=offset;live.totalSources=selected.length;live.phase='fetching';
        let lastAdmitted=null,usedParallel=false;
        const examined=new Set();
        const readSources=async(queue)=>{
        while(queue.length){
          const source=queue.shift();
          taskSignal?.throwIfAborted();
          if(control.signal.aborted)break;
          let releaseHost;
          try{
          if(sourceReads){
            try{releaseHost=await sourceReads.enter(key,source,taskSignal?AbortSignal.any([taskSignal,control.signal]):control.signal);}
            catch(error){if(control.signal.aborted)break;throw error;}
          }
          examined.add(source.id);
          const saved=latest.get(source.id)??state.sourceStates?.[source.id]??legacySingleSourceResult(state.lastResult,source.id);
          const previous=saved?.source?.sourceUrl===publicSource(source).sourceUrl?saved:null;
          // A restarted round ignores old pagination/cache, not policy, login or server backoff.
          const autoContinue=continuePublicPages(source);
          const freshSource=catalog?.restart===true&&!latest.has(source.id)&&previous?.catalogReadId!==catalog.id;
          const priorRead=freshSource?null:previous;
          if(source.policyUrl){
            report({source:publicSource(source),status:'blocked',error:'source_policy_restricted',requests:0,found:0,matched:0,
              metricsKnown:{found:false,failed:true,added:false,updated:false},imported:[],updated:[],unchanged:[],conflicts:[],protected:[]});
            live.completedSources++;continue;
          }
          if(source.manualOnly&&trigger!=='manual'){defer(source,'manual_required');continue;}
          const sourceHost=new URL(source.sourceUrl).hostname;
          const serverWait=hostRetryAt.get(sourceHost);
          const blockedUntil=Math.max(Date.parse(getProbeCooldown?.(source.sourceUrl))||0,cooldownEnd(previous)||0,serverWait?.until||0,source.adapterId==='moka_website_api'?mokaRetryAt:0);
          if(blockedUntil>now()){defer(source,(previous?.error==='source_fetch_failed'||serverWait?.error==='source_fetch_failed'&&serverWait.until===blockedUntil)?'source_retry_later':'source_rate_limited',blockedUntil);continue;}
          const age=now()-Date.parse(previous?.finishedAt),cooldown=blockedUntil?0:force?60000:previous?.status==='failed'?rateDelay:86400000;
          const samePreferences=previous?.preferenceRevision===undefined?state.lastRefresh!==null:previous.preferenceRevision===state.revision;
          const sourceSession=source.id==='boss'?bossService:platformServices[source.platform];
          const guestRestricted=source.platform&&source.publicRead&&['source_verification_required','source_access_required'].includes(previous?.error);
          const connection=guestRestricted||discoveryLoginBlocked(previous?.error)||source.id==='boss'&&BOSS_RECONNECTABLE_ERRORS.has(previous?.error)?await sourceSession?.status(key):null;
          const reconnected=recoveredConnection(source,connection,previous);
          // A stop can arrive during backoff, leaving a partial source with a durable cursor.
          // Resume that cursor on the next click instead of replaying the cached failure.
          const resumeStopped=stoppedSources.has(source.id)&&previous?.status==='partial'&&transientCatalogFailure.has(previous.error);
          const deferredRead=sourceId===source.id&&Date.parse(state.lastResult?.finishedAt)>=(Date.parse(previous?.finishedAt)||0)&&state.lastResult?.sources?.some(row=>row.source.id===source.id&&row.status==='deferred');
          const restartingIncomplete=sourceId===source.id&&force&&trigger==='manual'&&(deferredRead||['partial','interrupted'].includes(previous?.status))&&!discoverySourceBlocked(previous?.error);
          const continuing=restartingIncomplete||latest.has(source.id)||source.authorizedPublicRead&&sourceId===source.id&&force&&previous?.error==='source_policy_restricted'||(autoContinue||continuous&&source.catalogManaged)&&!!previous?.diagnostics?.nextCursor&&(!previous.error||resumeStopped);
          const canCheckGuest=guestRestricted&&previous.error==='source_access_required'&&trigger==='manual'&&sourceId===source.id&&age>=rateDelay;
          if(guestRestricted&&connection?.status!=='connected'&&!canCheckGuest||!retryFailed&&!catalog?.restart&&previous&&samePreferences&&age>=0&&age<cooldown&&previous.status!=='stopped'&&!reconnected&&!continuing){
            report({...previous,cached:true});live.completedSources++;continue;
          }
          if(!continuous&&!retryFailed&&!attemptedSources.has(source.id)&&attemptedSources.size>=sourceLimit){defer(source,'source_limit');continue;}
          if((continuous||retryFailed)&&attempted>0&&attempted%sourceLimit===0){await delay(200,undefined,{signal:control.signal}).catch(error=>{if(!control.signal.aborted)throw error;});if(control.signal.aborted)break;}
          attempted++;attemptedSources.add(source.id);
          markReading();lastAdmitted=source.id;
          if(!running.has(key))running.set(key,new Set());running.get(key).add(source.id);
          live.source=source.name;live.phase='fetching';
          const limits=source.limits??HUST_LIMITS;
          const retrying=latest.has(source.id)&&retries.has(source.id)&&!!previous?.error;
          const timeLeft=(autoPageOfferBiu?budget.runMs:limits.runMs)-(retrying?Math.max(0,now()-Date.parse(previous.startedAt)):0);
          const feedControl=['public_feed','public_article_index','jiachen_recruitment_articles'].includes(source.adapterId)?new AbortController():null;
          if(feedControl)activeFeeds.set(key+'|'+source.id,feedControl);
          const sourceDeadline=AbortSignal.timeout(Math.max(1,timeLeft)),signal=AbortSignal.any([control.signal,sourceDeadline,...(feedControl?[feedControl.signal]:[]),...(taskSignal?[taskSignal]:[])]);
          const cursor=sourceReadCursor(priorRead,state.revision,source);
          const cursorHistory=visitedCursors.get(source.id)??new Set();
          if(cursor){cursorHistory.add(cursorKey(cursor));visitedCursors.set(source.id,cursorHistory);}
          const repeated=diagnostics=>diagnostics?.hasMore&&diagnostics.nextCursor&&cursorHistory.has(cursorKey(diagnostics.nextCursor));
          let requests=0,rateLimitError,serviceBackoff;
          const fetchOnce=async(url,options)=>{
            const target=new URL(url),origin=new URL(source.sourceUrl).origin,mokaWebsite=source.adapterId==='moka_website_api';
            const sourceRobots=target.href===origin+'/robots.txt'&&options.form===undefined&&options.json===undefined;
            if(mokaWebsite?!(sourceRobots||mokaWebsiteRequest(source,url,options)):target.origin!==origin)throw Error('discovery_source_identity_mismatch');
            signal.throwIfAborted();if(rateLimitError||serviceBackoff)throw rateLimitError??serviceBackoff;
            const host=new URL(url).hostname,wait=(hosts.get(host)??0)+(intervalMs??limits.intervalMs)-Date.now();if(wait>0)await delay(wait,undefined,{signal});
            collectionRequests++;requests++;live.requests++;hosts.set(host,Date.now());
            const response=await new Promise((resolve,reject)=>{
              const abort=()=>reject(signal.reason??Error('discovery_stopped'));
              signal.addEventListener('abort',abort,{once:true});
              Promise.resolve().then(()=>{
                signal.throwIfAborted();
                return fetcher(url,{...options,signal,...(mokaWebsite?{mokaWebsite:true}:{})});
              }).then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort));
              if(signal.aborted)abort();
            }).catch(error=>{
              if(error.httpStatus===429||error.message==='source_rate_limited'){
                rateLimitError=Object.assign(Error('source_rate_limited'),{retryAfter:error.retryAfter});throw rateLimitError;
              }
              if([500,502,503,504].includes(error.httpStatus)&&retryAt(error.retryAfter,now()))serviceBackoff=error;
              if(mokaWebsite&&[401,403].includes(error.httpStatus))throw Error('source_access_required');
              if(error.httpStatus===410&&target.href===new URL(source.sourceUrl).href)throw Error('source_http_gone');
              if([404,410].includes(error.httpStatus)&&!target.pathname.endsWith('/robots.txt'))throw Error('source_page_unavailable');
              const networkCode=error.code??error.cause?.code;
              if(['ENOTFOUND','EAI_AGAIN','ECONNRESET','ECONNREFUSED','ETIMEDOUT'].includes(networkCode))throw Object.assign(Error('source_network_failed'),{code:networkCode});
              throw error;
            });
            signal.throwIfAborted();
            if(directory&&!options.feedPoster&&observed.length<100)observed.push(...recruitmentResponseEntries(response,source.name));return response;
          };
          const fetch=async(url,options={})=>{
            try{return await fetchOnce(url,options);}
            catch(error){
              // Retry only a single interrupted read, not a refused request or a rate limit.
              if(signal.aborted||error.retryAfter||options.feedPoster||
                !([500,502,503,504].includes(error.httpStatus)||['EAI_AGAIN','ECONNRESET','ETIMEDOUT'].includes(error.code)))throw error;
              await delay(250,undefined,{signal});
              return fetchOnce(url,options);
            }
          };
          let result={source:publicSource(source),startedAt:new Date(now()).toISOString(),preferenceRevision:state.revision,status:'completed',requests:0,found:0,matched:0,
            imported:[],updated:[],unchanged:[],conflicts:[],protected:[],metricsKnown:{found:false,failed:false,added:false,updated:false},announcements:previous?.announcements??[],lastSuccessAt:previous?.lastSuccessAt??null,
            ...(catalog?.restart?{catalogReadId:catalog.id}:{}),...((priorRead?.preferenceRevision===state.revision||noticeOnlySource(source))&&priorRead?.diagnostics?{diagnostics:priorRead.diagnostics}:{})};
          const openingCursor=cursor;
          const priorPageNotices=autoContinue&&openingCursor&&source.adapterId!==PUBLIC_ARTICLE_INDEX.adapterId?priorRead?.announcements??[]:[];
          const mergeNotices=rows=>priorPageNotices.length?
            [...new Map([...priorPageNotices,...rows].map(row=>[row.id??JSON.stringify([row.sourceUrl,row.title,row.publishedAt]),row])).values()]:rows;
          const consumed=new Set();
          const matches=item=>{
            // The local pool filters apply when browsing, not when saving this public batch.
            const kind=recruitmentKind(item);
            if(preferences.recruitmentType&&kind!=='unknown'&&kind!==preferences.recruitmentType)return false;
            if(preferences.cities.length&&item.location&&!preferences.cities.some(city=>item.location.includes(city)))return false;
            if(!preferences.directions.length)return true;
            const text=[item.title,item.description,item.requirements].join('\n').toLowerCase();
            return preferences.directions.some(term=>text.includes(term.toLowerCase()));
          };
          const consume=async(captured,{terminal=false}={})=>{
            signal.throwIfAborted();live.phase='processing';
            if(source.id===OFFERBIU_DIRECTORY.id&&captured.directoryEntries?.length){
              if(!directory)throw Error('discovery_directory_unavailable');
              result.discoveredEntries=(result.discoveredEntries??0)+await directory.register(key,captured.directoryEntries);
            }
            const fresh=captured.items.filter(item=>!consumed.has(item.externalId));
            const matched=fresh.filter(matches);
            const stamp=new Date(now()).toISOString(),jobs=matched.map(item=>{
              const job=normalizeJobOpportunity({...item,fetchedAt:stamp,lastVerifiedAt:source.id===JOBRADAR_SOURCE.id?null:stamp},{sourceId:source.id,sourceType:source.sourceType,now:stamp});
              if(source.id!==JOBRADAR_SOURCE.id)return job;
              return {...job,sourceDetails:{parser:'API',resultStatus:'structured',publishedAt:job.publishedAt,validThrough:item.validThrough??null,
                applicantLocations:[],remote:null,jobUrl:job.sourceUrl,fetchedAt:stamp,contentHash:job.contentHash}};
            });
            const publisherStatuses=captured.publisherStatuses?.map(row=>({...row,source:source.id,checkedAt:stamp}));
            let changed;
            try{changed=jobs.length||publisherStatuses?.length?await store.syncDiscoveredJobs(key,jobs,state.revision,signal,publisherStatuses,maxNewJobs-live.added,source.migration):Object.fromEntries(resultFields.map(field=>[field,[]]));}
            catch(error){throw Object.assign(error,{discoveryStage:'storage'});}
            const observed=fresh.length>0||!captured.diagnostics?.failed&&((captured.diagnostics?.pages??0)>0||captured.diagnostics?.hasMore!==true);
            for(const metric of ['found','added','updated'])if(observed)result.metricsKnown[metric]=true;result.metricsKnown.failed=true;
            for(const metric of Object.keys(result.metricsKnown))if(result.metricsKnown[metric])live.metricsKnown[metric]=true;
            if(Number.isInteger(captured.diagnostics?.failed)&&captured.diagnostics.failed>0&&!live.failedSources.some(row=>row.id===source.id))live.failedSources.push({id:source.id,name:source.name,reason:sourceFailureLabel(captured.diagnostics.failureReason,source.id)});
            fresh.forEach(item=>consumed.add(item.externalId));result.found+=fresh.length;result.matched+=jobs.length;
            for(const field of resultFields)result[field].push(...changed[field]);
            live.found+=fresh.length;live.processed+=changed.processedJobs??jobs.length;live.added+=changed.imported.length;live.updated+=changed.updated.length;live.duplicates+=changed.unchanged.length;
            const jobsChanged=changed.imported.length||changed.updated.length||changed.protected.length;
            if(jobsChanged)live.committedBatches++;
            live.highRisk+=jobs.filter(job=>inspectJobRisk(job).findings.some(row=>row.level==='signal')).length;
            // Replay an interrupted page from its previous checkpoint. Unread rows do not advance the adapter cursor.
            if(changed.capacitySkipped)result.capacitySkipped=(result.capacitySkipped??0)+changed.capacitySkipped;
            let diagnostics=result.capacitySkipped||changed.processedJobs!==undefined?(result.diagnostics??priorRead?.diagnostics??null):captured.diagnostics;
            if(repeated(diagnostics))diagnostics={...diagnostics,nextCursor:cursor??null};
            const announcements=captured.announcements?mergeNotices(captured.announcements):result.announcements;
            const announcementsChanged=announcements!==result.announcements&&JSON.stringify(announcements)!==JSON.stringify(result.announcements);
            const indexPending=['public_article_index',OFFERBIU_DIRECTORY.adapterId].includes(source.adapterId)&&(diagnostics?.hasMore||diagnostics?.failed);
            result={...result,diagnostics,announcements,status:'partial',requests,finishedAt:stamp,lastSuccessAt:indexPending?result.lastSuccessAt:stamp};
            // A source checkpoint follows its durable job batch; replaying a batch is safe by exact source/role identity.
            if(!terminal||jobsChanged||announcementsChanged||live.added>=maxNewJobs)await store.saveDiscoverySourceResult(key,result,state.revision);
            if(announcementsChanged)live.committedBatches++;
            live.phase='fetching';
            if(live.added>=maxNewJobs){stopReason='job_limit';control.abort(Error('discovery_job_limit'));signal.throwIfAborted();}
          };
          try{
            if(preferences.recruitmentType&&source.id===HUST_SOURCE.id&&preferences.recruitmentType!=='campus'){
              result.status='unsupported';result.message='当前来源仅覆盖校招，其他来源将继续同步。';
            }else{
              const adapter=source.id===JOBRADAR_SOURCE.id&&jobRadar?jobRadar:registry.discovery(source.adapterId);
              // A restart before the first new batch must not present the old complete run as this run's result.
              if(source.id===JOBRADAR_SOURCE.id&&previous?.status==='completed'){
                await store.saveDiscoverySourceResult(key,{...result,status:'partial',finishedAt:previous.finishedAt},state.revision);
              }
              const carriesDetails=['sichuan_public','ncss_jobs','gdrc_jobs'].includes(source.adapterId);
              if(carriesDetails&&!pageReadSessions.has(source.id))pageReadSessions.set(source.id,new Set());
              const captured=await adapter.discover(source,{committedDetails:pageReadSessions.get(source.id),profileKey:key,fetch,signal,now,retryManaged:true,criteria:preferences,matches,cursor,autoPage:autoPageOfferBiu,previous:samePreferences||noticeOnlySource(source)?priorRead??undefined:undefined,priorAnnouncements:['public_feed','public_article_index','jiachen_recruitment_articles'].includes(source.adapterId)?previous?.announcements:undefined,onBatch:consume,beforeBrowserRequest:()=>{
                signal.throwIfAborted();
                collectionRequests++;requests++;live.requests++;
              }});
              await consume(captured,{terminal:true});
              if(result.capacitySkipped&&!captured.diagnostics?.failed)throw Object.assign(Error('job_capacity_limit'),{discoveryStage:'storage'});
              const stamp=new Date(now()).toISOString();
              const loop=repeated(captured.diagnostics);
              result={...result,diagnostics:result.capacitySkipped?result.diagnostics:loop?{...captured.diagnostics,nextCursor:cursor??null}:captured.diagnostics,announcements:mergeNotices(captured.announcements??[]),
                status:captured.diagnostics.failed?(result.found||captured.items.length?'partial':'failed'):captured.diagnostics.hasMore?'partial':'completed'};
              if(result.status==='failed')result.error='source_fetch_failed';
              if(loop&&!captured.diagnostics.failed)result.error='discovery_repeated_page';
              if(captured.diagnostics.failed&&captured.diagnostics.failureReason)result.error=captured.diagnostics.failureReason;
              if(rateLimitError)result.error='source_rate_limited';
              if(result.status==='completed'||result.status==='partial'&&!['public_article_index',OFFERBIU_DIRECTORY.adapterId].includes(source.adapterId))result.lastSuccessAt=stamp;
            }
          }catch(error){
            if(source.adapterId==='public_article_index'&&error.articleIndexCheckpoint)result.diagnostics=error.articleIndexCheckpoint;
            if(source.id===OFFERBIU_DIRECTORY.id&&error.directoryCheckpoint)result.diagnostics=error.directoryCheckpoint;
            const browserInterrupted=source.id==='boss'&&['source_browser_window_closed','source_browser_connection_lost'].includes(error.message);
            if(!control.signal.aborted){result.metricsKnown.failed=true;live.metricsKnown.failed=true;}
            result={...result,status:control.signal.aborted||browserInterrupted?'stopped':result.imported.length||result.unchanged.length||result.updated.length?'partial':'failed',...(control.signal.aborted&&stopReason?{stopReason}:{}),error:control.signal.aborted?null:signal.aborted?source.platform&&sourceDeadline.aborted?'source_run_budget':'source_timeout':/^(source_|discovery_|job_capacity_limit)/.test(error.message)?error.message:'discovery_unavailable'};
            if(result.error&&['storage','policy','entry','list','listing','detail','details'].includes(error.discoveryStage))result.failureStage=error.discoveryStage;
            if(source.id===JOBRADAR_SOURCE.id&&(error.snapshot||error.retainedSnapshot)){
              result.diagnostics={...result.diagnostics,observationVersion:JOBRADAR_OBSERVATION_VERSION,
                ...(error.snapshot&&result.error==='source_snapshot_stale'?error.snapshot:{}),
                retainedSnapshot:error.retainedSnapshot??null};
            }
            const at=now(),until=retryAt(error.retryAfter,at)??(result.error==='source_rate_limited'?at+rateDelay:null);
            if(until&&['source_rate_limited','source_fetch_failed'].includes(result.error))result.nextRetryAt=new Date(until).toISOString();
          }finally{
            if(feedControl&&activeFeeds.get(key+'|'+source.id)===feedControl)activeFeeds.delete(key+'|'+source.id);
          }
          if(feedControl?.signal.aborted){running.get(key)?.delete(source.id);defer(source,'disabled');continue;}
          if(serviceBackoff&&result.error==='source_fetch_failed')result.nextRetryAt??=new Date(retryAt(serviceBackoff.retryAfter,now())).toISOString();
          if(result.error==='source_rate_limited'){
            const at=now();
            result.nextRetryAt??=new Date(retryAt(rateLimitError?.retryAfter??result.diagnostics?.retryAfter,at)??at+rateDelay).toISOString();
            if(source.adapterId==='moka_website_api')mokaRetryAt=Math.max(mokaRetryAt,Date.parse(result.nextRetryAt));
          }
          if(result.nextRetryAt&&['source_rate_limited','source_fetch_failed'].includes(result.error))hostRetryAt.set(sourceHost,{until:Date.parse(result.nextRetryAt),error:result.error});
          result={...result,requests,finishedAt:new Date(now()).toISOString()};
          if(result.error&&result.status==='completed')result.status=result.found?'partial':'failed';
          if(result.status==='failed'&&sessions.get(source.id)?.found>0)result.status='partial';
          if(result.status==='failed'&&discoverySourceBlocked(result.error))result.status='blocked';
          const failed=discoverySourceFailed(result);
          if(failed&&!live.failedSources.some(row=>row.id===source.id))live.failedSources.push({id:source.id,name:source.name,reason:sourceFailureLabel(result.error,source.id)});
          if(!failed)live.failedSources=live.failedSources.filter(row=>row.id!==source.id);
          if(taskSignal?.aborted)throw Error('discovery_task_interrupted');
          const completion=catalog&&result.status==='completed'&&!result.error?{catalogId:catalog.id,completedIdentity:catalogIdentity(source)}:undefined;
          report(result);
          // A cancelled request with no data has no new source outcome to commit.
          if(!(result.status==='stopped'&&stopReason==='stop_requested'&&!result.found&&previous?.finishedAt))
            await store.saveDiscoverySourceResult(key,result.source.id===OFFERBIU_DIRECTORY.id?sessions.get(result.source.id):result,state.revision,completion);
          running.get(key)?.delete(source.id);
          if(source.registrationId){const count=store.countDiscoverySourceJobs?await store.countDiscoverySourceJobs(key,source.id):(await store.queryJobOpportunities(key,new URLSearchParams({source:source.id,status:'all'}))).total;
            await store.editDiscoverySources(key,rows=>rows.map(row=>row.id===source.registrationId?{...row,lastRunAt:result.finishedAt,
              lastSuccessAt:result.lastSuccessAt,jobCount:count,lastResultSummary:{found:Math.min(10000,result.found),new:Math.min(10000,result.imported.length),duplicate:Math.min(10000,result.unchanged.length),failed:result.status==='failed'?1:result.diagnostics?.failed??0}}:row));}
          const nextCursor=result.diagnostics?.nextCursor;
          const advanced=result.status==='partial'&&result.diagnostics?.hasMore===true&&nextCursor&&!cursorHistory.has(cursorKey(nextCursor));
          const remainingWait=Date.parse(result.nextRetryAt)-now();
          const retryDelay=Math.max(750,(remainingWait||0)+25);
          const retryable=transientCatalogFailure.has(result.error)||result.error==='source_rate_limited';
          const retry=retryable&&result.failureStage!=='storage'&&!retries.has(source.id)&&
            (!result.nextRetryAt||remainingWait<=5000)&&now()-Date.parse(result.startedAt)+retryDelay<timeLeft;
          if(!control.signal.aborted&&(!autoContinue||result.error!=='source_rate_limited')&&
             (retry||(autoContinue||continuous&&source.catalogManaged)&&advanced&&!result.error)){
            if(retry){
              retries.add(source.id);
              await delay(retryDelay,undefined,{signal:control.signal}).catch(error=>{if(!control.signal.aborted)throw error;});
            }
            latest.set(source.id,result);
            if(source.preferredCatalog&&advanced&&!result.error)queue.unshift(source);else queue.push(source);
          }else live.completedSources++;
          total.nextSourceOffset=(all.findIndex(row=>row.id===source.id)+(stopReason==='job_limit'?0:1))%Math.max(1,all.length);
          }finally{releaseHost?.();}
        }
        };
        // Overlap only independent public boards. Keep shared/browser sessions and job caps sequential.
        const lane=source=>!source.platform&&!source.policyUrl&&!source.preferredCatalog&&
          (source.adapterId==='moka_website_api'?'api.mokahr.com':
            ['beisen_api','public_feed','hust_campus','hotjob','sichuan_public','ncss_jobs','gdrc_jobs'].includes(source.adapterId)?new URL(source.sourceUrl).hostname:null);
        if(sourceId||retryFailed||Number.isFinite(maxNewJobs)||sourceLimit<2)await readSources(queue);
        else {
          const active=new Map();
          const siteLimit=Math.min(continuous?MANUAL_CATALOG_SITE_LANES:DEFAULT_SITE_LANES,sourceLimit);
          let failure;
          const drain=()=>Promise.all(active.values());
          while(queue.length&&!control.signal.aborted&&!failure){
            const host=lane(queue[0]);
            if(!host){
              await drain();
              if(failure||control.signal.aborted)break;
              await readSources([queue.shift()]);
            }else {
              let slot=0;
              if(active.size>=siteLimit)slot=-1;
              else if(active.has(host)){
                // A busy publisher must not leave other hosts idle. Do not cross a serial source.
                slot=-1;
                for(let i=1;(continuous||selected.length<=sourceLimit)&&i<queue.length;i++){
                  const other=lane(queue[i]);
                  if(!other)break;
                  if(!active.has(other)){slot=i;break;}
                }
              }
              if(slot<0){await Promise.race(active.values());continue;}
              const [source]=queue.splice(slot,1),hostKey=lane(source);
              usedParallel||=active.size>0;
              active.set(hostKey,readSources([source]).catch(error=>{failure??=error;}).finally(()=>active.delete(hostKey)));
            }
          }
          await drain();
          if(failure)throw failure;
        }
        if(usedParallel&&lastAdmitted){
          const pending=selected.find(source=>!examined.has(source.id));
          total.nextSourceOffset=(pending?all.indexOf(pending):all.findIndex(s=>s.id===lastAdmitted)+1)%Math.max(1,all.length);
        }
        if(!retryFailed&&directory&&!sourceId&&scanAfterKnown&&!control.signal.aborted&&!taskSignal?.aborted)await scanDirectory();
        if(control.signal.aborted&&sourceId&&!sessions.size){
          const source=selected.find(s=>s.id===sourceId),previous=state.sourceStates?.[sourceId];
          if(source){const stopped={source:publicSource(source),status:'stopped',startedAt:total.startedAt,finishedAt:new Date(now()).toISOString(),preferenceRevision:state.revision,requests:0,found:0,matched:0,imported:[],updated:[],unchanged:[],conflicts:[],protected:[],announcements:previous?.announcements??[],lastSuccessAt:previous?.lastSuccessAt??null,diagnostics:previous?.diagnostics??null};await store.saveDiscoverySourceResult(key,stopped,state.revision);report(stopped);}
        }
        const included=new Set(sessions.keys());
        for(const source of selected)if(!included.has(source.id))defer(source,stopReason??'user_stopped');
        total.sources=usedParallel?selected.map(source=>sessions.get(source.id)).filter(Boolean):[...sessions.values()];
        total.unexecutedSources=total.sources.filter(row=>row.status==='deferred').map(row=>({...row.source,reason:row.deferredReason}));
        total.blockedSources=total.sources.filter(row=>discoverySourceBlocked(row.error)).map(row=>({...row.source,reason:row.error}));
        total.executedSources=live.executedSources=attemptedSources.size;
        total.cached=total.sources.length>0&&total.sources.every(row=>row.cached);
        if(!retryFailed&&directory&&observed.length&&!taskSignal?.aborted)total.discoveredFromJobs=await directory.register(key,observed);
        const measured=total.sources.filter(row=>!row.cached||total.cached);total.metricsKnown=Object.fromEntries(['found','failed','added','updated'].map(key=>[key,measured.some(row=>discoveryMetricKnown(row,key))]));
        for(const result of total.sources){total.requests+=result.cached?0:result.requests;if(!result.cached||total.cached){total.found+=result.found;total.matched+=result.matched;}
          // Historical source counts are useful for browsing, never for this run's writes.
          if(!result.cached)for(const field of resultFields)total[field].push(...(result[field]??[]));}
        const required=total.sources.filter(row=>row.status!=='skipped'&&row.status!=='unsupported');
        total.status=control.signal.aborted?'stopped':!selected.length?(total.resumedSourceCount?'completed':retryFailed?'no_retryable_failures':'disabled'):!required.length?'unsupported':
          required.every(row=>row.status==='stopped')?'stopped':required.every(row=>row.status==='failed')?'failed':required.every(row=>row.status==='completed'&&!row.error)?'completed':'partial';
        if(total.status==='completed'&&(total.directory?.failed||total.directory?.failures?.length))total.status='partial';
        if(total.status==='unsupported')total.message=total.sources.some(row=>row.skipReason==='manual_required')?
          '这些来源仅在手动获取岗位时读取。':'已启用来源暂不覆盖这个招聘类型。请调整类型或启用其他来源。';
        total.finishedAt=new Date(now()).toISOString();
        total.stopReason=stopReason;
        total.nextSourceOffsets=sourceId||retryFailed?rotations:{...rotations,[trigger]:total.nextSourceOffset};
        total.requests+=total.directory?.requests??0;
        if(!sourceId&&total.sources.some(row=>row.source.id===JOBRADAR_SOURCE.id)&&resultFields.some(field=>total[field].length>1000)){
          // The pool and activity history consume counts; raw IDs remain in SQLite.
          for(const row of [total,...total.sources]){
            if(!resultFields.some(field=>row[field]?.length>1000))continue;
            row.changeCounts=Object.fromEntries(resultFields.map(field=>[field,row[field]?.length??0]));
            for(const field of resultFields)delete row[field];
          }
        }
        const finishedCatalogId=catalog&&(!control.signal.aborted||stopReason==='job_limit')?catalog.id:undefined;
        await store.saveDiscoveryResult(key,total,state.revision,{sourceId,preserveFullRun:retryFailed,finishedCatalogId});live.finishedAt=total.finishedAt;live.status=total.status;live.stopReason=total.stopReason;live.phase='completed';live.source=null;
        // Preserve the reason for an empty scan in progress just as in lastResult.
        // Never copy directory URLs or diagnostics to the progress response.
        const failures=(total.directory?.failed??0)+(total.directory?.failures?.length??0);
        if(total.cached&&total.requests===0)live.cached=true;
        if(failures)live.directory={failed:failures};
        if(total.status==='unsupported'&&total.sources.length&&total.sources.every(row=>row.status==='skipped'&&row.skipReason==='manual_required'))live.onlyManualSources=true;
        return total;
      })();
      flights.set(key,{work,identity,signal:taskSignal});try{return await work;}finally{releaseCollection?.();clearTimeout(timer);sourceSync.finish(key,control);flights.delete(key);running.delete(key);controls.delete(key);const live=progress.get(key);if(live?.status==='running'||live?.status==='stopping')live.status='interrupted';}
    }
  };
}
export function recommendationReasons(items,preferences){return Object.fromEntries(items.map(item=>[item.id,discoveryRecommendation(item,preferences).reasons]));}
