// @ts-check
/**
 * @typedef {Partial<import('../matching-contract.ts').SelectionCriteria> | null} Criteria
 * @typedef {{field:string,value:string,title:string}} Condition
 */
const fallback='岗位匹配';
/** @param {string} s */
const key=s=>s.normalize('NFKC').toLocaleLowerCase();
const fields={
 requiredKeywords:'必含关键词',cities:'筛选城市',preferredRoles:'优先方向',preferredCities:'优先城市',
 employmentTypes:'招聘类型',excludeKeywords:'排除关键词',excludeCompanies:'排除公司'
};
/** @param {Criteria} [criteria] */
export function matchingConditions(criteria={}){
 const c=criteria??{},out=/** @type {Condition[]} */([]);
 /** @param {string} field @param {string} value */
 function add(field,value,title=value){out.push({field,value,title});}
 /** @param {keyof typeof fields} field */
 const values=field=>{
  const seen=new Set(),inputs=Array.isArray(c[field])?c[field]:[];
  return inputs.filter(x=>typeof x==='string').map(x=>x.trim().replace(/\s+/g,' ')).filter(x=>{const k=key(x);if(!k||seen.has(k))return false;seen.add(k);return true;});
 };
 for(const [name,field] of /** @type {[keyof typeof fields,string][]} */(Object.entries(fields)))for(const value of values(name))add(field,value,name.startsWith('exclude')?'排除 '+value:value);
 if(c.scope==='saved')add('岗位范围','已收藏');else if(c.scope==='followed')add('岗位范围','我的岗位');
 if(Number.isFinite(c.minimumSalary)&&/** @type {number} */(c.minimumSalary)>0)add('最低月薪',c.minimumSalary+' 元','薪资≥'+c.minimumSalary);
 const degree=['','高中或中专','大专','本科','硕士','博士'][/** @type {number} */(c.educationLevel)];
 if(degree)add('学历要求',degree);
 if(Number.isFinite(c.experienceYears)&&/** @type {number} */(c.experienceYears)>=0)add('工作年限',c.experienceYears+' 年');
 if(c.excludeExpired===false)add('截止状态','包含已截止岗位');
 return out;
}
/** @param {Criteria} [criteria] */
export function matchingNameSummary(criteria={}){
 const conditions=matchingConditions(criteria),city=conditions.find(x=>x.field==='筛选城市')??conditions.find(x=>x.field==='优先城市');
 const first=conditions.find(x=>x.field==='必含关键词')??conditions[0];
 const second=first&&(city&&city!==first&&key(city.title)!==key(first.title)?city:conditions.find(x=>key(x.title)!==key(first.title)));
 const chosen=/** @type {Condition[]} */([first,second].filter(Boolean));
 /** @param {string} s */
 const short=s=>{const chars=[...s];return chars.length>12?chars.slice(0,11).join('')+'…':s;};
 return {name:chosen.map(x=>short(x.title)).join(' · ')||fallback,extra:conditions.length-chosen.length,conditions};
}
/** @param {Criteria} [criteria] */
export const matchingDefaultName=criteria=>matchingNameSummary(criteria).name;
/** @param {{nameOrigin?:string, name?:string, createdAt?:string|number,criteria?:Criteria}} record */
export function matchingRecordName(record){
 if(record.nameOrigin==='manual')return record.name||fallback;
 if(record.nameOrigin==='criteria')return record.criteria?matchingDefaultName(record.criteria):record.name||fallback;
 const date=new Date(/** @type {number|string} */(record.createdAt)),name=record.name;
 if(!name||(Number.isFinite(date.valueOf())&&name==='匹配 '+date.toLocaleString('zh-CN')))return matchingDefaultName(record.criteria);
 return name;
}
