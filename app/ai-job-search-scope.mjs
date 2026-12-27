// @ts-check
import {GEOGRAPHY_PLACES,GEOGRAPHY_REGIONS,normalizeGeographyText} from './geography-catalog.mjs';

/** @type {Map<string,string>} */
const cities=new Map();
for(const {city} of GEOGRAPHY_PLACES){
 cities.set(city,city);
 if(city.endsWith('市'))cities.set(city.slice(0,-1),city);
}
const english=new Map(Object.entries({
 hangzhou:'杭州市',ningbo:'宁波市',wenzhou:'温州市',shanghai:'上海市',beijing:'北京市',
 shenzhen:'深圳市',guangzhou:'广州市',suzhou:'苏州市',nanjing:'南京市',chengdu:'成都市',
 wuhan:'武汉市',chongqing:'重庆市',tianjin:'天津市',qingdao:'青岛市',xiamen:'厦门市',
 hefei:'合肥市',changsha:'长沙市',nantong:'南通市',dalian:'大连市',harbin:'哈尔滨市',
 xuzhou:'徐州市',xian:'西安市',zhengzhou:'郑州市',jinan:'济南市',shenyang:'沈阳市',
 dongguan:'东莞市',foshan:'佛山市',wuxi:'无锡市',fuzhou:'福州市',kunming:'昆明市',
}));
const provinceOf=new Map(GEOGRAPHY_PLACES.map(({province,city})=>[city,province]));
const provinceAliases=GEOGRAPHY_REGIONS.flatMap(r=>[r.province,r.shortName]).filter(p=>!cities.has(p));
/** @param {string[]} words */
const patterns=words=>words.sort((a,b)=>b.length-a.length).join('|');
const cityPattern=patterns([...cities.keys(),...[...english.keys()].map(a=>'\\b'+a+'\\b')]);
const qualifiers=/(?:仅限|只限|限定|只找|仅找|只看|仅看|只要|仅要|只搜索|仅搜索|只搜|仅搜|仅在|只在|仅|只)\s*(?:在\s*)?(?:(?:办公地点|工作地点|办公地|工作地|地点|城市)\s*(?:明确为|必须在|必须是|位于|在|为|是|[:：])?\s*)?|(?:办公地点|工作地点|办公地|工作地|地点|城市)\s*(?:明确为|必须在|必须是|限定为|[:：])\s*/giu;
const showCity=new RegExp('^(?:(?:'+patterns(provinceAliases)+')\\s*)?('+cityPattern+')','iu');
const findCity=new RegExp(cityPattern,'giu');
/** @param {string} word */
const cityID=word=>english.get(word.toLowerCase())??cities.get(word);
export const aiRole=/(?:^|[^a-z])(?:ai|genai)(?![a-z])|人工智能|大模型|artificial intelligence/iu;
/** @type {Record<string,RegExp>} */
const roleAliases={AI:aiRole,
 '销售工程师':/销售工程师|技术销售|\bsales(?:\s+\w+){0,4}\s+engineer\b|\btechnical sales\b/i,
 '软件开发工程师':/软件开发工程师|软件工程师|软件开发|\bsoftware\s+(?:engineer|developer|development)\b/i,
 '质量工程师':/质量工程师|\bquality(?:\s+\w+){0,3}\s+engineer\b/i,
};
export function jobSearchScope(query=''){
 const text=normalizeGeographyText(query);
 let city=null,role='';
 for(const match of text.matchAll(qualifiers)){
  const rest=text.slice(match.index+match[0].length),found=rest.match(showCity);
  if(!found)continue;
  const tail=rest.slice(found[0].length);
  // Don't turn a preference, multi-city request or employer name into a single-city requirement.
  if(/^\s*(?:优先|为主|周边|地区周边|附近|及|和|与|或|、|[／/])/.test(tail))continue;
  if(/^[^\s，。；、,.的]{1,10}(?:公司|集团|企业|大学|学院)/.test(tail))continue;
  city=cityID(found[1]);
  const title=tail.match(/^\s*(?:的\s*)?([^，。；、,.]{2,24}?)(?:的?\s*(?:岗位|职位))(?:[，。；、,.\s]|$)/u)?.[1]?.trim();
  if(title&&/^[\p{L}\p{N}+#-]{2,22}$/u.test(title)&&!/(?:所有|全部|在招|正在招聘|可投递|招聘|最新|公开|正式|远程|社招|校招)/u.test(title))role=title;
  break;
 }
 const omitNotices=/(?:不要|不收录|排除|不含)[^。；]{0,45}(?:公告|通告|通知|搜索列表)|(?:只|仅)(?:收录|要)[^。；]{0,24}(?:原始岗位详情|岗位原文|岗位详情页)/u.test(text);
 const activeOnly=/(?:仍在招|正在招聘|明确在招|确认在招|只看可投递|只收录可投递|(?:只|仅)(?:看|搜索|找|收录|要)?\s*(?:在招|未截止))/u.test(text);
 return {city,role,omitNotices,activeOnly};
}
const broad=/全国|多[城地]|不限|待定|未说明|异地|远程|各地|就近|多个地点|\b(?:remote|nationwide|multiple locations|anywhere|unspecified|tbd)\b/i;
/** @param {unknown} value */
const plainLocation=value=>normalizeGeographyText(value).toLowerCase();
/** @param {string} value */
const places=value=>[...value.matchAll(findCity)].filter(m=>!/^(?:区|县|路|街道|大道)/u.test(value.slice(m.index+m[0].length,m.index+m[0].length+2))).map(m=>cityID(m[0]));
/** @type {Record<string,string>} */
const englishProvince={hangzhou:'zhejiang',ningbo:'zhejiang',wenzhou:'zhejiang',suzhou:'jiangsu',nanjing:'jiangsu',nantong:'jiangsu',xuzhou:'jiangsu',shenzhen:'guangdong',guangzhou:'guangdong',dongguan:'guangdong',foshan:'guangdong',chengdu:'sichuan',wuhan:'hubei',qingdao:'shandong',jinan:'shandong',hefei:'anhui',wuxi:'jiangsu',fuzhou:'fujian',xiamen:'fujian',changsha:'hunan',harbin:'heilongjiang',shenyang:'liaoning',dalian:'liaoning',kunming:'yunnan',zhengzhou:'henan',xian:'shaanxi'};
/** @type {Record<string,RegExp>} */
const districts={'杭州市':/^(?:上城|拱墅|西湖|滨江|萧山|余杭|临平|钱塘|富阳|临安|桐庐|淳安|建德)(?:区|县|市)?$/u};
/** @typedef {{title?:string|null, company?:string|null, location?:string|null, country?:string,
 * remote?:boolean, workLocations?:string[], noticeRow?:boolean}} Candidate */
/** @param {Candidate} item @param {string} city */
function inCity(item,city){
 const location=plainLocation(item.location);
 if(!location||item.remote===true||broad.test(location)||item.country&&!/^(?:cn|chn|china|中国)$/i.test(item.country))return false;
 const explicit=places(location);
 if(!explicit.includes(city)||explicit.some(c=>c!==city))return false;
 const company=plainLocation(item.company),title=plainLocation(item.title);
 if(places(company?title.replaceAll(company,''):title).some(c=>c!==city))return false;
 const englishCity=[...english].find(([,c])=>c===city)?.[0];
 const region=provinceOf.get(city),officialRegion=englishProvince[/** @type {string} */(englishCity)]??'';
 const regionAliases=GEOGRAPHY_REGIONS.find(r=>r.province===region);
 const detail=location.split(/\s*(?:[\/|,，;；、+·]|(?:\s+(?:and|or|&)\s+)|或|及)\s*/u).filter(Boolean);
 if(detail.length>1&&!detail.every(part=>places(part).includes(city)||districts[city]?.test(part)||/^(?:中国(?:大陆)?|中华人民共和国|cn|china|prc)$/i.test(part)||part===officialRegion||part===region||part===regionAliases?.shortName))return false;
 if(GEOGRAPHY_REGIONS.some(r=>r.province!==region&&[r.province,r.shortName].some(name=>!cities.has(name)&&location.includes(name))))return false;
 if(englishCity&&location.includes(englishCity)&&/^[a-z0-9\s.,\/|-]+$/i.test(location)){
  const parts=location.match(/[a-z]+/g)??[];
  if(parts.some(word=>![englishCity,officialRegion,'china','cn','prc','city','province'].includes(word)))return false;
 }
 return true;
}
/** @param {Partial<ReturnType<typeof jobSearchScope>>|null} scope @param {Candidate} item */
export function jobScopeReason(scope,item){
 if(!scope)return null;
 if(scope.city&&(!inCity(item,scope.city)||item.workLocations?.some(location=>!inCity({...item,location},/** @type {string} */(scope.city)))))return 'outsideCity';
 if(scope.role&&!(roleAliases[scope.role]?.test(item.title??'')??String(item.title??'').toLowerCase().includes(scope.role.toLowerCase())))return 'outsideRole';
 if(scope.omitNotices&&item.noticeRow)return 'noticeExcluded';
 return null;
}
