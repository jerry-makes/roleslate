// @ts-check
import {open,readFile,rm} from 'node:fs/promises';
import {checkGearInput} from './gear-input.mjs';
import {catalogFingerprint,validateCatalogCache} from './ai-model-directory.mjs';
import {matchLimit} from './bounded-matching.mjs';

/** @import {Connection} from './ai-model-directory.mjs' */
/** @import {CachedDirectory} from './ai-catalog-state.mjs' */
/** @import {SavedGear} from '../ui/src/gear-contract' */
/** @typedef {CachedDirectory & {id:string}} DirectoryRow */

/**
 * Per-profile preferences live beside the transferable store. Catalog writes
 * must re-read the current connections inside the same queue as model edits.
 * @param {ReturnType<typeof import('./profile-writes.mjs').createProfileWrites> & {
 *   pathFor:(key:string)=>string,
 *   readCoreEnvelope:(key:string)=>Promise<{aiSettings?:{connections?:Connection[]}}>
 * }} host
 */
export function createLocalPreferences({pathFor,serializeWrite,writeJsonFile,readCoreEnvelope}){
  /** @param {string} key */
  const gearPath=key=>pathFor(key)+'.gear-preferences';
  /** @param {string} key @returns {Promise<SavedGear>} */
  async function readGearPreferences(key){
    try{return JSON.parse(await readFile(gearPath(key),'utf8'))??{};}
    catch(error){if(/** @type {NodeJS.ErrnoException} */(error).code==='ENOENT'||error instanceof SyntaxError)return {};throw error;}
  }

  /** @param {string} key */
  const catalogPath=key=>pathFor(key)+'.model-catalog';
  /** @param {string} key @returns {Promise<DirectoryRow[]>} */
  async function readAIModelCatalog(key){
    let raw;
    try{
      const file=await open(catalogPath(key),'r');
      try{if((await file.stat()).size>12*1024*1024)return [];raw=JSON.parse(await file.readFile('utf8'));}
      finally{await file.close();}
    }catch(error){if(/** @type {NodeJS.ErrnoException} */(error).code==='ENOENT'||error instanceof SyntaxError)return [];throw error;}
    if(raw?.version!==1||!Array.isArray(raw.entries))return [];
    return raw.entries.slice(0,16).flatMap(/** @param {{id?:unknown}} row */ row=>{
      const value=validateCatalogCache(row);
      return value&&typeof row.id==='string'&&row.id.length<=200?[{id:row.id,...value}]:[];
    });
  }
  /** @param {DirectoryRow[]} rows @param {Connection[]} connections */
  const currentCatalogRows=(rows,connections)=>rows.filter(row=>connections.some(c=>c.id===row.id&&catalogFingerprint(c)===row.fingerprint));

  const gear={
    readGearPreferences,
    /** @param {string} key @param {unknown} input @returns {Promise<SavedGear>} */
    saveGearPreferences(key,input){return serializeWrite(async()=>{
      // Merge a single choice inside the existing serialized settings write.
      // Explicit false overrides a catalog default across subsequent launches.
      const change=checkGearInput(input);
      if(change.kind==='pin'){
        const {pin}=change;
        const current=await readGearPreferences(key);
        const sourcePins={...current.sourcePins,[pin.id]:pin.pinned};
        const next={...current,sourcePins};
        await writeJsonFile(gearPath(key),next);
        return next;
      }
      const next={...await readGearPreferences(key),...change.patch};
      await writeJsonFile(gearPath(key),next);return next;
    });},
  };
  const catalog={
    readAIModelCatalog,
    /** @param {string} key @param {string} id @param {unknown} value */
    writeAIModelCatalog(key,id,value){return serializeWrite(async()=>{
      const connections=(await readCoreEnvelope(key)).aiSettings?.connections??[];
      const connection=connections.find(c=>c.id===id),entry=validateCatalogCache(value);
      if(!connection||!entry||catalogFingerprint(connection)!==entry.fingerprint)return false;
      const kept=currentCatalogRows(await readAIModelCatalog(key),connections).filter(row=>row.id!==id).slice(0,15);
      const updated={version:1,entries:[{id,...entry},...kept]};
      if(Buffer.byteLength(JSON.stringify(updated),'utf8')>12*1024*1024)throw Error('ai_catalog_storage_capacity');
      await writeJsonFile(catalogPath(key),updated);return true;
    });},
    /** @param {string} key */
    pruneAIModelCatalog(key){return serializeWrite(async()=>{
      const connections=(await readCoreEnvelope(key)).aiSettings?.connections??[];
      const rows=await readAIModelCatalog(key),entries=currentCatalogRows(rows,connections);
      if(entries.length===rows.length)return;
      if(!entries.length)await rm(catalogPath(key),{force:true});
      else await writeJsonFile(catalogPath(key),{version:1,entries});
    });},
  };
  const matching={
    /** @param {string} key */
    async readMatchingLimit(key,explicitOnly=false){
      try{return matchLimit(JSON.parse(await readFile(pathFor(key)+'.matching-limit','utf8')));}
      catch(error){if(/** @type {NodeJS.ErrnoException} */(error).code==='ENOENT')return explicitOnly?undefined:matchLimit();throw error;}
    },
    /** @param {string} key @param {number|string} value */
    saveMatchingLimit(key,value){
      const limit=matchLimit(value);return serializeWrite(async()=>{await writeJsonFile(pathFor(key)+'.matching-limit',limit);return limit;});
    },
  };
  return {gear,catalog,matching};
}
