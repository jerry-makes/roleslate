// @ts-check
import {shortTitleMatch} from './job-title-search.mjs';
import {companyKey} from './job-pool-identity.mjs';
import {companyProvinces} from './job-company-view.mjs';
import {localPersonalScreening, poolScorer} from './job-personal-screening.mjs';

/**
 * @import Database, {Statement} from 'better-sqlite3'
 * @import {PoolOptions} from './job-pool.mjs'
 * @typedef {{sourceNames:Record<string,string>,companies:string[],locations:string[],
 *   tags:string[],sources:string[]}} FilterOptions
 */

/** @param {string} a @param {string} b */
const compare=(a,b)=>a<b?-1:a>b?1:0;

// total_changes sees writes on this handle. data_version sees commits by other handles.
/** @param {Database} db */
function createFilterReader(db){
 /** @type {{version:number,external:number,data:FilterOptions}|undefined} */
 let cache;
 /** @type {Statement<[],{value:number}>} */
 const changes=db.prepare('SELECT total_changes() value');
 /** @type {Statement<[],{data_version:number}>} */
 const dataVersion=db.prepare('PRAGMA data_version');
 return function globalOptions(){
  const version=/** @type {{value:number}} */ (changes.get()).value;
  const external=/** @type {{data_version:number}} */ (dataVersion.get()).data_version;
  if(cache?.version===version&&cache.external===external)return cache.data;

  /** @param {'company'|'location'} field */
  function distinct(field){
   /** @type {Statement<[],{value:string}>} */
   const query=db.prepare('SELECT DISTINCT '+field+' value FROM job_listing WHERE '+field+"!=''");
   return query.all().map(r=>r.value).sort(compare);
  }

  /** @type {Map<string,string>} */
  const tags=new Map();
  /** @type {Statement<[],{label:string,label_lower:string}>} */
  const labels=db.prepare('SELECT t.label,t.label_lower FROM job_tags t JOIN job_user_contexts c ON c.job_id=t.job_id ORDER BY c.seq,t.position');
  for(const row of labels.all()){
   if(!tags.has(row.label_lower))tags.set(row.label_lower,row.label);
  }
  /** @type {Statement<[],{source:string,source_type:string}>} */
  const pairs=db.prepare('SELECT DISTINCT source,source_type FROM job_listing');
  const sourcePairs=pairs.all();
  const sources=[...new Set(sourcePairs.flatMap(row=>[row.source,row.source_type]).filter(Boolean))].sort(compare);
  /** @type {Statement<[string,string],{source:string,source_name:string}>} */
  const latest=db.prepare('SELECT j.source,s.source_name FROM job_listing j JOIN job_search s ON s.job_id=j.id WHERE j.source=? AND j.seq=(SELECT max(seq) FROM job_listing WHERE source=?)');
  const latestSources=[...new Set(sourcePairs.map(row=>row.source))].flatMap(source=>latest.all(source,source));
  const data={
   sourceNames:Object.fromEntries(latestSources.map(r=>[r.source,r.source_name])),
   companies:distinct('company'),locations:distinct('location'),tags:[...tags.values()].sort(compare),sources
  };
  cache={version,external,data};
  return data;
 };
}

/** @param {Database} db */
export function createJobQuerySession(db){
 const globalOptions=createFilterReader(db);
 /** @type {PoolOptions} */
 let settings={};
 /** @type {ReturnType<typeof poolScorer>|undefined} */
 let score;

 db.function('pool_short_title_match',{deterministic:true},/** @param {string} title @param {string} q */ (title,q)=>Number(shortTitleMatch(title,q)));
 db.function('pool_compact_title',{deterministic:true},/** @param {string} title */ title=>title.normalize('NFKC').replace(/\s+/gu,'').toLowerCase());
 db.function('pool_title_reference',{deterministic:true},/** @param {string} title @param {string} ref */ (title,ref)=>Number(title.normalize('NFKC').toLowerCase().split(/[^a-z0-9_-]+/u).includes(ref)));
 db.function('pool_company_key',{deterministic:true},companyKey);
 db.aggregate('company_provinces',{start:()=>/** @type {Set<string>} */ (new Set()),step:(names,location)=>{
  for(const province of companyProvinces(location))names.add(province);
  return names;
 },result:names=>JSON.stringify([...names].sort(compare))});
 db.function('pool_personal',text=>localPersonalScreening(JSON.parse(text),settings).status);
 // Compile wishes lazily for this query only. The next request may have a different profile.
 db.function('pool_score',text=>(score??=poolScorer(settings))(JSON.parse(text)));
 db.function('pool_rank',id=>settings.rank?.get(id)??1e30);

 /** @param {PoolOptions} options */
 function begin(options){
  settings=options;
  score=undefined;
  return settings;
 }
 return {globalOptions,begin};
}
