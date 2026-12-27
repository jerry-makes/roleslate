// @ts-check
import {validateProfile} from './profile.mjs';
import {PROFILE_BUNDLE_TYPE} from './public/profile-archive.mjs';
import {profileArchiveText} from './public/profile-fields.mjs';
import {readArchiveRequest, sendJson} from './workbench-http.mjs';

/** @typedef {import('node:http').IncomingMessage} Request */
/** @typedef {import('node:http').ServerResponse} Response */
/** @typedef {{revision:number}} Profile */
/** @typedef {{expected_revision:number,profile:Profile,validateOnly?:true}} Restore */
/** @typedef {{
 *   read(key:string):Promise<Profile>,
 *   save(key:string,profile:Profile,revision:number):Promise<unknown>
 * }} Store */

/** @param {Response} response */
function conflict(response) {
  sendJson(response,409,{error:'profile_revision_conflict'});
}

/**
 * Validation does not claim an editing operation. Only the original POST
 * dispatcher may pass an accepted request on to the write phase.
 * @param {Request} request
 * @param {Response} response
 * @param {Store} store
 * @param {string} key
 * @returns {Promise<Restore|undefined>}
 */
export async function checkRestore(request,response,store,key) {
  let input;
  try {
    input=await readArchiveRequest(request);
  } catch(error) {
    const {message}=/** @type {Error} */(error);
    const large=['input_too_large','profile_bundle_too_large'].includes(message);
    sendJson(response,large?413:400,{error:large?message:'invalid_profile_archive'});
    return;
  }
  if(!input||Object.keys(input).some(k=>!['expected_revision','profile','validateOnly'].includes(k))||
      ('validateOnly' in input&&input.validateOnly!==true))throw Error('invalid_profile');
  const current=await store.read(key);
  if(current.revision!==input.expected_revision) {
    conflict(response);
    return;
  }
  try {
    validateProfile(input.profile);
    if(request.headers['content-type']?.split(';')[0]!==PROFILE_BUNDLE_TYPE)profileArchiveText(input.profile);
  } catch {
    sendJson(response,400,{error:'invalid_profile_archive'});
    return;
  }
  if(input.validateOnly) {
    sendJson(response,200,{validated:true});
    return;
  }
  return input;
}

/**
 * Re-read under the original ownership scope. An intervening edit must win.
 * @param {Response} response
 * @param {Store} store
 * @param {string} key
 * @param {Restore} input
 * @param {(key:string,profile:Profile)=>Promise<unknown>} getJob
 */
export async function commitRestore(response,store,key,input,getJob) {
  const current=await store.read(key);
  if(current.revision!==input.expected_revision) {
    conflict(response);
    return;
  }
  const restored={...validateProfile(input.profile),revision:current.revision+1};
  await store.save(key,restored,current.revision);
  const job=await getJob(key,restored);
  sendJson(response,200,{profile:restored,jobNeedsUpdate:!!job});
}
