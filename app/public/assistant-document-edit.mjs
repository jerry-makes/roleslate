// @ts-check
/** @template {{before:string,value:string}} T @param {T} sent */
export async function documentEditPayload(sent) {
  const {before, value, ...target} = sent;
  if (before.length + value.length < 128 * 1024) return sent;
  let start=0, suffix=0;
  const shorter=Math.min(before.length,value.length);
  while(start<shorter && before.charCodeAt(start)===value.charCodeAt(start)) start++;
  while(suffix<shorter-start && before.charCodeAt(before.length-suffix-1)===value.charCodeAt(value.length-suffix-1)) suffix++;
  /** @param {string} text */
  const hash=async text=>{
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
    return Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
  };
  const [beforeHash,afterHash]=await Promise.all([hash(before),hash(value)]);
  return {...target,change:{start,remove:before.length-start-suffix,insert:value.slice(start,value.length-suffix),beforeHash,afterHash}};
}

