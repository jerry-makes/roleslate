// @ts-check
/** @param {unknown} value */
const normalize=value=>String(value??"").normalize("NFKC").toLowerCase()
  .replace(/\s+/gu,' ')
  .replace(/([\p{Script=Latin}\d]) (?=\p{Script=Han})|(\p{Script=Han}) (?=[\p{Script=Latin}\d])/gu,'$1$2');
/** @param {readonly string[]} [values] */
export const keywordTerms=(values=[])=>[...new Set(values.map(v=>normalize(v).trim()).filter(Boolean))];
/** @param {import('./matching-contract.ts').EvidenceJob} job @param {readonly string[]} terms */
export function matchingKeywordCount(job,terms){if(!terms.length)return 0;const text=normalize(job.title)+" "+normalize(job.normalizedContent);return terms.reduce((n,term)=>n+Number(text.includes(term)),0);}
