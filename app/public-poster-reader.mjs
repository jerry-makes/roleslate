import {randomUUID} from 'node:crypto';
import {resolveSourceTarget,readPublicPage} from './job-source.mjs';
import {officialArticleUrl,publicNoticeLink} from './public-notice.mjs';

export async function readPublicPoster(url,{signal,resolve=resolveSourceTarget,read=readPublicPage,validator,beforeRead,maxBytes=720000}={}){
    const deadline=AbortSignal.timeout(10000);
    const bounded=signal?AbortSignal.any([signal,deadline]):deadline;
    bounded.throwIfAborted();
    let onAbort;
    const aborted=new Promise((_,reject)=>{onAbort=()=>reject(Error('poster_unavailable_link'));bounded.addEventListener('abort',onAbort,{once:true});});
    let target;
    try{target=await Promise.race([resolve(url),aborted]);}finally{bounded.removeEventListener('abort',onAbort);}
    bounded.throwIfAborted();
    // A changed destination requires a new article read. Never follow an image redirect.
    await beforeRead?.(target.url);
    const headers={};
    if(validator?.url===target.url.href){
      if(validator.etag)headers['if-none-match']=validator.etag;
      if(validator.lastModified)headers['if-modified-since']=validator.lastModified;
    }
    const result=await read(target,{signal:bounded,maxBytes,poster:true,headers});
    if(result.status===304&&Object.keys(headers).length)return {...result,url:target.url.href};
    if(result.status!==200)throw Object.assign(Error('poster_unavailable_link'),{httpStatus:result.status,retryAfter:result.headers?.retryAfter});
    if(!Buffer.isBuffer(result.bytes)||result.bytes.length>maxBytes)throw Error('poster_unavailable_link');
    const bytes=result.bytes;
    const png=bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'));
    const jpeg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
    if(!(result.type==='image/png'&&png||result.type==='image/jpeg'&&jpeg))throw Error('poster_unavailable_link');
    return {...result,url:target.url.href};
}

function eligible(article, image) {
  const safe=publicNoticeLink(image,article);
  if(!safe)return false;
  const target=new URL(safe);
  return target.protocol==='https:' && (target.origin===new URL(article).origin ||
    officialArticleUrl(article) && ['mmbiz.qpic.cn','mmbiz.qlogo.cn'].includes(target.hostname));
}

// Only images offered by the inspected article receive a short-lived, profile-bound capability.
export function createPublicPosterReader({now=Date.now,ttl,resolve=resolveSourceTarget,read=readPublicPage}) {
  const tickets=new Map();
  function expire(){for(const [id,row] of tickets)if(row.until<=now())tickets.delete(id);}
  function offer(key,article,resources){
    expire();
    return resources.map(item=>{
      if(item.kind!=='image'||!eligible(article,item.url))return item;
      const posterToken=randomUUID();
      tickets.set(posterToken,{key,url:item.url,until:now()+ttl});
      return {...item,posterToken};
    });
  }
  async function imageFor(key,token,signal){
    expire();
    const ticket=tickets.get(token);
    if(!ticket||ticket.key!==key)throw Error('poster_unavailable_link');
    const {bytes}=await readPublicPoster(ticket.url,{signal,resolve,read});
    return bytes.toString('base64');
  }
  return {offer,imageFor};
}
