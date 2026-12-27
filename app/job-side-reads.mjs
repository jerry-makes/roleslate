// @ts-check
// Read-only projections use the active repository connection. Keep job text
// out of reminder lists and load full records only for matched mail rows.
import {dateKey} from './public/automation-schedule.mjs';
import {visitStoredJobs} from './job-sqlite-schema.mjs';

/**
 * @import Database, {Statement} from 'better-sqlite3'
 * @import {PoolJob} from './job-pool.mjs'
 * @import {JobFilters,SummaryRange} from '../ui/src/local-results'
 * @typedef {{id:string,title:string,company:string}} Listing
 * @typedef {Listing & {location:string,sourceName:string,discoveredAt:string}} SummaryJob
 * @typedef {{title:string,company:string}} MailIdentity
 * @typedef {SummaryRange & {conditions?:JobFilters}} Window
 */

/** @param {Database} db @param {(id:string)=>PoolJob|null} get */
export function createJobReaders(db,get) {
  return {
    /** @param {string} type @param {Window} args @param {number} now @param {string} timeZone */
    automationJobSummary(type,args,now,timeZone){
      if(type==='daily_overview'){
        const today=dateKey(now,timeZone);
        let count=0;
        /** @type {Statement<[],{discovered:number}>} */
        const entries=db.prepare('SELECT discovered FROM job_listing');
        for(const row of entries.iterate())if(dateKey(row.discovered,timeZone)===today)count++;
        return {newJobs:count};
      }
      // Summaries use a (from, now] window, independently of the displayed page.
      const c=/** @type {JobFilters} */(args.conditions);
      const from=args.lastCheckedAt??new Date(now-c.lookbackDays*86400000).toISOString();
      const where=["l.status!='ignored'",'l.discovered>?','l.discovered<=?'];
      /** @type {(number|string)[]} */
      const values=[Date.parse(from),now];
      /** @type {[string,string[]][]} */
      const fields=[['title_lower',c.directions.map(s=>s.toLowerCase())],['location',c.cities]];
      for(const [field,items]of fields)if(items.length){
        where.push('('+items.map(()=>`instr(l.${field},?)>0`).join(' OR ')+')');
        values.push(...items);
      }
      if(c.salaryDisclosure)where.push('l.id '+(c.salaryDisclosure==='disclosed'?'IN':'NOT IN')+' (SELECT job_id FROM job_salary_disclosed)');
      if(c.recruitmentType){
        where.push("instr(json_extract(j.body,'$.employmentType'),?)>0");
        values.push(c.recruitmentType);
      }
      const join=' FROM job_listing l'+(c.recruitmentType?' JOIN job_opportunities j ON j.id=l.id':'')+' WHERE '+where.join(' AND ');
      const count=/** @type {{n:number}} */(db.prepare('SELECT count(*) n'+join).get(...values)).n;
      const size=args.aiModelId&&!args.resultPage?count:50,offset=((args.resultPage??1)-1)*50;
      const rowsFrom = ' FROM job_listing l JOIN job_opportunities j ON j.id=l.id WHERE ' + where.join(' AND ');
      const projection = "SELECT l.id,json_extract(j.body,'$.title') title,l.company,l.location,coalesce(json_extract(j.body,'$.sourceName'),json_extract(j.body,'$.source')) sourceName,json_extract(j.body,'$.discoveredAt') discoveredAt";
      /** @type {Statement<(string|number)[],SummaryJob>} */
      const page = db.prepare(projection + rowsFrom + ' ORDER BY l.seq LIMIT ? OFFSET ?');
      const rows = page.all(...values, size, offset);
      const jobs = rows.map(row => ({ ...row, href:'/opportunities#opportunity=' + encodeURIComponent(row.id) }));
      return {counts:{newJobs:count},from,to:new Date(now).toISOString(),jobs,displayLimit:args.aiModelId&&!args.resultPage?null:50};
    },
    largePool:()=>!!db.prepare('SELECT 1 FROM job_listing LIMIT 1 OFFSET 9999').get(),
    /** @param {Parameters<typeof visitStoredJobs>[1]} visitor @param {Parameters<typeof visitStoredJobs>[2]} [options] */
    visitJobs:(visitor,options)=>visitStoredJobs(db,visitor,options),
    /** @param {string} content @param {(row:Listing)=>boolean} predicate @param {MailIdentity[]} [existing] */
    findMailJobs(content,predicate,existing=[]){
      /** @param {MailIdentity} row */
      const fold=row=>[row.company,row.title].map(v=>String(v).normalize('NFKC').toLowerCase().replace(/\s+/g,'')).join('|');
      const ids=[],seen=new Set(existing.map(fold)),limit=Math.max(0,12-seen.size);
      if(!limit)return [];
      /** @type {Statement<[string,string],Listing>} */
      const candidates=db.prepare('SELECT id,title_lower title,company FROM job_listing WHERE instr(?,label_fold(company))>0 AND instr(?,label_fold(title_lower))>0 ORDER BY seq');
      for(const row of candidates.iterate(content,content)){
        const identity=fold(row);
        if(seen.has(identity)||!predicate(row))continue;
        seen.add(identity);
        ids.push(row.id);
        if(ids.length===limit)break;
      }
      return ids.map(get);
    },
    /** @returns {{id:string,workspaceId:string|null}[]} */
    convertedWorkspaceLinks(){
      /** @type {Statement<[],{id:string,workspaceId:string|null}>} */
      const links=db.prepare("SELECT id,json_extract(body,'$.metadata.workspaceId') workspaceId FROM job_opportunities WHERE status='converted'");
      return links.all();
    }
  };
}
