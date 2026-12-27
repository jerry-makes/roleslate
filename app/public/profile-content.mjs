// @ts-check
// Display structure only. Unknown content stays unclassified; original data stays intact.
export const factCategories={background:'背景与目标',action:'具体行动',result:'成果与依据',skill:'技能与工具',unclassified:'待分类'};
export const experienceKinds={education:'教育',work:'工作',internship:'实习',project:'项目',competition:'竞赛',organization:'组织',campus:'校园',other:'其他'};

/** @param {{category?:string}} f */
export const categoryOf=f=>Object.hasOwn(factCategories,f.category??'')?f.category:'unclassified';

/**
 * Unknown IDs stay after known rows in input order, including older records
 * without an explicit order. Duplicate IDs use the first stored position.
 * @param {string[] | undefined} ids
 */
export function documentFactOrder(ids) {
  /** @param {{id:string}} row */
  const rank=row=>{
    const index=ids?.indexOf(row.id)??-1;
    return index<0?Infinity:index;
  };
  /** @param {{id:string}} a @param {{id:string}} b */
  function compare(a,b) {
    if (!ids) return 0;
    return rank(a)-rank(b);
  }
  return compare;
}

/** @param {unknown} start @param {unknown} end */
export function formatPeriod(start,end){
  /** @param {unknown} value */
  const month=value=>{const s=String(value??'').trim(),m=s.match(/^(\d{4})[-/.年](\d{1,2})月?$/);return m&&Number(m[2])>=1&&Number(m[2])<=12?m[1]+'.'+m[2].padStart(2,'0'):s;};
  const a=month(start),b=month(end);
  return a&&b?a+' — '+b:a|| (b?'开始时间未填 — '+b:'未填写');
}

/** @param {unknown} value */
export function textPoints(value){
  const source=String(value??''),markers=[...source.matchAll(/(?<![\d.．])(?:\d{1,2}[.．、](?!\d)|[一二三四五六七八九十]+、|[（(](?:\d{1,2}|[一二三四五六七八九十]+)[)）])\s*(?=[\u3400-\u9fffA-Za-z【])/g)].filter(m=>m.index===0||/[\s；;。！!？?：:]/.test(source[m.index-1]));
  let cuts=markers.length>=2?markers.map(m=>m.index):[0];
  if(cuts[0]>0)cuts.unshift(0);
  return cuts.flatMap((n,i)=>source.slice(n,cuts[i+1]??source.length).split(/\n+/)).map(s=>s.trim()).filter(Boolean);
}

/**
 * @typedef {object} ReviewFact
 * @property {string} id
 * @property {string} text
 * @property {string} [origin]
 * @property {string} [state]
 * @property {string} [resumeReviewState]
 * @property {string} [question]
 * @property {string} [reviewReason]
 * @property {string} [organizationQuote]
 * @property {string} [sourceQuote]
 * @property {string} [organizationSourceId]
 * @property {string|null} [replacesId]
 * @property {string} [derivedFromId]
 */

/**
 * @param {{evidence:ReviewFact[],resumeText?:string}} profile
 * @param {ReviewFact} f
 */
export function reviewContext(profile,f) {
  const chain=[],seen=new Set();
  /** @type {ReviewFact | undefined} */
  let current=f;
  while (current&&!seen.has(current.id)) {
    seen.add(current.id);
    chain.push(current);
    /** @type {string | undefined} */
    const prior=current.replacesId??current.derivedFromId;
    current=profile.evidence.find(x=>x.id===prior);
  }
  const root=chain.at(-1)??f,
    quote=f.organizationQuote??root.organizationQuote??root.sourceQuote??root.text,
    reason=f.question?.trim()||f.reviewReason?.trim()||((f.state==='pending'||f.resumeReviewState==='needs_review')?'这条记录尚未确认，未保存更具体的核对原因。请对照原句和来源确认。':'未记录额外核对原因。');
  return {quote,reason,source:(root.origin==='resume'||root.origin==='needs_confirmation')?profile.resumeText:null,sourceId:f.organizationSourceId??root.organizationSourceId,origin:root.origin,history:chain};
}
