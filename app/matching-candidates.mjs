import {createHash} from 'node:crypto';
import {deflateRawSync,inflateRawSync} from 'node:zlib';
import {buildEvidenceIndex,createJobMatcher} from './matching-evidence-index.mjs';
import {hardFilter} from './global-matching.mjs';
import {keywordTerms,matchingKeywordCount} from './matching-keywords.mjs';

export const MATCH_VERSION='bounded-match-v1';
export const ROUND_LIMIT=30;
const norm=v=>String(v??'').normalize('NFKC').toLowerCase().trim();
export function matchTerms(profile,criteria){return buildEvidenceIndex(profile,criteria).lexicon;}
export function candidateConditions(job,criteria,companies){
 return hardFilter(job,criteria,companies);
}

export function scanMatchingIndex(db,c,terms,check){
 const joining=c.scope==='all'?'':' LEFT JOIN job_user_contexts u ON u.job_id=l.id';
 const scoped=c.scope==='all'?'':c.scope==='saved'?" AND coalesce(json_extract(u.body,'$.favorite'),l.status='saved')":" AND coalesce(json_extract(u.body,'$.inMyJobs'),l.status='converted')";
 const bounds={...c,cities:c.cities,excludeCompanies:[],employmentTypes:[],minimumSalary:null,requiredKeywords:[],excludeKeywords:[],excludeExpired:false};
 const locations=new Map(),none=new Set(),allowed=[];
 if(c.cities.length){
   for(const {location} of db.prepare('SELECT DISTINCT location FROM job_listing').iterate()){
     check();const geo=candidateConditions({location,normalizedContent:''},bounds,none);
     locations.set(location,geo);
     if(!geo.reasons.length)allowed.push(location);
   }
   if(!allowed.length)return encodeScope([]);
 }
 const region=c.cities.length?' AND l.location IN (SELECT value FROM json_each(?))':'';
 const matcher=createJobMatcher(terms);
 const list=db.prepare(`SELECT l.id,l.seq,l.title_lower title,l.company,l.location,s.body screen FROM job_listing l LEFT JOIN job_screen s ON s.job_id=l.id${joining} WHERE l.status!='ignored'${scoped}${region} AND l.id NOT IN (SELECT job_id FROM job_search WHERE recruitment_status IN ('expired','closed'))`);
 const required=keywordTerms(c.requiredKeywords),rankByKeywords=required.length>1;
 const keywords=required.length>0||c.excludeKeywords.length>0;
 const unabridged=db.prepare("SELECT json_extract(body,'$.description') description,json_extract(body,'$.requirements') requirements,json_extract(body,'$.normalizedContent') content FROM job_opportunities WHERE id=?");
 const pay=db.prepare("SELECT json_extract(body,'$.salary') salary FROM job_opportunities WHERE id=?");
 const members=[];
 const remaining={...c,cities:[],excludeCompanies:[],excludeExpired:false};
 const companies=new Set(c.excludeCompanies.map(v=>norm(v).replace(/\s+/g,' ')));
 for(const job of list.iterate(...(c.cities.length?[JSON.stringify(allowed)]:[]))){
   check();
   if(companies.has(norm(job.company).replace(/\s+/g,' ')))continue;
   const geo=locations.get(job.location)??{unknowns:[]};
   const fields=job.screen?JSON.parse(job.screen):{};
   const full=fields.requirementsTruncated||fields.requirements==null||fields.description==null?unabridged.get(job.id):null;
   const description=full?.description??fields.description??'',requirements=full?.requirements??fields.requirements??'';
   const content=keywords?(full?.content||[description,requirements].filter(Boolean).join('\n')):(description||requirements||full?.content||'');
   const j={title:fields.title||job.title,location:job.location,company:job.company,employmentType:fields.employmentType,
     normalizedContent:content,salary:c.minimumSalary===null?null:pay.get(job.id)?.salary};
   const hard=hardFilter(j,remaining,none,required);if(hard.reasons.length)continue;
   const issues=[...new Set([...geo.unknowns,...hard.unknowns,...(!content?['岗位描述缺失']:[])])];
   const rank=matcher.evaluate({title:j.title,education:fields.education,experience:fields.experience,description:description||(!requirements?content:''),requirements});
   const priority=rank.priority+(c.preferredCities.some(v=>norm(job.location).includes(norm(v).replace(/市$/,'')))?3:0);
   members.push({id:job.id,seq:job.seq,priority,lane:rank.lane,unknown:issues.length>0,keywordHits:rankByKeywords?matchingKeywordCount(j,required):0});
 }
 // Sort compact rows only; SQLite need not spool the complete description for a sequence sort.
 members.sort((a,b)=>b.keywordHits-a.keywordHits||b.priority-a.priority||a.seq-b.seq);
 const scope=encodeScope(members);
 if(rankByKeywords&&members[0]?.keywordHits){
  const data=Buffer.allocUnsafe(members.length*4);
  members.forEach((row,i)=>data.writeUInt32LE(row.keywordHits,i*4));
  scope.keywordRanks={packed:deflateRawSync(data,{level:1}).toString('base64'),hash:createHash('sha256').update(data).digest('hex')};
 }
 // Frozen signals let later rounds balance only comparable candidates, even after a restart.
 let firstLane=0;
 if(members.some(row=>{if(!row.lane)return false;if(!firstLane)firstLane=row.lane;return row.lane!==firstLane;})){
  const data=Buffer.allocUnsafe(members.length*6);
  for(const [i,row] of members.entries()){data.writeUInt16LE(row.priority,6*i);data.writeInt32LE(row.lane,6*i+2);}
  scope.rankHints={packed:deflateRawSync(data,{level:1}).toString('base64'),hash:createHash('sha256').update(data).digest('hex')};
 }
 return scope;
}

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function encodeScope(rows){
 const packed=Buffer.alloc(rows.length*17),legacyIds=[];let offset=0,unknown=0;
 for(const {id,unknown:review} of rows){
   if(typeof id!=='string'||!id.length)throw Error('match_invalid_scope');
   if(uuid.test(id)&&id===id.toLowerCase())Buffer.from(id.replaceAll('-',''),'hex').copy(packed,offset);
   else legacyIds.push([offset/17,id]);
   packed[offset+16]=review?1:0;offset+=17;if(review)unknown++;
 }
 const hash=createHash('sha256').update(packed);if(legacyIds.length)hash.update(JSON.stringify(legacyIds));
 return {count:rows.length,unknown,fingerprint:hash.digest('hex'),packed:deflateRawSync(packed,{level:1}).toString('base64'),...(legacyIds.length?{legacyIds}:{})};
}
export function unpackScope(scope){
 const data=inflateRawSync(Buffer.from(scope.packed,'base64'),{maxOutputLength:Math.max(1,scope.count*17)});
 const hash=createHash('sha256').update(data);if(scope.legacyIds?.length){hash.update(JSON.stringify(scope.legacyIds));data.legacyIds=new Map(scope.legacyIds);}
 if(data.length!==scope.count*17||hash.digest('hex')!==scope.fingerprint)throw Error('match_invalid_scope');
 return data;
}
export function scopeEntry(data,i){
 if(data.legacyIds?.has(i))return {id:data.legacyIds.get(i),unknown:!!data[i*17+16]};
 const hex=data.toString('hex',i*17,i*17+16);
 return {id:hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20),unknown:!!data[i*17+16]};
}
export function readKeywordRanks(scope){
 if(!scope?.keywordRanks)return null;
 const data=inflateRawSync(Buffer.from(scope.keywordRanks.packed,'base64'),{maxOutputLength:Math.max(1,scope.count*4)});
 if(data.length!==scope.count*4||createHash('sha256').update(data).digest('hex')!==scope.keywordRanks.hash)throw Error('match_invalid_scope');
 return i=>data.readUInt32LE(i*4);
}
// Keyword tier first, then old grade and scope order.
export function matchResultRank(count,index,grade,keywordHits){
 return ((keywordHits?keywordHits(0)-keywordHits(index):0)*5+grade)*(count+1)+index;
}
export function readRankHints(scope){
 if(!scope?.rankHints)return null;
 const data=inflateRawSync(Buffer.from(scope.rankHints.packed,'base64'),{maxOutputLength:Math.max(1,scope.count*6)});
 if(data.length!==scope.count*6||createHash('sha256').update(data).digest('hex')!==scope.rankHints.hash)throw Error('match_invalid_scope');
 return {priority:i=>data.readUInt16LE(i*6),lane:i=>data.readInt32LE(i*6+2)};
}

