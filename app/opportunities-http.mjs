// @ts-check
// Request types describe the fields read here. URL, payload and downstream
// service validation still apply to every untrusted input.
/** @typedef {import('../ui/opportunities-contract.ts').PoolJob} Job */
import { normalizeJobOpportunity, findDuplicateOpportunity } from './job-opportunities.mjs';
import {jobUserState} from './job-context.mjs';
import { recommendationReasons } from './opportunity-discovery.mjs';
import {inspectJobRisk} from './job-risk.mjs';
import {localPersonalScreening} from './job-personal-screening.mjs';
import {jobRiskGroup} from './job-pool.mjs';
import {queryPoolAnnouncements} from './pool-announcements.mjs';
import {CHECK_REASONS, createRecruitmentRecheck, recruitmentCheckSummary} from './recruitment-verification.mjs';

const recheckRecruitment=createRecruitmentRecheck();
/** @param {Job} job */
const presentJob=job=>job?{...job,recruitmentCheck:recruitmentCheckSummary(job)}:job;
/** @param {URLSearchParams} query */
function readCompactFacets(query){const enabled=query.get('compactFacets')==='1';query.delete('compactFacets');return enabled;}
/** @param {URLSearchParams} params */
function defaultRecruitmentScope(params){
  if(params.getAll('source').some(id=>id.trim())&&params.get('status')==='all'&&params.get('recruitmentStatus')==='all')return;
  if(!params.has('matchScope')&&!/** @type {(string | null)[]} */ (['saved','my_jobs']).includes(params.get('userState'))&&
     (params.getAll('recruitmentStatus').length===0||params.getAll('recruitmentStatus').length===1&&params.get('recruitmentStatus')==='all'))
    params.set('recruitmentStatus','open');
}

/** @param {import('../ui/opportunities-contract.ts').RequestContext} context */
export async function opportunitiesRequest({ request,response, key, store, readJson, sourceInspector, opportunityDiscovery, checkRecruitment=recheckRecruitment }) {
  const url = new URL(request.url, 'http://localhost'), path = url.pathname;
  /** @template T
   * @param {(signal:AbortSignal)=>T | Promise<T>} read */
  async function whileConnected(read,checkClosed=true){
    const controller=new AbortController(),abort=()=>controller.abort();
    response?.once('close',abort);if(checkClosed&&response?.destroyed)abort();
    try{return await read(controller.signal);}finally{response?.removeListener('close',abort);}
  }
  const readDiscovery=()=>store.readDiscoveryPreferences(key);
  /** @param {Job[]} items @param {import('../ui/opportunities-contract.ts').DiscoveryState} state */
  const jobRadar=(items,state)=>opportunityDiscovery?.reviewJobRadar(key,items,state);
  /** @param {import('../ui/opportunities-contract.ts').Listing} result */
  async function jobList(result){
    const {items}=result;
    const state=store.readListingPreferences
      ?await store.readListingPreferences(key,[...new Set(items.map(item=>item.source))])
      :await readDiscovery();
    const evidence=await jobRadar(items,state),jobs=items.map(presentJob);
    return {status:200,body:{...result,items:jobs,opportunities:jobs,...(evidence?{jobRadar:evidence}:{}),recommendationReasons:recommendationReasons(items,state.preferences)}};
  }
  const parts = path.slice('/api/profile/opportunities'.length).split('/').filter(Boolean);
  if (parts.length > 2) return { status: 404, body: { error: 'not_found' } };
  if(parts.length===1&&opportunityDiscovery?.jobSearch){
    const {jobSearch}=opportunityDiscovery;
    if(parts[0]==='index-search'){
      if(request.method==='GET')return {status:200,body:{source:await jobSearch.source(key)}};
      if(request.method==='POST'){
        const input=/** @type {import('../ui/opportunities-contract.ts').IndexRequest} */ (await readJson(request));
        return {status:200,body:await whileConnected(signal=>jobSearch.search(key,input,signal))};
      }
    }
    if(parts[0]==='index-save'&&request.method==='POST'){
      return {status:200,body:await jobSearch.save(key,/** @type {import('../ui/opportunities-contract.ts').SaveRequest} */ (await readJson(request)))};
    }
  }
  if(parts.length===1&&parts[0]==='announcements'&&request.method==='GET'){
    return {status:200,body:queryPoolAnnouncements(await readDiscovery(),url.searchParams)};
  }
  if(parts.length===1&&parts[0]==='announcements'&&request.method==='POST'){
    return {status:200,body:await store.saveSharedArticle(key,await readJson(request))};
  }
  if(parts.length===1&&parts[0]==='metrics'&&request.method==='GET'){
    const includeAnnouncements=url.searchParams.get('includeAnnouncements')==='1';
    url.searchParams.delete('includeAnnouncements');
    defaultRecruitmentScope(url.searchParams);
    const body=await store.queryJobOpportunities(key,url.searchParams,{metricsOnly:true,includeAnnouncements});
    return {status:200,body};
  }
  if(parts.length===1&&parts[0]==='companies'&&request.method==='GET'){
    const query=url.searchParams,view=query.get('companyView');
    defaultRecruitmentScope(query);
    if(view!==null){
      const companyKey=query.get('companyKey'),notice=query.get('announcement'),keyword=query.get('companyJobKeyword');
      const companyParams=['companyView','companyKey','announcement','companyJobKeyword'];
      if(!['summary','directory','jobs'].includes(view)||companyParams.some(name=>query.getAll(name).length>1)||
        (view!=='jobs'&&(companyKey!==null||notice!==null||keyword!==null))||
        (view==='jobs'&&(!companyKey?.trim()||companyKey.length>1000||/** @type {number} */ (notice?.length)>4000||/** @type {number} */ (keyword?.length)>200)))throw Error('invalid_opportunity_query');
      for(const name of companyParams)query.delete(name);
      query.set('poolMetric','company');
      const options=view==='directory'?{companyDirectory:true}:view==='summary'?{companySummary:true}:{companyJobs:{key:companyKey,notice,keyword:keyword?.trim()}};
      const compactFacets=view==='summary'&&readCompactFacets(query);
      const result=await whileConnected(signal=>store.queryCompanyOpportunities(key,query,{...options,compactFacets,signal}));
      if(result.unavailableAnnouncement)throw Error('invalid_opportunity_query');
      return {status:200,body:result};
    }
    return jobList(await store.queryCompanyOpportunities(key,url.searchParams));
  }
  if(parts.length===1&&parts[0]==='read-progress'&&request.method==='GET'){
    const id=url.searchParams.get('id');if([...url.searchParams.keys()].some(k=>k!=='id')||!id||!/^[a-f0-9-]{36}$/i.test(id))throw Error('invalid_job_source');
    return {status:200,body:{progress:sourceInspector.pageProgress(key,id)}};
  }
  if(parts.length===1&&parts[0]==='poster-text'&&request.method==='POST'){
    const input=/** @type {{image?:string,posterToken?:string}} */ (await readJson(request));
    const local=input&&Object.keys(input).join()==='image'&&typeof input.image==='string'&&input.image.length<=960000;
    const remote=input&&Object.keys(input).join()==='posterToken'&&typeof input.posterToken==='string'&&/^[a-f0-9-]{36}$/i.test(input.posterToken);
    if(!local&&!remote)throw Error('invalid_job_source');
    return whileConnected(async signal=>{
      try{return {status:200,body:{text:remote?await sourceInspector.readArticlePoster(key,input.posterToken,{signal}):await sourceInspector.posterOcr(input.image,{signal})}};}
      catch(error){return {status:200,body:{error:/** @type {Record<string,string>} */ ({poster_unavailable_link:'无法读取这张公开图片，可打开原公告或选择本地海报。',poster_unavailable:'本机没有可用的文字识别语言。',poster_busy:'上一张图片仍在识别，请稍后重试。'})[/** @type {Error} */ (error).message]??'未能识别图片文字，可重新选择图片或手动填写。'}};}
    },false);
  }
  if(parts.length===1&&parts[0]==='inspect-table'&&request.method==='POST'){
    const input=/** @type {import('../ui/opportunities-contract.ts').TableInput} */ (await readJson(request));
    if(!input||Object.keys(input).some(k=>!['url','text','format'].includes(k))||typeof input.url!=='string'||input.url.length>2000||typeof input.text!=='string'||!input.text.trim()||Buffer.byteLength(input.text)>512000||!['html','tsv'].includes(input.format))throw Error('invalid_job_source');
    return {status:200,body:await whileConnected(signal=>sourceInspector.inspectPage(key,input.url,{signal,copiedTable:input}),false)};
  }
  if(parts.length===1&&parts[0]==='inspect-page'&&request.method==='POST'){
    const input=/** @type {import('../ui/opportunities-contract.ts').PageInput} */ (await readJson(request));if(!input||Object.keys(input).some(k=>!['url','readId'].includes(k))||typeof input.url!=='string'||input.url.length>2000||input.readId!==undefined&&!/^[a-f0-9-]{36}$/i.test(input.readId))throw Error('invalid_job_source');
    return {status:200,body:await whileConnected(signal=>sourceInspector.inspectPage(key,input.url,{signal,readId:input.readId}),false)};
  }
  if(parts.length===1&&parts[0]==='save-previews'&&request.method==='POST')return {status:201,body:await sourceInspector.saveBatch(key,await readJson(request))};
  if (parts.length === 1 && parts[0] === 'compare' && request.method === 'GET') {
    if ([...url.searchParams.keys()].some(key => key !== 'id')) throw new Error('invalid_job_compare');
    const ids=url.searchParams.getAll('id');
    if(ids.length<2||ids.length>4||new Set(ids).size!==ids.length)throw new Error('invalid_job_compare');
    return {status:200, body:{jobs:await store.readJobComparison(key,ids)}};
  }
  if (parts.length === 1 && parts[0] === 'inspect-url' && request.method === 'POST') {
    const input = /** @type {import('../ui/opportunities-contract.ts').PageInput} */ (await readJson(request));
    if (!input || Object.keys(input).join() !== 'url' || typeof input.url !== 'string' || input.url.length > 2000) throw new Error('invalid_job_source');
    return { status: 200, body: await sourceInspector.inspect(key, input.url) };
  }
  if (parts.length === 1 && parts[0] === 'save-preview' && request.method === 'POST') return { status: 201,
    body: await sourceInspector.save(key, await readJson(request)) };
  if (!parts.length) {
    if (request.method === 'GET') {
      defaultRecruitmentScope(url.searchParams);
      const method=url.searchParams.get('poolMetric')==='recent'?'queryRecentOpportunities':'queryJobOpportunities';
      const compactFacets=readCompactFacets(url.searchParams);
      const result=await whileConnected(signal=>store[method](key,url.searchParams,{compactFacets,signal}));
      return jobList(result);
    }
    if (request.method === 'POST') {
      const item = normalizeJobOpportunity(/** @type {import('./opportunity-record.ts').RawOpening} */(await readJson(request)));
      const items = await store.saveJobOpportunities(key, [item], {affectedOnly:true});
      return { status: 201, body: { opportunity: findDuplicateOpportunity(items, item) ?? items.find(row => row.id === item.id) } };
    }
  }
  const [id, action] = parts;
  if (!id) return { status: 405, body: { error: 'invalid_opportunity_operation' } };
  // The context transaction checks the job before mutating it.
  if (action === 'context' && request.method === 'PATCH') {
    let input;
    try { input=await readJson(request); }
    catch (error) {
      if (!await store.readJobOpportunity(key,id)) throw new Error('job_opportunity_not_found');
      throw error;
    }
    return {status:200,body:{context:await store.editJobOpportunityContext(key,id,input)}};
  }
  if(action==='match-assessment'&&request.method==='GET'&&url.searchParams.has('matchScope')){
    return {status:200,body:{assessment:await store.readPoolMatchAssessment(key,url.searchParams,id)}};
  }
  const item = await store.readJobOpportunity(key,id);
  if (!item) throw new Error('job_opportunity_not_found');
  if(action==='recheck'&&request.method==='POST')return whileConnected(async signal=>{
    const observation=await checkRecruitment(item,{signal});
    if(observation.reason==='busy')return {status:429,body:{error:CHECK_REASONS.busy}};
    const opportunity=await store.updateRecruitmentVerification(key,id,observation,item,signal);
    return {status:200,body:{opportunity:presentJob(opportunity)}};
  });
  if(action==='plan' && request.method==='GET') {
    return {status:200,body:{plan:await store.readJobActionPlan(key,id)??
      {jobOpportunityId:id,nextAction:'NONE',checklist:[],dueDate:null,createdAt:null,updatedAt:null}}};
  }
  if(action==='plan' && request.method==='PATCH')return {status:200,body:{plan:await store.editJobActionPlan(key,id,await readJson(request))}};
  if (action === 'context' && request.method === 'GET') {
    const context=await store.readJobOpportunityContext(key,id)??{jobOpportunityId:id,tags:[],note:'',createdAt:null,updatedAt:null};
    return {status:200,body:{context:{...context,...jobUserState(item,context)}}};
  }
  if (!action && request.method === 'GET') {const risk=inspectJobRisk(item),state=await readDiscovery(),evidence=await jobRadar([item],state);
    return { status: 200, body: { opportunity: presentJob(item),matchAssessment:await store.readPoolMatchAssessment?.(key,url.searchParams,id),risk,riskGroup:jobRiskGroup(risk),...(evidence?{jobRadar:evidence[item.id]}:{}),
    personalScreening:localPersonalScreening(item,{preferences:state.preferences,profile:await store.read(key)}),
    riskHistory:item.contentHistory.map(revision=>({version:revision.version,risk:inspectJobRisk({...revision.content,id:item.id,contentVersion:revision.version,contentHash:revision.contentHash})})),
    pendingSourceRisk:item.pendingSourceUpdate?inspectJobRisk({...item.pendingSourceUpdate.content,id:item.id,contentHash:item.pendingSourceUpdate.contentHash}):null } };}
  if (!action && request.method === 'PATCH')return {status:200,body:{opportunity:presentJob(await store.updateJobOpportunity(key,id,await readJson(request)))}};
  if (!action && request.method === 'DELETE') {
    await store.deleteJobOpportunity(key, id); return { status: 200, body: { deleted: true } };
  }
  if (action === 'status' && request.method === 'POST') {
    const input = /** @type {{status:string}} */ (await readJson(request));
    if (!['saved','ignored'].includes(input.status)) throw new Error('invalid_opportunity_transition');
    return { status: 200, body: { opportunity: await store.editJobOpportunity(key, id, input.status) } };
  }
  if (action === 'convert' && request.method === 'POST') return { status: 200, body: {
    workspace: await store.convertJobOpportunity(key, id, /** @type {{useStoredContent?:boolean,confirmed?:boolean,jdText?:string}} */ (await readJson(request))) } };
  return { status: 405, body: { error: 'invalid_opportunity_operation' } };
}
