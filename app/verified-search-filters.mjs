// @ts-check
/** @typedef {import('../ui/src/gear-contract').SearchFilters} Filters */
/** @typedef {{location?:string,remote?:boolean,workLocations?:string[],country?:string,company?:string,title?:string,publishedAt?:string,validThrough?:string}} Evidence */
import {GEOGRAPHY_REGIONS,normalizeGeographyText} from './geography-catalog.mjs';
import {jobScopeReason} from './ai-job-search-scope.mjs';

/** @param {unknown} value @returns {value is Filters} */
export function validSearchFilters(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||
    Object.keys(value).some(k=>!['mode','deadlineDays','city','province'].includes(k)))return false;
 const {mode='all',deadlineDays=0,province='',city=''}=/** @type {Filters} */(value);
 if(!['all','any'].includes(mode)||!Number.isSafeInteger(deadlineDays)||deadlineDays<0||
    typeof city!=='string'||typeof province!=='string')return false;
 return (!province&&!city)||GEOGRAPHY_REGIONS.some(r=>(!province||r.province===province)&&(!city||r.cities.includes(city)));
}
/** @param {unknown} [value] */
export function searchFilters(value={},recentDays=0){
 if(!validSearchFilters(value)||!Number.isSafeInteger(recentDays)||recentDays<0)throw Error('invalid_discovery_search');
 return (value.deadlineDays||value.city||value.province||recentDays)?{...value,recentDays}:null;
}
/** @param {Evidence} item @param {Filters} where */
function inRegion(item,{city,province}){
 if(city)return !jobScopeReason({city},item);
 const region=GEOGRAPHY_REGIONS.find(r=>r.province===province);
 if(!region||item.remote||!item.location)return false;
 if(region.cities.some(c=>!jobScopeReason({city:c},item)))return true;
 const loc=normalizeGeographyText(item.location).trim();
 return (loc===province||loc===region.shortName)&&!item.workLocations?.some(v=>![province,region.shortName].includes(v));
}
const day=86400000;
/** @param {(Filters & {recentDays?:number})|null} filters @param {Evidence} item @param {number} now */
export function verifiedMatch(filters,item,now){
 if(!filters)return true;
 const tests=[];
 if(filters.recentDays){
  const published=Date.parse(/** @type {string} */(item.publishedAt));
  tests.push(Number.isFinite(published)&&published<=now&&now-published<=filters.recentDays*day);
 }
 if(filters.deadlineDays){
  const raw=/** @type {string} */(item.validThrough),expires=Date.parse(/^\d{4}-\d\d-\d\d$/.test(raw??'')?raw+'T23:59:59.999+08:00':raw);
  tests.push(Number.isFinite(expires)&&expires>=now&&expires-now<=filters.deadlineDays*day);
 }
 if(filters.city||filters.province)tests.push(inRegion(item,filters));
 return !tests.length||(filters.mode==='any'?tests.some(Boolean):tests.every(Boolean));
}
