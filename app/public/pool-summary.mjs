// @ts-check
// Read-only summaries. Detail views retain the complete captured fields.
/** @param {readonly unknown[]} values */
export function compactValues(values){return [...new Set(values.flatMap(value=>String(value??'').split(/\s*(?:\s\/\s|[、；;\n])\s*/)).map(value=>value.trim()).filter(Boolean))].join('、');}
/** @param {{employmentType?:string|null,location?:string|null,experience?:string|null,sourceDetails?:{validThrough?:string|null}|null}} item */
export function poolCardFacts(item){
 const type=item.employmentType??'';
 const nature=type.match(/全职|兼职|实习|合同工|劳务|远程|混合办公|full[ -]?time|part[ -]?time|internship/ig)?.join(' / ')||type||'性质未说明';
 const deadline=item.sourceDetails?.validThrough;
 const date=deadline&&Number.isFinite(Date.parse(deadline))?new Date(deadline):null;
 return {location:compactValues([item.location])||'地点未说明',nature,experience:compactValues([item.experience])||'经验未说明',deadline:date?new Intl.DateTimeFormat('zh-CN',{month:'2-digit',day:'2-digit'}).format(date).replace('/','-'):null,deadlineISO:date?deadline:null};
}
