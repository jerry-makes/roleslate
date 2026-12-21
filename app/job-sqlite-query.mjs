// Indexed local projections. Substring search intentionally supports one/two Chinese characters.
import {prepareTitleProjection,titleIndexPending} from './job-title-index.mjs';
import {titleNeedles,shortTitleQuery,shortTitleMatch} from './job-title-search.mjs';
import {poolMatchQueryOptions,archivedJob} from './pool-match-results.mjs';
import {inspectJobRisk,JOB_RISK_VERSION} from './job-risk.mjs';
import {jobRiskGroup,salaryDisclosed,parseJobPoolQuery,jobPoolSignals,recruitmentKind,employmentKinds,isNewOpportunity,groupCompanyJobs,summarizeCompanyGroup} from './job-pool.mjs';
import {POOL_DEADLINE_DAYS} from './pool-update-statistics.mjs';
import {geography,geographyOptions,sourceCategory,education,experience} from './pool-facets.mjs';
import {canonicalProvince,canonicalCity} from './geography-catalog.mjs';
import {opportunityView,OPPORTUNITY_STATUSES,effectiveRecruitmentStatus} from './job-opportunities.mjs';
import {jobUserState} from './job-context.mjs';
import {localPersonalScreening} from './job-personal-screening.mjs';
import {discoveryRecommendation} from './discovery-preferences.mjs';
import {COMPANY_PREVIEW_LIMIT,COMPANY_JOBS_PAGE_SIZE,companyJob,companyLink,companyNoticeKey,companyProvinces} from './job-company-view.mjs';
const compare=(a,b)=>a<b?-1:a>b?1:0,time=value=>Number.isFinite(Date.parse(value))?Date.parse(value):null;
const companyKey=(company,id)=>company?.normalize('NFKC').replace(/\s+/g,' ').trim()||'unknown:'+id;
export function forEachStoredJob(db,work){let last=0;while(true){const rows=db.prepare('SELECT rowid position,body FROM job_opportunities WHERE rowid>? ORDER BY rowid LIMIT 250').all(last);if(!rows.length)return;for(const row of rows){work(JSON.parse(row.body));last=row.position;}}}
export function installJobSearchSchema(db){
 db.exec(`CREATE TABLE job_search(job_id TEXT PRIMARY KEY REFERENCES job_opportunities(id) ON DELETE CASCADE,company_key TEXT NOT NULL,category TEXT NOT NULL,education TEXT NOT NULL,experience TEXT NOT NULL,recruitment TEXT NOT NULL,employment TEXT NOT NULL,national INTEGER NOT NULL,risk_base TEXT NOT NULL,risk_group TEXT NOT NULL,recruitment_status TEXT NOT NULL,valid_through REAL,updated REAL,duplicate_key TEXT NOT NULL,source_name TEXT NOT NULL);
 CREATE TABLE job_places(job_id TEXT NOT NULL REFERENCES job_opportunities(id) ON DELETE CASCADE,province TEXT NOT NULL,city TEXT NOT NULL,PRIMARY KEY(job_id,province,city));
 CREATE INDEX search_company ON job_search(company_key,job_id);
 CREATE INDEX search_facets ON job_search(category,recruitment,education,experience,job_id);
 CREATE INDEX search_risk ON job_search(risk_group,job_id);
 CREATE INDEX search_duplicate ON job_search(duplicate_key,job_id);
 CREATE INDEX places_province_city ON job_places(province,city,job_id);
 CREATE INDEX places_city ON job_places(city,job_id);
 CREATE INDEX job_external_sequence ON job_opportunities(source,external_id,seq);`);installListingSchema(db);
}
function installListingSchema(db){db.exec(`CREATE TABLE job_screen(job_id TEXT PRIMARY KEY REFERENCES job_opportunities(id) ON DELETE CASCADE,body TEXT NOT NULL);
 CREATE TABLE job_listing(id TEXT PRIMARY KEY REFERENCES job_opportunities(id) ON DELETE CASCADE,seq INTEGER NOT NULL,title_lower TEXT NOT NULL,title_sort TEXT NOT NULL,company TEXT NOT NULL,company_lower TEXT NOT NULL,location TEXT NOT NULL,location_lower TEXT NOT NULL,status TEXT NOT NULL,source TEXT NOT NULL,source_type TEXT NOT NULL,discovered REAL NOT NULL,published REAL,published_text TEXT);
 CREATE INDEX listing_status ON job_listing(status);CREATE INDEX listing_source ON job_listing(source,source_type);CREATE INDEX listing_company ON job_listing(company);CREATE INDEX listing_location ON job_listing(location);
 CREATE INDEX listing_discovered_desc ON job_listing(discovered DESC,id);CREATE INDEX listing_discovered_asc ON job_listing(discovered,id);
 CREATE INDEX listing_published_desc ON job_listing((published IS NULL),published DESC,discovered DESC,id);CREATE INDEX listing_published_asc ON job_listing((published IS NULL),published,discovered DESC,id);
 CREATE INDEX listing_title ON job_listing(title_sort,discovered DESC,id);`);}
export function createJobListingWriter(db){prepareTitleProjection(db);const write=db.prepare('INSERT OR REPLACE INTO job_listing VALUES ('+Array(14).fill('?').join(',')+')'),seq=db.prepare('SELECT seq,title_sort FROM job_opportunities WHERE id=?');return item=>{const raw=seq.get(item.id);write.run(item.id,raw.seq,item.title.toLowerCase(),raw.title_sort,item.company,item.company.toLowerCase(),item.location,item.location.toLowerCase(),item.status,item.source,item.sourceType,time(item.discoveredAt),time(item.publishedAt??item.sourceDetails?.publishedAt),item.publishedAt??null);};}
export function upgradeJobSearchSchema(db){
 installListingSchema(db);db.exec('INSERT INTO job_screen SELECT job_id,screen FROM job_search; ALTER TABLE job_search DROP COLUMN screen');forEachStoredJob(db,createJobListingWriter(db));
}
export function ensureJobSalaryProjection(db){
 if(db.prepare("SELECT 1 FROM sqlite_schema WHERE name='job_salary_disclosed' AND type='table'").get())return;
 db.transaction(()=>{
  db.exec('CREATE TABLE IF NOT EXISTS job_salary_disclosed(job_id TEXT PRIMARY KEY REFERENCES job_opportunities(id) ON DELETE CASCADE) WITHOUT ROWID');
  rebuildJobSalaryProjection(db);
 })();
}
export function rebuildJobSalaryProjection(db){
 db.exec('DELETE FROM job_salary_disclosed');
 const put=db.prepare('INSERT OR IGNORE INTO job_salary_disclosed VALUES (?)');
 forEachStoredJob(db,item=>{if(salaryDisclosed(item))put.run(item.id);});
}
export function createJobProjectionWriter(db){
 ensureJobSalaryProjection(db);
 const includeSalary=db.prepare('INSERT OR IGNORE INTO job_salary_disclosed VALUES (?)'),excludeSalary=db.prepare('DELETE FROM job_salary_disclosed WHERE job_id=?');
 const write=db.prepare('INSERT OR REPLACE INTO job_search VALUES ('+Array(15).fill('?').join(',')+')'),screenWrite=db.prepare('INSERT OR REPLACE INTO job_screen VALUES (?,?)'),listing=createJobListingWriter(db),remove=db.prepare('DELETE FROM job_places WHERE job_id=?'),place=db.prepare('INSERT OR IGNORE INTO job_places VALUES (?,?,?)');
 const updateObserved=db.prepare('UPDATE job_search SET recruitment_status=?, valid_through=?, updated=? WHERE job_id=?');
 const screen=(item,recruitmentStatus)=>{
  const data=Object.fromEntries(['title','company','location','description','requirements','education','experience','employmentType','publishedAt','sourceDetails'].map(k=>[k,item[k]]));
  if(data.requirements?.length>1200){data.requirements=data.requirements.slice(0,1200).replace(/[\uD800-\uDBFF]$/,'');data.requirementsTruncated=true;}
  screenWrite.run(item.id,JSON.stringify({...data,recruitmentStatus}));
 };
 return (item,previous)=>{
  const recruitmentStatus=effectiveRecruitmentStatus(item);
  const paid=salaryDisclosed(item);
  if(!previous||paid!==salaryDisclosed(previous))(paid?includeSalary:excludeSalary).run(item.id);
  if(previous){
   // Content and listing identity did not change; keep geography and search indexes in place.
   const {changes}=updateObserved.run(recruitmentStatus,time(item.sourceDetails?.validThrough),time(item.fetchedAt??item.updatedAt),item.id);
   if(changes){
    if(recruitmentStatus!==effectiveRecruitmentStatus(previous)||JSON.stringify(item.sourceDetails)!==JSON.stringify(previous.sourceDetails))screen(item,recruitmentStatus);
    return;
   }
  }
  const geo=geography(item.location),risk=inspectJobRisk({...item,publishedAt:null,sourceDetails:{...item.sourceDetails,publishedAt:null,validThrough:null},publisherAvailability:undefined,recruitmentVerification:undefined,recruitmentStatus:'unknown'});
  write.run(item.id,companyKey(item.company,item.id),sourceCategory(item),education(item.education),experience(item.experience),recruitmentKind(item),JSON.stringify(employmentKinds(item)),geo.national?1:0,risk.status,jobRiskGroup(risk),recruitmentStatus,time(item.sourceDetails?.validThrough),time(item.fetchedAt??item.updatedAt),[item.company,item.title,item.location].map(v=>String(v??'').normalize('NFKC').replace(/\s+/g,'').toLowerCase()).join('\0'),item.sourceName??item.source);screen(item,recruitmentStatus);listing(item);
  remove.run(item.id);for(const province of geo.provinces)place.run(item.id,province,'');for(const p of geo.places)place.run(item.id,p.province,p.city);
 };
}
export const JOB_PROJECTION_VERSION=JOB_RISK_VERSION;

function readCompanySummaries(db,{table,where,args,order,groupOrder,pageSize,page,stamp,localStart,notices,applyLinks,rankTable,rankOrder,fullCounts}){
 let groups;
 if(rankTable){
  // Rank all companies from the narrow listing projection. Read search details only for the visible companies.
  const {field,extreme,direction}=rankOrder;
  // Normalize each distinct employer name, not each vacancy. Combine aliases after aggregating the raw names.
  const blank=!!db.prepare("WITH names AS MATERIALIZED (SELECT DISTINCT company FROM job_listing WHERE company!='') SELECT 1 FROM names WHERE pool_company_key(company,'')='unknown:' LIMIT 1").get();
  const ranking=blank?'SELECT pool_company_key(j.company,j.id) key'+rankTable+' GROUP BY key ORDER BY '+groupOrder+',key':
   'WITH companies AS (SELECT j.company name,'+extreme+'('+field+') score,max(j.discovered) latest'+rankTable+' GROUP BY j.company) '+
   "SELECT pool_company_key(name,'') key FROM companies GROUP BY key ORDER BY "+extreme+'(score) '+direction+' NULLS LAST,max(latest) DESC,key';
  const ranked=db.prepare(ranking+' LIMIT ? OFFSET ?').all(...args,pageSize,(page-1)*pageSize);
  if(!ranked.length)return {companies:[],n:0,recruiting:0,discoveredToday:0};
  const keys=ranked.map(row=>row.key);
  const values=db.prepare('SELECT s.company_key key,min(j.company) name,count(*) count,group_concat(DISTINCT s.recruitment) kinds,'+
   'max(s.updated) updated,min(CASE WHEN s.valid_through>=? THEN s.valid_through END) deadline,max(j.published) published'+
   table+' AND s.company_key IN ('+keys.map(()=>'?').join(',')+') GROUP BY s.company_key').all(stamp,...args,...keys);
  const byKey=new Map(values.map(row=>[row.key,row]));
  groups=keys.map(key=>({...byKey.get(key),n:fullCounts.n,recruiting:fullCounts.recruiting,discoveredToday:fullCounts.discoveredToday}));
 }else groups=db.prepare('SELECT s.company_key key,min(j.company) name,count(*) count,'+
  'group_concat(DISTINCT s.recruitment) kinds,max(s.updated) updated,'+
  'min(CASE WHEN s.valid_through >= ? THEN s.valid_through END) deadline,max(j.published) published,'+
  "sum(count(*)) OVER() n,sum(sum(s.recruitment_status='active')) OVER() recruiting,"+
  'sum(sum(j.discovered>=? AND j.discovered<?)) OVER() discoveredToday'+
  table+' GROUP BY s.company_key ORDER BY '+groupOrder+',s.company_key LIMIT ? OFFSET ?')
  .all(stamp,localStart,localStart+86400000,...args,pageSize,(page-1)*pageSize);
 if(!groups.length)return {companies:[],n:0,recruiting:0,discoveredToday:0};
 const keys=groups.map(group=>group.key);
 const sampleScope=table+(where?' AND ':' WHERE ')+'s.company_key IN ('+keys.map(()=>'?').join(',')+')';
 const previews=db.prepare('WITH picked AS MATERIALIZED (SELECT j.id,s.company_key key,j.location,j.source,j.status,'+
  'row_number() OVER (PARTITION BY s.company_key ORDER BY '+order+') slot'+sampleScope+
  '),regions AS (SELECT key,company_provinces(location) provinces FROM picked GROUP BY key) '+
  "SELECT p.*,o.canonical,json_extract(o.body,'$.title') title,json_extract(o.body,'$.sourceUrl') sourceUrl,"+
  "json_extract(o.body,'$.metadata.workspaceId') workspaceId,r.provinces,"+
  "coalesce(json_extract(fc.body,'$.favorite'),p.status='saved') favorite "+
  'FROM picked p JOIN regions r ON r.key=p.key JOIN job_opportunities o ON o.id=p.id LEFT JOIN job_user_contexts fc ON fc.job_id=p.id '+
  'WHERE p.slot<=? ORDER BY p.key,p.slot').all(...args,...keys,COMPANY_PREVIEW_LIMIT);
 const byKey=new Map();
 for(const row of previews){
  if(!byKey.has(row.key))byKey.set(row.key,[]);
  byKey.get(row.key).push(row);
 }
 const companies=groups.map(group=>{
  const rows=byKey.get(group.key)??[],first=rows[0];
  const sharedNotice=first&&group.count===rows.length&&rows.every(row=>row.source===first.source&&row.canonical===first.canonical)
    ?notices.get(companyNoticeKey(first.source,first.canonical)):null;
  const provinces=first?JSON.parse(first.provinces):[];
  return {key:group.key,name:group.name,count:group.count,locations:provinces.slice(0,3),
   locationCount:provinces.length,types:group.kinds?.split(',').filter(type=>type!=='unknown')??[],
   favoriteJob:group.count===1&&first?{id:first.id,title:first.title,favorite:!!first.favorite}:null,
   updatedAt:group.updated==null?null:new Date(group.updated).toISOString(),deadline:group.deadline==null?null:new Date(group.deadline).toISOString(),
   publishedAt:group.published==null?null:new Date(group.published).toISOString(),
   titles:rows.map(row=>row.title),link:group.count===1&&first?companyLink(first,notices,applyLinks):sharedNotice?{kind:'original',url:sharedNotice.url}:null};
 });
 const {n,recruiting,discoveredToday}=groups[0];
 return {companies,n,recruiting,discoveredToday};
}

function matchingTitleIds(db,needles){
 if(!titleIndexPending(db)&&needles.length===1&&shortTitleQuery(needles[0]))return {sql:'SELECT job_id FROM pool_title_keys WHERE instr(terms,?)>0 AND pool_short_title_match(title,?)',args:[needles[0],needles[0]]};
 const sql='SELECT job_id FROM pool_title_keys WHERE '+needles.map(()=>'instr(terms,?)>0').join(' OR ');
 if(!titleIndexPending(db))return {sql,args:needles};
 // During backfill literal titles remain searchable across every page and scope.
 return {sql:'SELECT id FROM job_listing WHERE instr(pool_compact_title(title_lower),?)>0',args:[needles[0]]};
}
function readCompanyJobs(db,{from,orderJoin,condition,args,order,q,scope,notices,applyLinks}){
 const where=condition+' AND s.company_key=?',withBodies=from+' JOIN job_opportunities o ON o.id=j.id';
 const values=[...args,scope.key];
 const table=withBodies+where;
 const groups=[];
 if(notices.size){
  for(const row of db.prepare('SELECT j.source,o.canonical,count(*) count'+table+' AND o.canonical IS NOT NULL GROUP BY j.source,o.canonical').iterate(...values)){
   const notice=notices.get(companyNoticeKey(row.source,row.canonical));
   if(notice)groups.push({id:notice.id,title:notice.title,url:notice.url,count:row.count});
  }
 }
 let filtered=where;
 if(scope.notice){
  const notice=notices.get(scope.notice);
  if(!notice||!groups.some(group=>group.id===scope.notice))return {unavailableAnnouncement:true};
  filtered+=' AND j.source=? AND o.canonical=?';
  values.push(notice.source,notice.canonical);
 }
 if(scope.keyword){
  const needle=scope.keyword.toLowerCase(),titles=matchingTitleIds(db,titleNeedles(needle));
  filtered+=` AND (j.id IN (${titles.sql}) OR instr(j.location_lower,?)>0
   OR instr(CASE s.recruitment WHEN 'campus' THEN '校招' WHEN 'social' THEN '社招' WHEN 'internship' THEN '实习' ELSE '' END,?)>0
   OR instr(lower(json_extract(o.body,'$.education')),?)>0 OR instr(lower(json_extract(o.body,'$.experience')),?)>0
   OR EXISTS(SELECT 1 FROM job_places g WHERE g.job_id=j.id AND instr(g.province,?)>0))`;
  values.push(...titles.args,needle,needle,needle,needle,needle);
 }
 const total=db.prepare('SELECT count(*) count'+withBodies+filtered).get(...values).count;
 const page=Math.min(q.page,Math.max(1,Math.ceil(total/COMPANY_JOBS_PAGE_SIZE)));
 const jobs=db.prepare("SELECT o.body,coalesce(json_extract(fc.body,'$.favorite'),j.status='saved') favorite"+withBodies+
  ' LEFT JOIN job_user_contexts fc ON fc.job_id=j.id'+orderJoin+filtered+' ORDER BY '+order+' LIMIT ? OFFSET ?')
  .all(...values,COMPANY_JOBS_PAGE_SIZE,(page-1)*COMPANY_JOBS_PAGE_SIZE).map(row=>companyJob(JSON.parse(row.body),notices,applyLinks,row.favorite));
 return {jobs,total,page,pageSize:COMPANY_JOBS_PAGE_SIZE,announcements:groups};
}

export function createSQLJobPoolQuery(db){
 let settings={},optionCache;
 const changes=db.prepare('SELECT total_changes() value'),dataVersion=db.prepare('PRAGMA data_version');
 function globalOptions(){
  const version=changes.get().value,external=dataVersion.get().data_version;
  if(optionCache?.version===version&&optionCache.external===external)return optionCache.data;
  const distinct=field=>db.prepare('SELECT DISTINCT '+field+' value FROM job_listing WHERE '+field+"!=''").all().map(r=>r.value).sort(compare);
  const tags=new Map();for(const row of db.prepare('SELECT t.label,t.label_lower FROM job_tags t JOIN job_user_contexts c ON c.job_id=t.job_id ORDER BY c.seq,t.position').all())if(!tags.has(row.label_lower))tags.set(row.label_lower,row.label);
  const sourcePairs=db.prepare('SELECT DISTINCT source,source_type FROM job_listing').all();
  const sources=[...new Set(sourcePairs.flatMap(row=>[row.source,row.source_type]).filter(Boolean))].sort(compare);
  const latest=db.prepare('SELECT j.source,s.source_name FROM job_listing j JOIN job_search s ON s.job_id=j.id WHERE j.source=? AND j.seq=(SELECT max(seq) FROM job_listing WHERE source=?)');
  const latestSources=[...new Set(sourcePairs.map(row=>row.source))].flatMap(source=>latest.all(source,source));
  const data={sourceNames:Object.fromEntries(latestSources.map(r=>[r.source,r.source_name])),companies:distinct('company'),locations:distinct('location'),tags:[...tags.values()].sort(compare),sources};
  optionCache={version,external,data};return data;
 }
  db.function('pool_short_title_match',{deterministic:true},(title,q)=>Number(shortTitleMatch(title,q)));
 db.function('pool_compact_title',{deterministic:true},title=>title.normalize('NFKC').replace(/\s+/gu,'').toLowerCase());
 db.function('pool_title_reference',{deterministic:true},(title,ref)=>Number(title.normalize('NFKC').toLowerCase().split(/[^a-z0-9_-]+/u).includes(ref)));
 db.function('pool_company_key',{deterministic:true},companyKey);
 db.aggregate('company_provinces',{start:()=>new Set(),step:(names,location)=>{
  for(const province of companyProvinces(location))names.add(province);
  return names;
 },result:names=>JSON.stringify([...names].sort(compare))});
 db.function('pool_personal',text=>localPersonalScreening(JSON.parse(text),settings).status);
 db.function('pool_score',text=>{const item=JSON.parse(text),preferences=settings.preferences,profile=settings.profile,wishes=preferences?.directions.length?preferences:profile?.personalInformation?.targetRole?{...preferences,directions:[profile.personalInformation.targetRole],cities:preferences?.cities??[],recruitmentType:preferences?.recruitmentType??''}:preferences;return discoveryRecommendation(item,wishes).score+localPersonalScreening(item,settings).checks.filter(r=>['education','experience'].includes(r.dimension)).reduce((n,r)=>n+(r.state==='related'?1:r.state==='review'?-1:0),0);});
 db.function('pool_rank',id=>settings.rank?.get(id)??1e30);
 const listingFrom=' FROM job_listing j',searchJoin=' JOIN job_search s ON s.job_id=j.id';
 const activeCondition="j.status!='ignored'",ignoredJobs="SELECT id FROM job_listing WHERE status='ignored'";
 const anyIgnored=db.prepare(ignoredJobs+' LIMIT 1');
 return (params=new URLSearchParams(),options={},companyMode=false)=>{
  const match=poolMatchQueryOptions(options.poolMatch);
  if(match.rank)options={...options,rank:match.rank};
  let poolTotal,broadRegion=false,regionClauseCount=0;
  const listingTotal=()=>poolTotal??=db.prepare('SELECT count(*) n FROM job_listing').get().n;
  const q=parseJobPoolQuery(params),now=options.now??new Date(),stamp=+now,joins=(q.userState==='unfollowed'?' LEFT JOIN job_user_contexts c ON c.job_id=j.id':'')+(q.hasPlan!=='any'?' LEFT JOIN job_action_plans p ON p.job_id=j.id':'')+(q.personalFit!=='all'?' LEFT JOIN job_screen k ON k.job_id=j.id':''),from=listingFrom+searchJoin+joins,orderJoin=!options.rank&&q.sort==='recommended'&&q.personalFit==='all'?' LEFT JOIN job_screen k ON k.job_id=j.id':'';settings={...options,now};const clauses=[],args=[];
  const add=(sql,...values)=>{clauses.push(sql);args.push(...values);},inValues=(column,values)=>{if(values.length)add(column+' IN ('+values.map(()=>'?').join(',')+')',...values);};
  if(match.ids&&(!match.excluded||match.ids.length))add('j.id '+(match.excluded?'NOT IN':'IN')+' (SELECT value FROM json_each(?))',JSON.stringify(match.ids));
  if(options.matchOnly)add('pool_rank(j.id)<1e30');
  const risk=`CASE WHEN s.risk_base IN ('signals','insufficient') THEN s.risk_base WHEN s.risk_base='verify' OR j.published>${stamp} OR j.published<${stamp-90*86400000} OR s.valid_through<${stamp} OR s.recruitment_status IN ('expired','closed') THEN 'verify' ELSE 'clear' END`;
  if(q.risk!=='all')add(q.risk==='attention'?`(${risk})!='clear'`:`(${risk})=?`,...(q.risk==='attention'?[]:[q.risk]));
  if(q.personalFit!=='all')add('pool_personal(k.body)=?',q.personalFit);
  if(q.status[0]==='active')add(activeCondition);else if(q.status[0]!=='all')inValues('j.status',q.status);
  const endedJobs="SELECT job_id FROM job_search WHERE recruitment_status IN ('closed','expired')";
  const openCondition='j.id NOT IN ('+endedJobs+')';
  if(q.recruitmentStatus==='closed')add('j.id IN ('+endedJobs+')');
  else if(q.recruitmentStatus==='open'){
   // Keep the usual indexed fast path until there is an ended job to hide.
   if(db.prepare(endedJobs+' LIMIT 1').get())add(openCondition);
  }else if(q.recruitmentStatus!=='all')add('s.recruitment_status=?',q.recruitmentStatus);
  const deadlineEnd=stamp+POOL_DEADLINE_DAYS*86400000;
  if(q.deadlineWithin!=='any')add('s.valid_through BETWEEN ? AND ?',stamp,deadlineEnd);
  if(q.userState==='saved'||q.userState==='my_jobs'){
   // Personal collections are usually much smaller than the pool. Explicit false overrides legacy status.
   const [field,status]=q.userState==='saved'?['favorite','saved']:['inMyJobs','converted'];
   add(`j.id IN (SELECT job_id FROM job_user_contexts WHERE json_extract(body,'$.${field}')=1
     UNION ALL SELECT legacy.id FROM job_listing legacy LEFT JOIN job_user_contexts c ON c.job_id=legacy.id
     WHERE legacy.status=? AND json_extract(c.body,'$.${field}') IS NULL)`,status);
  }else if(q.userState==='unfollowed'){
   add("NOT coalesce(json_extract(c.body,'$.favorite'),j.status='saved') AND NOT coalesce(json_extract(c.body,'$.inMyJobs'),j.status='converted')");
  }
  if(options.companyDirectory){
   add("j.company!=''");
   if(q.q)add('instr(j.company_lower,?)>0',q.q.toLowerCase());
   const rows=db.prepare('SELECT min(j.company) name'+from+' WHERE '+clauses.join(' AND ')+
    ' GROUP BY s.company_key ORDER BY count(*) DESC,s.company_key LIMIT ? OFFSET ?')
    .all(...args,q.pageSize+1,(q.page-1)*q.pageSize);
   return {names:rows.slice(0,q.pageSize).map(row=>row.name),hasMore:rows.length>q.pageSize};
  }
  if(q.salaryDisclosure!=='all')add('j.id '+(q.salaryDisclosure==='disclosed'?'IN':'NOT IN')+' (SELECT job_id FROM job_salary_disclosed)');
  inValues('j.location',q.location);inValues('j.company',q.company);
  if(q.province||q.city){
   const province=canonicalProvince(q.province),city=canonicalCity(q.city,province),parts=[],values=[];
   if(province){parts.push('g.province=?');values.push(province);}
   if(city){parts.push('g.city=?');values.push(city);}else if(province)parts.push("g.city=''");
   if(parts.length){
    const place=parts.join(' AND ');
     if(!options.companyJobs&&q.poolMetric==='all'&&q.riskGroup==='all'&&(!clauses.length||clauses.length===1&&clauses[0]===activeCondition)&&listingTotal()>=10000){
      const regional=db.prepare('SELECT count(*) n FROM job_places g WHERE '+place).get(...values).n;
      broadRegion=regional>=poolTotal/20;
     }
    add(options.companyJobs?'(s.national=1 OR EXISTS(SELECT 1 FROM job_places g WHERE g.job_id=j.id AND '+place+'))':
     '(j.id IN (SELECT g.job_id FROM job_places g WHERE '+place+' UNION ALL SELECT job_id FROM job_search WHERE national=1))',...values);
     regionClauseCount=clauses.length;
   }
  }
  for(const [value,column]of [[q.sourceCategory,'s.category'],[q.education,'s.education'],[q.experience,'s.experience']])if(value)add(column+'=?',value);
  if(q.recruitmentType!=='all')add('s.recruitment=?',q.recruitmentType);
  if(q.employmentType!=='all')add('instr(s.employment,?)>0',JSON.stringify(q.employmentType));
  if(q.newOnly==='yes')add('j.discovered>? AND j.discovered<=?',stamp-86400000,stamp);
  if(q.hasPlan!=='any')add('coalesce(p.has_plan,0)=?',q.hasPlan==='yes'?1:0);
  if(q.source.length)add('(j.source IN ('+q.source.map(()=>'?').join(',')+') OR j.source_type IN ('+q.source.map(()=>'?').join(',')+'))',...q.source,...q.source);
  if(q.tag.length)add('EXISTS(SELECT 1 FROM job_tags t WHERE t.job_id=j.id AND t.label_lower IN ('+q.tag.map(()=>'?').join(',')+'))',...q.tag.map(s=>s.toLowerCase()));
  const period=(column,value)=>{if(value==='any')return;if(value==='unknown')return add(column+' IS NULL');if(value==='24h')return add(column+'>=? AND '+column+'<=?',stamp-86400000,stamp);const start=Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate());if(value==='older')return add(column+'<?',start-29*86400000);add(column+'>=? AND '+column+'<?',start-((value==='today'?1:Number(value))-1)*86400000,start+86400000);};
  period('j.published',q.publishedWithin);period('j.discovered',q.discoveredWithin);
  // Assistant searches can identify a requisition independently of a company's listing order.
  if(options.assistantLookup){
   const {company,reference,words}=options.assistantLookup;
   if(company)add('instr(j.company_lower,?)>0',company);
   if(reference){
    add("j.id IN (SELECT id FROM job_opportunities WHERE lower(id)=? OR lower(external_id)=? UNION ALL SELECT id FROM job_listing WHERE instr(title_lower,?)>0 AND pool_title_reference(title_lower,?))",reference,reference,reference,reference);
   }
   for(const word of words){
    const titles=matchingTitleIds(db,titleNeedles(word));
    add('(j.id IN ('+titles.sql+') OR instr(j.company_lower,?)>0 OR instr(j.location_lower,?)>0 OR j.id IN (SELECT job_id FROM job_tags WHERE instr(label_lower,?)>0))',...titles.args,word,word,word);
   }
  }
  if(q.q){
   const needle=q.q.toLowerCase(),titles=matchingTitleIds(db,titleNeedles(needle));
   add('j.id IN ('+titles.sql+
    ' UNION ALL SELECT id FROM job_listing WHERE instr(company_lower,?)>0 OR instr(location_lower,?)>0'+
    ' UNION ALL SELECT job_id FROM job_tags WHERE instr(label_lower,?)>0)',...titles.args,needle,needle,needle);
  }
  broadRegion=broadRegion&&clauses.length===regionClauseCount+Number(!!q.q);
  const scope=clauses.length?' WHERE '+clauses.join(' AND '):'',counts=options.metricsOnly||q.riskGroup==='all'?null:db.prepare('SELECT count(*) n,coalesce(sum(s.risk_group=\'high\'),0) high'+from+scope).get(...args);
  if(q.riskGroup!=='all')add('s.risk_group=?',q.riskGroup);
  const condition=()=>clauses.length?' WHERE '+clauses.join(' AND '):'';
  const localStart=Math.floor((stamp+8*3600000)/86400000)*86400000-8*3600000;
  const recentParams=[localStart,localStart+86400000,stamp-86400000,stamp];
  const listingCounts='count(*) n,coalesce(sum(j.discovered>=? AND j.discovered<?),0) discoveredToday,coalesce(sum(j.discovered>? AND j.discovered<=?),0) recent';
  const searchCounts="coalesce(sum(s.risk_group='high'),0) high,coalesce(sum(s.recruitment_status='active'),0) recruiting,coalesce(sum(s.valid_through BETWEEN ? AND ?),0) deadline";
  const checkIgnored=!options.metricsOnly&&(q.status.includes('all')||q.status.includes('ignored'))&&!!anyIgnored.get();
  const namedStatus=q.poolMetric==='company'&&companyMode;
  const ignoreStats=checkIgnored?",max(j.status='ignored') includedIgnored"+(namedStatus?",max(j.status='ignored' AND j.company!='') namedIgnored":''):'';
  const sparseIgnored=()=>{
   // The unrestricted fast paths use the existing status index, not a second broad scan.
   if(!checkIgnored)return {};
   const subset='SELECT 1 FROM job_listing j INDEXED BY listing_status WHERE '+["j.status='ignored'",...clauses].join(' AND ');
   return {includedIgnored:!!db.prepare(subset+' LIMIT 1').get(),...(namedStatus?{namedIgnored:!!db.prepare(subset+" AND j.company!='' LIMIT 1").get()}:{})};
  };
  const groupCount=companyMode?',count(DISTINCT s.company_key) companyGroupTotal':'';
  const wholePoolScope=()=>clauses.every(clause=>clause===activeCondition||clause===openCondition);
  // On large pools a few employers can account for many listings. Seek
  // directly to the next distinct key in search_company, with the same
  // exclusions and transaction as the ordinary count. Bound the work on
  // high-cardinality pools and fall back to the complete scan.
  const companyCount=(where='1')=>{
   if(listingTotal()>=50000){
    const {n}=db.prepare(`WITH RECURSIVE companies(k) AS (
     SELECT min(company_key) FROM job_search WHERE ${where}
     UNION ALL
     SELECT (SELECT min(company_key) FROM job_search WHERE company_key>companies.k AND ${where})
     FROM companies WHERE k IS NOT NULL LIMIT 4097
    ) SELECT count(k) n FROM companies`).get();
    if(n<=4096)return n;
   }
   return db.prepare('SELECT count(*) n FROM (SELECT DISTINCT company_key FROM job_search WHERE '+where+')').get().n;
  };
  const aggregateFor=()=>{
   // Listing and search projections have one row each per job. Scan them independently for the default scope.
   if(!clauses.length||clauses.length===1&&clauses[0]===activeCondition){
    const noIgnored=!clauses.length||!db.prepare("SELECT 1 FROM job_listing WHERE status='ignored' LIMIT 1").get();
    if(noIgnored&&!db.prepare("SELECT 1 FROM job_listing WHERE company='' LIMIT 1").get()){
     const companies=companyCount();
     const search=db.prepare("SELECT (SELECT count(*) FROM job_search WHERE risk_group='high') high,"+
      "(SELECT count(*) FROM job_search WHERE recruitment_status='active') recruiting,"+
      '(SELECT count(*) FROM job_search WHERE valid_through BETWEEN ? AND ?) deadline').get(stamp,deadlineEnd);
     const today=db.prepare('SELECT count(*) n FROM job_listing WHERE discovered>=? AND discovered<?').get(localStart,localStart+86400000).n;
     const recent=db.prepare('SELECT count(*) n FROM job_listing WHERE discovered>? AND discovered<=?').get(stamp-86400000,stamp).n;
     return {...search,...sparseIgnored(),n:listingTotal(),discoveredToday:today,recent,companyTotal:companies,...(companyMode?{companyGroupTotal:companies}:{})};
    }
   }
   if(wholePoolScope()){
    // These filters remove IDs, so the one-row-per-job projections do not need a full join.
    const excluded=[clauses.includes(activeCondition)&&db.prepare(ignoredJobs+' LIMIT 1').get()?ignoredJobs:null,clauses.includes(openCondition)?endedJobs:null].filter(Boolean);
    const except=(column,extra=[])=>[...excluded,...extra].map(sql=>column+' NOT IN ('+sql+')').join(' AND ')||'1';
    const listing=except('id'),search=except('job_id');
    const named=except('job_id',["SELECT id FROM job_listing WHERE company=''"]);
    const count=(table,where,...values)=>db.prepare('SELECT count(*) n FROM '+table+' WHERE '+where).get(...values).n;
    // Count the sparse indexed groups directly; keep timestamps and exclusions exact.
    const n=listingTotal()-(excluded.length?db.prepare('SELECT count(*) n FROM ('+excluded.join(' UNION ')+')').get().n:0);
    const companyTotal=companyCount(named);
    const companyGroupTotal=companyMode?(named===search?companyTotal:companyCount(search)):null;
    return {n,companyTotal,...sparseIgnored(),...(companyMode?{companyGroupTotal}:{}),
     high:count('job_search',"risk_group='high' AND "+search),recruiting:count('job_search',"recruitment_status='active' AND "+search),
     deadline:count('job_search','valid_through BETWEEN ? AND ? AND '+search,stamp,deadlineEnd),
     discoveredToday:count('job_listing','discovered>=? AND discovered<? AND '+listing,localStart,localStart+86400000),
     recent:count('job_listing','discovered>? AND discovered<=? AND '+listing,stamp-86400000,stamp)};
   }
   const aggregateTable=broadRegion&&!joins&&q.company.length===0&&q.location.length===0&&q.userState==='all'?
    ' FROM job_listing j NOT INDEXED CROSS JOIN job_search s ON s.job_id=j.id':from;
   return db.prepare(`SELECT ${listingCounts},${searchCounts},count(DISTINCT CASE WHEN j.company!='' THEN s.company_key END) companyTotal${groupCount}${ignoreStats}`+aggregateTable+condition())
    .get(...recentParams,stamp,deadlineEnd,...args);
  };
  const metrics=({n,companyTotal,deadline,recent})=>({all:n,company:companyTotal,deadline,recent});
  if(options.metricsOnly)return {poolMetrics:metrics(aggregateFor())};
  const simpleScope=wholePoolScope();
  const metricScope=q.poolMetric==='all'||options.companyJobs?null:aggregateFor();
  if(q.poolMetric==='company')add("j.company!=''");
  if(q.poolMetric==='deadline')add('s.valid_through BETWEEN ? AND ?',stamp,deadlineEnd);
  if(q.poolMetric==='recent')add('j.discovered>? AND j.discovered<=?',stamp-86400000,stamp);
  let order,groupOrder,rankOrder;
  if(options.rank){order='pool_rank(j.id),j.seq';groupOrder='min(pool_rank(j.id))';}
  else if(q.sort==='recommended'){order='pool_score(k.body) DESC,coalesce(j.published,j.discovered) DESC,j.id';groupOrder='max(pool_score(k.body)) DESC,max(coalesce(j.published,j.discovered)) DESC';}
  else{
   const field=q.sort==='titleAZ'?'j.title_sort':q.sort==='updatedDesc'?'s.updated':q.sort.startsWith('published')?'j.published':'j.discovered';
   const asc=q.sort.endsWith('Asc')||q.sort==='titleAZ';
   order=(['j.title_sort','j.discovered'].includes(field)?'':field+' IS NULL,')+field+(asc?' ASC':' DESC')+(field==='j.discovered'?',j.id':',j.discovered DESC,j.id');
   rankOrder={field,extreme:asc?'min':'max',direction:asc?'ASC':'DESC'};
   groupOrder=rankOrder.extreme+'('+field+') '+rankOrder.direction+' NULLS LAST,max(j.discovered) DESC';
  }
  const companyData={notices:options.companyNotices??new Map(),applyLinks:options.companyApplyLinks??new Map()};
  if(options.companyJobs)return readCompanyJobs(db,{from,orderJoin,condition:condition(),args,order,q,scope:options.companyJobs,...companyData});
  const where=condition();
  const needsSearch=companyMode||order.includes('s.')||clauses.some(clause=>clause.includes('s.'));
  const pageScope=clauses.length===1&&clauses[0]===activeCondition?` WHERE j.id NOT IN (${ignoredJobs})`:where;
  const table=(needsSearch?from:listingFrom+joins)+orderJoin+pageScope;
  const summary=companyMode&&options.companySummary&&metricScope;
  const summaryPage=summary?Math.min(q.page,Math.max(1,Math.ceil(metricScope.companyTotal/q.pageSize))):null;
  const grouped=summary?readCompanySummaries(db,{table,where:pageScope,args,order,groupOrder,pageSize:q.pageSize,
   page:summaryPage,stamp,localStart,rankOrder,...companyData,
   rankTable:simpleScope&&q.poolMetric==='company'&&!options.rank&&q.sort!=='recommended'&&!groupOrder.includes('s.')&&listingTotal()>=10000?listingFrom+' NOT INDEXED'+pageScope:null,fullCounts:metricScope}):null;
  const aggregate=grouped?{...grouped,companyGroupTotal:metricScope.companyTotal,companyTotal:metricScope.companyTotal}:aggregateFor();
  const hasIgnoredJobs=!!(grouped?metricScope.namedIgnored:aggregate.includedIgnored);
  // The immutable round order also contains positions which have since left the live pool.
  // Only apply live-only facets to rows for which the pool still has the corresponding data.
  const snapshotPage=!companyMode&&match.ids&&options.poolMatch?.scope&&
    [...params].every(([key,value])=>['sort','page','pageSize'].includes(key)||key==='status'&&['all','active'].includes(value));
  let snapshotIds=match.ids;
  if(snapshotPage&&q.status[0]==='active'&&anyIgnored.get()){
   const ignored=new Set(db.prepare(ignoredJobs).all().map(row=>row.id));
   snapshotIds=snapshotIds.filter(id=>!ignored.has(id));
  }
  const total=snapshotPage?snapshotIds.length:aggregate.n,cardCounts=metricScope??aggregate;
  const liveCount=aggregate.n;
  const scopedCounts=counts??cardCounts,riskCounts={all:scopedCounts.n,non_high:scopedCounts.n-scopedCounts.high,high:scopedCounts.high,scope:'matching_filters_before_risk_group'};
  const poolMetrics=metrics(cardCounts);
  if(snapshotPage)poolMetrics.all=total;
  let page=Math.min(q.page,Math.max(1,Math.ceil(total/q.pageSize))),bodyRows;const {companyGroupTotal,companyTotal}=aggregate;
  if(companyMode){
   page=Math.min(q.page,Math.max(1,Math.ceil(companyGroupTotal/q.pageSize)));
   if(grouped)bodyRows=[];
   else{
    const cte='WITH ordered AS (SELECT j.id,s.company_key,row_number() OVER(ORDER BY '+order+') rn'+table+'), selected AS (SELECT company_key,min(rn) first FROM ordered GROUP BY company_key ORDER BY first LIMIT ? OFFSET ?) ';
    bodyRows=db.prepare(cte+'SELECT o.id FROM ordered o JOIN selected x ON x.company_key=o.company_key ORDER BY o.rn').all(...args,q.pageSize,(page-1)*q.pageSize);
   }
  }else if(snapshotPage&&match.rank){
   const sorted=snapshotIds.slice().sort((a,b)=>match.rank.get(a)-match.rank.get(b));
   bodyRows=sorted.slice((page-1)*q.pageSize,page*q.pageSize).map(id=>({id}));
  }else{
   const orderedIndex={publishedDesc:'listing_published_desc',publishedAsc:'listing_published_asc',discoveredDesc:'listing_discovered_desc',discoveredAsc:'listing_discovered_asc',titleAZ:'listing_title'}[q.sort];
   const orderedPage=broadRegion&&orderedIndex&&!options.rank&&!needsSearch&&!joins&&!options.allRecords&&
    total>=poolTotal/40&&page*q.pageSize<=total/10;
   const pageTable=orderedPage?listingFrom+' INDEXED BY '+orderedIndex+pageScope:table;
   const offset=(page-1)*q.pageSize;
   bodyRows=db.prepare('SELECT j.id'+pageTable+' ORDER BY '+order+(options.allRecords?'':' LIMIT ? OFFSET ?')).all(...args,...(options.allRecords?[]:[q.pageSize,offset]));
   if(snapshotPage&&bodyRows.length<q.pageSize){
     const missing=db.prepare('SELECT value id FROM json_each(?) WHERE NOT EXISTS (SELECT 1 FROM job_listing WHERE id=value) ORDER BY key LIMIT ? OFFSET ?');
     bodyRows.push(...missing.all(JSON.stringify(snapshotIds),q.pageSize-bodyRows.length,Math.max(0,offset-liveCount)));
   }
  }
  const getBody=db.prepare('SELECT body FROM job_opportunities WHERE id=?');let items=bodyRows.map(({id})=>{const found=getBody.get(id);return found?opportunityView(JSON.parse(found.body)):archivedJob(options.poolMatch,id);});
  const pageOrder=items,companyGroups=companyMode&&!grouped?groupCompanyJobs(items):null;
  if(companyGroups)items=companyGroups.flatMap(group=>group.jobs);
  const context=db.prepare('SELECT body FROM job_user_contexts WHERE job_id=?'),plan=db.prepare('SELECT has_plan FROM job_action_plans WHERE job_id=?'),userTags={},userStates={},plannedIds=[];
  for(const item of items){const row=context.get(item.id),value=row?JSON.parse(row.body):null;userTags[item.id]=value?.tags??[];userStates[item.id]=jobUserState(item,value);if(plan.get(item.id)?.has_plan)plannedIds.push(item.id);}
  if(companyMode&&plannedIds.length>1){const positions=new Map(pageOrder.map((item,i)=>[item.id,i]));plannedIds.sort((a,b)=>positions.get(a)-positions.get(b));}
  const suspectedDuplicates={},dupes=db.prepare('SELECT j.id,j.source,s.source_name,j.published_text publishedAt FROM job_search s JOIN job_listing j ON j.id=s.job_id WHERE s.duplicate_key=? AND j.source!=? AND j.id!=? ORDER BY j.seq');
  for(const item of items)if(item.company&&item.title&&item.location){const key=[item.company,item.title,item.location].map(v=>v.normalize('NFKC').replace(/\s+/g,'').toLowerCase()).join('\0'),matches=dupes.all(key,item.source,item.id).map(r=>({id:r.id,sourceName:r.source_name,publishedAt:r.publishedAt??null}));if(matches.length)suspectedDuplicates[item.id]=matches;}
  // The main pool hides the raw company, location, tags and source selectors.
  // Return only their active URL values in that UI; other consumers get full facets.
  const compactSources=options.compactFacets&&q.source.length?db.prepare('SELECT s.source_name FROM job_listing j JOIN job_search s ON s.job_id=j.id WHERE j.source=? ORDER BY j.seq DESC LIMIT 1'):null;
  const {sourceNames,...filterOptions}=options.compactFacets?{
   sourceNames:Object.fromEntries(q.source.map(source=>[source,compactSources.get(source)?.source_name]).filter(([,name])=>name)),
   companies:q.company,locations:q.location,tags:q.tag,sources:q.source
  }:globalOptions(),summaryRow={recruiting:aggregate.recruiting,discoveredToday:aggregate.discoveredToday};
  const matchLevels=Object.fromEntries(items.filter(item=>options.poolMatch?.grades.has(item.id)).map(item=>[item.id,options.poolMatch.grades.get(item.id)]));
  const result={items,hasIgnoredJobs,...(Object.keys(matchLevels).length?{matchLevels}:{}),...(options.poolMatch?.scope?{matchScope:options.poolMatch.scope}:{}),companyTotal,sourceCategories:Object.fromEntries(items.map(item=>[item.id,sourceCategory(item)])),riskCounts,poolMetrics,summary:{...summaryRow,timeZone:'Asia/Shanghai'},...jobPoolSignals(items,settings),suspectedDuplicates,userStates,plannedIds,userTags,total,page,pageSize:q.pageSize,poolTotal:listingTotal(),newIds:pageOrder.filter(item=>isNewOpportunity(item,now)).map(item=>item.id),sourceNames,filterOptions:{...geographyOptions([],q.province),statuses:[...OPPORTUNITY_STATUSES],...filterOptions}};
  if(companyMode)return {...result,totalJobs:total,total:companyGroupTotal,grouping:'company',companies:grouped?.companies??companyGroups.map(summarizeCompanyGroup)};
  return result;
 };
}
