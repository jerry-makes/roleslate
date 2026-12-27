// @ts-check
/**
 * @typedef {{available():boolean,has(key:string,id:string):Promise<boolean>,save(key:string,id:string,value:unknown):Promise<void>,
 *   read(key:string,id:string):Promise<unknown>,remove(key:string,id:string):Promise<boolean>}} LocalVault
 * @typedef {Pick<ReturnType<typeof createProfileStore>,'replaceSnapshot'>} Target
 */
// The dozens of synthetic edits use the same profile operations and SQLite
// schema as normal. Stage them in memory and publish only one validated snapshot
// to the private practice directory. No work here opens a user database.
import {openJobRepository} from '../app/job-sqlite.mjs';
import {createProfileStore} from '../app/profile-store.mjs';
import {practiceStorage} from './roadmap-memory.mjs';
import {seedRoadmapPractice} from './roadmap-practice-data.mjs';

/** @param {string} directory @param {{store:Target,key:string,mailVault:LocalVault,modelVault:LocalVault}} options */
export async function preparePracticeSnapshot(directory,{store,key,mailVault,modelVault}){
  const db=/** @type {import('../ui/hybrid-storage').FullRepository} */(openJobRepository(':memory:'));
  try{
    const storageFactory=practiceStorage(db,key);
    const draft=createProfileStore(directory,{storageFactory});
    const examples=await seedRoadmapPractice({store:draft,key,mailVault,modelVault});
    await store.replaceSnapshot(key,await draft.snapshot(key));
    return examples;
  }finally{db.close()}
}
