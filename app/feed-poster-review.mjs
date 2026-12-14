import {createHash} from 'node:crypto';
import {recognizePoster} from './local-poster-ocr.mjs';
import {posterRoleSuggestions} from './public/poster-roles.mjs';

const day=86400000;
const fingerprint=(updated,media)=>JSON.stringify([updated,media.version,media.type,media.license,media.credit]);

export function groupFeedPosters(rows,noticeKey){
 const groups=new Map();
 for(const row of rows){
  const key=noticeKey(row),date=Date.parse(row.updated)||0;
  let group=groups.get(key);
  if(group&&group.date>date)continue;
  if(!group||group.date<date){group={date,media:new Map()};groups.set(key,group);}
  for(const media of row.media??[])group.media.set(media.url,{...media,version:fingerprint(row.updated,media)});
 }
 return groups;
}

// Publish the original first. Withhold old suggestions if the attachment or its rights have changed.
export function pendingNoticeViews(notices,groups,allowed){
 return [...notices.entries()].map(([key,notice])=>{
  const group=groups.get(key);
  if(!group||!notice.posterChecks?.length)return notice;
  const posterChecks=notice.posterChecks.filter(p=>group.media.get(p.url)?.version===p.version&&allowed(p.url));
  return {...notice,posterChecks};
 });
}

export async function syncFeedPosters({groups,notices,fetch,allowed,signal,stamp,budget,ocr=recognizePoster}){
 let reads=0,recognized=0,failures=0,nextCheck=null;
 const attachments=new Map(),textByHash=new Map();
 for(const notice of notices.values()){
  for(const item of notice.posterChecks??[])if(item.hash&&Array.isArray(item.roles))textByHash.set(item.hash,{roles:item.roles,evidence:item.evidence});
 }
 function schedule(time){if(Number.isFinite(time))nextCheck=Math.min(nextCheck??time,time);}
 for(const [key,group] of groups){
  const notice=notices.get(key);
  if(!notice)continue;
  const previous=notice.posterChecks??[],current=[];
  for(const media of group.media.values()){
   signal?.throwIfAborted();
   if(!allowed(media.url))continue;
   const version=media.version;
   const cacheKey=JSON.stringify([media.url,version]);
   const shared=attachments.get(cacheKey);
   if(shared){current.push(shared);schedule(shared.nextCheck);continue;}
   const prior=previous.find(item=>item.url===media.url);
   if(prior?.restricted){current.push(prior);continue;}
   if(prior?.version===version&&(prior.nextCheck===null||prior.nextCheck>stamp)){
    current.push(prior);attachments.set(cacheKey,prior);schedule(prior.nextCheck);continue;
   }
   if(reads>=budget){
    if(prior?.version===version)current.push(prior);
    schedule(stamp);continue;
   }
   const entry={url:media.url,license:media.license,credit:media.credit,version,roles:[]};
   try{
    reads++;
    const reply=await fetch(media.url,{feedPoster:true,validator:prior?.version===version?prior.validator:undefined});
    signal?.throwIfAborted();
    if(reply.status===304){
     if(!prior?.hash||prior.version!==version)throw Error('source_unexpected_304');
     const checked={...prior,nextCheck:stamp+day};current.push(checked);attachments.set(cacheKey,checked);schedule(stamp+day);continue;
    }
    if(reply.status!==200||reply.type!==media.type||!Buffer.isBuffer(reply.bytes)||reply.bytes.length>720000)throw Error('source_content_type');
    const hash=createHash('sha256').update(reply.bytes).digest('hex');
    const validator={url:media.url,etag:reply.headers?.etag??null,lastModified:reply.headers?.lastModified??null};
    let {roles,evidence}=textByHash.get(hash)??{};
    if(!roles){
     recognized++;
     const text=await ocr(reply.bytes.toString('base64'),{signal});
     roles=posterRoleSuggestions(text);
     evidence=roles.length?text.split(/\r?\n/).filter(line=>posterRoleSuggestions(line).length).join('\n'):'';
    }
    signal?.throwIfAborted();textByHash.set(hash,{roles,evidence});
    Object.assign(entry,{hash,roles,evidence,validator,nextCheck:stamp+day});
   }catch(error){
    signal?.throwIfAborted();failures++;
    const restricted=[401,403,404,410,451].includes(error.httpStatus)||['source_access_required','source_page_unavailable'].includes(error.message);
    entry.restricted=restricted;entry.nextCheck=restricted?null:stamp+3600000;
   }
   current.push(entry);attachments.set(cacheKey,entry);schedule(entry.nextCheck);
  }
  if(current.length||previous.length)notice.posterChecks=current;
 }
 return {reads,recognized,failures,nextCheck};
}
