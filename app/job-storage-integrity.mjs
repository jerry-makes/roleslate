import {parentPort,workerData} from 'node:worker_threads';
import Database from 'better-sqlite3';

let db,status='unavailable';
try{
 db=new Database(workerData.path,{readonly:true,fileMustExist:true});
 db.pragma('busy_timeout=2500');
 db.pragma('query_only=ON');
 status=db.pragma('quick_check(1)',{simple:true})==='ok'?'valid':'invalid';
}catch(error){
 if(/^SQLITE_(CORRUPT|NOTADB)/.test(error.code??''))status='invalid';
}finally{db?.close();}
parentPort.postMessage(status);
