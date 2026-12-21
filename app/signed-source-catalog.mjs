import {createPublicKey,verify} from 'node:crypto';
import {mkdir,open} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {atomicJson} from '../desktop/settings.mjs';
import {identifyBeisenApiSource,BEISEN_API_LIMITS} from './beisen-api-adapter.mjs';
import {identifyBrowserAts} from './browser-ats-adapter.mjs';
import {MOKA_WEBSITE_LIMITS} from './moka-website-adapter.mjs';

const maxBytes=512*1024;
const invalid=()=>Error('invalid_signed_source_catalog');
const keys=(value,expected)=>!!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(',')===expected;
function bytes(value,max){
 if(typeof value!=='string'||!value||value.length>Math.ceil(max/3)*4||!/^[A-Za-z0-9_-]+$/.test(value))throw invalid();
 const result=Buffer.from(value,'base64url');
 if(result.length>max||result.toString('base64url')!==value)throw invalid();
 return result;
}

export function verifySourceCatalog(envelope,publicKey){
 if(!keys(envelope,'payload,signature')||publicKey.asymmetricKeyType!=='ed25519')throw invalid();
 const payload=bytes(envelope.payload,380*1024),signature=bytes(envelope.signature,64);
 if(signature.length!==64||!verify(null,payload,publicKey,signature))throw invalid();
 const data=JSON.parse(payload.toString('utf8'));
 if(!keys(data,'entries,schemaVersion,version')||data.schemaVersion!==1||!Number.isSafeInteger(data.version)||data.version<1||!Array.isArray(data.entries)||data.entries.length>350)throw invalid();
 const names=new Set(),sources=[];
 for(const item of data.entries){
  if(!keys(item,'adapterId,enabled,name,url')||typeof item.enabled!=='boolean'||typeof item.name!=='string'||!item.name.trim()||item.name.length>200||/[\x00-\x1f]/.test(item.name)||typeof item.url!=='string'||item.url.length>1000)throw invalid();
  let entry,id,limits;
  if(item.adapterId==='beisen_api'){
   entry=identifyBeisenApiSource(item.url);id='beisen_api:'+entry.board;limits=BEISEN_API_LIMITS;
  }else if(item.adapterId==='moka_website_api'){
   entry=identifyBrowserAts(item.url);
   const url=new URL(entry.sourceUrl);
   if(entry.adapterId!=='moka_public'||url.origin!=='https://app.mokahr.com')throw invalid();
   id='moka_public:'+entry.board;limits=MOKA_WEBSITE_LIMITS;
  }else throw invalid();
  if(names.has(id))throw invalid();names.add(id);
  sources.push({...entry,id,name:item.name.trim(),adapterId:item.adapterId,enabled:item.enabled,catalogDisabled:!item.enabled,sourceType:'api',category:'企业官方招聘',manualOnly:true,catalogManaged:true,limits});
 }
 return {version:data.version,sources,envelope};
}

export async function readCatalogFile(path,max){
 const file=await open(path,'r');
 try{
  const stat=await file.stat();if(!stat.isFile()||stat.size<1||stat.size>max)throw invalid();
  const buffer=Buffer.alloc(stat.size+1),{bytesRead}=await file.read(buffer,0,buffer.length,0);
  if(bytesRead!==stat.size)throw invalid();
  return buffer.subarray(0,bytesRead).toString('utf8');
 }finally{await file.close();}
}

// Only the operator-configured local file is read. A verified edition and its version move together on disk.
export function createSignedSourceCatalog({updateFile,publicKeyFile,stateFile}={}){
 let current=null,initialized=false,publicKey=null,serial=Promise.resolve();
 const result=status=>({status,version:current?.version??null,sources:current?.sources??[]});
 async function load(){
  if(!updateFile||!publicKeyFile||!stateFile)return result('disabled');
  const pathKey=path=>process.platform==='win32'?resolve(path).toLowerCase():resolve(path);
  if(pathKey(updateFile)===pathKey(stateFile))return result('invalid_config');
  if(!initialized){
   try{publicKey=createPublicKey(await readCatalogFile(publicKeyFile,4096));if(publicKey.asymmetricKeyType!=='ed25519')throw invalid();}
   catch{return result('invalid_key');}
   try{current=verifySourceCatalog(JSON.parse(await readCatalogFile(stateFile,maxBytes)),publicKey);}
   catch(error){if(error.code!=='ENOENT')return result('cache_invalid');}
   initialized=true;
  }
  let next;
  try{next=verifySourceCatalog(JSON.parse(await readCatalogFile(updateFile,maxBytes)),publicKey);}
  catch(error){return result(error.code==='ENOENT'?'offline':'rejected');}
  if(current&&next.version<=current.version)return result(next.envelope.payload===current.envelope.payload?'current':'rollback');
  try{
   await mkdir(dirname(stateFile),{recursive:true});
   await atomicJson(stateFile,next.envelope);
   current=next;
   return result('updated');
  }catch{return result('save_failed');}
 }
 return {load(){const next=serial.then(load);serial=next.then(()=>undefined,()=>undefined);return next;}};
}
