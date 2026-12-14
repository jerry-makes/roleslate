const normalize=value=>String(value??"").normalize("NFKC").toLowerCase();
export const keywordTerms=(values=[])=>[...new Set(values.map(v=>normalize(v).trim()).filter(Boolean))];
export function matchingKeywordCount(job,terms){if(!terms.length)return 0;const text=normalize((job.title??"")+" "+(job.normalizedContent??""));return terms.reduce((n,term)=>n+Number(text.includes(term)),0);}
