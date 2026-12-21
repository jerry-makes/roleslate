import {unpackScope,scopeEntry,readKeywordRanks,matchResultRank} from './matching-candidates.mjs';
import {matchingRecordName as title} from './public/matching-record-name.mjs';

export const levels=['extreme','high','medium','low'];
const oldLevels=['potential_fit','needs_verification','lower_priority'];
const effectiveLevel=row=>levels.includes(row.fitLevel)?row.fitLevel:oldLevels.includes(row.screeningState)?row.screeningState:null;
const reject=()=>{throw Error('invalid_opportunity_query');};
export function poolSelection(params){
 const query=new URLSearchParams(params);
 const field=name=>{if(query.getAll(name).length>1)reject();const value=query.get(name);query.delete(name);return value;};
 const scope=field('matchScope'),filter=field('matchFit')||'all',byFit=query.get('sort')==='matchFit';
 if(scope&&(!/^(match|legacy):[^:]{1,100}$/.test(scope))||!['all','rated','unrated',...levels].includes(filter))reject();
 if(byFit){if(query.getAll('sort').length!==1)reject();query.set('sort','publishedDesc');}
 return {query,scope,filter,byFit};
}
function historyRecord(state,scope){
 if(!scope)return null;
 const old=scope.startsWith('legacy:'),id=scope.slice(scope.indexOf(':')+1);
 return (old?state.career?.matchHistory:state.globalMatches)?.find(record=>record.id===id)??null;
}
export function scopeSummary(r,scope){
 const old=scope.startsWith('legacy:');
 return {id:r.id,key:scope,name:old?r.name||'历史初筛':title(r),status:r.status,error:r.error,reviewed:r.rows.length,eligible:r.eligible??r.candidates?.length??r.rows.length,
   ...(r.status==='running'&&r.stage?{stage:r.stage}:{}),
   roundReviewed:r.roundReviewed??r.rows.length,roundSize:r.roundSize??r.candidates?.length??r.rows.length,canContinue:!old&&r.status!=='running'&&(r.eligible!=null?r.eligible>0:['global-fit-v1','global-fit-v2-profile'].includes(r.ruleVersion)&&r.candidates.length>0)};
}
function archivedItems(record){
 const items=new Map();
 for(const row of [...record.rows,...(record.legacyCandidates??[]),...(record.candidates??[])]){
   const id=row.jobId??row.id,old=items.get(id)??{},snapshot={...row.snapshot,...row};
   items.set(id,{...old,...Object.fromEntries(['title','company','location','description','requirements','sourceUrl','salary','employmentType'].filter(k=>typeof snapshot[k]==='string'&&snapshot[k]).map(k=>[k,snapshot[k]]))});
 }
 return items;
}
export function archivedJob(view,id){
 const data=view.snapshots?.get(id)??{};
 return {id,title:'已移出岗位池的岗位',company:'',location:'',description:'',requirements:'',normalizedContent:'',metadata:{},contentHistory:[],sourceName:'匹配历史',...data,historicalOnly:true};
}
export function scoredJobIds(state){
 const ids=new Set();
 for(const history of [state.career?.matchHistory,state.globalMatches]){
   for(const record of history??[])for(const row of record.rows){
     if(row.jobId&&effectiveLevel(row))ids.add(row.jobId);
   }
 }
 return ids;
}
function selectedRows(state,scope,id){
 const r=historyRecord(state,scope),rows=new Map();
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
export function poolAssessment(state,scope,id){
 const {rows}=selectedRows(state,scope,id),entry=rows.get(id);if(!entry)return null;
 const {row,fit}=entry;return {fitLevel:fit,reason:row.reason??row.shortReason??'',evidence:(row.evidence??[]).map(({id,quote})=>({id,quote})),gaps:row.gaps??[],unknowns:row.unknowns??[]};
}
export function poolMatchSettings(state,selection){
 const {r,rows}=selectedRows(state,selection.scope);
 const grades=new Map([...rows].map(([id,entry])=>[id,entry.fit]));
 // Only compact identifiers and the requested round membership cross the worker boundary.
 return {grades,snapshots:r?archivedItems(r):null,scope:selection.scope?(r?scopeSummary(r,selection.scope):{key:selection.scope,name:'匹配历史不可用'}):null,
   members:r?.membership??(selection.scope?(r?.candidates??r?.rows??[]).map(x=>x.jobId??x.id):null),filter:selection.filter,byFit:selection.byFit};
}
export function poolMatchQueryOptions(view){
 if(!view)return {};
 const members=view.members;let ids;
 if(Array.isArray(members))ids=members;
 else if(members){const packed=unpackScope(members);ids=Array.from({length:members.count},(_,i)=>scopeEntry(packed,i).id);}
 const group=level=>{const i=levels.indexOf(level);return i<0?(level?4:5):i;};
 let rank;
 const keywordHits=!Array.isArray(members)&&members?readKeywordRanks(members):null;
 if(view.byFit||keywordHits){
   const order=ids??[...view.grades.keys()];rank=new Map();
   for(let i=0;i<order.length;i++){const id=order[i];const level=group(view.grades.get(id));rank.set(id,keywordHits?matchResultRank(order.length,i,Math.min(level,4),keywordHits):level*(order.length+1)+(ids?i:0));}
 }
 let excluded=false;
 if(view.filter!=='all'){
   if(ids)ids=ids.filter(id=>{const level=view.grades.get(id);return view.filter==='unrated'?!level:view.filter==='rated'?!!level:level===view.filter;});
   else {excluded=view.filter==='unrated';ids=[...view.grades].filter(([,g])=>excluded||view.filter==='rated'||g===view.filter).map(([id])=>id);}
 }
 return {rank,ids,excluded};
}
