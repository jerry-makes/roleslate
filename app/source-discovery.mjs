import {allowCollection} from './recruitment-search-policy.mjs';
import {createSourceSyncControls} from './source-sync-control.mjs';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { DISCOVERY_LIMITS, detectDiscoverySource, newDiscoverySource,identifyAutomaticSource } from './discovery-source.mjs';
import { createSourceRegistry } from './source-adapters.mjs';
import {createDiscoveryFetcher} from './opportunity-discovery.mjs';
import { normalizeJobOpportunity, findDuplicateOpportunity } from './job-opportunities.mjs';
import {canonicalURL,sourceHash} from './job-source.mjs';
import {createSourceProbe,supportsPublicSourceProbe} from './source-connection-probe.mjs';
import { searchCriteria } from './job-screening.mjs';

export const DISCOVERY_ACTION = '/api/profile/job-discovery/run';
export function createSourceDiscovery({ store, fetcher = createDiscoveryFetcher(), now = Date.now,
  registry = createSourceRegistry(), limits = DISCOVERY_LIMITS, fixtureMode = false, log = () => {}, beginCollection,sourceReads } = {}) {
  // ponytail: bounded in-memory previews; restarting requires an explicit refresh, never network recovery.
  const previews = new Map(),sourceSync=createSourceSyncControls();
  const prune = () => { for (const [id, row] of previews) if (row.expiresAt <= now()) previews.delete(id); };
  const getSource = async (key, id,includeRemoved=false) => {
    const source = (await store.readDiscoverySources(key,{includeRemoved})).find(row => row.id === id);
    if (!source) throw new Error('discovery_source_not_found'); return source;
  };
  const entry = (key, id, kind) => {
    prune(); const row = previews.get(id);
    if (!row || row.key !== key || row.kind !== kind) throw new Error('discovery_preview_expired'); return row;
  };
  const remember = (id, value) => {
    prune(); if (previews.size >= limits.previews) previews.delete(previews.keys().next().value);
    previews.set(id, { ...value, expiresAt: now() + limits.previewMs });
  };
  const identify=url=>{
    allowCollection(url);
    let info;try{const automatic=identifyAutomaticSource(url);if(!fixtureMode&&registry.discoveryList().includes(automatic.adapterId))info=automatic;}catch(error){if(error.message!=='discovery_source_unsupported')throw error;}
    info??=detectDiscoverySource(url);registry.discovery(info.adapterId).validateSource(info.sourceUrl);
    return info;
  };
  const {probe:sample,retryAtFor}=createSourceProbe({fetcher,registry,now});
  const probe=(key,source,options)=>sourceReads?sourceReads.probe(key,source,()=>sample(source,options)):sample(source,options);
  // Search checks expire independently of any manual registration token.
  const searchChecks=new Map();
  const searchCheckKey=(key,url)=>JSON.stringify([key,url]);
  function rememberSearchCheck(key,url,check){
    for(const [id,row] of searchChecks)if(row.expiresAt<=now())searchChecks.delete(id);
    const id=searchCheckKey(key,url);
    searchChecks.delete(id);
    if(searchChecks.size>=limits.previews)searchChecks.delete(searchChecks.keys().next().value);
    searchChecks.set(id,{expiresAt:now()+limits.previewMs,check});
  }
  return {
    registry,identify,probeCooldown:retryAtFor,
    async probeCandidate(key,url,{signal}){
      const source=identify(url);
      if(!supportsPublicSourceProbe(source))return {status:'unsupported',sampleJobs:0};
      const result=await probe(key,source,{signal,includeSample:true});
      if(!signal.aborted&&result.status==='readable')rememberSearchCheck(key,source.sourceUrl,result);
      return result;
    },
    async probe(key,input,{signal,target}={}){
      if(!input||Object.keys(input).length!==1)throw Error('invalid_discovery_source');
      let source,draftEntry;
      if(typeof input.token==='string'){
        draftEntry=entry(key,input.token,'source');const draft=draftEntry.preview;
        source=await target?.(key,null,draft.sourceUrl)??draft;
      }else if(typeof input.sourceId==='string'){
        const registered=(await store.readDiscoverySources(key)).find(row=>row.id===input.sourceId);
        source=await target?.(key,input.sourceId,registered?.sourceUrl)??registered;
        allowCollection(source?.sourceUrl);
        if(registered?.verification?.reason==='source_policy_restricted')throw Error('source_policy_restricted');
      }
      if(!source)throw Error('invalid_discovery_source');
      const outcome=await probe(key,source,{signal,includeSample:!!draftEntry});
      if(draftEntry&&!signal?.aborted)draftEntry.probe=outcome;
      return {probe:outcome};
    },
    requestStop:(key,taskId,sourceId)=>sourceSync.stop(key,taskId,sourceId),
    pendingAdapters: registry.discoveryList().filter(id => registry.discovery(id).fixtureOnly && !fixtureMode),
    async inspect(key, input) {
      if (!input || Object.keys(input).some(k=>k!=='url'&&k!=='fromSearch') || input.fromSearch!==undefined&&input.fromSearch!==true || typeof input.url !== 'string' || input.url.length > 2000) throw new Error('invalid_discovery_source');
      const info=identify(input.url);
      // Detection is local. A sample test runs only after a separate user action.
      const token = randomUUID(), preview = { ...info, probeSupported:supportsPublicSourceProbe(info), name: info.adapterId==='public_feed'?new URL(info.sourceUrl).hostname:info.board, readability: 'not_checked', token,
        accessState: this.pendingAdapters.includes(info.adapterId) ? 'PENDING_SOURCE_AUTHORIZATION' : 'AVAILABLE' };
      const cached=input.fromSearch&&searchChecks.get(searchCheckKey(key,info.sourceUrl));
      const sample=cached&&cached.expiresAt>now()?cached.check:null;
      remember(token,{key,kind:'source',preview,probe:sample});
      return {preview};
    },
    async add(key, input,{knownSources=[],getOld}={}) {
      if (!input || !['name,token','checked,name,token','checked,name,replaceSourceId,token'].includes(Object.keys(input).sort().join())||input.checked!==undefined&&input.checked!==true) throw new Error('invalid_discovery_source');
      const cached = entry(key, input.token, 'source');
      if(input.replaceSourceId!==undefined&&(input.checked!==true||typeof input.replaceSourceId!=='string'||!input.replaceSourceId))throw Error('invalid_discovery_source');
      const verified=cached.probe?.status==='readable'||cached.preview.adapterId==='public_feed'&&cached.probe?.status==='announcements'&&cached.probe.sampleAnnouncements>0;
      if(input.checked&&!verified)throw Error('discovery_source_unverified');
      const source = newDiscoverySource(cached.preview.sourceUrl, input.name,new Date(now()).toISOString(),['hotjob','beisen_api','moka_public','feishu_public','public_feed'].includes(cached.preview.adapterId)&&!fixtureMode);
      if(source.adapterId==='public_feed'&&!verified)throw Error('discovery_source_unverified');
      if(input.replaceSourceId){
        const old=await getOld?.(input.replaceSourceId);
        const proof=cached.probe?.employerProof;
        if(!old||old.adapterId!=='beisen_api'||source.adapterId!==old.adapterId||!proof?.employer)throw Error('discovery_source_identity_mismatch');
        if(old.migration&&old.sourceUrl===source.sourceUrl){
          const rows=await store.readDiscoverySources(key);return {source:rows.find(row=>row.id===old.registrationId),sources:rows};
        }
        if(old.sourceUrl===source.sourceUrl||knownSources.includes(source.sourceUrl))throw Error('discovery_source_exists');
        const identity={source:old.id,externalId:proof.externalId};
        const [match]=await store.discoveryDuplicates(key,[identity]);
        const job=match&&await store.readJobOpportunity(key,match);
        if(!job||job.source!==old.id||job.externalId!==proof.externalId||job.company!==proof.employer||job.title!==proof.title||job.location!==proof.location)throw Error('discovery_source_identity_mismatch');
        const state=await store.readDiscoveryPreferences(key),last=state.sourceStates?.[old.id],prior=old.migration?.tenantId??last?.diagnostics?.tenantId;
        if(prior&&proof.tenantId&&prior!==proof.tenantId)throw Error('discovery_source_identity_mismatch');
        let method='tenant';
        if(!prior||!proof.tenantId){
          if(old.policyUrl||Date.parse(last?.nextRetryAt)>now()||['source_policy_restricted','source_rules_unverified','source_access_required'].includes(last?.error))throw Error('discovery_source_identity_mismatch');
          const permitted=new Set([new URL(old.sourceUrl).origin,new URL(source.sourceUrl).origin]);
          const former=await fetcher(old.sourceUrl,{beforeRead:url=>{if(!permitted.has(url.origin))throw Error('discovery_source_identity_mismatch');}});
          if(!former.redirectCount||canonicalURL(former.url)!==canonicalURL(source.sourceUrl))throw Error('discovery_source_identity_mismatch');
          method='redirect';
        }
        source.migration={originalId:old.id,employer:proof.employer,tenantId:proof.tenantId??null,method,at:new Date(now()).toISOString(),urls:[...new Set([...(old.migration?.urls??[]),old.sourceUrl])]};
        source.verification={status:'verified',checkedAt:cached.probe.checkedAt,reason:null,sampleJobs:cached.probe.sampleJobs};
        const rows=await store.editDiscoverySources(key,current=>{
          if(current.some(row=>row.sourceUrl===source.sourceUrl||row.migration?.originalId===old.id&&row.id!==old.registrationId))throw Error('discovery_source_exists');
          if(!old.registrationId)return [...current,source];
          const index=current.findIndex(r=>r.id===old.registrationId&&r.sourceUrl===old.sourceUrl&&!r.removedAt);
          if(index<0)throw Error('discovery_source_identity_mismatch');
          current[index]={...current[index],...source,id:current[index].id,createdAt:current[index].createdAt,enabled:current[index].enabled};
          return current;
        });
        return {source:rows.find(r=>r.sourceUrl===source.sourceUrl),sources:rows};
      }
      if(knownSources.some(url=>canonicalURL(url)===canonicalURL(source.sourceUrl)))throw Error('discovery_source_exists');
      if(source.verification&&verified)source.verification={
        status:'verified',checkedAt:cached.probe.checkedAt,reason:null,sampleJobs:cached.probe.sampleJobs
      };
      if (this.pendingAdapters.includes(source.adapterId)) source.enabled = false;
      const sources = await store.editDiscoverySources(key, rows => {
        if (rows.some(row => row.sourceUrl === source.sourceUrl)) throw new Error('discovery_source_exists');
        source.isNew=true;return [...rows, source];
      }); previews.delete(input.token); return { source, sources };
    },
    async edit(key,id,input){
      if(!input||!['enabled','removed'].includes(Object.keys(input).join())||typeof Object.values(input)[0]!=='boolean')throw Error('invalid_discovery_source');
      const source=await getSource(key,id,true);
      if('enabled' in input){if(source.removedAt)throw Error('discovery_source_removed');if(input.enabled&&this.pendingAdapters.includes(source.adapterId))throw Error('discovery_real_source_pending');}
      const removed='removed' in input;
      const sources=await store.editDiscoverySources(key,rows=>rows.map(row=>row.id===id?{...row,...(removed?{removedAt:input.removed?(row.removedAt??new Date(now()).toISOString()):null,enabled:false}:{enabled:input.enabled}),updatedAt:new Date(now()).toISOString()}:row));
      if(removed&&input.removed)for(const [token,value]of previews)if(value.key===key&&value.sourceId===id)previews.delete(token);
      return {sources};
    },
    async remove(key,id){return this.edit(key,id,{removed:true});},
    async requireRunnable(key, input) {
      if (!input || Object.keys(input).some(field => !['sourceId','criteria'].includes(field)) || typeof input.sourceId !== 'string') throw new Error('invalid_discovery_source');
      if ('criteria' in input && (!input.criteria || typeof input.criteria !== 'object' || Array.isArray(input.criteria) || Object.keys(input.criteria).some(field => !['keywords','locations','employmentTypes'].includes(field)))) throw new Error('invalid_discovery_source');
      try { searchCriteria(input.criteria ?? {}); } catch { throw new Error('invalid_discovery_source'); }
      const source = await getSource(key, input.sourceId);
      allowCollection(source.sourceUrl);
      if (registry.discovery(source.adapterId).fixtureOnly && !fixtureMode) throw new Error('discovery_real_source_pending');
      if (!source.enabled) throw new Error('discovery_source_disabled'); return source;
    },
    async run(key, input,{signal:taskSignal,taskId}={}) {
      const source = await this.requireRunnable(key, input), runId = randomUUID(), startedAt = new Date(now()).toISOString();
      const adapter = registry.discovery(source.adapterId), budget = { ...limits, ...adapter.limits }, hosts = new Map();
      const control=sourceSync.begin(key,taskId,source.id),signal=AbortSignal.any([control.signal,AbortSignal.timeout(budget.runMs),...(taskSignal?[taskSignal]:[])]);
      let requests = 0, rateLimited = false;
      const fetch = async (url,options={}) => {
        for (let attempt = 0; attempt < 2; attempt++) {
          if (signal.aborted) throw new Error('discovery_run_timeout');
          requests++;
          try {
            const response = await new Promise((resolve, reject) => {
              const abort = () => reject(new Error('discovery_run_timeout'));
              signal.addEventListener('abort', abort, { once: true });
              let firstConnection = true;
              Promise.resolve().then(() => fetcher(url, { ...options,signal, beforeRead: async target => {
                if (!budget.hostIntervalMs) return;
                const host = target.hostname, wait = (hosts.get(host) ?? 0) + budget.hostIntervalMs - Date.now();
                if (wait > 0) await delay(wait, null, { signal });
                hosts.set(host, Date.now());
              }, beforeRequest: () => {
                if (signal.aborted) throw new Error('discovery_run_timeout');
                if (firstConnection) { firstConnection = false; return; }
                requests++;
              } })).then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
            });
            return response;
          } catch (error) {
            if (error.httpStatus === 429) { rateLimited = true; throw new Error('discovery_rate_limited'); }
            if (signal.aborted) throw new Error('discovery_run_timeout');
            if (attempt || !(error.httpStatus >= 500 || ['ECONNRESET','ETIMEDOUT'].includes(error.code))) throw error;
          }
        }
      };
      const update = async (success, summary) => store.editDiscoverySources(key, rows => rows.map(row => row.id === source.id ? {
        ...row, lastRunAt: startedAt, ...(success ? { lastSuccessAt: new Date(now()).toISOString() } : {}), lastResultSummary: summary,
      } : row));
      let releaseCollection,releaseHost;
      try {
        releaseHost=await sourceReads?.enter(key,source,signal);
        if(!signal.aborted)releaseCollection=beginCollection?.();
        const captured = await adapter.discover(source, { fetch, signal, retryManaged: true, limit: budget.candidates, criteria: searchCriteria(input.criteria ?? {}) });
        const raw = Array.isArray(captured) ? captured : captured.items, capture = captured.diagnostics;
        const importRestricted = this.pendingAdapters.includes(source.adapterId) || capture?.captureMode === 'transient_live_preview';
        const candidates = [], jobs = []; let failed = 0;
        for (const value of raw.slice(0, limits.candidates)) {
          let item;
          try {
            item = adapter.normalizeCandidate(value);
            const candidateId = randomUUID(); let job = null;
            if (item.parserStatus === 'structured') {
              job = normalizeJobOpportunity(item, { sourceId: source.migration?.originalId??source.adapterId + ':' + (source.automatic?identifyAutomaticSource(source.sourceUrl):detectDiscoverySource(source.sourceUrl)).board, sourceType: adapter.sourceType ?? 'api', now: startedAt });
              job.sourceDetails = { parser: adapter.parser ?? 'API', resultStatus: 'structured', publishedAt: item.publishedAt,
                validThrough: null, applicantLocations: [], remote: null, jobUrl: item.sourceUrl,
                fetchedAt: startedAt, contentHash: sourceHash(item.description) };
            }
            const sameRun = job && findDuplicateOpportunity(jobs, job);
            candidates.push({ ...item, candidateId, duplicateState: sameRun ? 'duplicate' : 'new', existingId: null, importable: !!job && !sameRun && !importRestricted });
            if (job && !sameRun) jobs.push({ ...job, candidateId });
          } catch { failed++; }
        }
        const duplicates = await store.discoveryDuplicates(key, jobs);
        jobs.forEach((job, i) => { if (duplicates[i]) Object.assign(candidates.find(row => row.candidateId === job.candidateId), { duplicateState: 'duplicate', existingId: duplicates[i], importable: false }); });
        if (signal.aborted) throw new Error('discovery_run_timeout');
        const summary = { found: candidates.length + failed, new: candidates.filter(row => row.importable).length,
          duplicate: candidates.filter(row => row.duplicateState === 'duplicate').length, failed };
        const result = { runId, sourceId: source.id, startedAt, finishedAt: new Date(now()).toISOString(), status: capture?.pagination === 'failed' ? 'failed' : capture?.pagination === 'partial' || capture?.detailIncomplete || capture?.detailUnavailable ? 'partial' : 'completed',
          summary: { ...summary, unparseable: candidates.filter(row => row.parserStatus === 'partial').length }, candidates,
          diagnostics: { adapter: source.adapterId, requests, durationMs: now() - Date.parse(startedAt), rateLimited,
            candidateLimitReached: capture?.termination === 'candidate_budget' || raw.length >= budget.candidates, concurrency: 1, detailRequests: 0,
            robotsDecision: 'official_public_api', ...capture }, expiresAt: new Date(now() + limits.previewMs).toISOString() };
        await getSource(key, source.id); await update(result.status === 'completed', summary);
        remember(runId, { key, kind: 'run', sourceId: source.id, result, jobs });
        log({ event: 'discovery_' + result.status, sourceId: source.id, adapter: source.adapterId, ...result.diagnostics, ...summary });
        return result;
      } catch (error) {
        if(control.signal.aborted&&!taskSignal?.aborted){
          const summary={found:0,new:0,duplicate:0,failed:0},result={runId,sourceId:source.id,startedAt,finishedAt:new Date(now()).toISOString(),status:'stopped',summary:{...summary,unparseable:0},candidates:[],diagnostics:{adapter:source.adapterId,requests,termination:'user_cancelled'},expiresAt:new Date(now()+limits.previewMs).toISOString()};
          await update(false,summary);remember(runId,{key,kind:'run',sourceId:source.id,result,jobs:[]});return result;
        }
        await update(false, { found: 0, new: 0, duplicate: 0, failed: 1 });
        log({ event: 'discovery_failed', sourceId: source.id, adapter: source.adapterId, requests, rateLimited });
        throw error;
      }finally{releaseHost?.();releaseCollection?.();sourceSync.finish(key,control);}
    },
    async result(key, runId) { const row = entry(key, runId, 'run'); await getSource(key, row.sourceId); return row.result; },
    async import(key, runId, input) {
      if (!input || Object.keys(input).sort().join() !== 'candidateIds,sourceId' || !Array.isArray(input.candidateIds) || input.candidateIds.length > limits.candidates || new Set(input.candidateIds).size !== input.candidateIds.length) throw new Error('invalid_discovery_import');
      const cached = entry(key, runId, 'run');
      if (cached.sourceId !== input.sourceId) throw new Error('invalid_discovery_import');
      const source = await getSource(key, cached.sourceId);
      if (this.pendingAdapters.includes(source.adapterId) || cached.result.diagnostics.captureMode === 'transient_live_preview') throw new Error('discovery_real_source_pending');
      const jobs = input.candidateIds.map(id => {
        const item = cached.jobs.find(row => row.candidateId === id);
        if (!item) throw new Error('invalid_discovery_import');
        const { candidateId, ...job } = item; return job;
      });
      const result=await store.importDiscoveryJobs(key,jobs);
      if(!result.skipped?.length)return result;
      const skippedJobs=new Set(result.skipped);
      return {imported:result.imported,existing:result.existing,skippedCandidates:input.candidateIds.filter((_,i)=>skippedJobs.has(jobs[i].id))};
    },
  };
}
