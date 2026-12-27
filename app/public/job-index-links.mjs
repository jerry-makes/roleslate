// @ts-check
/**
 * @typedef {{listingOnly?:boolean, officialUrl?:string|null,siteUrl?:string|null,firstSeenAt?:string|null}} IndexRecord
 * @typedef {{indexRecord?:IndexRecord|null, ruyuejian?:IndexRecord|null}} IndexedJob
 */
// Jobs saved before external catalogs used a provider-specific metadata key.
/** @param {IndexedJob} item */
export const indexRecord=item=>item.indexRecord??item.ruyuejian;

/** @param {IndexRecord} job @param {string} name */
export function indexLinks(job,name){
  return /** @type {const} */ ([
    [job.listingOnly?'招聘官网列表':'招聘官网',job.officialUrl],
    [name+'详情',job.siteUrl]
  ]);
}
