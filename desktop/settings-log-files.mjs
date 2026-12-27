// @ts-check
import {open,unlink,lstat,readdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {settingsLogFile} from '../app/public/support-diagnostics.mjs';
import {exportFolder,localDay} from './export-folders.mjs';

// Only the exporter timestamp is volatile. Record times, versions, platforms,
// event order and repeated occurrences all contribute to the comparison.
/** @param {string} text */
const content=text=>text.replace(/^求职工作台日志\r?\n导出时间：[^\r\n]*\r?\n/,'求职工作台日志\n');
/**
 * @typedef {import('../ui/src/LogExport.ts').LogBridge} LogBridge
 * @typedef {import('./export-folders.mjs').ExportRoot} ExportRoot
 * @typedef {import('node:fs').BigIntStats} FileIdentity
 * @param {{directory:string|(()=>ExportRoot|Promise<ExportRoot>),version:string, platform:string,
 *   showInFolder:(path:string)=>unknown, now?:()=>Date}} options
 * @returns {{save:LogBridge['saveLog'],reveal:LogBridge['revealLog']}}
 */
export function createSettingsLogFiles({directory,version,platform,showInFolder,now=()=>new Date()}){
 /** @type {Map<string,{path:string,stat:FileIdentity}>} */
 const saved=new Map();
 /** @type {Promise<unknown>} */
 let queue=Promise.resolve();
 /**
  * @param {string} path
  * @param {FileIdentity} stat
  * @returns {import('../ui/src/LogExport.ts').LogReceipt}
  */
 function receipt(path,stat){
  const id=randomUUID();
  saved.set(id,{path,stat});
  return {ok:true,id};
 }
 /** @param {unknown[]} errors */
 async function save(errors){
  if(!Array.isArray(errors)||errors.length>100)throw Error('invalid_log');
  const date=now(),file=settingsLogFile(errors,{platform,version},date.toISOString());
  const action=async()=>{
   const root=typeof directory==='function'?await directory():{path:directory,custom:true};
   const parent=await exportFolder(root,'导出日志'),day=localDay(date);
   const stable=content(file.text);
   const id=createHash('sha256').update(stable).digest('hex').slice(0,24);
   const prefix='求职工作台日志-'+id;
   // Receipts do not have to survive a restart. The verified file does.
   for(const entry of await readdir(parent,{withFileTypes:true})){
    if(!entry.isDirectory()||entry.isSymbolicLink()||!/^\d{4}-\d{2}-\d{2}$/.test(entry.name))continue;
    const base=join(parent,entry.name);
    for(const name of await readdir(base)){
     if(!name.startsWith(prefix)||!/^(-\d+)?\.txt$/.test(name.slice(prefix.length)))continue;
     const path=join(base,name);
     let stat;
     try{stat=await lstat(path,{bigint:true})}catch(e){if(/** @type {NodeJS.ErrnoException} */(e).code==='ENOENT')continue;throw e;}
     if(!stat.isFile()||stat.isSymbolicLink()||stat.size!==BigInt(Buffer.byteLength(file.text)))continue;
     if(content(await readFile(path,'utf8'))===stable)return receipt(path,stat);
    }
   }
   const folder=await exportFolder(root,'导出日志',day);
   for(let i=0;;i++){
    const path=join(folder,prefix+(i?'-'+(i+1):'')+'.txt');
    let handle;
    try{handle=await open(path,'wx',0o600)}catch(e){if(/** @type {NodeJS.ErrnoException} */(e).code==='EEXIST')continue;throw e;}
    try{
     try{await handle.writeFile(file.text,'utf8');await handle.sync();return receipt(path,await handle.stat({bigint:true}));}
     finally{await handle.close();}
    }catch(e){await unlink(path).catch(()=>{});throw e;}
   }
  };
  const result=queue.then(action);
  queue=result.catch(()=>{});
  return result;
 }
  /** @param {string} id */
  async function reveal(id){
    const entry=saved.get(id);
    if(!entry)return {ok:false};
    try{
      const stat=await lstat(entry.path,{bigint:true});
      if(!stat.isFile()||stat.dev!==entry.stat.dev||stat.ino!==entry.stat.ino||stat.birthtimeNs!==entry.stat.birthtimeNs)return {ok:false};
      return {ok:(await showInFolder(entry.path))!==false};
    }catch{return {ok:false};}
  }
  return {save,reveal};
}
