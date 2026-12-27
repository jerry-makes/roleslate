// @ts-check
// Local 2023 recognition reference, modood/Administrative-divisions-of-China (WTFPL).
// Original job location is never rewritten; unknown fragments remain unknown.
import {
  GEOGRAPHY_PROVINCES, GEOGRAPHY_PLACES, normalizeGeographyText, canonicalProvince, canonicalCity,
  completeGeographyOptions, isMunicipality, isSpecialCity, provinceFragment
} from './geography-catalog.mjs';
export const provinces = GEOGRAPHY_PROVINCES;

/** @typedef {{raw:string, places:typeof GEOGRAPHY_PLACES, provinces:string[], national:boolean, remote:boolean}} Geography */
/** @type {Map<string, Geography>} */
const cache = new Map();

/** @param {string} raw @param {string} city */
function mentionsCity(raw,city) {
  if (raw.includes(city)) return true;
  const stem = city.endsWith('\u5e02') ? city.slice(0,-1) : isSpecialCity(city) ? city.slice(0,2) : '';
  return !!stem && new RegExp(stem+'(?![\u8def\u8857\u9053\u5df7\u53f7\u5f04\u697c\u5c42\u680b\u5ea7])').test(raw);
}

/** @param {unknown} value */
export function geography(value) {
  const original = String(value ?? '');
  const cached = cache.get(original);
  if (cached) return cached;
  const raw = normalizeGeographyText(original);
  const places = GEOGRAPHY_PLACES.filter(({city}) => mentionsCity(raw,city));
  const parts = raw.split(/[\s,\uff0c\u3001/\uff1b;|\uff08\uff09()\-]+/);
  const found = provinces.filter(p => !isMunicipality(p) && (raw.includes(p) || parts.includes(provinceFragment(p))));
  const result = {
    raw:original, places, provinces:[...new Set([...found, ...places.map(c=>c.province)])],
    national:/\u5168\u56fd|\u4e0d\u9650\u5730\u533a|\u5168\u56fd\u5404\u5730/.test(raw), remote:/\u8fdc\u7a0b|\u5c45\u5bb6|telecommute/i.test(raw)
  };
  if (cache.size >= 10000) cache.clear();
  cache.set(original, result);
  return result;
}

/** @param {{location?:string}} item @param {string} province @param {string} city */
export function locationMatches(item, province, city) {
  if (!province && !city) return true;
  province = canonicalProvince(province);
  city = canonicalCity(city, province);
  const geo = geography(item.location);
  return geo.national || ((!province || geo.provinces.includes(province))
    && (!city || geo.places.some(p=>p.city===city && (!province || p.province===province))));
}

/** @param {unknown} _rows */
export function geographyOptions(_rows,province=''){return completeGeographyOptions(province);}

/** @param {{source?:string, sourceUrl?:string|null}} item */
export function sourceCategory(item){
 const id=String(item.source??'');let host='';try{host=new URL(item.sourceUrl ?? '').hostname.toLowerCase();}catch{}
 if(['ncss-jobs','sichuan-public','gdrc-jobs','hust-campus','ustc-jobs'].includes(id)||/(^|\.)(ncss\.cn|sc91\.org\.cn|gdrc\.com|job\.hust\.edu\.cn|ustc\.edu\.cn)$/.test(host))return 'official';
 if(/(^|\.)(zhipin\.com|58\.com|liepin\.com|zhaopin\.com|51job\.com)$/.test(host))return 'software';
 if(/^(beisen|hotjob|moka|feishu|cmb)([_:-]|$)/.test(id)||/(^|\.)(zhiye\.com|hotjob\.cn|mokahr\.com)$/.test(host)||/\.jobs\.(feishu\.cn|f\.mioffice\.cn)$/.test(host)||host==='jobs.bytedance.com')return 'company';
 return 'other';
}
/** @param {unknown} value */
export function education(value){const s=String(value??'');if(/以下|不接受|不含/.test(s))return 'unknown';const match=/(博士|硕士|研究生|本科|学士|大专|专科|高中|中专|职高)/.exec(s);if(match){const term=match[1];return /博士/.test(term)?'doctor':/硕士|研究生/.test(term)?'master':/本科|学士/.test(term)?'bachelor':/大专|专科/.test(term)?'college':'school';}return /^(不限|不要求)$|学历不限|不限学历|无学历要求/.test(s)?'any':'unknown';}
/** @param {unknown} value */
export function experience(value){const s=String(value??'');if(/^(不限|不要求)$|经验不限|不限经验|无经验|无需(?:工作)?经验|应届|在校/.test(s))return 'entry';const n=Number(s.match(/(\d+(?:\.\d+)?)\s*(?:[-~至到]\s*\d+\s*)?年/)?.[1]);return !Number.isFinite(n)?'unknown':n===0?'entry':n<=3?'1-3':n<=5?'3-5':'5+';}
