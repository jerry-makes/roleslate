import {directoryEntry} from './recruitment-directory.mjs';

const endpoint='https://offerbiu.com/api/recruitment/postings';
const attribution='https://www.offerbiu.com/companies/';
const pageSize=50;
const scope='2027-autumn';

// The explicitly opted-in public list is only a directory. Never read accounts,
// forwarding services, article text, job descriptions, or restrictive previews.
export const OFFERBIU_DIRECTORY=Object.freeze({
 id:'offerbiu-company-directory',adapterId:'offerbiu_company_directory',name:'OfferBiu · 企业招聘入口',
 sourceType:'api',category:'企业官方招聘',sourceUrl:endpoint,displaySourceUrl:attribution,defaultEnabled:false,
 coverage:'2027 届秋招入口。同步后验证企业招聘页，岗位以企业官网为准。',
 limits:{pages:3,details:0,intervalMs:1500,runMs:26000}
});

export function parseOfferBiuDirectoryPage(reply,expected){
 if(reply.type!=='application/json')throw Error('discovery_source_structure_changed');
 let envelope;
 try{envelope=JSON.parse(reply.text);}catch{throw Error('discovery_source_structure_changed');}
 const data=envelope?.data;
 if(envelope?.success!==true||!data||!Array.isArray(data.items))throw Error('discovery_source_structure_changed');
 if(data.previewLimited!==false)throw Error('source_access_required');
 const {page,size,totalItems,totalPages,items}=data;
 if(page!==expected||size!==pageSize||!Number.isSafeInteger(totalItems)||totalItems<0||
    !Number.isSafeInteger(totalPages)||totalPages!==Math.ceil(totalItems/pageSize)||
    (totalPages&&page>=totalPages)||items.length!==Math.max(0,Math.min(pageSize,totalItems-page*pageSize))){
  throw Error('discovery_source_structure_changed');
 }
 const entries=new Map();
 for(const row of items){
  const name=typeof row?.companyName==='string'?row.companyName.trim():'';
  if(!name||name.length>200)continue;
  for(const value of Array.isArray(row.applyUrl)?row.applyUrl:[row.applyUrl]){
   if(typeof value!=='string'||value.length>2048)continue;
   try{
    const info=directoryEntry(value);
    if(info&&!entries.has(info.sourceUrl))entries.set(info.sourceUrl,{url:info.sourceUrl,name,foundFrom:attribution});
   }catch{/* Unsupported entries are not registered. */}
  }
 }
 return {entries:[...entries.values()],totalItems,totalPages,rows:items.length};
}

export function createOfferBiuDirectory(){
 return {adapterId:OFFERBIU_DIRECTORY.adapterId,sourceType:'api',parser:'API',fixtureOnly:false,
  canHandle:url=>url===endpoint,validateSource(url){if(url!==endpoint)throw Error('invalid_discovery_source');},
  normalizeCandidate:item=>item,
  async discover(source,{fetch,signal,cursor,onBatch,autoPage=false}){
   this.validateSource(source.sourceUrl);
   const valid=cursor?.scope===scope&&Number.isSafeInteger(cursor.page)&&cursor.page>0&&Number.isSafeInteger(cursor.total)&&cursor.total>cursor.page*pageSize;
   let page=valid?cursor.page:0,baseline=valid?cursor.total:null,pages=0,rows=0,links=0,next=valid?cursor:null;
   const kept=new Map();
   const result=(directoryEntries=[])=>({items:[],directoryEntries,
    diagnostics:{pages,details:0,failed:0,listed:rows,entryCandidates:links,hasMore:!!next,nextCursor:next}});
   while(autoPage||pages<source.limits.pages){
    signal?.throwIfAborted();
    const url=new URL(endpoint);url.search=new URLSearchParams({seasonYear:'2027',recruitType:'秋招',page:String(page),size:String(pageSize)});
    let packet;
    try{
     const reply=await fetch(url.href,{beforeRead:target=>{if(target.href!==url.href)throw Error('discovery_source_identity_mismatch');}});
     if(reply.url!==url.href)throw Error('discovery_source_identity_mismatch');
     packet=parseOfferBiuDirectoryPage(reply,page);
    }catch(error){error.directoryCheckpoint=result().diagnostics;throw error;}
    // A changing list can shift rows across pages. Restart from the first page
    // on a later sync, without closing or deleting previously registered entries.
    if(baseline!==null&&packet.totalItems!==baseline){
     const error=Error('discovery_source_structure_changed');next=null;error.directoryCheckpoint=result().diagnostics;throw error;
    }
    baseline=packet.totalItems;pages++;rows+=packet.rows;links+=packet.entries.length;
    page++;next=page<packet.totalPages?{scope,page,total:baseline}:null;
    if(onBatch)await onBatch(result(packet.entries));
    else for(const entry of packet.entries)if(!kept.has(entry.url))kept.set(entry.url,entry);
    if(!next)break;
   }
   return result([...kept.values()]);
  }};
}
