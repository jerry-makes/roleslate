import {GEOGRAPHY_REGIONS,normalizeGeographyText} from './geography-catalog.mjs';
import {jobScopeReason} from './ai-job-search-scope.mjs';

export function validSearchFilters(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||
    Object.keys(value).some(k=>!['mode','deadlineDays','city','province'].includes(k)))return false;
 const {mode='all',deadlineDays=0,province='',city=''}=value;
 if(!['all','any'].includes(mode)||!Number.isSafeInteger(deadlineDays)||deadlineDays<0||
    typeof city!=='string'||typeof province!=='string')return false;
 return (!province&&!city)||GEOGRAPHY_REGIONS.some(r=>(!province||r.province===province)&&(!city||r.cities.includes(city)));
}
export function searchFilters(value={},recentDays=0){
 if(!validSearchFilters(value)||!Number.isSafeInteger(recentDays)||recentDays<0)throw Error('invalid_discovery_search');
 return (value.deadlineDays||value.city||value.province||recentDays)?{...value,recentDays}:null;
}
function inRegion(item,{city,province}){
 if(city)return !jobScopeReason({city},item);
 const region=GEOGRAPHY_REGIONS.find(r=>r.province===province);
 if(!region||item.remote||!item.location)return false;
 if(region.cities.some(c=>!jobScopeReason({city:c},item)))return true;
 const loc=normalizeGeographyText(item.location).trim();
 return (loc===province||loc===region.shortName)&&!item.workLocations?.some(v=>![province,region.shortName].includes(v));
}
const day=86400000;
export function verifiedMatch(filters,item,now){
 if(!filters)return true;
 const tests=[];
 if(filters.recentDays){
  const published=Date.parse(item.publishedAt);
  tests.push(Number.isFinite(published)&&published<=now&&now-published<=filters.recentDays*day);
 }
 if(filters.deadlineDays){
  const raw=item.validThrough,expires=Date.parse(/^\d{4}-\d\d-\d\d$/.test(raw??'')?raw+'T23:59:59.999+08:00':raw);
  tests.push(Number.isFinite(expires)&&expires>=now&&expires-now<=filters.deadlineDays*day);
 }
 if(filters.city||filters.province)tests.push(inRegion(item,filters));
 return !tests.length||(filters.mode==='any'?tests.some(Boolean):tests.every(Boolean));
}
