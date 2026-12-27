// @ts-check
import Database from 'better-sqlite3';
import {resolve} from 'node:path';
import {titleTerms} from './job-title-search.mjs';

const VERSION=1;
/** @import {Statement} from 'better-sqlite3' */
const titleChanges = [['insert','INSERT'],['update','UPDATE OF title_lower']];
/** @type {WeakSet<Database>} */
const initialized=new WeakSet();
/** @type {Map<string,NodeJS.Timeout>} */
const maintenance=new Map();
/** @param {Database} db */
export function registerTitleTerms(db){
 /** @type {Map<string,string>} */
 const cache=new Map();
 db.function('pool_title_terms',{deterministic:true},/** @param {string} title */ title=>{
  const cached=cache.get(title);
  if(cached!==undefined)return cached;
  if(cache.size>=8192)cache.clear();
  const terms=titleTerms(title);
  cache.set(title,terms);
  return terms;
 });
}
/** @param {Database} db */
export function titleIndexPending(db){
 /** @type {Statement<[number],{complete:number}>} */
 const readState=db.prepare('SELECT complete FROM pool_title_build WHERE version=?');
 const state=readState.get(VERSION);
 return !state?.complete||!!db.prepare('SELECT 1 FROM pool_title_dirty LIMIT 1').get();
}
/** @param {Database} db */
function install(db){
 const keys=!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pool_title_keys'").get();
 db.exec(`CREATE TABLE IF NOT EXISTS pool_title_keys(job_id TEXT PRIMARY KEY REFERENCES job_opportunities(id) ON DELETE CASCADE,title TEXT NOT NULL,terms TEXT NOT NULL) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS pool_title_build(version INTEGER PRIMARY KEY,cursor INTEGER NOT NULL,complete INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS pool_title_dirty(id TEXT PRIMARY KEY REFERENCES job_opportunities(id) ON DELETE CASCADE) WITHOUT ROWID;`);
 if(!keys)db.exec('DELETE FROM pool_title_build');
 db.prepare('INSERT OR IGNORE INTO pool_title_build SELECT ?,0,NOT EXISTS(SELECT 1 FROM job_listing LIMIT 1)').run(VERSION);
 // Other writers, including older clients, need no JavaScript SQL function.
 for(const [name,event] of titleChanges){
  db.exec(`CREATE TRIGGER IF NOT EXISTS pool_title_dirty_${name} AFTER ${event} ON job_listing
   WHEN NOT EXISTS(SELECT 1 FROM pool_title_keys WHERE job_id=NEW.id AND title=NEW.title_lower)
   BEGIN DELETE FROM pool_title_keys WHERE job_id=NEW.id;
   INSERT OR IGNORE INTO pool_title_dirty VALUES(NEW.id); END`);
 }
 db.exec('CREATE TRIGGER IF NOT EXISTS pool_title_clean AFTER INSERT ON pool_title_keys BEGIN DELETE FROM pool_title_dirty WHERE id=NEW.job_id; END');
}
/** @param {Database} db */
function schedule(db){
 if(db.memory||!db.name||!titleIndexPending(db))return;
 const path=resolve(db.name);
 if(maintenance.has(path))return;
 // Yield between small transactions on the storage event loop. Foreground
 // synchronous transactions can never be interrupted midway by this writer.
 let size=64;
 const tick=()=>{
  let connection,more=false,wait=12;
  try{
   connection=new Database(path,{fileMustExist:true,timeout:0});
   connection.pragma('foreign_keys=ON');
   registerTitleTerms(connection);
   const start=performance.now();
   more=titleIndexBatch(connection,size);
   const elapsed=Math.max(1,performance.now()-start);
   size=Math.max(16,Math.min(256,Math.round(size*4/elapsed)));
  }catch(error){
   // A busy database belongs to the foreground. Never wait for it on this thread.
   more=String(/** @type {NodeJS.ErrnoException} */(error).code).startsWith('SQLITE_BUSY');
   wait=120;
  }finally{connection?.close();}
  if(more)maintenance.set(path,setTimeout(tick,wait).unref());
  else maintenance.delete(path);
 };
 maintenance.set(path,setTimeout(tick,20).unref());
}
/** @param {Database} db */
export function prepareTitleProjection(db){
 if(initialized.has(db))return;
 registerTitleTerms(db);
 const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('pool_title_keys','pool_title_build','pool_title_dirty')").all();
 if(tables.length!==3||!db.prepare('SELECT 1 FROM pool_title_build WHERE version=?').get(VERSION)){
  db.transaction(()=>install(db)).immediate();
 }
 for(const [name,event] of titleChanges){
  db.exec(`CREATE TEMP TRIGGER title_keys_${name} AFTER ${event} ON main.job_listing
   WHEN NOT EXISTS(SELECT 1 FROM pool_title_keys WHERE job_id=NEW.id AND title=NEW.title_lower)
   BEGIN INSERT OR REPLACE INTO pool_title_keys VALUES(NEW.id,NEW.title_lower,pool_title_terms(NEW.title_lower)); END`);
 }
 initialized.add(db);
 schedule(db);
}

// Cursor and derived keys commit together. Mutations behind the cursor enter the
// durable dirty queue until a writer has supplied the current key.
/** @param {Database} db */
export function titleIndexBatch(db,size=256){
 return db.transaction(()=>{
  /** @type {Statement<[number],{cursor:number,complete:number}>} */
  const readState=db.prepare('SELECT cursor,complete FROM pool_title_build WHERE version=?');
  const state=readState.get(VERSION);
  if(!state)return false;
  /** @type {Statement<[string],unknown>} */
  const write=db.prepare(`INSERT OR REPLACE INTO pool_title_keys
   SELECT j.id,j.title_lower,pool_title_terms(j.title_lower) FROM job_listing j WHERE j.id=?
   AND NOT EXISTS(SELECT 1 FROM pool_title_keys k WHERE k.job_id=j.id AND k.title=j.title_lower)`);
  if(!state.complete){
   /** @type {Statement<[number,number],{pos:number,id:string}>} */
   const readBatch=db.prepare('SELECT rowid pos,id FROM job_listing WHERE rowid>? ORDER BY rowid LIMIT ?');
   const rows=readBatch.all(state.cursor,size);
   for(const row of rows)write.run(row.id);
   db.prepare('UPDATE pool_title_build SET cursor=?,complete=? WHERE version=?').run(rows.at(-1)?.pos??state.cursor,Number(rows.length<size),VERSION);
   if(rows.length===size)return true;
  }
  /** @type {Statement<[number],{id:string}>} */
  const readDirty=db.prepare('SELECT id FROM pool_title_dirty LIMIT ?');
  const dirty=readDirty.all(size);
  /** @type {Statement<[string],unknown>} */
  const clean=db.prepare('DELETE FROM pool_title_dirty WHERE id=?');
  for(const row of dirty){write.run(row.id);clean.run(row.id);}
  return dirty.length===size;
 }).immediate();
}
