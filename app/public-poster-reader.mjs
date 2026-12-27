// @ts-check
/** @import {MediaRequest} from '../ui/source-transport' */
import {observeResolutionAbort} from './source-resolution-abort.mjs';
import {randomUUID} from 'node:crypto';
import {resolveSourceTarget,readPublicPage} from './job-source.mjs';
import {officialArticleUrl,publicNoticeLink} from './public-notice.mjs';

/** @param {string} url @param {MediaRequest} [options] */
export async function readPublicPoster(url,{signal,resolve=resolveSourceTarget,read=readPublicPage,validator,beforeRead,maxBytes=720000}={}){
    const deadline=AbortSignal.timeout(10000);
    const bounded=signal?AbortSignal.any([signal,deadline]):deadline;
    bounded.throwIfAborted();
    const pending=observeResolutionAbort(bounded,()=>Error('poster_unavailable_link'));
    let target;
    try{target=await Promise.race([resolve(url),pending.interrupted]);}finally{pending.dispose();}
    bounded.throwIfAborted();
    // A changed destination requires a new article read. Never follow an image redirect.
    await beforeRead?.(target.url);
    /** @type {Record<string,string>} */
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

/** @param {string} article @param {string} image */
function eligible(article, image) {
  const safe=publicNoticeLink(image,article);
  if(!safe)return false;
  const target=new URL(safe);
  return target.protocol==='https:' && (target.origin===new URL(article).origin ||
    officialArticleUrl(article) && ['mmbiz.qpic.cn','mmbiz.qlogo.cn'].includes(target.hostname));
}

// Only images offered by the inspected article receive a short-lived, profile-bound capability.
/** @param {Pick<MediaRequest,'resolve'|'read'> & {now?:()=>number,ttl:number}} options */
export function createPublicPosterReader({now=Date.now,ttl,resolve=resolveSourceTarget,read=readPublicPage}) {
  /** @type {Map<string,{key:string,url:string,until:number}>} */
  const tickets=new Map();
  function expire(){for(const [id,row] of tickets)if(row.until<=now())tickets.delete(id);}
  /** @template {{kind:string,url:string}} T @param {string} key @param {string} article @param {T[]} resources */
  function offer(key,article,resources){
    expire();
    return resources.map(item=>{
      if(item.kind!=='image'||!eligible(article,item.url))return item;
      const posterToken=randomUUID();
      tickets.set(posterToken,{key,url:item.url,until:now()+ttl});
      return {...item,posterToken};
    });
  }
  /** @param {string} key @param {string} token @param {AbortSignal} [signal] */
  async function imageFor(key,token,signal){
    expire();
    const ticket=tickets.get(token);
    if(!ticket||ticket.key!==key)throw Error('poster_unavailable_link');
    const {bytes}=await readPublicPoster(ticket.url,{signal,resolve,read});
    return /** @type {Buffer} */(bytes).toString('base64');
  }
  return {offer,imageFor};
}
