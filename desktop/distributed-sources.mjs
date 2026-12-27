// @ts-check
/**
 * @typedef {import('../app/discovery-contract.ts').RegisteredSource} Registered
 * @typedef {Pick<Registered,'adapterId'|'sourceUrl'|'name'|'enabled'>} Entry
 * @typedef {{editDiscoverySources(key:string, edit:(rows:Registered[])=>Registered[]):Promise<unknown>}} DirectoryStore
 */
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {readFile} from 'node:fs/promises';
import {atomicJson,readJson} from './settings.mjs';
import {newDiscoverySource,DISCOVERY_LIMITS,validateDiscoverySources} from '../app/discovery-source.mjs';

/** @param {Pick<Entry,'adapterId'|'sourceUrl'>} row */
const identity=row=>row.adapterId+'\n'+row.sourceUrl;
/** @param {{version:number,sources:Entry[]}} bundle @returns {Registered[]} */
export function validateDistributedSources(bundle,now=new Date().toISOString()){
 if(bundle?.version!==1||Object.keys(bundle).sort().join()!=='sources,version'||!Array.isArray(bundle.sources)||bundle.sources.length>DISCOVERY_LIMITS.sources)throw Error('invalid_distributed_sources');
 const ids=new Set();
 return bundle.sources.map(entry=>{
  if(!entry||Object.keys(entry).sort().join()!=='adapterId,enabled,name,sourceUrl'||typeof entry.enabled!=='boolean'||typeof entry.name!=='string'||/[\u0000-\u001f]/u.test(entry.name))throw Error('invalid_distributed_source');
  const url=new URL(entry.sourceUrl);
  if(url.protocol!=='https:'||url.port||url.search||url.hash||url.username||url.password||
    !/^[-a-z0-9]+\.(?:zhiye\.com|hotjob\.cn)$/u.test(url.hostname))throw Error('invalid_distributed_source');
  const row=newDiscoverySource(url.href,entry.name,now,true);
  if(row.adapterId!==entry.adapterId||row.sourceUrl!==url.href||ids.has(identity(row)))throw Error('invalid_distributed_source');
  ids.add(identity(row));
  // The snapshot contains only previously verified public adapter entrances.
  return {...row,enabled:entry.enabled,verification:{status:'verified',checkedAt:null,reason:null,sampleJobs:0}};
 });
}

/** @param {{store:DirectoryStore,key:string,settingsDirectory:string,file:string}} options */
export async function installDistributedSources({store,key,settingsDirectory,file}){
 let raw;
 try{raw=await readFile(file);}catch(error){if((/** @type {NodeJS.ErrnoException} */(error)).code==='ENOENT')return 0;throw error;}
 if(raw.byteLength>512*1024)throw Error('invalid_distributed_sources');
 const digest=createHash('sha256').update(raw).digest('hex'),marker=join(settingsDirectory,'distributed-job-sources-v1.json');
 if((/** @type {{digest?:unknown}|null} */(await readJson(marker,null)))?.digest===digest)return 0;
 const incoming=validateDistributedSources(JSON.parse(raw.toString('utf8')));
 let added=0;
 await store.editDiscoverySources(key,rows=>{
  const known=new Set(rows.map(identity));
  const available=DISCOVERY_LIMITS.sources-rows.filter(row=>!row.removedAt).length;
  const additions=incoming.filter(row=>!known.has(identity(row))).slice(0,Math.max(0,available));
  added=additions.length;
  return validateDiscoverySources([...rows,...additions]);
 });
 await atomicJson(marker,{digest});
 return added;
}
