// @ts-check
import {parentPort,workerData} from 'node:worker_threads';
import Database from 'better-sqlite3';

/** @type {Database|undefined} */
let db;
/** @type {import('../ui/hybrid-storage').IntegrityStatus} */
let status='unavailable';
try{
 db=new Database(/** @type {{path:string}} */ (workerData).path,{readonly:true,fileMustExist:true});
 db.pragma('busy_timeout=2500');
 db.pragma('query_only=ON');
 status=db.pragma('quick_check(1)',{simple:true})==='ok'?'valid':'invalid';
}catch(error){
 if(/^SQLITE_(CORRUPT|NOTADB)/.test(/** @type {NodeJS.ErrnoException} */ (error).code??''))status='invalid';
}finally{db?.close();}
// Only started as a worker by the hybrid storage coordinator.
/** @type {NonNullable<typeof parentPort>} */ (parentPort).postMessage(status);
