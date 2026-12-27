// @ts-check
// Only an explicit like-for-like requirement and a user-declared total can establish
// a known shortfall. Free-text model gaps and absence of evidence cannot.
const minimum=/^(?:(?:至少|最低(?:要求)?|不少于|要求)\s*(\d+(?:\.\d+)?)\s*年(?:工作经验|经验)?|(\d+(?:\.\d+)?)\s*年(?:及)?以上(?:工作经验|经验)?)[。.]?$/;
const declared=/^(?:我(?:有|具备|拥有)?|本人(?:有|具备|拥有)?|累计|总计|合计)\s*(\d+(?:\.\d+)?)\s*年工作经验[。.]?$/;
/** @template {{dimension:string,jobQuote?:unknown,profileQuote?:unknown}} T
 * @param {{checks?:readonly T[]}|null|undefined} screening */
export function explicitMatchConflict(screening){
 const check=screening?.checks?.find(row=>row.dimension==='experience');
 if(!check||typeof check.jobQuote!=='string'||typeof check.profileQuote!=='string')return null;
 const required=check.jobQuote.trim().match(minimum),known=check.profileQuote.trim().match(declared);
 return required&&known&&Number(known[1])<Number(required[1]??required[2])?check:null;
}
