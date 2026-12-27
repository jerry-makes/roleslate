// @ts-check
/** @typedef {import('../document-read-contract').DocumentInput} DocumentInput */
/** @typedef {import('../document-read-contract').Anchor} Anchor */
/** @typedef {import('../document-read-contract').Chunk} Chunk */
/** @typedef {import('../document-read-contract').Part} Part */
/** @typedef {import('../document-read-contract').ParagraphAnchors} ParagraphAnchors */
/** @typedef {import('../document-read-contract').Visit} Visit */
// Bounded local DOCX text/media reads. Never extract files to disk, follow
// external relationships, execute macros, or render document HTML.
/** @type {(code:string)=>never} */
const fail=code=>{throw Error(code);};
/** @type {()=>never} */
const invalid=()=>fail('docx_invalid');
const MAX_PART=8_000_000,MAX_TOTAL=64_000_000;
/** @param {Uint8Array} bytes */
export function crc32(bytes){let crc=0xffffffff;for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
/** @param {Uint8Array} bytes @returns {string} */
function decode(bytes){try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{invalid();}}
/** @param {Uint8Array<ArrayBuffer>} bytes */
function directory(bytes){
 if(bytes.length>15_000_000)fail('file_too_large');
 if(bytes[0]===0xd0&&bytes[1]===0xcf&&bytes[2]===0x11&&bytes[3]===0xe0)fail('docx_encrypted_or_legacy');
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let end=-1;
 for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(v.getUint32(i,true)===0x06054b50&&i+22+v.getUint16(i+20,true)===bytes.length){end=i;break;}
 if(end<0)invalid();
 const count=v.getUint16(end+10,true),size=v.getUint32(end+12,true),offset=v.getUint32(end+16,true);
 if(v.getUint16(end+4,true)||v.getUint16(end+6,true)||count!==v.getUint16(end+8,true)||count===65535||offset===0xffffffff||size===0xffffffff)fail('docx_zip_unsupported');
 if(count>2048)fail('docx_too_complex');if(offset+size!==end)invalid();
 /** @type {Map<string, Part>} */
 const entries=new Map();let at=offset,total=0;
 for(let i=0;i<count;i++){
  if(at+46>end||v.getUint32(at,true)!==0x02014b50)invalid();
  const flags=v.getUint16(at+8,true),method=v.getUint16(at+10,true),crc=v.getUint32(at+16,true),packed=v.getUint32(at+20,true),unpacked=v.getUint32(at+24,true),len=v.getUint16(at+28,true),extra=v.getUint16(at+30,true),comment=v.getUint16(at+32,true),local=v.getUint32(at+42,true);
  if(flags&0x41)fail('docx_encrypted');if(v.getUint16(at+34,true)||packed===0xffffffff||unpacked===0xffffffff||local===0xffffffff)fail('docx_zip_unsupported');
  if(at+46+len+extra+comment>end)invalid();const name=decode(bytes.subarray(at+46,at+46+len));
  if(entries.has(name)||name.includes('\\')||name.startsWith('/')||name.split('/').includes('..'))invalid();
  total+=unpacked;if(total>MAX_TOTAL)fail('docx_too_complex');
  entries.set(name,{flags,method,crc,packed,unpacked,local});at+=46+len+extra+comment;
 }
 if(at!==end)invalid();
 return {entries,offset,v};
}
/** @overload @param {Uint8Array<ArrayBuffer>} bytes @param {ReturnType<typeof directory>} archive @param {string} name @param {false} [binary] @returns {Promise<string>} */
/** @overload @param {Uint8Array<ArrayBuffer>} bytes @param {ReturnType<typeof directory>} archive @param {string} name @param {true} binary @returns {Promise<Uint8Array<ArrayBuffer>>} */
/** @param {Uint8Array<ArrayBuffer>} bytes @param {ReturnType<typeof directory>} archive @param {string} name @param {boolean} [binary] */
async function part(bytes,archive,name,binary=false){
 const entry=archive.entries.get(name);if(!entry)invalid();const {flags,method,crc,packed,unpacked,local}=entry,{v,offset}=archive;
 if(unpacked>MAX_PART)fail('docx_too_complex');
 if(local+30>offset||v.getUint32(local,true)!==0x04034b50||v.getUint16(local+6,true)!==flags||v.getUint16(local+8,true)!==method)invalid();
 const nameLength=v.getUint16(local+26,true),extra=v.getUint16(local+28,true),start=local+30+nameLength+extra;
 if(start+packed>offset||decode(bytes.subarray(local+30,local+30+nameLength))!==name)invalid();
 if(!(flags&8)&&(v.getUint32(local+14,true)!==crc||v.getUint32(local+18,true)!==packed||v.getUint32(local+22,true)!==unpacked))invalid();
 const compressed=bytes.subarray(start,start+packed);let result;
 if(method===0)result=compressed;
 else if(method===8){
  let stream;try{stream=new DecompressionStream('deflate-raw');}catch{fail('docx_runtime_unsupported');}
  const reader=new Blob([compressed]).stream().pipeThrough(stream).getReader(),chunks=[];let length=0;
  try{while(true){const {value,done}=await reader.read();if(done)break;length+=value.length;if(length>MAX_PART||length>unpacked){await reader.cancel();fail('docx_too_complex');}chunks.push(value);}}
  catch(e){if(/** @type {Error} */(e).message==='docx_too_complex')throw e;invalid();}finally{reader.releaseLock();}
  result=new Uint8Array(length);let pos=0;for(const c of chunks){result.set(c,pos);pos+=c.length;}
 }else fail('docx_zip_unsupported');
 if(result.length!==unpacked||crc32(result)!==crc)invalid();return binary?result:decode(result);
}
// Only embedded package media; never resolve external image relationships.
/** @param {DocumentInput} input */
export async function extractDocxImages(input){
 const bytes=new Uint8Array(input),archive=directory(bytes),images=[];let skipped=0,total=0;
 const types=xml(await part(bytes,archive,'[Content_Types].xml'));
 if(![...types.getElementsByTagNameNS('http://schemas.openxmlformats.org/package/2006/content-types','Override')].some(n=>n.getAttribute('PartName')==='/word/document.xml'&&n.getAttribute('ContentType')==='application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'))fail('docx_not_supported');
 const names=[...archive.entries.keys()].filter(name=>/^word\/media\/[^/]+$/i.test(name));
 for(const name of names){
  if(images.length>=20){skipped++;continue;}
  try{if(!/\.(png|jpe?g)$/i.test(name))throw Error();const size=/** @type {Part} */(archive.entries.get(name)).unpacked;if(size>8_000_000||total+size>24_000_000)throw Error();total+=size;
   const data=await part(bytes,archive,name,true);images.push({name,data});
  }catch{skipped++;}
 }
 return {images,skipped};
}
/** @param {string} text */
function xml(text){
 if(/<!DOCTYPE|<!ENTITY/i.test(text))invalid();
 const document=new DOMParser().parseFromString(text,'application/xml');
 if(document.getElementsByTagName('parsererror').length)invalid();return document;
}
/** @param {DocumentInput} input */
export async function extractDocxText(input){
 const bytes=new Uint8Array(input),archive=directory(bytes);
 const types=xml(await part(bytes,archive,'[Content_Types].xml'));
 const main=[...types.getElementsByTagNameNS('http://schemas.openxmlformats.org/package/2006/content-types','Override')].find(n=>n.getAttribute('PartName')==='/word/document.xml');
 if(main?.getAttribute('ContentType')!=='application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml')fail('docx_not_supported');
 const document=xml(await part(bytes,archive,'word/document.xml'));
 const ns=document.documentElement.namespaceURI;
 if(!['http://schemas.openxmlformats.org/wordprocessingml/2006/main','http://purl.oclc.org/ooxml/wordprocessingml/main'].includes(/** @type {string} */(ns))||document.documentElement.localName!=='document')invalid();
 const body=document.getElementsByTagNameNS(ns,'body')[0];if(!body)invalid();
 /** @type {Chunk[]} */
 const chunks=[];let length=0;
 /** @param {string} text */
 const push=text=>{length+=text.length;if(length>95000)fail('material_too_long');target.push(text);};
 // Iterative traversal avoids stack overflow for maliciously deep XML.
 const mc='http://schemas.openxmlformats.org/markup-compatibility/2006';
 const wp='http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';
 /** @param {Element} node @param {string} local */
 const direct=(node,local)=>[...node.children].find(n=>n.namespaceURI===wp&&n.localName===local);
 /** @param {Element} node @param {string} axis */
 const position=(node,axis)=>{
  const p=direct(node,'position'+axis),offset=p&&direct(p,'posOffset'),raw=offset?.textContent?.trim();
  const value=Number(raw);return /^-?\d+$/.test(raw??'')&&Number.isSafeInteger(value)?{frame:/** @type {Element} */(p).getAttribute('relativeFrom'),value}:null;
 };
 /** @type {ParagraphAnchors} */
 const groups=new Map();let target=chunks;
 /** @type {Visit[]} */
 const stack=[{node:body,exit:false,paragraph:null}];let nodes=0;
 while(stack.length){const {node,exit,paragraph,previous}=/** @type {Visit & {node:Element}} */(stack.pop());if(++nodes>200000)fail('docx_too_complex');if(node.nodeType!==1)continue;
  const word=node.namespaceURI===ns,key=node.localName;
  if(exit){if(previous){target=previous;continue;}if(word&&key==='p')push('\n');else if(word&&key==='tc')push('\t');continue;}
  if(word&&['del','moveFrom','instrText','pPr','rPr','sectPr'].includes(key))continue;
  if(node.namespaceURI===mc&&key==='AlternateContent'){
   const options=[...node.children].filter(n=>n.namespaceURI===mc);
   const choice=options.find(n=>n.localName==='Choice'&&n.getElementsByTagNameNS(ns,'t').length)
     ??options.find(n=>n.localName==='Fallback');
   if(choice)stack.push({node:choice,exit:false,paragraph});
   continue;
  }
  if(node.namespaceURI===wp&&key==='anchor'&&paragraph&&target===chunks){
   /** @type {Anchor} */
   const part={x:position(node,'H'),y:position(node,'V'),lines:[]};
   const group=groups.get(paragraph)??[];groups.set(paragraph,group);
   group.push({part,index:chunks.length});chunks.push(part);
   stack.push({node,exit:true,previous:target});target=part.lines;
   for(let i=node.childNodes.length-1;i>=0;i--)stack.push({node:node.childNodes[i],exit:false,paragraph});
   continue;
  }
  if(word&&key==='t'){push(node.textContent??'');continue;}
  if(word&&['tab','br','cr'].includes(key)){push(key==='tab'?'\t':'\n');continue;}
  stack.push({node,exit:true});for(let i=node.childNodes.length-1;i>=0;i--)stack.push({node:node.childNodes[i],exit:false,paragraph:word&&key==='p'?node:paragraph});
 }
 // Only compare coordinates for floating text tied to the same anchor paragraph.
 for(const group of groups.values()){
  const entries=group.filter(({part})=>part.lines.some(line=>line.trim()));
  if(entries.length<2||entries.some(({part})=>!part.y||part.y.frame!==/** @type {NonNullable<Anchor['y']>} */(entries[0].part.y).frame))continue;
  const first=entries[0].index,last=/** @type {typeof entries[number]} */(entries.at(-1)).index;
  if(chunks.slice(first,last).some(piece=>typeof piece==='string'&&piece.trim()))continue;
  const sorted=entries.map(({part})=>/** @type {Anchor & {y:NonNullable<Anchor['y']>}} */(part)).sort((a,b)=>a.y.value-b.y.value||(a.x&&b.x&&a.x.frame===b.x.frame?a.x.value-b.x.value:0));
  entries.forEach(({index},i)=>{chunks[index]=sorted[i];});
 }
 const text=chunks.map(piece=>typeof piece==='string'?piece:piece.lines.join('')).join('').trim();
 if(!text)fail('docx_no_text');return text;
}

/** @param {DocumentInput} input */
export function decodeTextFile(input){
 const bytes=new Uint8Array(input);let text;
 try{const encoding=bytes[0]===0xff&&bytes[1]===0xfe?'utf-16le':bytes[0]===0xfe&&bytes[1]===0xff?'utf-16be':'utf-8';text=new TextDecoder(encoding,{fatal:true}).decode(bytes);}
 catch{try{text=new TextDecoder('gb18030',{fatal:true}).decode(bytes);}catch{fail('text_encoding_invalid');}}
 if(/[\x00-\x08\x0e-\x1f]/.test(text))fail('text_encoding_invalid');return text;
}
