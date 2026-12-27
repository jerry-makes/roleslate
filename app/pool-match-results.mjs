// @ts-check
import {unpackScope,scopeEntry,readKeywordRanks,matchResultRank} from './matching-candidates.mjs';
import {matchingRecordName as title} from './public/matching-record-name.mjs';

/**
 * @typedef {{title?:string, company?:string, location?:string, description?:string,
 *   requirements?:string, sourceUrl?:string|null, salary?:string|null, employmentType?:string}} JobText
 * @typedef {JobText & {id:string, jobId?:string, snapshot?:JobText}} Candidate
 * @typedef {JobText & {id?:string, jobId:string, snapshot?:JobText, fitLevel?:string,
 *   screeningState?:string, assessedAt?:string, reason?:string, shortReason?:string,
 *   evidence?:{id:string,quote:string}[], gaps?:string[], unknowns?:string[]}} Assessment
 * @import {Membership} from './matching-contract.ts'
 * @typedef {{id:string, name?:string, createdAt:string, status:string, stage?:string, error?:string|null,
 *   rows:Assessment[], legacyCandidates?:Candidate[], eligible?:number, membership?:Membership,
 *   roundSize?:number, roundReviewed?:number} & (
 *   {ruleVersion:'global-fit-v1'|'global-fit-v2-profile', candidates:Candidate[]} |
 *   {ruleVersion?:'bounded-match-v1', candidates?:Candidate[]})} History
 * @typedef {{career?:{matchHistory?:History[]}, globalMatches?:History[]}} MatchState
 * @typedef {{time:number, fit:string, row:Assessment}} RatedRow
 */
export const levels=['extreme','high','medium','low'];
const oldLevels=['potential_fit','needs_verification','lower_priority'];
/** @param {Assessment} row */
const effectiveLevel=row=>row.fitLevel&&levels.includes(row.fitLevel)?row.fitLevel:
 row.screeningState&&oldLevels.includes(row.screeningState)?row.screeningState:null;
const reject=()=>{throw Error('invalid_opportunity_query');};
/** @param {URLSearchParams|string|Record<string,string>} params */
export function poolSelection(params){
 const query=new URLSearchParams(params);
 /** @param {string} name */
 const field=name=>{if(query.getAll(name).length>1)reject();const value=query.get(name);query.delete(name);return value;};
 const scope=field('matchScope'),filter=field('matchFit')||'all',byFit=query.get('sort')==='matchFit';
 if(scope&&(!/^(match|legacy):[^:]{1,100}$/.test(scope))||!['all','rated','unrated',...levels].includes(filter))reject();
 if(byFit){if(query.getAll('sort').length!==1)reject();query.set('sort','publishedDesc');}
 return {query,scope,filter,byFit};
}
/** @param {MatchState} state @param {string|null} scope */
function historyRecord(state,scope){
 if(!scope)return null;
 const old=scope.startsWith('legacy:'),id=scope.slice(scope.indexOf(':')+1);
 return (old?state.career?.matchHistory:state.globalMatches)?.find(record=>record.id===id)??null;
}
/** @param {History} r @param {string} scope */
export function scopeSummary(r,scope){
 const old=scope.startsWith('legacy:');
 return {id:r.id,key:scope,name:old?r.name||'历史初筛':title(r),status:r.status,error:r.error,reviewed:r.rows.length,eligible:r.eligible??r.candidates?.length??r.rows.length,
   ...(r.status==='running'&&r.stage?{stage:r.stage}:{}),
   roundReviewed:r.roundReviewed??r.rows.length,roundSize:r.roundSize??r.candidates?.length??r.rows.length,canContinue:!old&&r.status!=='running'&&(r.eligible!=null?r.eligible>0:(r.ruleVersion==='global-fit-v1'||r.ruleVersion==='global-fit-v2-profile')&&r.candidates.length>0)};
}
/** @param {History} record */
function archivedItems(record){
 /** @type {Map<string,JobText>} */
 const items=new Map();
 /** @type {(keyof JobText)[]} */
 const fields=['title','company','location','description','requirements','sourceUrl','salary','employmentType'];
 for(const row of [...record.rows,...(record.legacyCandidates??[]),...(record.candidates??[])]){
   const id=row.jobId??/** @type {Candidate} */(row).id,old=items.get(id)??{},snapshot={...row.snapshot,...row};
   items.set(id,{...old,...Object.fromEntries(fields.filter(k=>typeof snapshot[k]==='string'&&snapshot[k]).map(k=>[k,snapshot[k]]))});
 }
 return items;
}
/** @param {{snapshots?:Map<string,JobText>|null}} view @param {string} id */
export function archivedJob(view,id){
 const data=view.snapshots?.get(id)??{};
 return {id,title:'已移出岗位池的岗位',company:'',location:'',description:'',requirements:'',normalizedContent:'',metadata:{},contentHistory:[],sourceName:'匹配历史',...data,historicalOnly:true};
}
/** @param {MatchState} state */
export function scoredJobIds(state){
 /** @type {Set<string>} */
 const ids=new Set();
 for(const history of [state.career?.matchHistory,state.globalMatches]){
   for(const record of history??[])for(const row of record.rows){
     if(row.jobId&&effectiveLevel(row))ids.add(row.jobId);
   }
 }
 return ids;
}
/** @param {MatchState} state @param {string|null} scope @param {string} [id] */
function selectedRows(state,scope,id){
 const r=historyRecord(state,scope);
 /** @type {Map<string,RatedRow>} */
 const rows=new Map();
 const records=scope?(r?[r]:[]):[...(state.career?.matchHistory??[]),...(state.globalMatches??[])];
 for(const record of records)for(const row of record.rows){
   if(id&&row.jobId!==id)continue;
   const fit=effectiveLevel(row);if(!fit)continue;
   // Renaming or continuing another job does not make an old assessment newer.
   const time=Date.parse(row.assessedAt??record.createdAt)||0,prior=rows.get(row.jobId);
   if(!prior||time>=prior.time)rows.set(row.jobId,{time,fit,row});
 }
 return {r,rows};
}
/** @param {MatchState} state @param {string|null} scope @param {string} id */
export function poolAssessment(state,scope,id){
 const {rows}=selectedRows(state,scope,id),entry=rows.get(id);if(!entry)return null;
 const {row,fit}=entry;return {fitLevel:fit,reason:row.reason??row.shortReason??'',evidence:(row.evidence??[]).map(({id,quote})=>({id,quote})),gaps:row.gaps??[],unknowns:row.unknowns??[]};
}
/** @param {MatchState} state @param {ReturnType<typeof poolSelection>} selection */
export function poolMatchSettings(state,selection){
 const {r,rows}=selectedRows(state,selection.scope);
 const grades=new Map([...rows].map(([id,entry])=>[id,entry.fit]));
 // Only compact identifiers and the requested round membership cross the worker boundary.
 return {grades,snapshots:r?archivedItems(r):null,scope:selection.scope?(r?scopeSummary(r,selection.scope):{key:selection.scope,name:'匹配历史不可用'}):null,
   members:r?.membership??(selection.scope?(r?.candidates??r?.rows??[]).map(x=>x.jobId??/** @type {Candidate} */(x).id):null),filter:selection.filter,byFit:selection.byFit};
}
/** @param {string|undefined} level */
function gradeGroup(level) {
 const i=level==null?-1:levels.indexOf(level);
 return i<0?(level?4:5):i;
}

/** @param {string[]|Membership|null} members @returns {string[]|undefined} */
function orderedIds(members) {
 if(Array.isArray(members))return members;
 if(!members)return;
 const packed=unpackScope(members);
 return Array.from({length:members.count},(_,i)=>scopeEntry(packed,i).id);
}

/**
 * @param {Map<string,string>} grades @param {string[]|undefined} ids
 * @param {ReturnType<typeof readKeywordRanks>} keywordHits
 */
function rankJobs(grades,ids,keywordHits) {
 const order=ids??[...grades.keys()];
 /** @type {Map<string,number>} */
 const rank=new Map();
 for(let i=0;i<order.length;i++){
   const id=order[i],level=gradeGroup(grades.get(id));
   rank.set(id,keywordHits
     ? matchResultRank(order.length,i,Math.min(level,4),keywordHits)
     : level*(order.length+1)+(ids?i:0));
 }
 return rank;
}

/** @param {ReturnType<typeof poolMatchSettings>|null|undefined} view */
export function poolMatchQueryOptions(view) {
 if(!view)return {};
 const {members,grades,filter,byFit}=view;
 let ids=orderedIds(members);
 const keywordHits=!Array.isArray(members)&&members?readKeywordRanks(members):null;
 const rank=byFit||keywordHits?rankJobs(grades,ids,keywordHits):undefined;
 // A specified round is an inclusion list. Outside it, unrated means excluding
 // the already scored ids, including jobs not represented by any round yet.
 let excluded=false;
 if(filter!=='all'){
   if(ids)ids=ids.filter(id=>{
     const level=grades.get(id);
     return filter==='unrated'?!level:filter==='rated'?!!level:level===filter;
   });
   else {
     excluded=filter==='unrated';
     ids=[...grades].filter(([,g])=>excluded||filter==='rated'||g===filter).map(([id])=>id);
   }
 }
 return {rank,ids,excluded};
}
