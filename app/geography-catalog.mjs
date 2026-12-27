// @ts-check
// Local NBS 2023 catalogue plus explicitly sourced special-region entries.
// Selection never depends on the current job inventory. See docs/product/地区目录.md.
import mainland from './geography-cities.json' with {type:'json'};
const municipalities=new Set(['北京市','天津市','上海市','重庆市']);
export const MUNICIPAL_DISTRICTS=Object.fromEntries(mainland.filter(p=>isMunicipality(p.name)).map(p=>[p.name.slice(0,-1),p.children.map(c=>c.name).filter(name=>name!=='市辖区'&&name!=='县')]));
/** @param {string} name */
export function isMunicipality(name) { return municipalities.has(name); }
/** @type {Readonly<Record<string, string>>} */
const shortProvince={'内蒙古自治区':'内蒙古','广西壮族自治区':'广西','西藏自治区':'西藏','宁夏回族自治区':'宁夏','新疆维吾尔自治区':'新疆','香港特别行政区':'香港','澳门特别行政区':'澳门'};
const special=[{name:'台湾省',children:['台北市','新北市','桃园市','台中市','台南市','高雄市','基隆市','新竹市','嘉义市','新竹县','苗栗县','彰化县','南投县','云林县','嘉义县','屏东县','宜兰县','花莲县','台东县','澎湖县','金门县','连江县'].map(name=>({name}))},{name:'香港特别行政区',children:[{name:'香港特别行政区'}]},{name:'澳门特别行政区',children:[{name:'澳门特别行政区'}]}];
/** @param {string} name */
export const isSpecialCity = name => name === '香港特别行政区' || name === '澳门特别行政区';

// Province fragments in free text are not the short labels used in pickers.
// Special cities are matched separately, including street-name exclusions.
/** @param {string} name */
export function provinceFragment(name) {
  return isSpecialCity(name) ? name : shortProvince[name] ?? name.replace(/省$/,'');
}

/** @type {Readonly<Record<string, string>>} */
const variants={'臺':'台','灣':'湾','縣':'县','區':'区','東':'东','門':'门','蓮':'莲','雲':'云','義':'义','連':'连','別':'别'};
/** @param {unknown} value */
export const normalizeGeographyText=value=>String(value??'').normalize('NFKC').replace(/[臺灣縣區東門蓮雲義連別]/g,c=>variants[c]);
export const GEOGRAPHY_REGIONS=[...mainland,...special].map(p=>({province:p.name,shortName:shortProvince[p.name]??p.name.replace(/省$|市$/,''),cities:(isMunicipality(p.name)?[p.name]:p.children.map(c=>c.name)).filter(name=>name!=='市辖区'&&!name.includes('行政区划'))}));
export const GEOGRAPHY_PROVINCES=GEOGRAPHY_REGIONS.map(p=>p.province);
export const GEOGRAPHY_PLACES=GEOGRAPHY_REGIONS.flatMap(p=>p.cities.map(city=>({province:p.province,city})));
export const GEOGRAPHY_CITIES=[...new Set(GEOGRAPHY_PLACES.map(p=>p.city))];
/** @param {unknown} value */
export function canonicalProvince(value){const v=normalizeGeographyText(value);return GEOGRAPHY_REGIONS.find(p=>p.province===v||p.shortName===v)?.province??v;}
/** @type {Map<string, string>} */
const cityCache=new Map();
/** @param {unknown} value */
export function canonicalCity(value,province=''){const v=normalizeGeographyText(value);if(!v)return '';const p=canonicalProvince(province),key=p+'|'+v;const cached=cityCache.get(key);if(cached!==undefined)return cached;const matches=GEOGRAPHY_PLACES.filter(c=>(!p||c.province===p)&&(c.city===v||c.city.endsWith('市')&&c.city.slice(0,-1)===v||isSpecialCity(c.city)&&c.city.slice(0,2)===v));const found=matches.length===1?matches[0].city:v;if(cityCache.size>=1000)cityCache.clear();cityCache.set(key,found);return found;}
export function completeGeographyOptions(province=''){const p=canonicalProvince(province);return{provinces:[...GEOGRAPHY_PROVINCES],cities:[...new Set(GEOGRAPHY_PLACES.filter(row=>!p||row.province===p).map(row=>row.city))]};}
