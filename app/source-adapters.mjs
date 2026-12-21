import {retiredPlatform,allowCollection} from './recruitment-search-policy.mjs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { atomicJson, readJson } from '../desktop/settings.mjs';
import { sourceHash, canonicalURL, plainText, sourceDate } from './job-source.mjs';
import { normalizeJobOpportunity, validateJobOpportunity } from './job-opportunities.mjs';
import { createPublicHttpFetcher, SOURCE_LIMITS, SOURCE_MESSAGES } from './public-source.mjs';
import {inferRecruitmentAvailability} from './recruitment-verification.mjs';
import { parsePublicJob } from './public-job-parser.mjs';
import {readAIPublicJobEvidence,readPublisherWorkLocations} from './ai-public-job-evidence.mjs';
import {createPublicJobRenderer} from './ai-public-job-renderer.mjs';
import {smartRecruitersDetail,parseSmartRecruitersDetail} from './smartrecruiters-public-job.mjs';
import {clipboardTable,feedCandidates,noticeParts,officialArticleUrl,publicNoticeLink,requiresAccess,sourceFailure} from './public-notice.mjs';
import {NOTICE_ROW_SOURCE,publicIdentityConflict} from './job-opportunities.mjs';
import {createPublicPosterReader} from './public-poster-reader.mjs';
import {recognizePoster} from './local-poster-ocr.mjs';
import {recruitmentMediaKind,recruitmentMediaLinks,readRecruitmentMedia} from './recruitment-media.mjs';
import {gaoxiaojobNotice,gaoxiaojobNoticeRows,gaoxiaojobPosting,sameGaoxiaojobPosting} from './gaoxiaojob-notice.mjs';
import {publicPageCandidates,PAGE_READ_POLICY} from './public-job-page.mjs';
import { createDiscoveryAdapters } from './discovery-adapters.mjs';
import { createBeisenAdapter } from './beisen-adapter.mjs';
import { createHustCampusAdapter } from './hust-campus-adapter.mjs';
import { createUstcJobsAdapter } from './ustc-jobs-adapter.mjs';
import {createNcssJobsAdapter,ncssPublicJobId,parseNcssPublicJob} from './ncss-jobs-adapter.mjs';
import { createSc91JobsAdapter } from './sc91-jobs-adapter.mjs';
import { createCmbJobsAdapter } from './cmb-jobs-adapter.mjs';
import {createJiachenArticles} from './jiachen-recruitment-articles.mjs';
import {createPublicArticleIndex} from './public-article-index.mjs';
import {createOfferBiuDirectory} from './offerbiu-directory-adapter.mjs';
import {createFeedAdapter} from './public-feed-adapter.mjs';
import {createHotjobAdapter} from './hotjob-adapter.mjs';
import {createBeisenApiAdapter} from './beisen-api-adapter.mjs';
import {createGdrcJobsAdapter} from './gdrc-jobs-adapter.mjs';
import {createBrowserAtsAdapter} from './browser-ats-adapter.mjs';
import {createMokaWebsiteAdapter} from './moka-website-adapter.mjs';
import {createBossAdapter} from './boss-adapter.mjs';
import {PLATFORM_SOURCES,createJobPlatformAdapter} from './job-platforms.mjs';

export function createSourceRegistry(adapters = [], discoveryAdapters, {bossService,platformServices={}}={}) {
  discoveryAdapters??=[...createDiscoveryAdapters(),createPublicArticleIndex(),createJiachenArticles(),createOfferBiuDirectory(),createFeedAdapter(),createBeisenAdapter(),createHustCampusAdapter(),createUstcJobsAdapter(),createNcssJobsAdapter(),createSc91JobsAdapter(),createCmbJobsAdapter(),createHotjobAdapter(),createBeisenApiAdapter(),createMokaWebsiteAdapter(),createGdrcJobsAdapter(),createBrowserAtsAdapter('moka_public'),createBrowserAtsAdapter('feishu_public'),...(bossService?[createBossAdapter({sessionService:bossService})]:[]),...PLATFORM_SOURCES.filter(source=>platformServices[source.platform]).map(source=>createJobPlatformAdapter(source,platformServices[source.platform]))];
  const entries = new Map();
  const register = adapter => {
    if (!adapter?.sourceId || entries.has(adapter.sourceId) || ['discover','normalize','validate'].some(name => typeof adapter[name] !== 'function')) throw new Error('invalid_job_source');
    entries.set(adapter.sourceId, adapter);
  };
  for (const adapter of adapters) register(adapter);
  const discovery = new Map(discoveryAdapters.map(adapter => [adapter.adapterId, adapter]));
  if (discovery.size !== discoveryAdapters.length || discoveryAdapters.some(adapter => ['canHandle','validateSource','discover','normalizeCandidate'].some(name => typeof adapter[name] !== 'function'))) throw new Error('invalid_discovery_source');
  return { register, get(id) { if (!entries.has(id)) throw new Error('invalid_job_source'); return entries.get(id); }, list() { return [...entries.keys()]; },
    discovery(id) { if (!discovery.has(id)) throw new Error('discovery_source_unsupported'); return discovery.get(id); }, discoveryList: () => [...discovery.keys()] };
}
export function createPublicUrlAdapter(fetcher = createPublicHttpFetcher()) {
  return { sourceId: 'public_url', sourceType: 'html', discover: (url, conditional) => fetcher(url, conditional),
    normalize: (raw, type = 'html') => normalizeJobOpportunity(raw, { sourceId: 'public_url', sourceType: type }),
    validate: validateJobOpportunity };
}
// Cache is derivative source data in a separate subdirectory, not a Profile snapshot or backup section.
export function createSourceCache(directory) {
  let writes = Promise.resolve();
  const file = key => { if (!/^[A-Za-z0-9_-]{43}$/.test(key)) throw new Error('profile_key_required'); return join(directory, sourceHash(key) + '.json'); };
  return {
    async get(key, url) { const rows = await readJson(file(key), []); return rows.find(row => row.key === url)?.value ?? null; },
    put(key, url, value) { const next = writes.then(async () => {
      const rows = (await readJson(file(key), [])).filter(row => row.key !== url); rows.push({ key: url, value });
      const { mkdir } = await import('node:fs/promises'); await mkdir(directory, { recursive: true, mode: 0o700 });
      await atomicJson(file(key), rows.slice(-20));
    }); writes = next.catch(() => {}); return next; },
  };
}
export function createSourceInspector({ store, cache = createSourceCache(store.sourceCacheDirectory), fetcher = createPublicHttpFetcher(), now = Date.now, parsers = [],posterOcr=recognizePoster,posterTransport={},pageRequestTimeoutMs=SOURCE_LIMITS.timeoutMs,renderPublicJob=createPublicJobRenderer() }) {
  const registry = createSourceRegistry([createPublicUrlAdapter(fetcher)]), previews = new Map(), flights = new Map();
  const pageReads=new Map();
  const posters=createPublicPosterReader({...posterTransport,now,ttl:SOURCE_LIMITS.previewTtlMs});
  const normalizePreview=(preview,changes={})=>normalizeJobOpportunity({...preview,...changes},{sourceId:preview.noticeRow?NOTICE_ROW_SOURCE:'public_url',sourceType:preview.parser==='JSON-LD'?'jsonld':preview.parser==='API'?'api':'html'});
  const pageProgress=(key,id)=>structuredClone(pageReads.get(key+id)?.progress??{status:"starting"});
  async function previewRecord(key,parsed,record,url=record.url,issued=null){
    for(const [token,row]of previews)if(!row.reading&&row.expires<now())previews.delete(token);
    const previewToken=randomUUID(),preview={...parsed.job,sourceUrl:url,parser:parsed.parser,resultStatus:parsed.status,previewToken,rawContent:record.rawContent??parsed.job.description};
    let candidate;try{candidate=normalizePreview(preview);}catch{/* missing fields remain unknown */}
    let existingId;
    try{
      if(candidate&&store.discoveryDuplicates)[existingId]=await store.discoveryDuplicates(key,[candidate]);
      if(existingId&&store.readJobOpportunity&&publicIdentityConflict(await store.readJobOpportunity(key,existingId),candidate))throw Error('source_identity_conflict');
    }catch(error){if(error.message==='source_identity_conflict')error.jobEvidence=parsed.job.description;throw error;}
    previews.set(previewToken,{key,preview,record,reading:!!issued,expires:now()+SOURCE_LIMITS.previewTtlMs});issued?.add(previewToken);
    return {...preview,saveable:!!candidate,...(existingId?{existingId}:{})};
  }
  async function inspectPage(key,value,{signal:externalSignal,readId=randomUUID(),copiedTable,includePublishedAt=false,evidence,entranceOnly=false,checkActive=false,officialPublication}={}){
    const signal=externalSignal??new AbortController().signal,issued=new Set();
    for(const [id,entry]of pageReads)if(entry.expires<now()&&entry.progress.status!=='running')pageReads.delete(id);
    const progress={readId,status:'running',found:0,read:0,failed:0,unsupported:0,processed:0,requests:0};
    pageReads.set(key+readId,{progress,expires:now()+SOURCE_LIMITS.previewTtlMs});
    const check=()=>{if(signal.aborted)throw Error('source_cancelled');};
    const read=async (url,allowedTarget,aiDetail=false)=>{
      check();const requestSignal=AbortSignal.any([signal,AbortSignal.timeout(Math.max(1,pageRequestTimeoutMs))]);progress.requests++;
      try{return await new Promise((resolve,reject)=>{
        const abort=()=>reject(Error(signal.aborted?'source_cancelled':'source_timeout'));
        requestSignal.addEventListener('abort',abort,{once:true});
        Promise.resolve().then(()=>{check();const allowedArticle=officialArticleUrl(url);
          allowCollection(url);return fetcher(url,{signal:requestSignal,publicFeed:true,aiDetail,beforeRead:target=>{
            allowCollection(target);
            if(allowedArticle&&officialArticleUrl(target.href)!==allowedArticle||allowedTarget&&!allowedTarget(target.href))throw Error('source_access_required');
          }});}).then(result=>{check();resolve(result);},reject).catch(reject).finally(()=>requestSignal.removeEventListener('abort',abort));
        if(requestSignal.aborted)abort();
      });}catch(error){if(signal.aborted)throw Error('source_cancelled');if(requestSignal.aborted)throw Error('source_timeout');if(['ENOTFOUND','ECONNRESET','ECONNREFUSED','ETIMEDOUT'].includes(error.code))throw Error('source_network_failed');throw error;}
    };
    const availability=(preview,page)=>{
      if(!includePublishedAt||preview.noticeRow||!preview.sourceUrl||!page?.url)return;
      const result=inferRecruitmentAvailability(preview,page,now());
      if(['active','closed','paused','expired'].includes(result.status))previews.get(preview.previewToken).publisherStatus=preview.publisherStatus=result.status;
    };
    const record=(response,rawContent=response.text)=>({url:response.url,fetchedAt:new Date(now()).toISOString(),contentHash:sourceHash(rawContent),rawContent});
    try{
      if(copiedTable&&!publicNoticeLink(value))throw Error('invalid_source_url');
      const direct=includePublishedAt&&!entranceOnly&&!copiedTable&&recruitmentMediaKind(value);
      if(direct){
        const confirmedNotice=await readMediaNotice({url:value,text:'',type:'text/html'},[{url:value,kind:direct}],null,signal);
        check();progress.status='completed';
        return {preview:null,confirmedNotice,publishedAt:confirmedNotice?.publishedAt??null,diagnostics:{fetchStatus:'success',resultStatus:confirmedNotice?'notice':'empty'}};
      }
      const smart=includePublishedAt&&!entranceOnly&&!copiedTable&&smartRecruitersDetail(value);
      if(smart){
        const response=await read(smart.apiUrl,url=>url===smart.apiUrl,true);check();
        if(response.url!==smart.apiUrl||!/json/i.test(response.type))throw Error('source_identity_conflict');
        const {url,job}=parseSmartRecruitersDetail(response.text,smart);
        const preview=await previewRecord(key,{job,parser:'API',status:'structured'},record(response,job.description),url,issued);
        check();previews.get(preview.previewToken).publisherStatus=preview.publisherStatus='active';
        Object.assign(progress,{found:1,read:1,processed:1,status:'completed'});
        return {preview:{...preview,verifiedAIText:true},publishedAt:job.publishedAt,diagnostics:{fetchStatus:'success',parser:'API',resultStatus:'structured'}};
      }
      const response=copiedTable?{url:value,type:'text/html',text:clipboardTable(copiedTable.text,copiedTable.format)}:await read(value,undefined,includePublishedAt&&!entranceOnly);
      const root={...response,url:officialArticleUrl(response.url)||response.url};check();if(requiresAccess(root.text))throw Error('source_access_required');
      const publication=includePublishedAt?{publishedAt:articlePublication(root.text)}:{};
      if(entranceOnly){
        const readable=/(?:\u62db\u8058|\u5c97\u4f4d|\u804c\u4f4d|careers?|recruit|open positions|\bjobs?\b)/i.test(plainText(root.text));
        progress.status='completed';return {...publication,readable,diagnostics:{fetchStatus:'success'}};
      }
      const ncssId=includePublishedAt&&!copiedTable&&ncssPublicJobId(value);
       if(ncssId){
         if(ncssPublicJobId(root.url)!==ncssId)throw Error('source_identity_conflict');
         const job=parseNcssPublicJob(root.text);
         if(job){
           const binding=officialPublication?.title===job.title&&officialPublication?.company===job.company;
           const publishedAt=publication.publishedAt??(binding?sourceDate(officialPublication.date):null);
           const preview=await previewRecord(key,{job:{...job,publishedAt},parser:'HTML',status:'complete'},record(root,job.description),root.url,issued);
           check();previews.get(preview.previewToken).publisherStatus=preview.publisherStatus='active';
           Object.assign(progress,{found:1,read:1,processed:1,status:'completed'});
           return {preview:{...preview,verifiedAIText:true},...publication,diagnostics:{fetchStatus:'success',parser:'HTML',resultStatus:'complete'}};
         }
       }
      if(includePublishedAt&&!copiedTable){
        const primary=readAIPublicJobEvidence(value,root,now(),{structuredOnly:true,acceptEnded:true});
        if(primary){
          let context=root,proof=primary;
          if(checkActive&&primary.publisherStatus==='unknown'&&renderPublicJob&&/<script\b[^>]*\bsrc\s*=/i.test(root.text)){
            const observed=await renderPublicJob(root,{signal,extract:page=>{
              const hit=readAIPublicJobEvidence(value,page,now(),{structuredOnly:true,acceptEnded:true});
              return hit&&hit.publisherStatus!=='unknown'?hit:null;
            }});
            if(observed){context=observed.page;proof=observed.hit;}check();
          }
          const job={...proof.job,publishedAt:proof.job.publishedAt??publication.publishedAt};
          const preview=await previewRecord(key,{...proof,job},record(context,job.description),context.url,issued);check();
          if(proof.publisherStatus!=='unknown')previews.get(preview.previewToken).publisherStatus=preview.publisherStatus=proof.publisherStatus;
          Object.assign(progress,{found:1,read:1,processed:1,status:'completed'});
          return {preview:{...preview,verifiedAIText:true},...publication,diagnostics:{fetchStatus:'success',parser:proof.parser,resultStatus:proof.status}};
        }
      }
       const extracted=copiedTable?{rows:[],duplicates:0}:publicPageCandidates(root.text,root.type,root.url),notice=noticeParts(root.text,root.type,root.url);
      // Fully structured postings take priority. A table supplies its own per-row application links.
      if(copiedTable){if(!notice.rows.length)throw Error('source_insufficient');extracted.rows=notice.rows;}
      else if(notice.rows.length&&!extracted.rows.some(row=>row.posting))extracted.rows=notice.rows;
      else if(!extracted.rows.length){
        const seenFeed=new Set();for(const row of feedCandidates(root.text,root.type,root.url)){const id=canonicalURL(row.url);if(seenFeed.has(id)){extracted.duplicates++;continue;}seenFeed.add(id);extracted.rows.push(row);}
      }
      const linked=includePublishedAt&&!copiedTable&&gaoxiaojobNotice(root.url)?await gaoxiaojobNoticeRows(root,read,check):null;
      if(linked)extracted.rows=linked.rows;
      check();progress.found=extracted.rows.length;
      if(!extracted.rows.length&&extracted.explicitlyEmpty&&!officialArticleUrl(root.url)&&!notice.resources.length){progress.status='completed';return {preview:null,error:'暂无岗位',diagnostics:{fetchStatus:'success',resultStatus:'empty'}};}
      const article=officialArticleUrl(root.url);
      let confirmedNotice=includePublishedAt?recruitingNotice(root,notice,publication.publishedAt):null;
      if(includePublishedAt&&!copiedTable&&!extracted.rows.length&&(!confirmedNotice||!confirmedNotice.publishedAt)&&!(evidence&&verifiedPageClaim(root.text,evidence,publication.publishedAt))){
        const mediaNotice=await readMediaNotice(root,recruitmentMediaLinks(root.text,root.url),publication.publishedAt,signal);
        check();if(mediaNotice){confirmedNotice=mediaNotice;publication.publishedAt=mediaNotice.publishedAt;}
      }
      if(confirmedNotice)publication.confirmedNotice=confirmedNotice;
      if(confirmedNotice&&!extracted.rows.length&&(confirmedNotice.mediaEvidence||!notice.resources.length&&!evidence)){
        progress.status='completed';return {preview:null,...publication,diagnostics:{fetchStatus:'success',resultStatus:'notice'}};
      }
      const materials=notice.resources.length||article?{materials:posters.offer(key,root.url,notice.resources),articleUrl:article||root.url,...(article?{sharedArticle:{url:article,title:notice.articleTitle||''}}:{})}:{};
      if(article&&!copiedTable&&!notice.rows.length&&!extracted.rows.some(row=>row.posting)){
        progress.status='completed';return {preview:null,...materials,...publication,diagnostics:{fetchStatus:'success',resultStatus:'materials'}};
      }
      if(!extracted.rows.length&&notice.resources.length&&!notice.articleText&&!/<(?:main|article)\b[^>]*>[\s\S]*?(?:职责|任职要求)/i.test(root.text)){
        progress.status='completed';return {preview:null,...materials,...publication,diagnostics:{fetchStatus:'success',resultStatus:'materials'}};
      }
      if(includePublishedAt&&!copiedTable&&!extracted.rows.length&&!notice.hasJobTable&&!notice.resources.length&&!confirmedNotice){
        const proven=readAIPublicJobEvidence(value,root,now());
        if(proven){
          const job={...proven.job,publishedAt:proven.job.publishedAt??publication.publishedAt};
          const preview=await previewRecord(key,{...proven,job},record(root,job.description),root.url,issued);
          check();
          if(proven.publisherStatus==='active')previews.get(preview.previewToken).publisherStatus=preview.publisherStatus='active';
          Object.assign(progress,{found:1,read:1,processed:1,status:'completed'});
          return {preview:{...preview,verifiedAIText:true},...publication,diagnostics:{fetchStatus:'success',parser:proven.parser,resultStatus:proven.status}};
        }
      }
      if(includePublishedAt&&evidence&&!extracted.rows.length&&!notice.hasJobTable&&!notice.resources.length){
        const verified=verifiedPageClaim(root.text,evidence,publication.publishedAt);
        if(verified){
          const preview=await previewRecord(key,{job:verified,parser:'HTML',status:'partial'},record(root,verified.description),root.url,issued);
          check();availability(preview,root);Object.assign(progress,{found:1,read:1,processed:1,status:'completed'});
          return {preview:{...preview,verifiedAIText:true},...publication,diagnostics:{fetchStatus:'success',parser:'HTML',resultStatus:'partial'}};
        }
      }
      const inline=extracted.rows.filter(row=>row.posting);
      if(!extracted.rows.length&&notice.hasJobTable)throw Error('source_insufficient');
      if(!extracted.rows.some(r=>r.conflict)&&(!extracted.rows.length||(inline.length===1&&inline[0].parsed?.job?.description&&(extracted.rows.length===1||inline[0].url&&canonicalURL(inline[0].url)===canonicalURL(root.url))))){
        let parsed=inline[0]?.parsed;
        if(!parsed&&notice.articleText&&notice.articleTitle&&/岗位|招聘|职位/.test(notice.articleText)&&!notice.resources.length){
          const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
          parsed=parsePublicJob('<h1>'+escape(notice.articleTitle)+'</h1><article>'+escape(notice.articleText)+'</article>','text/html',root.url);
        }
        if(!parsed&&notice.resources.length&&notice.articleText&&!/岗位职责|任职要求/.test(notice.articleText)){progress.status='completed';return {preview:null,...materials,...publication,diagnostics:{fetchStatus:'success',resultStatus:'materials'}};}
        try{
          parsed??=parsePublicJob(root.text,root.type,root.url,parsers);
          if(includePublishedAt&&!parsed.job&&!notice.resources.length&&/<script\b[^>]*\bsrc\s*=/i.test(root.text)){
            const target=new URL(root.url);
            if(/(?:job[-_/]?(?:detail|desc)|position[-_/]?detail|\/(?:job|position)\/[\w-]+(?:\/detail)?\/?$)/i.test(target.pathname)||
               [...target.searchParams.keys()].some(k=>/^(?:job|post|position|advertisement)[_-]?id$/i.test(k)))throw Error('source_render_required');
          }
        }catch(error){
          if(!notice.resources.length){
            if(error.message!=='source_render_required'||!includePublishedAt||copiedTable||canonicalURL(value)!==canonicalURL(root.url)||!renderPublicJob)throw error;
            const rendered=await renderPublicJob(root,{signal,extract:page=>{
              const proven=readAIPublicJobEvidence(value,page,now());
              if(proven)return proven;
              try{
                const parsed=parsePublicJob(page.text,page.type,page.url);
                if(parsed.parser==='JSON-LD'&&parsed.status==='structured'&&parsed.job.jobUrl&&canonicalURL(parsed.job.jobUrl)===canonicalURL(value)){
                  const status=inferRecruitmentAvailability({...parsed.job,sourceUrl:page.url},page,now(),{identityConfirmed:true}).status;
                  if(['closed','paused','expired'].includes(status))throw Error('source_job_closed');
                  return {...parsed,publisherStatus:status};
                }
              }catch(e){if(e.message==='source_job_closed'||e.message==='source_access_required')throw e;}
              const claim=evidence&&verifiedPageClaim(page.text,evidence,articlePublication(page.text));
              if(!claim)return null;
              const status=inferRecruitmentAvailability({...claim,sourceUrl:page.url},page,now()).status;
              if(['closed','paused','expired'].includes(status))throw Error('source_job_closed');
              return status==='active'?{job:claim,parser:'HTML',status:'complete',publisherStatus:status}:null;
            }});
            check();
            if(!rendered)throw error;
            const {hit,page}=rendered, publishedAt=hit.job.publishedAt??articlePublication(page.text)??publication.publishedAt;
            const job={...hit.job,publishedAt};
            const preview=await previewRecord(key,{...hit,job},record(page,job.description),page.url,issued);
            check();
            if(hit.publisherStatus==='active')previews.get(preview.previewToken).publisherStatus=preview.publisherStatus='active';
            Object.assign(progress,{found:1,read:1,processed:1,status:'completed'});
            return {preview:{...preview,verifiedAIText:true},...publication,publishedAt,diagnostics:{fetchStatus:'success',parser:hit.parser,resultStatus:hit.status,rendered:true}};
          }
        }
        if(!parsed?.job&&notice.resources.length){progress.status='completed';return {preview:null,...materials,...publication,diagnostics:{fetchStatus:'success',resultStatus:'materials'}};}
        if(!parsed.job||parsed.parser==='HTML'&&/^(招聘|人才招聘|招聘岗位|全部岗位|职位列表|careers?|jobs?|open positions)$/i.test(parsed.job.title?.trim()))throw Error('source_insufficient');
        const preview=await previewRecord(key,parsed,record(root,parsed.job.description),root.url,issued);check();availability(preview,root);Object.assign(progress,{found:1,read:1,processed:1,status:'completed'});
        return {preview,...materials,...publication,diagnostics:{fetchStatus:'success',parser:parsed.parser,resultStatus:parsed.status}};
      }
      const rows=extracted.rows.map(candidate=>({title:candidate.title||'岗位名称未说明',sourceUrl:candidate.url,status:'pending'})),ready=[],seen=new Set();let cursor=0,details=0,failed=linked?.failed??0,unsupported=0,duplicates=extracted.duplicates;
      const worker=async()=>{while(cursor<rows.length){check();const index=cursor++,candidate=extracted.rows[index],row=rows[index];
        try{
          if(candidate.conflict){row.evidence=candidate.rawContent||candidate.parsed?.job?.description||[candidate.title,candidate.expectedCompany,candidate.expectedId].filter(Boolean).join(' · ');throw Error('source_identity_conflict');}
          if(!candidate.notice&&(!candidate.url||canonicalURL(candidate.url)===canonicalURL(root.url))){row.status='unsupported';row.reason='未提供可区分的岗位详情链接，暂不能单独导入。';unsupported++;continue;}
          let parsed=candidate.parsed,response=root,rawContent=candidate.rawContent??(candidate.posting?JSON.stringify(candidate.posting):null);
          if(candidate.notice)parsed={...parsed,job:{...parsed.job,noticeRow:true,sourceName:'公开招聘公告'}};
          if(!parsed?.job?.description){
            details++;response=await read(candidate.url,candidate.gaoxiaojobNoticeId?url=>sameGaoxiaojobPosting(candidate.url,url):undefined);check();
            if(requiresAccess(response.text))throw Error('source_access_required');
            if(candidate.gaoxiaojobNoticeId){
              parsed=gaoxiaojobPosting(response,candidate.url,candidate.gaoxiaojobNoticeId);
              if(!parsed)throw Error('source_insufficient');
              rawContent=parsed.job.description;
            }else{
            const child=noticeParts(response.text,response.type,response.url);
            if(child.hasJobTable||child.resources.length&&!publicPageCandidates(response.text,response.type,response.url).rows.some(r=>r.posting)){
              row.status='unsupported';row.reason='此公告需单独核对。';row.noticeUrl=response.url;unsupported++;continue;
            }
            parsed=parsePublicJob(response.text,response.type,response.url,parsers);rawContent=parsed.job?.description;
            }
          }
          if(!parsed?.job)throw Error('source_insufficient');
          if(candidate.expectedId&&parsed.job.externalId&&String(candidate.expectedId)!==parsed.job.externalId||
             candidate.expectedCompany&&parsed.job.company&&candidate.expectedCompany!==parsed.job.company){
            row.evidence=parsed.job.description;throw Error('source_identity_conflict');
          }
          const target=candidate.key??canonicalURL(response===root?candidate.url:response.url);if(seen.has(target)){row.status='duplicate';row.reason='与本次已读取岗位重复。';duplicates++;continue;}seen.add(target);
          if(includePublishedAt&&response!==root&&!parsed.job.publishedAt){
            const publishedAt=articlePublication(response.text);
            if(publishedAt)parsed={...parsed,job:{...parsed.job,publishedAt}};
          }
          const preview=await previewRecord(key,parsed,record(response,rawContent),response===root?candidate.url:response.url,issued);check();if(response!==root)availability(preview,response);
          Object.assign(row,{title:preview.title??row.title,company:preview.company,location:preview.location,status:'ready',preview:candidate.gaoxiaojobNoticeId?{...preview,verifiedAIText:true}:preview});ready.push(preview);
        }catch(error){check();row.status='failed';row.failureReason=sourceFailure(error);if(row.failureReason==='source_identity_conflict'&&error.jobEvidence)row.evidence=error.jobEvidence;row.reason=(SOURCE_MESSAGES[row.failureReason]??'此岗位未能读取，请打开原链接或手动粘贴。')+(error.httpStatus?'（HTTP '+error.httpStatus+'）':'');failed++;}
        finally{progress.processed++;Object.assign(progress,{read:ready.length,failed,unsupported});}
      }};
      await Promise.allSettled(Array.from({length:Math.min(PAGE_READ_POLICY.concurrency,rows.length)},worker));check();progress.status='completed';
      return {preview:null,...materials,...publication,batch:{rows,found:extracted.rows.length,read:ready.length,failed,unsupported,duplicates,limited:linked?.limited??false},diagnostics:{fetchStatus:'success',resultStatus:failed||unsupported||linked?.limited?'partial':'complete',detailsRequested:details,concurrency:PAGE_READ_POLICY.concurrency}};
    }catch(error){if(signal.aborted){progress.status='stopped';throw Error('source_cancelled');}progress.status='failed';const reason=error.message==='source_job_closed'?'source_job_closed':sourceFailure(error);return {preview:null,...(officialArticleUrl(value)?{articleUrl:officialArticleUrl(value),sharedArticle:{url:officialArticleUrl(value),title:''}}:{}),...(reason==='source_identity_conflict'&&error.jobEvidence?{evidence:error.jobEvidence}:{}),error:(SOURCE_MESSAGES[reason]??'未能读取此公开招聘页面，请重试或手动粘贴。')+(error.httpStatus?'（HTTP '+error.httpStatus+'）':''),diagnostics:{fetchStatus:'failed',failureReason:reason,httpStatus:error.httpStatus??null}};}
    finally{for(const token of issued){const entry=previews.get(token);if(signal.aborted)previews.delete(token);else if(entry){entry.reading=false;entry.expires=now()+SOURCE_LIMITS.previewTtlMs;}}pageReads.get(key+readId).expires=now()+SOURCE_LIMITS.previewTtlMs;}
  }
  async function inspect(key, value) {
    const diagnostics = { source: 'public_url', requestedUrl: null, canonicalUrl: null, fetchStatus: 'failed', httpStatus: null,
      redirectCount: 0, cacheHit: false, parser: null, resultStatus: 'insufficient', fetchedAt: null, contentBytes: 0, failureReason: null };
    try {
      const url = canonicalURL(value); diagnostics.requestedUrl = url; diagnostics.canonicalUrl = url;
      let record = await cache.get(key, url);
      if (record && now() - Date.parse(record.fetchedAt) < SOURCE_LIMITS.cacheTtlMs) diagnostics.cacheHit = true;
      else {
        const identity = sourceHash(key + url);
        if (!flights.has(identity)) flights.set(identity, (async () => {
          const result = await registry.get('public_url').discover(url, record);
          if (result.status === 304) {
            if (!record) throw new Error('source_fetch_failed');
            return { ...record, status: 304, fetchedAt: new Date(now()).toISOString() };
          }
          let parsed;
          try { parsed = parsePublicJob(result.text, result.type, result.url, parsers); }
          catch (error) { error.httpStatus = result.status; error.redirectCount = result.redirectCount; throw error; }
          return { parsed, url: result.url, status: result.status, redirectCount: result.redirectCount,
            etag: result.headers?.etag ?? null, lastModified: result.headers?.lastModified ?? null,
            contentHash: sourceHash(result.text), bytes: Buffer.byteLength(result.text), fetchedAt: new Date(now()).toISOString() };
        })().finally(() => flights.delete(identity)));
        record = await flights.get(identity); await cache.put(key, url, record);
      }
      Object.assign(diagnostics, { fetchStatus: 'success', httpStatus: record.status, redirectCount: record.redirectCount,
        canonicalUrl: canonicalURL(record.url), parser: record.parsed.parser, resultStatus: record.parsed.status,
        fetchedAt: record.fetchedAt, contentBytes: record.bytes });
      if (!record.parsed.job || record.parsed.status === 'insufficient') throw new Error('source_insufficient');
      for (const [token, item] of previews) if (!item.reading && item.expires < now()) previews.delete(token);
      const previewToken = randomUUID(), preview = { ...record.parsed.job, sourceUrl: record.url, parser: record.parsed.parser,
        resultStatus: record.parsed.status, previewToken };
      previews.set(previewToken, { key, preview, record, expires: now() + SOURCE_LIMITS.previewTtlMs });
      // Reuse the pool's identity check; a duplicate preview is read-only in the UI.
      let candidate;
      try { candidate=registry.get('public_url').normalize(preview,preview.parser==='JSON-LD'?'jsonld':preview.parser==='API'?'api':'html'); } catch { /* Incomplete identity stays editable until explicit save. */ }
      const existingId=candidate&&typeof store.discoveryDuplicates==='function'?(await store.discoveryDuplicates(key,[candidate]))[0]:null;
      if(existingId&&store.readJobOpportunity&&publicIdentityConflict(await store.readJobOpportunity(key,existingId),candidate)){previews.delete(previewToken);throw Error('source_identity_conflict');}
      return { preview:existingId?{...preview,existingId}:preview, diagnostics };
    } catch (error) {
      const reason = /^source_[a-z_]+$|^invalid_source_url$/.test(error.message) ? error.message : 'source_fetch_failed';
      diagnostics.failureReason = reason;
      if (Number.isInteger(error.redirectCount)) diagnostics.redirectCount = error.redirectCount;
      if (Number.isInteger(error.httpStatus)) diagnostics.httpStatus = error.httpStatus;
      return { preview: null, diagnostics, error: (SOURCE_MESSAGES[reason] ?? '无法访问这个公开岗位页面。') + ' 你仍可以手动粘贴岗位描述继续。' };
    }
  }
  const itemFrom=(key,input,aiSourceId)=>{
    if(!input||Object.keys(input).some(name=>!['previewToken','title','company','location'].includes(name)))throw Error('invalid_job_source');
    const entry=previews.get(input.previewToken);if(!entry||entry.key!==key||entry.expires<now())throw Error('source_preview_expired');
    const {preview,record}=entry;
    const changed={title:input.title??preview.title,company:input.company??preview.company,location:input.location??preview.location};
    let item;
    if(aiSourceId){
      const jobUrl=preview.noticeRow?preview.jobUrl:preview.sourceUrl;
      if(!jobUrl||preview.noticeRow&&canonicalURL(jobUrl)===canonicalURL(preview.sourceUrl))throw Error('source_insufficient');
      const end=preview.validThrough,expiry=Date.parse(/^\d{4}-\d\d-\d\d$/.test(end??'')?end+'T23:59:59.999+08:00':end);
      const recruitmentStatus=entry.publisherStatus??(Number.isFinite(expiry)&&expiry<now()?'expired':'unknown');
      item=normalizeJobOpportunity({...preview,...changed,sourceUrl:jobUrl,sourceName:'AI 检索',recruitmentStatus,lastVerifiedAt:record.fetchedAt},{sourceId:aiSourceId,sourceType:preview.parser==='JSON-LD'?'jsonld':preview.parser==='API'?'api':'html'});
    }else item=normalizePreview(preview,changed);
    // Missing source fields remain null; HTML/official-API proofs must also pass
    // the same persistence schema as JSON-LD, not merely the preview path.
    item.sourceDetails={parser:preview.parser,resultStatus:preview.resultStatus==='complete'?'structured':preview.resultStatus,
      publishedAt:preview.publishedAt??null,validThrough:preview.validThrough??null,applicantLocations:preview.applicantLocations??[],
      remote:preview.remote===true?true:null,jobUrl:preview.jobUrl??null,fetchedAt:record.fetchedAt,contentHash:record.contentHash};return item;
  };
  let recognizing=false;
  async function readPoster(image,options,loadImage){
    if(recognizing)throw Error('poster_busy');recognizing=true;
    try{return await posterOcr(loadImage?await loadImage():image,options);}finally{recognizing=false;}
  }
  let aiMediaQueue=Promise.resolve();
  function readMediaNotice(page,items,publication,signal){
    if(!items.length)return Promise.resolve(null);
    // Windows OCR is single-use. Queue AI media so parallel page reads do not drop posters.
    const task=aiMediaQueue.then(()=>{signal.throwIfAborted();return readMediaNoticeSerial(page,items,publication,signal);});
    aiMediaQueue=task.catch(()=>{});return task;
  }
  async function readMediaNoticeSerial(page,items,publication,signal){
    if(!items.length)return null;
    const bounded=AbortSignal.any([signal,AbortSignal.timeout(24000)]);
    const originHeading=plainText(page.text.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]??'').trim();
    const heading=/\u62db\u8058|\u6821\u62db|\u793e\u62db|recruitment|hiring/i;
    const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    for(const media of items){
      if(bounded.aborted)break;
      try{
        const text=(await readRecruitmentMedia(media,{signal:bounded,...posterTransport,ocr:(image,opts)=>readPoster(image,opts)})).slice(0,50000);
        signal.throwIfAborted();
        const cleaned=text.replace(/(?<=\p{Script=Han})[ \t]+(?=\p{Script=Han})/gu,'');
        const title=heading.test(originHeading)?originHeading:cleaned.split(/\r?\n/).slice(0,8).map(line=>line.trim()).find(line=>line.length>=6&&line.length<=120&&heading.test(line));
        if(!title)continue;
        const rendered='<h1>'+escape(title)+'</h1><article>'+escape(cleaned)+'</article>';
        const confirmed=recruitingNotice({...page,text:rendered},{},publication??articlePublication(rendered),{media:true});
        if(confirmed)return {...confirmed,mediaEvidence:true};
      }catch(error){signal.throwIfAborted();}
    }
    return null;
  }
  function verifiedPageClaim(html,claim,publishedAt){
    const collapse=value=>String(value??'').replace(/\s+/g,' ').trim();
    const title=collapse(claim.title),company=collapse(claim.company),quote=collapse(claim.quote);
    if(title.length<3||company.length<2||quote.length<24||/\u2026|(?:\.{3})/.test(quote)||!/(?:\u804c\u8d23|\u8981\u6c42|\u8d44\u683c|\u8d1f\u8d23|responsibilit|qualification|requirements)/i.test(quote))return null;
    const heading=[...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map(m=>collapse(plainText(m[1])));
    const body=collapse(plainText(html));
    if(heading.length!==1||!heading[0].includes(title)||heading[0].length>title.length+30||!body.includes(quote)||!body.includes(company))return null;
    // Source evidence stays verbatim; missing display fields are not filled from model guesses.
    const workLocations=readPublisherWorkLocations(html);
    return {title,company,location:workLocations.join(' / '),workLocations,description:quote,publishedAt:publishedAt??null,validThrough:null,applicantLocations:[],remote:null,jobUrl:null};
  }
  function recruitingNotice(page,notice,publishedAt,{media=false}={}){
    if(!/^(?:text\/html|application\/xhtml\+xml)/i.test(page.type))return null;
    const title=(notice.articleTitle||plainText(page.text.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1])||'').trim();
    if(title.length<6||title.length>200||!/(?:\u62db\u8058|\u6821\u62db|\u793e\u62db|recruitment|hiring)/i.test(title)||!media&&!/(?:\u516c\u544a|\u901a\u77e5|\u7b80\u7ae0|\u8ba1\u5212|\u5b89\u6392|announcement|notice|plan)/i.test(title))return null;
    const body=(notice.articleText||plainText(page.text)).replace(/\s+/g,' ').trim();
    const hasDetails=/(?:\u62a5\u540d(?:\u65f6\u95f4|\u65b9\u5f0f|\u6761\u4ef6|\u8981\u6c42)|\u62db\u8058(?:\u5bf9\u8c61|\u6761\u4ef6|\u65f6\u95f4|\u4eba\u6570|\u6d41\u7a0b|\u4eba\u5458)|\u6295\u9012(?:\u65f6\u95f4|\u65b9\u5f0f)|\u4e0d\u5c11\u4e8e|\u62df\u62db\u8058|application (?:period|deadline|process)|eligibility|planning to (?:hire|recruit))/i.test(body);
    return body.length>=45&&(hasDetails||media&&/(?:岗位职责|任职要求|应聘条件|job responsibilities|application requirements)/i.test(body))?{title,sourceUrl:page.url,publishedAt:publishedAt??null}:null;
  }
  function articlePublication(html){
    const values=[];
    for(const m of html.matchAll(/<(?:meta|time)\b[^>]{0,1200}>/gi)){
      const attributes=Object.fromEntries([...m[0].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(a=>[a[1].toLowerCase(),a[2]??a[3]]));
      const value=attributes.content??attributes.datetime;
      if(/^(article:published_time|datePublished|pubdate)$/i.test(attributes.property??attributes.name??attributes.itemprop??'')&&/^\d{4}-\d\d-\d\d(?:$|T)/.test(value??'')&&Number.isFinite(Date.parse(value)))values.push(new Date(value).toISOString());
    }
    if(values.length)return new Set(values).size===1?values[0]:null;
    // Some publishers expose the release date only as labelled text next to the title.
    const visible=plainText(html.replace(/<(\/?)header\b[^>]*>/gi,'<$1div>'));
    for(const [,year,month,day] of visible.matchAll(/(?:\u53d1\u5e03\u65f6\u95f4|\u53d1\u5e03\u65e5\u671f|\u53d1\u5e03\u4e8e)\s*[:\uff1a]?\s*(\d{4})\s*[-/.\u5e74]\s*(\d{1,2})\s*[-/.\u6708]\s*(\d{1,2})(?!\d)/g)){
      const stamp=year+'-'+month.padStart(2,'0')+'-'+day.padStart(2,'0'),time=Date.parse(stamp);
      if(Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===stamp)values.push(new Date(time).toISOString());
    }
    return new Set(values).size===1?values[0]:null;
  }
  async function saveAIPreviews(key,tokens,sourceId,signal,writeBudget=Infinity){
    if(!/^ai-source-[a-f0-9]{32}$/.test(sourceId))throw Error('invalid_discovery_source');
    const items=[],pending=[],seen=new Set();
    for(const previewToken of new Set(tokens)){
      const preview=previews.get(previewToken)?.preview;
      try{const item=itemFrom(key,{previewToken},sourceId);if(!seen.has(item.canonicalUrl)){seen.add(item.canonicalUrl);items.push(item);}else pending.push({kind:'duplicate',title:item.title,url:item.sourceUrl});}
      catch(error){if(!['source_insufficient','source_preview_expired','invalid_job_source'].includes(error.message))throw error;pending.push({kind:'pending',title:preview?.title??'',url:preview?.sourceUrl??null});}
    }
    return [...pending,...await store.saveAIJobSourceItems(key,items,signal,writeBudget)];
  }
  return { registry, inspect,inspectPage,inspectAIPage:(key,url,options)=>inspectPage(key,url,{...options,includePublishedAt:true}),saveAIPreviews,pageProgress,posterOcr:readPoster,readArticlePoster:(key,token,options)=>readPoster(null,options,()=>posters.imageFor(key,token,options.signal)),async saveBatch(key,input){
    if(!input||Object.keys(input).join()!=='previewTokens'||!Array.isArray(input.previewTokens)||!input.previewTokens.length||new Set(input.previewTokens).size!==input.previewTokens.length)throw Error('invalid_job_source');
    const items=input.previewTokens.map(previewToken=>itemFrom(key,{previewToken}));
    return {opportunities:await store.saveJobOpportunities(key,items,{affectedOnly:true}),selected:items.length};
  }, async save(key, input) {
    if (!input || Object.keys(input).some(name => !['previewToken','title','company','location'].includes(name))) throw new Error('invalid_job_source');
    const entry = previews.get(input.previewToken);
    if (!entry || entry.key !== key || entry.expires < now()) throw new Error('source_preview_expired');
    const item = itemFrom(key,input);
    const items = await store.saveJobOpportunities(key, [item], {affectedOnly:true});
    return { opportunities: items };
  } };
}
