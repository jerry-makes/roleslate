// @ts-check
/** @typedef {import('../ui/backup-contract').JobArchiveCounts} JobArchiveCounts */
/** @typedef {import('../ui/backup-contract').ValidatedArchive} ValidatedArchive */
/** @typedef {{type:string, name:string, sql:string}} SchemaEntry */
// Archive staging never requests the metadata-only connection.
/** @typedef {Extract<ReturnType<typeof openJobRepository>,{sanitizeArchive:unknown}>} ArchiveRepository */
// Bounded streaming archive for large SQLite job pools; never includes a credential directory.
import {createReadStream,createWriteStream} from 'node:fs';
import {open,mkdtemp,rm,stat,rename} from 'node:fs/promises';
import {join,resolve,sep} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {Readable,Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {createGzip,createGunzip} from 'node:zlib';
import Database from 'better-sqlite3';
import {storedJobRecords} from '../app/job-sqlite-workflow.mjs';
import {openJobRepository} from '../app/job-sqlite.mjs';
import {JOB_POOL_CAPACITY} from '../app/public/job-pool-capacity.mjs';
export const LARGE_BACKUP_MAGIC=Buffer.from('CWB3\n');
export const LARGE_BACKUP_LIMITS=Object.freeze({compressed:2*1024**3,logical:8*1024**3,header:64*1024**2,records:JOB_POOL_CAPACITY});
/** @param {Buffer} value */
const hash=value=>createHash('sha256').update(value).digest('hex');
/** @param {string} code @returns {never} */
const fail=code=>{throw Error(code);};
/** @param {number} max */
const bounded=max=>{let n=0;return new Transform({transform(chunk,_encoding,done){n+=chunk.length;done(n>max?Error('backup_size_limit'):null,chunk);}});};
/** @param {string} path */
export async function fileHash(path){const value=createHash('sha256');for await(const chunk of createReadStream(path))value.update(chunk);return value.digest('hex');}
/** @param {string} directory @param {string} root */
const safeRemove=async(directory,root)=>{const absolute=resolve(directory),parent=resolve(root);if(!absolute.startsWith(parent+sep)||!absolute.slice(parent.length+1).startsWith('large-backup-'))throw Error('backup_unknown_entry');await rm(absolute,{recursive:true,force:true,maxRetries:3,retryDelay:100});};
/** @param {string} path */
export async function isLargeBackup(path){const file=await open(path,'r');try{const bytes=Buffer.alloc(LARGE_BACKUP_MAGIC.length);await file.read(bytes,0,bytes.length,0);return bytes.equals(LARGE_BACKUP_MAGIC);}finally{await file.close();}}
/** @param {string} path */
function checkSchema(path){
 const db=new Database(path,{readonly:true,fileMustExist:true});
 try{
  db.pragma('trusted_schema=OFF');
  const allowed=new Set(['storage_metadata','job_opportunities','job_user_contexts','job_tags','job_action_plans','job_search','job_places','job_screen','job_listing','job_salary_disclosed']);
  for(const row of /** @type {Iterable<SchemaEntry>} */ (db.prepare("SELECT type,name,sql FROM sqlite_master WHERE type IN ('table','view','trigger')").iterate())){
   if(row.name.startsWith('sqlite_'))continue;
   if(row.type!=='table'||!allowed.has(row.name)||!/^CREATE TABLE\b/i.test(row.sql))fail('backup_unknown_entry');
   // Derived, absent in older archives. Only accept our actual schema. The
   // destination rebuilds this projection from jobs on restore and rollback.
   if(row.name==='job_salary_disclosed'&&row.sql.replace(/\s+/g,' ').toLowerCase()!=='create table job_salary_disclosed(job_id text primary key references job_opportunities(id) on delete cascade) without rowid')fail('backup_unknown_entry');
  }
 }finally{db.close();}
}
// Run only on our private export snapshot. A restore never accepts a
// trigger from the file, including one named like an internal trigger.
/** @param {string} path @param {string} [compact] */
function stripProjectionCopy(path,compact){
 const copy=new Database(path,{fileMustExist:true});
 try{
  copy.pragma('trusted_schema=OFF');
  copy.transaction(()=>{
   copy.exec(`DROP TRIGGER IF EXISTS pool_title_dirty_insert;
    DROP TRIGGER IF EXISTS pool_title_dirty_update;
    DROP TRIGGER IF EXISTS pool_title_clean;
    DROP TABLE IF EXISTS pool_title_keys;
    DROP TABLE IF EXISTS pool_title_dirty;
    DROP TABLE IF EXISTS pool_title_build;
    DROP TABLE IF EXISTS job_salary_disclosed;`);
  })();
  if(compact)copy.prepare('VACUUM INTO ?').run(compact);
 }finally{copy.close();}
}
/** @param {import('../ui/backup-contract').StreamExport} options */
export async function writeLargeBackup({store,key,path,directory,header,clean}){
 const stage=await mkdtemp(join(directory,'large-backup-')),raw=join(stage,'raw.sqlite'),compact=join(stage,'jobs.sqlite'),temporary=path+'.'+randomUUID()+'.tmp';let db;
 try{
  const snapshot=await store.exportJobDatabaseSnapshot(key,raw);stripProjectionCopy(raw);checkSchema(raw);db=/** @type {ArchiveRepository} */ (openJobRepository(raw));const counts={...db.sanitizeArchive(/** @param {unknown} value */ value=>clean(value),new Set(snapshot.state.workspaces.map(w=>w.id))),additionalLegacyOpportunities:snapshot.counts.additionalLegacyOpportunities};db.close();db=null;stripProjectionCopy(raw,compact);checkSchema(compact);
  const value=header(snapshot.state,counts),headerBytes=Buffer.from(JSON.stringify(value)+'\n');if(headerBytes.length>LARGE_BACKUP_LIMITS.header)fail('backup_size_limit');const size=(await stat(compact)).size;if(size>LARGE_BACKUP_LIMITS.logical)fail('backup_size_limit');const digest=await fileHash(compact),descriptor=Buffer.from(JSON.stringify({type:'sqlite',size,sha256:digest})+'\n'),footer=Buffer.from('\n'+JSON.stringify({type:'end',headerSHA256:hash(headerBytes),sqliteSHA256:digest})+'\n');
  async function* chunks(){yield headerBytes;yield descriptor;yield* createReadStream(compact);yield footer;}
  const output=createWriteStream(temporary,{flags:'wx',mode:0o600});output.write(LARGE_BACKUP_MAGIC);await pipeline(Readable.from(chunks()),bounded(LARGE_BACKUP_LIMITS.logical),createGzip(),bounded(LARGE_BACKUP_LIMITS.compressed-LARGE_BACKUP_MAGIC.length),output);const file=await open(temporary,'r+');try{await file.sync();}finally{await file.close();}await rename(temporary,path);return {manifest:value.manifest,counts};
 }finally{db?.close();await rm(temporary,{force:true});await safeRemove(stage,directory);}
}
class Reader{
 /** @param {Transform} stream */
 constructor(stream){this.iterator=stream[Symbol.asyncIterator]();this.buffer=/** @type {Buffer} */ (Buffer.alloc(0));}
 async fill(){if(this.buffer.length)return true;const next=await this.iterator.next();if(next.done)return false;this.buffer=next.value;return true;}
 /** @param {number} max @returns {Promise<Buffer>} */
 async line(max){const parts=[];let length=0;while(await this.fill()){const end=this.buffer.indexOf(10),n=end<0?this.buffer.length:end+1,part=this.buffer.subarray(0,n);this.buffer=this.buffer.subarray(n);length+=n;if(length>max)fail('backup_size_limit');parts.push(part);if(end>=0)return Buffer.concat(parts,length);}fail('backup_format_invalid');}
 /** @param {number} size @param {string} path */
 async file(size,path){const file=await open(path,'wx',0o600),digest=createHash('sha256');try{let remaining=size;while(remaining){if(!await this.fill())fail('backup_format_invalid');const n=Math.min(remaining,this.buffer.length),chunk=this.buffer.subarray(0,n);this.buffer=this.buffer.subarray(n);digest.update(chunk);let written=0;while(written<chunk.length)written+=(await file.write(chunk,written,chunk.length-written)).bytesWritten;remaining-=n;}await file.sync();return digest.digest('hex');}finally{await file.close();}}
 async end(){if(await this.fill())fail('backup_unknown_entry');}
}
/** @param {import('../ui/backup-contract').StreamImport} options */
export async function inspectLargeBackup({path,directory,validateHeader,clean}){
 if((await stat(path)).size>LARGE_BACKUP_LIMITS.compressed||!await isLargeBackup(path))fail('backup_size_limit');const stage=await mkdtemp(join(directory,'large-backup-')),raw=join(stage,'raw.sqlite'),compact=join(stage,'jobs.sqlite');let db;
 const input=createReadStream(path,{start:LARGE_BACKUP_MAGIC.length}),stream=bounded(LARGE_BACKUP_LIMITS.logical),pumping=pipeline(input,bounded(LARGE_BACKUP_LIMITS.compressed),createGunzip(),stream),reader=new Reader(stream);let success=false;pumping.catch(()=>{});
 try{
  const headerBytes=await reader.line(LARGE_BACKUP_LIMITS.header);let header,descriptor,footer;try{header=JSON.parse(headerBytes.toString());descriptor=JSON.parse((await reader.line(2048)).toString());}catch{fail('backup_format_invalid');}const checked=validateHeader(header);
  if(Object.keys(descriptor).sort().join()!=='sha256,size,type'||descriptor.type!=='sqlite'||!Number.isSafeInteger(descriptor.size)||descriptor.size<100||descriptor.size>LARGE_BACKUP_LIMITS.logical||!/^[a-f0-9]{64}$/.test(descriptor.sha256))fail('backup_format_invalid');const actual=await reader.file(descriptor.size,raw);if(actual!==descriptor.sha256)fail('backup_checksum_mismatch');if((await reader.line(2)).toString()!=='\n')fail('backup_format_invalid');try{footer=JSON.parse((await reader.line(2048)).toString());}catch{fail('backup_format_invalid');}if(Object.keys(footer).sort().join()!=='headerSHA256,sqliteSHA256,type'||footer.type!=='end'||footer.headerSHA256!==hash(headerBytes)||footer.sqliteSHA256!==actual)fail('backup_checksum_mismatch');await reader.end();await pumping;
  checkSchema(raw);db=/** @type {ArchiveRepository} */ (openJobRepository(raw));db.sanitizeArchive(/** @param {unknown} value */ value=>clean(value,true),new Set(checked.state.workspaces.map(w=>w.id)),{rebuild:true});const counts=db.archiveCounts([...(checked.state.discovery.saved??[]),...(checked.state.discovery.latest?.results??[])].map(r=>r.id));for(const field of /** @type {(keyof typeof counts)[]} */ (Object.keys(counts)))if(counts[field]!==header.counts[field])fail('backup_checksum_mismatch');db.vacuumInto(compact);db.close();db=null;
  const sha256=await fileHash(compact);success=true;return {...checked,counts,large:/** @type {const} */ (true),databasePath:compact,databaseSHA256:sha256,dispose:()=>safeRemove(stage,directory)};
 }catch(error){if(/** @type {readonly (string | undefined)[]} */ (['Z_DATA_ERROR','Z_BUF_ERROR']).includes(/** @type {NodeJS.ErrnoException} */ (error).code))throw Error('backup_invalid_compression');throw error;}finally{input.destroy();stream.destroy();await pumping.catch(()=>{});db?.close();if(!success)await safeRemove(stage,directory);}
}
/** @param {Pick<ValidatedArchive, "state"|"settings">} archive @param {string} directory */
export async function stageLogicalArchive(archive,directory){
 const stage=await mkdtemp(join(directory,'large-backup-')),path=join(stage,'jobs.sqlite');let db;
 try{db=/** @type {ArchiveRepository} */ (openJobRepository(path));db.replace(storedJobRecords(archive.state));db.setMetadata('activation',{ready:true,restoredFrom:'legacy-backup'});db.close();db=null;return {...archive,large:/** @type {const} */ (true),databasePath:path,databaseSHA256:await fileHash(path),state:{...archive.state,jobOpportunities:[],jobOpportunityContexts:[],jobActionPlans:[]},dispose:()=>safeRemove(stage,directory)};}catch(error){db?.close();await safeRemove(stage,directory);throw error;}
}
