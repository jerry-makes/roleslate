// Local 2023 recognition reference, modood/Administrative-divisions-of-China (WTFPL).
// Original job location is never rewritten; unknown fragments remain unknown.
import {GEOGRAPHY_PROVINCES,GEOGRAPHY_PLACES,normalizeGeographyText,canonicalProvince,canonicalCity,completeGeographyOptions} from './geography-catalog.mjs';
const municipalities=new Set(['北京市','天津市','上海市','重庆市']);
export const provinces=GEOGRAPHY_PROVINCES;
const aliases={'内蒙古自治区':'内蒙古','广西壮族自治区':'广西','西藏自治区':'西藏','宁夏回族自治区':'宁夏','新疆维吾尔自治区':'新疆'};
const cities=GEOGRAPHY_PLACES;
const cache=new Map();
export function geography(value){
 const original=String(value??''),raw=normalizeGeographyText(original);if(cache.has(original))return cache.get(original);const places=cities.filter(c=>raw.includes(c.city)||c.city.endsWith('市')&&new RegExp(c.city.slice(0,-1)+'(?![路街道巷号弄楼层栋座])').test(raw)||['香港特别行政区','澳门特别行政区'].includes(c.city)&&new RegExp(c.city.slice(0,2)+'(?![路街道巷号弄楼层栋座])').test(raw));
 const found=provinces.filter(p=>!municipalities.has(p)&&(raw.includes(p)||raw.split(/[\s,，、/；;|（）()\-]+/).includes(aliases[p]??p.replace(/省$/,''))));
 const result={raw:original,places,provinces:[...new Set([...found,...places.map(c=>c.province)])],national:/全国|不限地区|全国各地/.test(raw),remote:/远程|居家|telecommute/i.test(raw)};if(cache.size>=10000)cache.clear();cache.set(original,result);return result;
}
export function locationMatches(item,province,city){if(!province&&!city)return true;province=canonicalProvince(province);city=canonicalCity(city,province);const geo=geography(item.location);return geo.national||((!province||geo.provinces.includes(province))&&(!city||geo.places.some(p=>p.city===city&&(!province||p.province===province))));}
export function geographyOptions(_rows,province=''){return completeGeographyOptions(province);}
export function sourceCategory(item){
 const id=String(item.source??'');let host='';try{host=new URL(item.sourceUrl).hostname.toLowerCase();}catch{}
 if(['ncss-jobs','sichuan-public','gdrc-jobs','hust-campus','ustc-jobs'].includes(id)||/(^|\.)(ncss\.cn|sc91\.org\.cn|gdrc\.com|job\.hust\.edu\.cn|ustc\.edu\.cn)$/.test(host))return 'official';
 if(/(^|\.)(zhipin\.com|58\.com|liepin\.com|zhaopin\.com|51job\.com)$/.test(host))return 'software';
 if(/^(beisen|hotjob|moka|feishu|cmb)([_:-]|$)/.test(id)||/(^|\.)(zhiye\.com|hotjob\.cn|mokahr\.com)$/.test(host)||/\.jobs\.(feishu\.cn|f\.mioffice\.cn)$/.test(host)||host==='jobs.bytedance.com')return 'company';
 return 'other';
}
export function education(value){const s=String(value??'');if(/以下|不接受|不含/.test(s))return 'unknown';const match=/(博士|硕士|研究生|本科|学士|大专|专科|高中|中专|职高)/.exec(s);if(match){const term=match[1];return /博士/.test(term)?'doctor':/硕士|研究生/.test(term)?'master':/本科|学士/.test(term)?'bachelor':/大专|专科/.test(term)?'college':'school';}return /^(不限|不要求)$|学历不限|不限学历|无学历要求/.test(s)?'any':'unknown';}
export function experience(value){const s=String(value??'');if(/^(不限|不要求)$|经验不限|不限经验|无经验|无需(?:工作)?经验|应届|在校/.test(s))return 'entry';const n=Number(s.match(/(\d+(?:\.\d+)?)\s*(?:[-~至到]\s*\d+\s*)?年/)?.[1]);return !Number.isFinite(n)?'unknown':n===0?'entry':n<=3?'1-3':n<=5?'3-5':'5+';}
