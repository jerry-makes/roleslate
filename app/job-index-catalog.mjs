import {createHash} from 'node:crypto';
import {dirname,join} from 'node:path';
import {lstat} from 'node:fs/promises';
import {readCatalogFile} from './signed-source-catalog.mjs';
import {createJobIndex,approvedEndpoint} from './job-index-adapter.mjs';

// Separate from the release catalog and its cache. Only exact reviewed editions
// can supply a connector. A local file cannot choose a key, command or new host.
const approvedEditions=new Set([
  '0c168834dfd1bb56f0866e39e2217a758eba2c9f853ddfe7ad20ee7ca364fc51'
]);
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join()===keys;

export function verifiedJobIndex(catalog,transport){
  if(!exact(catalog,'entries,schemaVersion')||catalog.schemaVersion!==1||
    !Array.isArray(catalog.entries)||catalog.entries.length!==1||typeof transport!=='function')return null;
  const [entry]=catalog.entries;
  if(!exact(entry,'adapterId,endpoint,id,name,url')||!Object.values(entry).every(v=>typeof v==='string'))return null;
  const {adapterId,endpoint,id,name,url}=entry;
  if(adapterId!=='public_jobs_mcp_v1'||endpoint!==approvedEndpoint)return null;
  const canonical=JSON.stringify({entries:[{adapterId,endpoint,id,name,url}],schemaVersion:1});
  if(!approvedEditions.has(createHash('sha256').update(canonical).digest('hex')))return null;
  const source=Object.freeze({
    id,adapterId,name,sourceUrl:url,category:'公开招聘索引',sourceType:'api',
    searchOnly:true,defaultEnabled:false,
    coverage:'启用后，在岗位池输入关键词，按回车或点“搜索”才会查询。'
  });
  return {source,...createJobIndex({fetchMcp:transport})};
}

// Optional, display-only totals. The observed page is never fetched or exposed as a link.
// Missing or malformed statistics must not grant, disable or reconfigure the connector.
export function jobIndexStats(source,value,now=new Date()){
  if(!exact(value,'activeJobs,asOf,id,page,schemaVersion')||value.schemaVersion!==1||
    value.id!==source.id||!Number.isSafeInteger(value.activeJobs)||value.activeJobs<0||
    typeof value.asOf!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value.asOf)||typeof value.page!=='string')return null;
  const date=new Date(value.asOf+'T00:00:00+08:00');
  if(!Number.isFinite(+date)||date>now||new Date(+date+8*3600000).toISOString().slice(0,10)!==value.asOf)return null;
  try{
    const page=new URL(value.page);
    if(page.origin!==new URL(source.sourceUrl).origin||page.username||page.password||page.search||page.hash)return null;
  }catch{return null;}
  return {asOf:value.asOf,activeJobs:value.activeJobs};
}

async function readLocalData(file){
  try{
    if((await lstat(file)).isFile())return JSON.parse(await readCatalogFile(file,4096));
  }catch{/* The optional local edition is unavailable. */}
  return null;
}

export async function loadLocalJobIndex(file,transport){
  const index=verifiedJobIndex(await readLocalData(file),transport);
  if(!index)return null;
  const metadata=await readLocalData(join(dirname(file),'job-index-statistics.json'));
  const stats=jobIndexStats(index.source,metadata);
  // The optional display hint cannot declare, enable or redirect a provider.
  const display=await readLocalData(join(dirname(file),'job-index-display.json'));
  const pinned=exact(display,'defaultPinned,id,schemaVersion')&&display.schemaVersion===1&&
    display.id===index.source.id&&display.defaultPinned===true;
  index.source=Object.freeze({...index.source,...(stats?{searchStats:stats}:{}),...(pinned?{defaultPinned:true}:{})});
  return index;
}
