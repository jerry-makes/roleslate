// @ts-check
// Indexes are derived from the canonical job body. This layer never edits the original row.
import {prepareTitleProjection} from './job-title-index.mjs';
import {inspectJobRisk,JOB_RISK_VERSION} from './job-risk.mjs';
import {jobRiskGroup,salaryDisclosed,recruitmentKind,employmentKinds} from './job-pool.mjs';
import {geography,sourceCategory,education,experience} from './pool-facets.mjs';
import {effectiveRecruitmentStatus} from './job-opportunities.mjs';
import {companyKey,duplicateIndexKey} from './job-pool-identity.mjs';

/**
 * @import Database, {Statement} from 'better-sqlite3'
 * @import {PoolJob} from './job-pool.mjs'
 * @typedef {PoolJob & {publisherAvailability?:{status?:string}|null, recruitmentVerification?:unknown}} StoredJob
 * @typedef {[id:string,seq:number,titleLower:string,titleSort:string,company:string,companyLower:string,
 *   location:string,locationLower:string,status:string,source:string,sourceType:string,
 *   discovered:number|null,published:number|null,publishedText:string|null]} Listing
 * @typedef {[id:string,companyKey:string,category:string,education:string,experience:string,
 *   recruitment:string,employment:string,national:number,risk:string,riskGroup:string,
 *   recruitmentStatus:string,validThrough:number|null,updated:number|null,duplicateKey:string,sourceName:string]} Search
 */
export const JOB_PROJECTION_VERSION = JOB_RISK_VERSION;

/** @param {string|null|undefined} value */
function time(value) {
  if (value == null) return null;
  const stamp = Date.parse(value);
  return Number.isFinite(stamp) ? stamp : null;
}

/** @param {Database} db @param {(item:StoredJob)=>void} work */
export function forEachStoredJob(db,work) {
  let last = 0;
  while (true) {
    /** @type {Statement<[number],{position:number,body:string}>} */
    const page = db.prepare('SELECT rowid position,body FROM job_opportunities WHERE rowid>? ORDER BY rowid LIMIT 250');
    const rows = page.all(last);
    if (!rows.length) return;
    for (const row of rows) {
      work(JSON.parse(row.body));
      last = row.position;
    }
  }
}

/** @param {Database} db */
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
/** @param {Database} db */
function installListingSchema(db){db.exec(`CREATE TABLE job_screen(job_id TEXT PRIMARY KEY REFERENCES job_opportunities(id) ON DELETE CASCADE,body TEXT NOT NULL);
 CREATE TABLE job_listing(id TEXT PRIMARY KEY REFERENCES job_opportunities(id) ON DELETE CASCADE,seq INTEGER NOT NULL,title_lower TEXT NOT NULL,title_sort TEXT NOT NULL,company TEXT NOT NULL,company_lower TEXT NOT NULL,location TEXT NOT NULL,location_lower TEXT NOT NULL,status TEXT NOT NULL,source TEXT NOT NULL,source_type TEXT NOT NULL,discovered REAL NOT NULL,published REAL,published_text TEXT);
 CREATE INDEX listing_status ON job_listing(status);CREATE INDEX listing_source ON job_listing(source,source_type);CREATE INDEX listing_company ON job_listing(company);CREATE INDEX listing_location ON job_listing(location);
 CREATE INDEX listing_discovered_desc ON job_listing(discovered DESC,id);CREATE INDEX listing_discovered_asc ON job_listing(discovered,id);
 CREATE INDEX listing_published_desc ON job_listing((published IS NULL),published DESC,discovered DESC,id);CREATE INDEX listing_published_asc ON job_listing((published IS NULL),published,discovered DESC,id);
 CREATE INDEX listing_title ON job_listing(title_sort,discovered DESC,id);`);}

/** @param {Database} db @returns {(item:StoredJob)=>void} */
export function createJobListingWriter(db) {
  prepareTitleProjection(db);
  /** @type {Statement<Listing,unknown>} */
  const write = db.prepare('INSERT OR REPLACE INTO job_listing VALUES ('+Array(14).fill('?').join(',')+')');
  /** @type {Statement<[string],{seq:number,title_sort:string}>} */
  const seq = db.prepare('SELECT seq,title_sort FROM job_opportunities WHERE id=?');
  return item => {
    // The canonical row is inserted before the derived listing, in the same transaction.
    const raw = /** @type {{seq:number,title_sort:string}} */ (seq.get(item.id));
    write.run(item.id,raw.seq,item.title.toLowerCase(),raw.title_sort,item.company,item.company.toLowerCase(),
      item.location,item.location.toLowerCase(),item.status,item.source,item.sourceType,time(item.discoveredAt),
      time(item.publishedAt ?? item.sourceDetails?.publishedAt),item.publishedAt ?? null);
  };
}

/** @param {Database} db */
export function upgradeJobSearchSchema(db) {
  installListingSchema(db);
  db.exec('INSERT INTO job_screen SELECT job_id,screen FROM job_search; ALTER TABLE job_search DROP COLUMN screen');
  forEachStoredJob(db,createJobListingWriter(db));
}

/** @param {Database} db */
export function ensureJobSalaryProjection(db) {
  if (db.prepare("SELECT 1 FROM sqlite_schema WHERE name='job_salary_disclosed' AND type='table'").get()) return;
  db.transaction(()=>{
    db.exec('CREATE TABLE IF NOT EXISTS job_salary_disclosed(job_id TEXT PRIMARY KEY REFERENCES job_opportunities(id) ON DELETE CASCADE) WITHOUT ROWID');
    rebuildJobSalaryProjection(db);
  })();
}

const addSalary = 'INSERT OR IGNORE INTO job_salary_disclosed VALUES (?)';
/** @param {Database} db */
export function rebuildJobSalaryProjection(db) {
  db.exec('DELETE FROM job_salary_disclosed');
  /** @type {Statement<[string],unknown>} */
  const put = db.prepare(addSalary);
  forEachStoredJob(db,item=>{if(salaryDisclosed(item)) put.run(item.id);});
}

/** @param {Database} db */
function createScreenWriter(db) {
  /** @type {Statement<[string,string],unknown>} */
  const write = db.prepare('INSERT OR REPLACE INTO job_screen VALUES (?,?)');
  /** @param {StoredJob} item @param {string} recruitmentStatus */
  return (item,recruitmentStatus)=>{
    const {title,company,location,description,requirements,education,experience,employmentType,publishedAt,sourceDetails} = item;
    const data = {title,company,location,description,requirements,education,experience,employmentType,publishedAt,sourceDetails};
    if (requirements && requirements.length>1200) {
      data.requirements = requirements.slice(0,1200).replace(/[\uD800-\uDBFF]$/,'');
      write.run(item.id,JSON.stringify({...data,requirementsTruncated:true,recruitmentStatus}));
    } else {
      write.run(item.id,JSON.stringify({...data,recruitmentStatus}));
    }
  };
}

/** @param {Database} db */
export function createJobProjectionWriter(db) {
  ensureJobSalaryProjection(db);
  /** @type {Statement<[string],unknown>} */
  const includeSalary = db.prepare(addSalary);
  /** @type {Statement<[string],unknown>} */
  const excludeSalary = db.prepare('DELETE FROM job_salary_disclosed WHERE job_id=?');
  /** @type {Statement<Search,unknown>} */
  const write = db.prepare('INSERT OR REPLACE INTO job_search VALUES ('+Array(15).fill('?').join(',')+')');
  const screen = createScreenWriter(db);
  const listing = createJobListingWriter(db);
  /** @type {Statement<[string],unknown>} */
  const remove = db.prepare('DELETE FROM job_places WHERE job_id=?');
  /** @type {Statement<[string,string,string],unknown>} */
  const place = db.prepare('INSERT OR IGNORE INTO job_places VALUES (?,?,?)');
  /** @type {Statement<[string,number|null,number|null,string],unknown>} */
  const updateObserved = db.prepare('UPDATE job_search SET recruitment_status=?, valid_through=?, updated=? WHERE job_id=?');

  /** @param {StoredJob} item @param {StoredJob|null} [previous] */
  return (item,previous)=>{
    const recruitmentStatus = effectiveRecruitmentStatus(item);
    const paid = salaryDisclosed(item);
    if (!previous || paid!==salaryDisclosed(previous)) (paid ? includeSalary : excludeSalary).run(item.id);
    const through = time(item.sourceDetails?.validThrough);
    const updated = time(item.fetchedAt ?? item.updatedAt);
    if (previous) {
      // Observation-only changes retain geography, identity and original listing order.
      const {changes} = updateObserved.run(recruitmentStatus,through,updated,item.id);
      if (changes) {
        if (recruitmentStatus!==effectiveRecruitmentStatus(previous) ||
            JSON.stringify(item.sourceDetails)!==JSON.stringify(previous.sourceDetails)) screen(item,recruitmentStatus);
        return;
      }
    }
    const geo = geography(item.location);
    const base = {...item,publishedAt:null,sourceDetails:{...item.sourceDetails,publishedAt:null,validThrough:null},
      publisherAvailability:undefined,recruitmentVerification:undefined,recruitmentStatus:'unknown'};
    const risk = inspectJobRisk(base);
    write.run(item.id,companyKey(item.company,item.id),sourceCategory(item),education(item.education),
      experience(item.experience),recruitmentKind(item),JSON.stringify(employmentKinds(item)),geo.national?1:0,
      risk.status,jobRiskGroup(risk),recruitmentStatus,through,updated,duplicateIndexKey(item),item.sourceName ?? item.source);
    screen(item,recruitmentStatus);
    listing(item);
    remove.run(item.id);
    for (const province of geo.provinces) place.run(item.id,province,'');
    for (const p of geo.places) place.run(item.id,p.province,p.city);
  };
}
