// @ts-check
/** @import {StoredOpportunity, Capture, MatchKey, RawOpening, JobAdapter, JobViewInput, Candidate} from './opportunity-record.ts' */
// Deterministic discovery core. No credentials, semantic actions or source fetching.
import { createHash, randomUUID } from 'node:crypto';
import { canonicalURL, sourceURL } from './job-source.mjs';
import { recruitmentCheckSummary, validateRecruitmentVerification } from './recruitment-verification.mjs';
import { JOB_POOL_CAPACITY } from './public/job-pool-capacity.mjs';

export const OPPORTUNITY_STATUSES = ['discovered', 'saved', 'ignored', 'converted'];
export const JOB_OPPORTUNITY_LIMIT = JOB_POOL_CAPACITY;
export const JOB_LOCATION_LIMIT = 2000;
export const RECRUITMENT_STATUSES = ['unknown', 'active', 'expired', 'closed', 'paused'];
export const PUBLISHER_RECRUITMENT_STATUSES = ['active','closed','paused','expired'];
export const JOBRADAR_SOURCE_ID = 'jobradar-local';
/** @param {{recruitmentStatus?:string, recruitmentVerification?:unknown, publisherAvailability?:{status?:string}|null}} item @returns {string} */
export function effectiveRecruitmentStatus(item) {
  const manual = item.recruitmentStatus ?? 'unknown';
  return item.recruitmentVerification ? recruitmentCheckSummary(item).status : manual !== 'unknown' ? manual : item.publisherAvailability?.status ?? 'unknown';
}
/** @type {(keyof Capture)[]} */
const contentFields = ['title','company','location','salary','education','experience','employmentType','description','requirements','rawContent','normalizedContent','source','sourceName','sourceType','sourceUrl','externalId'];
/** @type {Partial<Record<keyof Capture,number>>} */
const contentFieldLimits = {location:JOB_LOCATION_LIMIT,description:50000,requirements:50000,rawContent:100000,normalizedContent:100000,sourceUrl:2000};
const nullableFields = ['salary','education','experience','sourceUrl','externalId'];
/** @overload @param {Capture} item @returns {Required<Capture>} */
/** @overload @param {Partial<Capture>} item @returns {Partial<Capture>} */
/** @param {Partial<Capture>} item @returns {Partial<Capture>} */
export function opportunityContent(item) {
  return Object.fromEntries(contentFields.map(field => [
    field, item[field] ?? (field === 'sourceName' ? item.source : nullableFields.includes(field) ? null : '')
  ]));
}
/** @param {Partial<Capture>} item */
export const opportunityContentHash = item => createHash('sha256').update(JSON.stringify(opportunityContent(item))).digest('hex');
// Legacy rows keep their identity and original JD; fields absent at capture stay unknown.
/** @template {JobViewInput} T @param {T} item */
export function opportunityView(item) {
  const indexImport = item.source === JOBRADAR_SOURCE_ID;
  // Earlier index imports populated this field with their local receipt time.
  const importedVerification = indexImport && (item.recruitmentStatus == null || item.recruitmentStatus === 'unknown' ||
    !item.jobRadarObservation&&(item.lastVerifiedAt === item.fetchedAt || item.lastVerifiedAt === item.sourceDetails?.fetchedAt));
  return {...item, education:item.education??null, experience:item.experience??null,
    sourceName:item.sourceName??item.source, publishedAt:item.publishedAt??item.sourceDetails?.publishedAt??null,
    fetchedAt:item.fetchedAt??item.sourceDetails?.fetchedAt??null, lastVerifiedAt:importedVerification?null:item.lastVerifiedAt??null,
    recruitmentStatus:item.recruitmentStatus??'unknown', contentVersion:item.contentVersion??1,
    contentHash:item.contentHash??opportunityContentHash(item), contentHistory:item.contentHistory??[]};
}
/** @param {StoredOpportunity} previous @param {StoredOpportunity} incoming */
export function mergeOpportunityUpdate(previous, incoming, now = new Date().toISOString()) {
  const old=opportunityView(previous), next=opportunityView(incoming);
  const changed=old.contentHash!==opportunityContentHash(next);
  if (old.source === next.source && old.externalId === next.externalId && old.sourceUrl === next.sourceUrl) {
    if (next.publisherAvailability === undefined && old.publisherAvailability) next.publisherAvailability = old.publisherAvailability;
    if (next.recruitmentVerification === undefined && old.recruitmentVerification) next.recruitmentVerification = old.recruitmentVerification;
  } else {
    delete next.publisherAvailability;
    delete next.recruitmentVerification;
  }
  return validateJobOpportunity({...next,...(incoming.sourceDetails===undefined&&old.sourceDetails?{sourceDetails:old.sourceDetails}:{}),id:old.id,discoveredAt:old.discoveredAt,status:old.status,metadata:old.metadata,
    contentVersion:old.contentVersion+(changed?1:0),contentHash:opportunityContentHash(next),
    contentHistory:changed?[...old.contentHistory,{version:old.contentVersion,contentHash:old.contentHash,
      recordedAt:old.updatedAt,content:opportunityContent(old)}]:old.contentHistory,
    updatedAt:now});
}
const sourceTypes = ['manual', 'jsonld', 'api', 'html'];
/** @param {unknown} value */
const text = (value, limit = 200) => {
  if (value == null) return '';
  if (typeof value !== 'string' || value.length > limit) throw new Error('invalid_job_opportunity');
  return value.trim();
};
/** @param {RawOpening} raw */
export function normalizeJobOpportunity(raw, { sourceId = 'manual', sourceType = 'manual', now = new Date().toISOString() } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !sourceTypes.includes(sourceType)) throw new Error('invalid_job_source');
  const title = text(raw.title ?? raw['职位名称']), company = text(raw.company ?? raw.employer ?? raw['公司']);
  const description = text(raw.description ?? raw['岗位描述'], 50000), requirements = text(raw.requirements ?? raw['岗位要求'], 50000);
  const normalizedContent = [description, requirements].filter(Boolean).join('\n\n');
  const url = text(raw.sourceUrl ?? raw.url, 2000);
  /** @type {StoredOpportunity} */
  const result = { id: randomUUID(), title, company, location: text(raw.location ?? raw['地点'], JOB_LOCATION_LIMIT),
    employmentType: text(raw.employmentType ?? raw['岗位类型'], 100), salary: text(raw.salary, 200) || null,
    description, requirements, source: text(sourceId, 100), sourceType,
    sourceUrl: url ? sourceURL(url).href : null, canonicalUrl: url ? canonicalURL(url) : null,
    externalId: text(raw.externalId ?? raw.source_external_id) || null,
    ...(sourceId===NOTICE_ROW_SOURCE?{noticeRowKey:raw.noticeRowKey}:{}),
    discoveredAt: now, updatedAt: now, status: 'discovered',
    rawContent: text(raw.rawContent ?? normalizedContent, 100000), normalizedContent, metadata: {},
    education:text(raw.education)||null, experience:text(raw.experience)||null,
    sourceName:text(raw.sourceName)||sourceId, publishedAt:raw.publishedAt??null,
    fetchedAt:raw.fetchedAt??null,lastVerifiedAt:raw.lastVerifiedAt??null,
    ...(sourceId!==JOBRADAR_SOURCE_ID&&raw.sourceUpdatedAt?{sourceUpdatedAt:raw.sourceUpdatedAt}:{}),
    ...(sourceId===JOBRADAR_SOURCE_ID&&raw.jobRadarObservation?{jobRadarObservation:raw.jobRadarObservation}:{}),
    ...(raw.detailState?{detailState:raw.detailState}:{}),
    recruitmentStatus:raw.recruitmentStatus??'unknown',contentVersion:1,contentHistory:[] };
  result.contentHash=opportunityContentHash(result);
  return validateJobOpportunity(result);
}
/** @template {StoredOpportunity} T @param {T} item @returns {T} */
export function validateJobOpportunity(item) {
  if(item?.source===NOTICE_ROW_SOURCE&&!/^[a-f0-9]{64}$/.test(item.noticeRowKey??''))throw Error('invalid_job_opportunity');
  if(item?.jobRadarObservation!==undefined){
    const observation=item.jobRadarObservation;
    if(item.source!==JOBRADAR_SOURCE_ID||!observation||
       Object.keys(observation).sort().join()!=='jobId,lastSeenAt,sourceId,textObservedAt'||
       !/** @type {const} */(['jobId','sourceId']).every(key=>typeof observation[key]==='string'&&observation[key].length>0&&observation[key].length<=200)||
       typeof observation.lastSeenAt!=='string'||!Number.isFinite(Date.parse(observation.lastSeenAt))||
       observation.textObservedAt!==null&&(typeof observation.textObservedAt!=='string'||!Number.isFinite(Date.parse(observation.textObservedAt))))throw Error('invalid_job_opportunity');
  }
  if (item?.recruitmentVerification !== undefined) validateRecruitmentVerification(item.recruitmentVerification);
  if (item?.publisherAvailability !== undefined) {
    const availability = item.publisherAvailability;
    if (!availability || Object.keys(availability).sort().join() !== 'checkedAt,status' || !item.externalId || !item.sourceUrl ||
        !PUBLISHER_RECRUITMENT_STATUSES.includes(availability.status) || typeof availability.checkedAt !== 'string' ||
        !Number.isFinite(Date.parse(availability.checkedAt))) throw Error('invalid_job_opportunity');
  }
  if(item?.detailState!==undefined&&!['detail_complete','detail_incomplete','detail_unavailable'].includes(item.detailState))throw Error('invalid_job_opportunity');
  if(item?.sourceUpdatedAt!=null&&(typeof item.sourceUpdatedAt!=='string'||!Number.isFinite(Date.parse(item.sourceUpdatedAt))))throw Error('invalid_job_opportunity');
  if(item?.pendingSourceUpdate){
    const pending=item.pendingSourceUpdate;
    if(!pending.content||pending.contentHash!==opportunityContentHash(pending.content)||!Number.isFinite(Date.parse(pending.seenAt)))throw Error('invalid_job_opportunity');
    normalizeJobOpportunity(pending.content,{sourceId:pending.content.source,sourceType:pending.content.sourceType});
  }
  if(item?.discoverySourceHash!==undefined&&!/^[a-f0-9]{64}$/.test(item.discoverySourceHash))throw Error('invalid_job_opportunity');
  if(item?.recruitmentStatus!==undefined&&!RECRUITMENT_STATUSES.includes(item.recruitmentStatus))throw new Error('invalid_job_opportunity');
  for(const field of /** @type {const} */(['education','experience','sourceName']))if(item?.[field]!=null)text(item[field]);
  for(const field of /** @type {const} */(['publishedAt','fetchedAt','lastVerifiedAt']))if(item?.[field]!=null&&
    (typeof item[field]!=='string'||!Number.isFinite(Date.parse(item[field]))))throw new Error('invalid_job_opportunity');
  if(item&&['contentVersion','contentHash','contentHistory'].some(field=>field in item)){
    if(!Number.isSafeInteger(item.contentVersion)||/** @type {number} */(item.contentVersion)<1||item.contentHash!==opportunityContentHash(item)||
      !Array.isArray(item.contentHistory)||item.contentHistory.length!==/** @type {number} */(item.contentVersion)-1||item.contentHistory.length>1000)throw new Error('invalid_job_opportunity');
    item.contentHistory.forEach((revision,index)=>{
      if(revision.version!==index+1||typeof revision.recordedAt!=='string'||!Number.isFinite(Date.parse(revision.recordedAt))||!revision.content||
        Object.keys(revision.content).sort().join()!==[...contentFields].sort().join()||
        revision.contentHash!==opportunityContentHash(revision.content))throw new Error('invalid_job_opportunity');
      for(const field of contentFields)if(revision.content[field]!==null)text(revision.content[field],contentFieldLimits[field]??200);
      const content=revision.content;
      if(!text(content.title)||typeof content.company!=='string'||(content.sourceType!=='manual'&&!text(content.company))||!sourceTypes.includes(content.sourceType)||
        content.normalizedContent!==[content.description,content.requirements].filter(Boolean).join('\n\n')||
        (!content.sourceUrl&&content.sourceType!=='manual'))throw new Error('invalid_job_opportunity');
      if(content.sourceUrl)sourceURL(content.sourceUrl);
    });
  }
  if (item?.sourceDetails != null) {
    const details = item.sourceDetails;
    if (typeof details !== 'object' || Array.isArray(details) ||
        Object.keys(details).sort().join() !== ['parser','resultStatus','publishedAt','validThrough','applicantLocations','remote','jobUrl','fetchedAt','contentHash'].sort().join() ||
        !['JSON-LD','HTML','API'].includes(details.parser) || !['structured','partial'].includes(details.resultStatus) ||
        !Array.isArray(details.applicantLocations) || details.applicantLocations.length > 30 || details.applicantLocations.some(place => typeof place !== 'string' || place.length > 200) ||
        ![true,null].includes(details.remote) || !Number.isFinite(Date.parse(details.fetchedAt)) || !/^[a-f0-9]{64}$/.test(details.contentHash) ||
        [details.publishedAt, details.validThrough].some(value => value !== null && (typeof value !== 'string' || !Number.isFinite(Date.parse(value))))) throw new Error('invalid_job_opportunity');
    if (details.jobUrl !== null) sourceURL(details.jobUrl);
  }
  if (!item || typeof item !== 'object' || Array.isArray(item) || typeof item.id !== 'string' || !/^[a-f0-9-]{36}$/.test(item.id) ||
      !text(item.title) || typeof item.company !== 'string' || typeof item.normalizedContent !== 'string' ||
      (item.sourceType !== 'manual' && (!text(item.company) || !text(item.normalizedContent, 100000))) ||
      !OPPORTUNITY_STATUSES.includes(item.status) || !sourceTypes.includes(item.sourceType) || !text(item.source, 100) ||
      !Number.isFinite(Date.parse(item.discoveredAt)) || !Number.isFinite(Date.parse(item.updatedAt))) throw new Error('invalid_job_opportunity');
  // Manual capture can be incomplete; unknown facts remain empty rather than invented.
  text(item.company);text(item.normalizedContent,100000);
  for (const name of /** @type {const} */(['location', 'employmentType', 'description', 'requirements', 'rawContent'])) {
    if (typeof item[name] !== 'string') throw new Error('invalid_job_opportunity');
    text(item[name], contentFieldLimits[name]??200);
  }
  if (item.normalizedContent !== [item.description, item.requirements].filter(Boolean).join('\n\n')) throw new Error('invalid_job_opportunity');
  if (item.sourceUrl ? canonicalURL(item.sourceUrl) !== item.canonicalUrl&&!(item.sourceUrl.startsWith('https://app.mokahr.com/')&&item.canonicalUrl===canonicalURL(item.sourceUrl.split('#')[0])) : item.canonicalUrl !== null) throw new Error('invalid_job_opportunity');
  if (item.sourceType !== 'manual' && !item.sourceUrl) throw new Error('invalid_job_source');
  for (const name of /** @type {const} */(['salary','externalId'])) if (item[name] !== null) {
    if (typeof item[name] !== 'string') throw new Error('invalid_job_opportunity');
    text(item[name]);
  }
  if (!item.metadata || Array.isArray(item.metadata) || typeof item.metadata !== 'object' ||
      Object.keys(item.metadata).some(name => name !== 'workspaceId') ||
      item.metadata.workspaceId != null && (typeof item.metadata.workspaceId !== 'string' || !/^[A-Za-z0-9_-]+$/.test(item.metadata.workspaceId))) throw new Error('invalid_job_opportunity');
  if ((item.status === 'converted') !== !!item.metadata.workspaceId) throw new Error('invalid_job_opportunity');
  return item;
}
/** @param {StoredOpportunity[]} items */
export function validateJobOpportunities(items) {
  if (!Array.isArray(items) || items.length > JOB_OPPORTUNITY_LIMIT || new Set(items.map(item => item?.id)).size !== items.length) throw new Error('invalid_job_opportunity');
  for (const item of items) validateJobOpportunity(item);
  return items;
}
/** @param {StoredOpportunity} item @param {string} status @param {string} [workspaceId] */
export function transitionJobOpportunity(item, status, workspaceId) {
  validateJobOpportunity(item);
  /** @type {Record<string,string[]>} */
  const allowed = { discovered: ['saved','ignored','converted'], saved: ['ignored','converted'], ignored: ['saved'], converted: [] };
  if (status !== item.status && !allowed[item.status].includes(status)) throw new Error('invalid_opportunity_transition');
  return validateJobOpportunity({ ...item, status, updatedAt: new Date().toISOString(),
    metadata: status === 'converted' ? { workspaceId: workspaceId ?? item.metadata.workspaceId } : {} });
}
/** @param {MatchKey} item @returns {string|null} */
const identityHash = item => item.company && item.title && item.location ? createHash('sha256')
  .update(JSON.stringify([item.company, item.title, item.location])).digest('hex') : null;
export const NOTICE_ROW_SOURCE = 'public_notice_row';
/** @param {MatchKey|null} previous @param {MatchKey} incoming */
export function publicIdentityConflict(previous,incoming){
  return Boolean(previous && incoming.source==='public_url' && (previous.source===incoming.source || previous.canonicalUrl===incoming.canonicalUrl) && (
    previous.source===incoming.source && previous.externalId && incoming.externalId && previous.externalId!==incoming.externalId ||
    previous.company && incoming.company && previous.company!==incoming.company));
}
/**
 * @template {MatchKey} T
 * @param {MatchKey} item
 * @param {Candidate<T>} external
 * @param {Candidate<T>} canonical
 * @param {Candidate<T>} fallback
 */
export function selectPublicDuplicate(item,external,canonical,fallback){
  if(external&&canonical&&external.id!==canonical.id)throw Error('source_identity_conflict');
  if(external||canonical)return /** @type {T} */(external||canonical);
  // Different published job IDs at different URLs can legitimately share all display fields.
  if(fallback&&fallback.source===item.source&&fallback.externalId&&item.externalId&&fallback.externalId!==item.externalId&&fallback.canonicalUrl!==item.canonicalUrl)return null;
  return fallback||null;
}
/** @template {MatchKey} T @param {T[]} items @param {MatchKey} item */
export function findDuplicateOpportunity(items, item) {
  if(item.source===NOTICE_ROW_SOURCE)return items.find(row=>row.source===NOTICE_ROW_SOURCE && row.canonicalUrl===item.canonicalUrl && row.noticeRowKey===item.noticeRowKey)||null;
  if(item.source==='public_url'){
    const ext=item.externalId&&items.find(row=>row.source===item.source&&row.externalId===item.externalId);
    const url=item.canonicalUrl&&items.find(row=>row.source!==NOTICE_ROW_SOURCE&&row.canonicalUrl===item.canonicalUrl);
    const hash=identityHash(item);
    return selectPublicDuplicate(item,ext,url,!ext&&!url&&hash&&items.find(row=>row.source!==NOTICE_ROW_SOURCE&&identityHash(row)===hash));
  }
  return (item.externalId && items.find(row => row.source === item.source && row.externalId === item.externalId)) ||
    (item.canonicalUrl && items.find(row => row.source!==NOTICE_ROW_SOURCE && row.canonicalUrl === item.canonicalUrl)) ||
    (identityHash(item) && items.find(row => row.source!==NOTICE_ROW_SOURCE && identityHash(row) === identityHash(item))) || null;
}
/** @param {StoredOpportunity[]} existing @param {StoredOpportunity[]} incoming */
export function mergeJobOpportunities(existing, incoming) {
  const items = structuredClone(validateJobOpportunities(existing));
  for (const item of incoming) {
    validateJobOpportunity(item);
    const old = findDuplicateOpportunity(items, item);
    if (publicIdentityConflict(old,item)) throw Error('source_identity_conflict');
    if (old) items[items.indexOf(old)] = mergeOpportunityUpdate(old,item);
    else items.push(structuredClone(item));
  }
  return validateJobOpportunities(items);
}
// Future adapters supply discover / normalize / validate; no enrichment/model routing is implemented.
/** @param {RawOpening[]} [rows] @returns {JobAdapter} */
export function createMockJobSourceAdapter(rows = []) {
  return { sourceId: 'mock', sourceType: 'api',
    async discover() { return structuredClone(rows); },
    normalize(raw) { return normalizeJobOpportunity(raw, this); },
    validate: validateJobOpportunity };
}
/** @template R @param {{saveJobOpportunities:(key:string,items:StoredOpportunity[],options:{affectedOnly:true})=>Promise<R>}} store */
export function createJobDiscoveryService(store) {
  return {
    /** @param {string} key @param {JobAdapter} adapter */
    async discover(key, adapter) {
      if (!adapter || !text(adapter.sourceId, 100) || !sourceTypes.includes(adapter.sourceType) ||
          /** @type {const} */(['discover','normalize','validate']).some(name => typeof adapter[name] !== 'function')) throw new Error('invalid_job_source');
      const rows = await adapter.discover();
      if (!Array.isArray(rows) || rows.length > 500) throw new Error('invalid_job_source');
      const items = rows.map(raw => adapter.validate(adapter.normalize(raw)));
      return store.saveJobOpportunities(key, items, {affectedOnly:true});
    }
  };
}
