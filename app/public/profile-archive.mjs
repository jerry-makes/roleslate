// @ts-check
/**
 * @typedef {{index:number,bytes:number,sha256:string}} ArchivePart
 * @typedef {{bytes:number,parts:ArchivePart[],group:string}} Manifest
 */
import {PROFILE_ARCHIVE_BYTES,profileArchiveText} from './profile-fields.mjs';

export const PROFILE_BUNDLE_TYPE='application/vnd.job-workbench.profile-archive';
export const PROFILE_BUNDLE_LIMIT=64_000_000;
const partSize=8_000_000;
const headerLimit=8192;
export const PROFILE_FILE_LIMIT=PROFILE_BUNDLE_LIMIT+headerLimit;
const magic='JOB-WORKBENCH-PROFILE/1\n';
const encoder=new TextEncoder();
const decoder=new TextDecoder('utf-8',{fatal:true});
/** @returns {never} */
const invalid=()=>{throw Error('invalid_profile_archive');};

/** @param {Uint8Array<ArrayBuffer>|ArrayBuffer} bytes */
async function digest(bytes){
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  return Array.from(hash,byte=>byte.toString(16).padStart(2,'0')).join('');
}

/** @param {number} bytes @param {readonly ArchivePart[]} parts */
function groupHash(bytes,parts){
  return digest(encoder.encode(JSON.stringify([magic,bytes,parts.map(part=>[part.index,part.bytes,part.sha256])])));
}

/** @param {object} profile */
export async function exportProfileFile(profile){
  const body=new Blob([JSON.stringify(profile)]);
  if(body.size<=PROFILE_ARCHIVE_BYTES){
    return {name:'我的经历-档案.json',blob:new Blob([profileArchiveText(profile)],{type:'application/json'})};
  }
  if(body.size>PROFILE_BUNDLE_LIMIT)throw Error('profile_bundle_too_large');
  const parts=[];
  for(let pos=0;pos<body.size;pos+=partSize){
    const part=body.slice(pos,pos+partSize);
    parts.push({index:parts.length,bytes:part.size,sha256:await digest(await part.arrayBuffer())});
  }
  const manifest={bytes:body.size,parts,group:await groupHash(body.size,parts)};
  return {name:'我的经历-档案.jobprofile',blob:new Blob([magic,JSON.stringify(manifest),'\n',body],{type:PROFILE_BUNDLE_TYPE})};
}

/** @param {Blob} file */
export async function isProfileBundle(file){
  return (await file.slice(0,magic.length).text())===magic;
}

/** @param {ArrayBuffer|Uint8Array} input @returns {Promise<unknown>} */
export async function readProfileBundle(input){
  if(input.byteLength>PROFILE_FILE_LIMIT)throw Error('profile_bundle_too_large');
  const bytes=input instanceof Uint8Array?input:new Uint8Array(input);
  if(decoder.decode(bytes.subarray(0,magic.length))!==magic)invalid();
  const end=bytes.subarray(0,headerLimit).indexOf(10,magic.length);
  if(end<0)invalid();
  /** @type {Manifest} */
  const manifest=JSON.parse(decoder.decode(bytes.subarray(magic.length,end)));
  const size=bytes.length-end-1;
  if(!manifest||manifest.bytes!==size||size<=PROFILE_ARCHIVE_BYTES||size>PROFILE_BUNDLE_LIMIT||
     !Array.isArray(manifest.parts)||manifest.parts.length!==Math.ceil(size/partSize))invalid();
  let position=end+1;
  for(const [index,part] of manifest.parts.entries()){
    const length=Math.min(partSize,bytes.length-position);
    if(!part||part.index!==index||part.bytes!==length||typeof part.sha256!=='string'||
       !/^[0-9a-f]{64}$/.test(part.sha256)||await digest(/** @type {Uint8Array<ArrayBuffer>} */ (bytes.subarray(position,position+length)))!==part.sha256)invalid();
    position+=length;
  }
  if(await groupHash(size,manifest.parts)!==manifest.group)invalid();
  return JSON.parse(decoder.decode(bytes.subarray(end+1)));
}
