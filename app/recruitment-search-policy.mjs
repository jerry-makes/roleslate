// New collection and follow-up reads only. Historical records retain their URLs and attribution.
const retiredDomains=['zhipin.com','zhaopin.com','51job.com','liepin.com','51job.com.cn','zhaopin.cn'];
export function retiredPlatform(url){
 try{const host=new URL(url).hostname.toLowerCase().replace(/\.$/,'');return retiredDomains.some(d=>host===d||host.endsWith('.'+d));}catch{return false;}
}
export function allowCollection(url){if(retiredPlatform(url))throw Error('source_policy_restricted');}
