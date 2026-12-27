// @ts-check
/** @import {ChosenImage,SupportInput} from '../troubleshooting-contract.ts' */
import {checkedSupportReport,supportHandoffNote} from './support-diagnostics.mjs';
/** @param {string} value */
const encode=value=>new TextEncoder().encode(value),limit=10000000;
const table=Uint32Array.from({length:256},(_,i)=>{for(let j=0;j<8;j++)i=i&1?0xedb88320^(i>>>1):i>>>1;return i>>>0;});
/** @param {Uint8Array} bytes */
export function crc32(bytes){let value=0xffffffff;for(const byte of bytes)value=table[(value^byte)&255]^(value>>>8);return (value^0xffffffff)>>>0;}
/** @param {Uint8Array} bytes */
async function imageChecksum(bytes){let value=0xffffffff;for(let offset=0;offset<bytes.length;offset+=1048576){for(let i=offset;i<Math.min(bytes.length,offset+1048576);i++)value=table[(value^bytes[i])&255]^(value>>>8);if(offset+1048576<bytes.length)await new Promise(resolve=>setTimeout(resolve,0));}return (value^0xffffffff)>>>0;}
/** @param {ChosenImage} image */
const bytesOf=async image=>image?.arrayBuffer?new Uint8Array(await image.arrayBuffer()):image?.data instanceof Uint8Array?image.data:image?.data instanceof ArrayBuffer?new Uint8Array(image.data):null;
/** @param {string} type @param {Uint8Array} bytes */
function validImage(type,bytes){return type==='image/png'?bytes.length>=33&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v)&&String.fromCharCode(...bytes.slice(12,16))==='IHDR':type==='image/jpeg'&&bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes.at(-2)===255&&bytes.at(-1)===217;}

// Canonical names only. The ZIP contains no source paths, original filenames or runtime files.
/** @param {unknown} report @param {ChosenImage[]} [images] */
export async function buildSupportBundle(report,images=[]){
 const safe=/** @type {ReturnType<typeof import('./support-diagnostics.mjs').supportReport>} */ (checkedSupportReport({ .../** @type {SupportInput} */ (report),delivery:'bundle'}));
 if(!Array.isArray(images)||images.length>3||images.length!==safe.screenshots.length)throw Error('support_bundle_images');
 /** @type {{name:string, bytes:Uint8Array}[]} */
 const entries=[{name:'diagnostics.json',bytes:encode(JSON.stringify(safe,null,2))},{name:'README.txt',bytes:encode(supportHandoffNote(safe))}];
 for(let i=0;i<images.length;i++){
  const image=images[i],metadata=safe.screenshots[i];if(image.type!==metadata.type||image.size!==undefined&&image.size!==metadata.size)throw Error('support_bundle_images');
  const bytes=await bytesOf(image);if(!bytes||!bytes.length||bytes.length>limit||bytes.length!==metadata.size)throw Error('support_bundle_limit');
  if(!validImage(image.type,bytes))throw Error('support_image_invalid');
  entries.push({name:'screenshots/'+metadata.name,bytes});
 }
 const local=[],central=[];let offset=0;
 for(const entry of entries){
  const name=encode(entry.name),checksum=await imageChecksum(entry.bytes),header=new Uint8Array(30+name.length),h=new DataView(header.buffer);
  h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x800,true);h.setUint16(12,33,true);h.setUint32(14,checksum,true);h.setUint32(18,entry.bytes.length,true);h.setUint32(22,entry.bytes.length,true);h.setUint16(26,name.length,true);header.set(name,30);local.push(header,entry.bytes);
  const record=new Uint8Array(46+name.length),r=new DataView(record.buffer);r.setUint32(0,0x02014b50,true);r.setUint16(4,20,true);r.setUint16(6,20,true);r.setUint16(8,0x800,true);r.setUint16(14,33,true);r.setUint32(16,checksum,true);r.setUint32(20,entry.bytes.length,true);r.setUint32(24,entry.bytes.length,true);r.setUint16(28,name.length,true);r.setUint32(42,offset,true);record.set(name,46);central.push(record);offset+=header.length+entry.bytes.length;
  // Yield between images so a large, user-selected package does not monopolize the UI.
  await new Promise(resolve=>setTimeout(resolve,0));
 }
 const directoryBytes=central.reduce((n,row)=>n+row.length,0),end=new Uint8Array(22),e=new DataView(end.buffer);e.setUint32(0,0x06054b50,true);e.setUint16(8,entries.length,true);e.setUint16(10,entries.length,true);e.setUint32(12,directoryBytes,true);e.setUint32(16,offset,true);
 const output=new Uint8Array(offset+directoryBytes+end.length);let position=0;for(const chunk of [...local,...central,end]){output.set(chunk,position);position+=chunk.length;}return output;
}
