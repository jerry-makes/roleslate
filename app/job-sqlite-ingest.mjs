// @ts-check
import {canonicalURL} from './job-source.mjs';
import {indexRecord} from './public/job-index-links.mjs';
import {cleanJobLinks,identifiesOpening} from './job-index-adapter.mjs';
import {validateJobOpportunity,JOB_OPPORTUNITY_LIMIT,opportunityView,mergeOpportunityUpdate,opportunityContent,PUBLISHER_RECRUITMENT_STATUSES,JOBRADAR_SOURCE_ID,NOTICE_ROW_SOURCE,publicIdentityConflict,selectPublicDuplicate} from './job-opportunities.mjs';
import {inspectJobRisk} from './job-risk.mjs';
import {jobUserState} from './job-context.mjs';
/**
 * @import Database from 'better-sqlite3'
 * @import {StoredOpportunity} from './opportunity-record'
 * @import {IndexRecord,IndexedJob} from './public/job-index-links.mjs'
 * @import {JobContext} from '../ui/src/career-contract'
 * @typedef {StoredOpportunity & IndexedJob & {discoveryRisk?:ReturnType<typeof inspectJobRisk>}} Opening
 * @typedef {Opening & {externalId:string,contentHash:string,fetchedAt:string}} Discovery
 * @typedef {Pick<Opening,'source'|'externalId'|'sourceUrl'|'sourceType'> & {canonicalUrl?:string|null}} PublisherLink
 * @typedef {Pick<Discovery,'source'|'externalId'|'sourceUrl'> & {status:string,checkedAt:string}} Observation
 * @typedef {{imported:string[],updated:string[],unchanged:string[],conflicts:string[],protected:string[],
 *   capacitySkipped?:number,processedJobs?:number}} SyncResult
 * @typedef {{get:(id:string)=>Opening|null,put:(item:Opening)=>void,limit:number,
 *   context:(id:string)=>JobContext|null,all:(table:'job_opportunities')=>Opening[],
 *   identity:(item:Opening)=>string|null, saveDiscoveryRow:(value:Opening,old?:Opening)=>void}} IngestPorts
 */

/** @param {unknown} row @returns {Opening|null} */
const parsed=row=>row?JSON.parse(/** @type {{body:string}} */ (row).body):null;
const publisherUuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
/** @param {PublisherLink} item */
function stablePublisherLink(item){
 if(item.sourceType!=='api'||!item.externalId||!item.sourceUrl)return null;
 const indexed=item.source===JOBRADAR_SOURCE_ID;
 if(!indexed&&!/^(?:hotjob:|moka_public:|beisen_api:)/.test(item.source))return null;
 try{
  const canonical=item.canonicalUrl??canonicalURL(item.sourceUrl),url=new URL(canonical);
  if(url.protocol!=='https:'||url.port||url.username||url.password)return null;
  const beisenId=url.searchParams.get('jobAdId');
  if(/^[a-z0-9-]+\.zhiye\.com$/i.test(url.hostname)&&/^\/(?:campus|social|intern)\/detail$/i.test(url.pathname)&&
     publisherUuid.test(beisenId??'')&&(indexed||item.source===`beisen_api:${url.hostname.split('.')[0]}`&&item.externalId===beisenId))return canonical;
  const site=/^\/(campus|social)-recruitment\/([a-z0-9-]+)\/(\d+)\/?$/i.exec(url.pathname),mokaId=url.hash.startsWith('#/job/')?url.hash.slice(6):'';
  if(url.hostname==='app.mokahr.com'&&site&&publisherUuid.test(mokaId)&&
     (indexed||item.source===`moka_public:${site[1]}-${site[2]}-${site[3]}`&&item.externalId===mokaId))return canonical;
  const suite=/^\/(SU[a-f0-9]{24})\/pb\/posDetail\.html$/i.exec(url.pathname),postId=url.searchParams.get('postId');
  if(/^[a-z0-9-]+\.hotjob\.cn$/i.test(url.hostname)&&suite&&/^[a-f0-9]{24}$/i.test(postId??'')&&
     (indexed||item.source.startsWith('hotjob:')&&item.externalId.startsWith(`${suite[1]}:${postId}:`)))return canonical;
 }catch{ /* Unverified or unrecognized original links cannot identify a role. */ }
 return null;
}

/** @param {Database} db @param {IngestPorts} ports */
export function createJobIngest(db,{get,put,context,all,identity,saveDiscoveryRow,limit}){
  const count=()=>/** @type {{n:number}} */ (db.prepare('SELECT count(*) n FROM job_opportunities').get()).n;
  const byExternal=db.prepare('SELECT body FROM job_opportunities WHERE source=? AND external_id=? ORDER BY seq LIMIT 1'),byCanonical=db.prepare("SELECT body FROM job_opportunities WHERE canonical=? AND source<>'public_notice_row' ORDER BY seq LIMIT 1"),byIdentity=db.prepare("SELECT body FROM job_opportunities WHERE identity_hash=? AND source<>'public_notice_row' ORDER BY seq LIMIT 1");
  const byPublisherLink=db.prepare(`SELECT body FROM job_opportunities WHERE canonical=? AND external_id=? AND company=? AND location=?
    AND json_extract(body,'$.sourceUrl')=? AND json_extract(body,'$.title')=? ORDER BY seq LIMIT 1`);
  const byMirrorLink=db.prepare('SELECT body FROM job_opportunities WHERE canonical=? AND source_type=\'api\' AND (source=?)=? ORDER BY seq');
  /** @param {PublisherLink} item */
  const mirror=item=>{
   const canonical=stablePublisherLink(item);
   if(!canonical)return null;
   for(const row of byMirrorLink.iterate(canonical,JOBRADAR_SOURCE_ID,Number(item.source!==JOBRADAR_SOURCE_ID))){
    const candidate=/** @type {Opening} */ (parsed(row));if(stablePublisherLink(candidate)===canonical)return candidate;
   }
   return null;
  };
  const byNoticeRow=db.prepare("SELECT body FROM job_opportunities WHERE source=? AND canonical=? AND json_extract(body,'$.noticeRowKey')=? LIMIT 1");
  /** @param {Opening} item */
  const duplicate=item=>{
    if(indexRecord(item))return parsed(byExternal.get(item.source,item.externalId))||indexAlias(item);
    if(item.source===NOTICE_ROW_SOURCE)return parsed(byNoticeRow.get(item.source,item.canonicalUrl,item.noticeRowKey));
    const ext=item.externalId&&byExternal.get(item.source,item.externalId);
    if(ext&&item.source!=='public_url')return parsed(ext);
    const url=item.canonicalUrl&&byCanonical.get(item.canonicalUrl);
    const hash=!ext&&!url&&identity(item), fallback=hash&&byIdentity.get(hash);
    return item.source==='public_url'?selectPublicDuplicate(item,parsed(ext),parsed(url),parsed(fallback)):parsed(url||fallback);
  };
  /** @param {Opening[]} items @param {{affectedOnly?:boolean}} [options] */
  function insert(items,{affectedOnly=false}={}){
   if(!Array.isArray(items)||items.length>limit||new Set(items.map(item=>item.id)).size!==items.length)throw new Error('invalid_job_opportunity');
   const affected=new Set();for(const item of items){validateJobOpportunity(item);if(item.status!=='discovered')throw new Error('invalid_job_opportunity');const old=duplicate(item);if(publicIdentityConflict(/** @type {Opening|null} */ (old),item))throw Error('source_identity_conflict');if(!old&&get(item.id))throw new Error('invalid_job_opportunity');const value=old?mergeOpportunityUpdate(old,item):item;put(value);affected.add(value.id);}
   if(count()>limit)throw new Error('job_capacity_limit');
   return affectedOnly?[...affected].map(get):all('job_opportunities');
  }
  const insertMany=db.transaction(insert);
  // A general company listing must not merge distinct jobs with similar names.
  /** @param {Opening} item */
  const indexAlias=item=>{
   const entry=indexRecord(item),links=cleanJobLinks(item.externalId,entry?.officialUrl,entry?.siteUrl);
   if(!links)throw Error('invalid_job_opportunity');
   const direct=links.officialUrl&&!/** @type {IndexRecord} */ (entry).listingOnly&&identifiesOpening(item.canonicalUrl);
   return (direct&&parsed(byCanonical.get(item.canonicalUrl)))||
     (links.siteUrl&&parsed(byCanonical.get(canonicalURL(links.siteUrl))));
  };
  /** @param {Opening[]} items */
  function importMissing(items){
   if(!Array.isArray(items)||items.length>100)throw new Error('invalid_job_opportunity');
   const imported=[],existing=[],skipped=[];
   const available=Math.max(0,limit-count());
   for(const item of items){
    validateJobOpportunity(item);if(item.status!=='discovered')throw new Error('invalid_job_opportunity');
    const old=duplicate(item);
    if(old){existing.push(old.id);continue;}
    if(get(item.id))throw new Error('invalid_job_opportunity');
    if(imported.length>=available){skipped.push(item.id);continue;}
    put(item);imported.push(item.id);
   }
   if(skipped.length===items.length&&skipped.length)throw new Error('job_capacity_limit');
   return skipped.length?{imported,existing,skipped}:{imported,existing};
  }
  const importNew=db.transaction(importMissing);

  /** @param {Discovery[]} items @param {Observation[]} [publisherStatuses]
   * @param {number} [maxImported] @param {{employer:string}} [migration] */
  function synchronize(items,publisherStatuses=[],maxImported=Infinity,migration=undefined){
   if(!Array.isArray(items)||items.length>500||!Array.isArray(publisherStatuses)||publisherStatuses.length>500)throw Error('invalid_job_opportunity');
   /** @type {SyncResult} */
   const result={imported:[],updated:[],unchanged:[],conflicts:[],protected:[]};
   /** @param {Opening} value @param {Opening} [old] */
   const save=(value,old)=>saveDiscoveryRow({...value,discoveryRisk:inspectJobRisk(value)},old);
   const available=Math.max(0,limit-count());
   let processed=0,capacitySkipped=0;
   for(const item of items){
    if(result.imported.length>=maxImported)break;
    processed++;
    validateJobOpportunity(item);if(item.status!=='discovered'||!item.externalId)throw Error('invalid_job_opportunity');
    // A shared link alone is insufficient because one announcement can contain several jobs.
    const old=parsed(byExternal.get(item.source,item.externalId));
    if(indexRecord(item)){
     const alias=indexAlias(item);
     if(!old&&alias){result.unchanged.push(alias.id);continue;}
     if(old&&(old.company!==item.company||alias&&alias.id!==old.id)){
      result.conflicts.push(old.id);continue;
     }
     // A pre-existing hand import can include a full description. Never downgrade it.
     if(old&&!old.discoverySourceHash){
      result.unchanged.push(old.id);continue;
     }
    }
    if(migration){
     const shadow=item.canonicalUrl&&parsed(byCanonical.get(item.canonicalUrl));
     if((shadow&&shadow.id!==old?.id)||(old&&(old.company!==item.company||old.title!==item.title||old.location!==item.location))||migration.employer!==item.company){
      result.conflicts.push(old?.id??(/** @type {Opening|null} */ (shadow))?.id??item.id);continue;
     }
    }
    if(!old){
     const alias=item.canonicalUrl&&parsed(byPublisherLink.get(item.canonicalUrl,item.externalId,item.company,item.location,item.sourceUrl,item.title))||mirror(item);
     if(alias){result.unchanged.push(alias.id);continue;}
     if(get(item.id))throw Error('invalid_job_opportunity');
     if(result.imported.length>=available){capacitySkipped++;continue;}
     save({...item,discoverySourceHash:item.contentHash});result.imported.push(item.id);continue;
    }
    const previous=opportunityView(old);
    const user=jobUserState(previous,context(old.id));
    if(previous.contentHash!==item.contentHash&&(user.favorite||user.inMyJobs||previous.metadata.workspaceId)&&!(migration&&previous.discoverySourceHash===previous.contentHash)){
     save({...previous,pendingSourceUpdate:{content:opportunityContent(item),contentHash:item.contentHash,seenAt:item.fetchedAt},fetchedAt:item.fetchedAt});result.protected.push(old.id);continue;
    }
    if(previous.contentHash!==item.contentHash&&previous.discoverySourceHash!==previous.contentHash){result.conflicts.push(old.id);continue;}
    const next={...mergeOpportunityUpdate(previous,item),discoverySourceHash:item.contentHash,recruitmentStatus:previous.recruitmentStatus};
    if((item.source===JOBRADAR_SOURCE_ID||previous.recruitmentStatus!=='unknown')&&previous.sourceUrl===item.sourceUrl)next.lastVerifiedAt=previous.lastVerifiedAt;
    if(indexRecord(item)){
     next.publishedAt??=previous.publishedAt;
     /** @type {IndexRecord} */ (indexRecord(/** @type {Opening} */ (next))).firstSeenAt??=indexRecord(previous)?.firstSeenAt;
    }
    const sameDeadline=(previous.sourceDetails?.validThrough??null)===(next.sourceDetails?.validThrough??null);
    save(next,old);result[previous.contentHash===item.contentHash&&sameDeadline?'unchanged':'updated'].push(old.id);
   }
   const alreadyChanged=new Set([...result.imported,...result.updated]);
   const statusChanges=new Set();
   for(const observation of publisherStatuses){
    const {source,externalId,sourceUrl,status,checkedAt}=observation;
    if(typeof source!=='string'||typeof externalId!=='string'||typeof sourceUrl!=='string'||
        !PUBLISHER_RECRUITMENT_STATUSES.includes(status)||typeof checkedAt!=='string'||!Number.isFinite(Date.parse(checkedAt)))throw Error('invalid_job_opportunity');
    const direct=parsed(byExternal.get(source,externalId));
    const item=direct?.sourceUrl===sourceUrl?direct:!direct?mirror({source,externalId,sourceUrl,sourceType:'api'}):null;
    if(!item||Date.parse(/** @type {string} */ (item.publisherAvailability?.checkedAt))>=Date.parse(checkedAt))continue;
    const changed=item.publisherAvailability?.status!==status;
    const updated={...item,publisherAvailability:{status,checkedAt}};
    if(changed){
     save(updated,item);
     if(!alreadyChanged.has(item.id))statusChanges.add(item.id);
    }else saveDiscoveryRow(updated,item);
   }
   result.updated.push(...statusChanges);
   result.unchanged=result.unchanged.filter(id=>!statusChanges.has(id));
   if(capacitySkipped)result.capacitySkipped=capacitySkipped;
   if(processed<items.length)result.processedJobs=processed;
   if(count()>limit)throw Error('job_capacity_limit');
   return result;
  }
  const syncDiscovery=db.transaction(synchronize);

  return {insertMany,duplicate,importNew,syncDiscovery};
}
