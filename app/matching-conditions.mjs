// @ts-check
/**
 * @import {SelectionCriteria,Screen} from './matching-contract.ts'
 * @typedef {Screen & {company?:string,salary?:string|null,recruitmentStatus?:string}} FilterJob
 */
import {keywordTerms,matchingKeywordCount} from './matching-keywords.mjs';
import {geography} from './pool-facets.mjs';
import {canonicalCity,GEOGRAPHY_REGIONS,normalizeGeographyText} from './geography-catalog.mjs';
/** @param {unknown} v */
export const list=v=>Array.isArray(v)&&v.every(s=>typeof s==='string'&&s.trim()&&s.length<=200);
/** @param {Partial<SelectionCriteria>} [input] @returns {SelectionCriteria} */
export function matchingCriteria(input={}){
  const fields=/** @type {const} */(['cities','employmentTypes','excludeCompanies','requiredKeywords','excludeKeywords','preferredCities','preferredRoles']);
  if(!input||Array.isArray(input)||Object.keys(input).some(k=>![...fields,'scope','educationLevel','experienceYears','minimumSalary','excludeExpired'].includes(k)))throw Error('match_invalid_criteria');
  const c=/** @type {SelectionCriteria} */({scope:input.scope??'all'});if(!['all','saved','followed'].includes(c.scope))throw Error('match_invalid_criteria');for(const k of fields){c[k]=input[k]??[];if(!list(c[k]))throw Error('match_invalid_criteria');c[k]=[...new Set(c[k].map(v=>v.trim()))];}
  for(const k of /** @type {const} */(['educationLevel','experienceYears','minimumSalary'])){c[k]=input[k]??null;if(c[k]!==null&&(!Number.isFinite(c[k])||c[k]<0||(k==='educationLevel'&&(!Number.isInteger(c[k])||c[k]>5))))throw Error('match_invalid_criteria');}
  c.excludeExpired=input.excludeExpired!==false;return c;
}
/** @param {string | undefined | null} value */
export const companyName=value=>(value??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
/** @param {string} s @param {readonly string[]} a */
const contains=(s,a)=>a.some(v=>s.toLowerCase().includes(v.toLowerCase()));
/** @param {string|null|undefined} s */
const education=s=>s&&(/博士/.test(s)?5:/硕士|研究生/.test(s)?4:/本科/.test(s)?3:/大专|专科/.test(s)?2:/高中|中专/.test(s)?1:null);
// Province-only alternatives cannot establish a particular city except in a municipality.
/** @type {Map<string,Set<string>>} */
const cityProvinces=new Map();
/** @type {Map<string,string>} */
const provinceNames=new Map();
for(const {province,shortName,cities} of GEOGRAPHY_REGIONS){
  provinceNames.set(province,province);
  provinceNames.set(shortName,province);
  for(const city of cities){
    if(!cityProvinces.has(city))cityProvinces.set(city,new Set());
    /** @type {Set<string>} */(cityProvinces.get(city)).add(province);
  }
}
for(const [aliases,province] of Object.entries({
  京:'北京市',津:'天津市',沪:'上海市',渝:'重庆市',冀:'河北省',晋:'山西省',辽:'辽宁省',吉:'吉林省',黑:'黑龙江省',
  苏:'江苏省',浙:'浙江省',皖:'安徽省',闽:'福建省',赣:'江西省',鲁:'山东省',豫:'河南省',鄂:'湖北省',湘:'湖南省',
  粤:'广东省',桂:'广西壮族自治区',琼:'海南省',川蜀:'四川省',贵黔:'贵州省',云滇:'云南省',藏:'西藏自治区',
  陕秦:'陕西省',甘陇:'甘肃省',青:'青海省',宁:'宁夏回族自治区',新:'新疆维吾尔自治区',蒙:'内蒙古自治区',
  港:'香港特别行政区',澳:'澳门特别行政区',台:'台湾省'
}))for(const alias of aliases)provinceNames.set(alias,province);

/** @param {string[]} parts */
function severalWorkLocations(parts){
  if(parts.length<2)return false;
  const cities=/** @type {Set<string>} */(new Set()),provinces=/** @type {Set<string>} */(new Set()),districts=/** @type {Set<string>} */(new Set());
  for(const token of parts){
    const explicitDistrict=token.match(/市([\p{Script=Han}]{2,12}[区县])$/u);
    if(explicitDistrict)districts.add(explicitDistrict[1]);
    const province=provinceNames.get(token);
    if(province){
      provinces.add(province);
      if(cityProvinces.has(province))cities.add(province);
      continue;
    }
    // Only count a second explicitly identifiable place. A district, street or unknown fragment isn't another city.
    const city=canonicalCity(token);
    if(cityProvinces.has(city)){cities.add(city);continue;}
    const places=geography(token).places.filter(p=>token.startsWith(p.city)||token.startsWith(p.province+p.city));
    if(places.length===1)cities.add(places[0].city);
  }
  if(cities.size>1||provinces.size>1||cities.size===1&&districts.size>1)return true;
  const [city]=cities,[province]=provinces;
  return Boolean(city&&province&&!/** @type {Set<string>} */(cityProvinces.get(city)).has(province));
}
/** @param {string} token */
function splitListedPlaces(token){
  const places=[];
  let start=0;
  for(const join of token.matchAll(/[和与及]/g)){
    const left=token.slice(start,join.index);
    // A conjunction inside a place name (e.g. 呼和浩特) does not separate workplaces.
    if(!provinceNames.has(left)&&!cityProvinces.has(canonicalCity(left)))continue;
    places.push(left);
    start=join.index+1;
  }
  places.push(token.slice(start));
  return places;
}
/** @param {FilterJob} job @param {string[]} cities */
function matchLocation(job,cities){
  const raw=normalizeGeographyText(job.location).trim(),geo=geography(raw);
  const alternatives=raw.replace(/^(?:(?:工作|办公|上班)(?:地点|地址|城市|地)|地点|地址|城市)\s*[:：]\s*/,'').split(/[\s,，、/；;|+／（）()]+|或|以及/).filter(Boolean).flatMap(splitListedPlaces);
  if(/全国(?!路|街|巷)|不限地区/.test(raw)||/多地|多个(?:工作)?(?:地点|城市)/.test(raw)||severalWorkLocations(alternatives))return 'mismatch';
  if(!raw||/未知|不限/.test(raw))return 'unknown';
  const targets=cities.map(city=>canonicalCity(provinceNames.get(city)?.endsWith('市')?provinceNames.get(city):city));
  const selectedProvinces=/** @type {string[]} */(cities.map(name=>provinceNames.get(name)).filter(p=>p&&!cityProvinces.has(p)));
  if(selectedProvinces.some(p=>geo.provinces.includes(p)||alternatives.some(part=>provinceNames.get(part)===p)))return 'match';
  if(targets.some((city,i)=>city==='远程'?geo.remote:cityProvinces.has(city)?geo.places.some(place=>place.city===city):!provinceNames.has(cities[i])&&contains(raw,[cities[i]])))return 'match';
  const provinces=alternatives.map(token=>provinceNames.get(token));
  if(provinces.some(Boolean)){
    if(provinces.some(p=>p&&targets.includes(p)))return 'match';
    if(geo.remote||targets.some((city,i)=>!cityProvinces.has(city)&&!provinceNames.has(cities[i])))return 'unknown';
    if(provinces.some(p=>p&&targets.some(city=>cityProvinces.get(city)?.has(p))))return 'unknown';
    if(alternatives.every((token,i)=>provinces[i]||cityProvinces.has(canonicalCity(token))))return 'mismatch';
    return 'unknown';
  }
  return geo.places.length&&!geo.remote?'mismatch':'unknown';
}
/** @param {FilterJob} job @param {SelectionCriteria} c @param {ReadonlySet<string>} excludedNames */
export function hardFilter(job,c,excludedNames,required=keywordTerms(c.requiredKeywords)){
  const reasons=[],unknowns=[];
  if(c.cities.length){
    const match=matchLocation(job,c.cities);
    if(match==='unknown')unknowns.push('城市待核实');
    if(match==='mismatch')reasons.push('城市不符');
  }
  for(const [field,values,label]of /** @type {const} */([['employmentType',c.employmentTypes,'用工类型']]))if(values.length){if(!job[field]||/未知|不限|全国|多地/.test(job[field]))unknowns.push(label+'待核实');else if(!contains(job[field],values))reasons.push(label+'不符');}
  if(excludedNames.size&&excludedNames.has(companyName(job.company)))reasons.push('排除公司');
  if(c.excludeKeywords.length&&contains(job.normalizedContent+' '+job.title,c.excludeKeywords))reasons.push('排除关键词');
  if(required.length===1){const content=job.normalizedContent;if(!content)unknowns.push('岗位描述缺失');else if(!matchingKeywordCount(job,required))reasons.push('缺少必含关键词');}
  if(c.educationLevel!==null){const required=education(job.education);if(required===null)unknowns.push('学历要求待核实');else if(/** @type {number} */(required)>c.educationLevel)reasons.push('学历要求不符');}
  if(c.experienceYears!==null){const match=job.experience?.match(/(\d+(?:\.\d+)?)\s*(?:[-~至]\s*\d+\s*)?年/);if(!match&&!/不限|无需|无经验|应届/.test(job.experience??''))unknowns.push('经验要求待核实');else if(match&&Number(match[1])>c.experienceYears)reasons.push('经验要求不符');}
  if(c.minimumSalary!==null){const m=job.salary?.match(/(\d+(?:\.\d+)?)\s*(?:[-~至]\s*(\d+(?:\.\d+)?))?\s*([kK千万元])\s*(?:\/|每)?\s*(月|年)?/);if(!m||!m[4])unknowns.push('月薪范围待核实');else{const amount=Number(m[2]??m[1])*({k:1000,K:1000,千:1000,万:10000,元:1}[/** @type {"k"|"K"|"千"|"万"|"元"} */(m[3])])/(m[4]==='年'?12:1);if(amount<c.minimumSalary)reasons.push('薪资上限低于底线');}}
  if(c.excludeExpired&&/** @type {(string|undefined)[]} */(['expired','closed']).includes(job.recruitmentStatus))reasons.push('招聘已结束');
  return {reasons,unknowns};
}
