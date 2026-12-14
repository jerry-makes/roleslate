import {createHash} from 'node:crypto';
import {BOSS_SOURCE,BOSS_LIMITS,bossSearchScopes,completeBossCandidate,hasBossPrivateGlyphs} from './boss-source.mjs';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function bossRecruitmentType(item){
 const explicit=String(item.employmentType??'').trim(),title=String(item.title??''),description=String(item.description??'');
 if(/校招|校园招聘/.test(explicit+' '+title)||/校园招聘|面向\s*20\d{2}\s*届.{0,12}毕业生/.test(description))return 'campus';
 if(/^(?:实习|实习生)$/.test(explicit)||/实习生|实习工程师/.test(title))return 'internship';
 if(/社会招聘|社招/.test(explicit+' '+title))return 'social';
 return 'unknown';
}
export function createPlatformDiscoveryAdapter({sessionService,limits=BOSS_LIMITS,definition=BOSS_SOURCE,normalizeCandidate=completeBossCandidate,allowGuest=false}={}){
 return {adapterId:definition.adapterId,sourceType:'html',limits,fixtureOnly:false,canHandle:value=>value===definition.sourceUrl,validateSource(value){if(value!==definition.sourceUrl)throw Error('invalid_discovery_source');},normalizeCandidate:row=>row,
  async discover(source,{profileKey,signal,criteria,cursor,onBatch,beforeBrowserRequest}={}){
   this.validateSource(source.sourceUrl);if(!sessionService)throw Error('source_login_required');
   const effective={...limits,pages:Math.min(limits.pages,source.limits?.pages??limits.pages),details:Math.min(limits.details,source.limits?.details??limits.details)};
   return sessionService.collect(profileKey,{signal,beforeBrowserRequest,intervalMs:Math.max(limits.intervalMs??0,source.limits?.intervalMs??0),allowGuest},async(worker,session)=>{
    const scopes=bossSearchScopes(criteria),scopeHash=hash({criteria,generation:session.generation});
    const resumed=cursor?.scopeHash===scopeHash&&Number.isInteger(cursor.scopeIndex)&&cursor.scopeIndex>=0&&cursor.scopeIndex<scopes.length&&Number.isInteger(cursor.page)&&cursor.page>=1&&cursor.page<=50&&Array.isArray(cursor.seenIds)&&cursor.seenIds.length<=1000&&cursor.seenIds.every(id=>typeof id==='string'&&/^[A-Za-z0-9_-]{4,160}$/.test(id));
    let index=resumed?cursor.scopeIndex:0,previousPage=resumed?cursor.page:1;
    const seen=new Set(resumed?cursor.seenIds:[]),items=[];let requestDetails=0;
    const stats={pages:0,replayPages:0,newPages:0,pageAdvanceLimit:effective.pages,detailLimit:effective.details,pageCeiling:50,listed:0,details:0,duplicates:0,incomplete:0,mismatched:0,unknownType:0,unreadableSalary:0,unverifiedDetails:0,failed:0,hasMore:true,nextCursor:null,resumed:!!resumed,...(worker.budgetUnit?{budgetUnit:worker.budgetUnit}:{})};
    const check=()=>session.signal.throwIfAborted();
    const checkpoint=async(batch,page,more=true)=>{check();stats.hasMore=more;stats.nextCursor=more?{scopeHash,scopeIndex:index,page,seenIds:[...seen].slice(-1000)}:null;await onBatch?.({items:batch,diagnostics:structuredClone(stats)});check();};
    for(;index<scopes.length;index++){
     const scope=scopes[index],knownListIDs=new Set(),fingerprints=new Set(),pageLimit=Math.min(50,previousPage+effective.pages-1);let scopeComplete=false,blockedPage=null;
     for(let page=1;page<=pageLimit;page++){
      check();let capture;
      try{capture=await worker.search(scope,page,{previousIDs:knownListIDs});}
      catch(error){if(!['source_city_unconfirmed','source_type_unconfirmed'].includes(error.message))throw error;stats.failed++;stats.failureReason=error.message;blockedPage=page;break;}
      if(!capture?.loaded||!Array.isArray(capture.items)||capture.items.length>100)throw Error('source_structure_changed');
      if(page>1&&knownListIDs.size&&!capture.items.length)throw Error('source_pagination_unconfirmed');
      // Some infinite lists show their explicit end only after the final scroll.
      // A confirmed unchanged terminal list is not another page or new jobs.
      if(page>1&&!capture.incompleteList&&capture.hasMore===false&&capture.items.length&&capture.items.every(item=>knownListIDs.has(item.externalId))){scopeComplete=blockedPage===null;break;}
      if(capture.incompleteList){stats.unreadableListed=(stats.unreadableListed??0)+Math.max(1,capture.unreadableListed??1);stats.failed++;stats.failureReason='source_list_fields_missing';}
      stats.pages++;stats[page<previousPage?'replayPages':'newPages']++;const fingerprint=hash(capture.items.map(item=>item.externalId));
      if(capture.items.length&&fingerprints.has(fingerprint))throw Error('source_pagination_unconfirmed');fingerprints.add(fingerprint);
      for(const listed of capture.items){
       check();stats.listed++;knownListIDs.add(listed.externalId);if(seen.has(listed.externalId)){stats.duplicates++;continue;}
       if(requestDetails>=effective.details){stats.limitReason='source_detail_limit';await checkpoint([],blockedPage??page);return {items,diagnostics:structuredClone(stats)};}
       requestDetails++;stats.details++;
       let candidate,detail;
       try{detail=await worker.detail(listed);candidate=normalizeCandidate(listed,detail);}
       catch(error){if(!['source_incomplete_details','source_identity_mismatch'].includes(error.message))throw error;blockedPage??=page;stats.failed++;stats[error.message==='source_identity_mismatch'?'mismatched':'incomplete']++;for(const field of ['identity','title','company'])if(error.bossMismatchFields?.includes(field)){const key='mismatched'+field[0].toUpperCase()+field.slice(1);stats[key]=(stats[key]??0)+1;}stats.failureReason=error.message;continue;}
       if(listed.companyState==='detail_required')stats.companyFromDetail=(stats.companyFromDetail??0)+1;
       if(!candidate.salary&&(hasBossPrivateGlyphs(detail.salary)||hasBossPrivateGlyphs(listed.salary))){stats.unreadableSalary++;stats.failed++;stats.failureReason='source_salary_unreadable';}
       if(candidate.detailState==='detail_incomplete'){stats.unverifiedDetails++;stats.failed++;stats.failureReason='source_detail_unverified';}
       const type=bossRecruitmentType(candidate);
       if(scope.type&&type!==scope.type){if(type==='unknown'){stats.unknownType++;stats.failed++;stats.failureReason='source_type_unconfirmed';}continue;}
       if(scope.type)candidate.employmentType={campus:'校招',internship:'实习',social:'社招'}[scope.type];
       if(scope.city&&!candidate.location.replace(/市$/,'').includes(scope.city.replace(/市$/,''))){stats.incomplete++;stats.failed++;stats.failureReason='source_city_unconfirmed';continue;}
       seen.add(candidate.externalId);
       try{await checkpoint([candidate],blockedPage??page);}catch(error){seen.delete(candidate.externalId);throw error;}
       items.push(candidate);
      }
      // Commit verified rows, but retry this same page when some visible job
      // identities were unreadable. Never call the subset a complete list.
      if(capture.incompleteList){stats.failureReason='source_list_fields_missing';blockedPage??=page;break;}
      if(capture.hasMore===false){scopeComplete=blockedPage===null;break;}
      await checkpoint([],blockedPage??page+1);
     }
     if(!scopeComplete){if(blockedPage===null)stats.limitReason=pageLimit>=50?'source_page_ceiling':'source_page_limit';await checkpoint([],blockedPage??Math.min(50,pageLimit+1));return {items,diagnostics:structuredClone(stats)};}
     previousPage=1;
     if(index+1<scopes.length){index++;await checkpoint([],1);index--;}
    }
    await checkpoint([],1,false);return {items,diagnostics:structuredClone(stats)};
   });
  }
 };
}
export const createBossAdapter=options=>createPlatformDiscoveryAdapter(options);
