// @ts-check
// Shared bounded pagination for existing read-only sources. Checkpoints follow durable batches.
import {sourceHash} from './job-source.mjs';
import {inferRecruitmentAvailability} from './recruitment-verification.mjs';
/** @param {string} html @param {RegExp} pattern */
export function htmlElement(html,pattern){const start=pattern.exec(html);if(!start)return '';const tag=start[1],content=start.index+start[0].length;let depth=1;
 for(const next of html.slice(content).matchAll(new RegExp(`<\\/?${tag}\\b[^>]*>`,'gi'))){depth+=/^<\//.test(next[0])?-1:1;if(!depth)return html.slice(content,content+next.index);}throw Error('discovery_source_structure_changed');}
/**
 * @template {{id:string}} R
 * @template {import('../ui/board-pages.ts').Job} J
 * @param {import('../ui/board-pages.ts').Collection<R,J>} input
 */
export async function collectPublicPages({source,limits,fetchPage,hydrate,pageSize,cursor,onBatch,committedDetails,signal,now=Date.now}){
 /** @type {'listing'|'detail'} */
 let failureStage='listing';
 let page=cursor?.source===source.id&&Number.isInteger(cursor.page)&&cursor.page>0&&cursor.page<=10000?cursor.page:1;
 let offset=cursor?.source===source.id&&Number.isInteger(cursor.offset)&&cursor.offset>=0&&cursor.offset<=100?cursor.offset:0,flushed=0,flushedStatuses=0;
 /** @type {string|undefined} */
 let lastCheckpoint;
 /** @type {J[]} */
 const items=[];
 /** @type {import('../ui/board-pages.ts').Notice[]} */
 const announcements=[];
 /** @type {import('../ui/board-pages.ts').Status[]} */
 const publisherStatuses=[];
 const pendingDetails=new Set(),seen=new Set(),prints=new Set();
 /** @type {import('../ui/board-pages.ts').Diagnostics} */
 const diagnostics={pages:0,listed:0,details:0,roles:0,failed:0,announcements:0,hasMore:true,pagination:'partial',nextCursor:null};
 const checkpoint=async()=>{diagnostics.roles=items.length;diagnostics.announcements=announcements.length;
  diagnostics.nextCursor=diagnostics.hasMore?{source:source.id,page,offset}:null;
  if(onBatch){
   const mark=JSON.stringify(diagnostics);
   if(mark===lastCheckpoint)return;
   await onBatch({items:items.slice(flushed),announcements,publisherStatuses:publisherStatuses.slice(flushedStatuses),diagnostics:structuredClone(diagnostics)});
   for(const id of pendingDetails)committedDetails?.add(id);
   pendingDetails.clear();lastCheckpoint=mark;flushed=items.length;flushedStatuses=publisherStatuses.length;
  }
 };
 try{while(diagnostics.pages<limits.pages&&diagnostics.details<limits.details){
  signal?.throwIfAborted();failureStage='listing';const result=await fetchPage(page),rows=result.rows;diagnostics.pages++;diagnostics.listed+=rows.length;
  if(Number.isSafeInteger(result.total))diagnostics.sourceTotal=result.total;
  const hash=sourceHash(JSON.stringify(rows.map(row=>row.id)));if(rows.length&&prints.has(hash))throw Error('discovery_repeated_page');prints.add(hash);
  if(!rows.length){diagnostics.hasMore=false;diagnostics.pagination='complete';break;}
  failureStage='detail';
  for(;offset<rows.length&&diagnostics.details<limits.details;offset++){
   const row=rows[offset];
   if(seen.has(row.id))continue;
   const stamp=committedDetails?sourceHash(JSON.stringify(row)):null;
   if(stamp&&/** @type {Set<string>} */(committedDetails).has(stamp))continue;
   seen.add(row.id);diagnostics.details++;
   try{const parsed=await hydrate(row);
    if(parsed.job){
     items.push(parsed.job);
     // Only adapters that matched the unique job title and employer pass the exact detail response.
     if(parsed.verifiedDetail){
      const {status}=inferRecruitmentAvailability(parsed.job,parsed.verifiedDetail,now(),{identityConfirmed:true});
      if(status!=='unknown')publisherStatuses.push({externalId:parsed.job.externalId,sourceUrl:parsed.job.sourceUrl,status});
     }
    }
    if(parsed.announcement)announcements.push(parsed.announcement);
    if(stamp&&(parsed.job||parsed.announcement))pendingDetails.add(stamp);
   }
   catch(cause){
    const error=/** @type {Error & {httpStatus:number}} */(cause);
    if(signal?.aborted||[401,403,429].includes(error.httpStatus)||/access_required|timeout|budget/.test(error.message)||['source_network_failed','source_fetch_failed','source_rate_limited'].includes(error.message))throw error;
    diagnostics.failed++;diagnostics.failureStage=failureStage;diagnostics.failureReason=/^(source_|discovery_)/.test(error.message)?error.message:'source_fetch_failed';}
   if(onBatch&&(items.length-flushed>=20)){offset++;await checkpoint();offset--;}
  }
  if(offset<rows.length){await checkpoint();break;}offset=0;page++;
  if(result.complete||rows.length<pageSize){diagnostics.hasMore=false;diagnostics.pagination='complete';await checkpoint();break;}await checkpoint();
 }}catch(cause){
  const error=/** @type {Error} */(cause);
  if(signal?.aborted)throw error;
  if(!items.length&&!announcements.length&&/access_required/.test(error.message))throw Object.assign(error,{discoveryStage:failureStage});
  diagnostics.failed++;diagnostics.failureStage=failureStage;diagnostics.failureReason=/^(source_|discovery_)/.test(error.message)?error.message:'source_fetch_failed';
  if(/access_required/.test(error.message)){diagnostics.accessLimited=true;diagnostics.hasMore=false;}
 }
 await checkpoint();return {items,announcements,diagnostics,...(!onBatch&&publisherStatuses.length?{publisherStatuses}:{})};
}
