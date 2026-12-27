// @ts-check
import {spawn} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';

/** @param {string} base64 @param {{signal?:AbortSignal,pdf?:boolean}} [options] @returns {Promise<string>} */
export async function recognizePoster(base64,{signal,pdf=false}={}){
 if(typeof base64!=='string'||!base64.length||base64.length>(pdf?5600000:2700000)||!/^[A-Za-z0-9+/]+={0,2}$/.test(base64))throw Error('poster_invalid');
 const bytes=Buffer.from(base64,'base64');
 if(pdf?bytes.subarray(0,5).toString('ascii')!=='%PDF-':!(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)&&!bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))throw Error('poster_invalid');
 if(process.platform!=='win32')throw Error('poster_unavailable');
 const script=await readFile(new URL('./local-poster-ocr.ps1',import.meta.url),'utf8');
 signal?.throwIfAborted();
 return new Promise((resolve,reject)=>{
  const proc=spawn(join(/** @type {string} */(process.env.SystemRoot),'System32','WindowsPowerShell','v1.0','powershell.exe'),['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from((pdf?'$pdfMode=$true;\n':'')+script,'utf16le').toString('base64')],{windowsHide:true,stdio:['pipe','pipe','ignore']});
  let size=0;
  /** @type {Buffer[]} */
  const chunks=[];
  const stop=()=>proc.kill(),timer=setTimeout(stop,pdf?24000:18000);
  signal?.addEventListener('abort',stop,{once:true});
  proc.stdin.on('error',()=>{});proc.stdin.end(base64,'ascii');
  proc.stdout.on('data',b=>{size+=b.length;if(size>230000)stop();else chunks.push(b);});
  proc.once('error',()=>reject(Error('poster_unavailable')));
  proc.once('close',code=>{clearTimeout(timer);signal?.removeEventListener('abort',stop);
   if(code!==0||signal?.aborted)return reject(Error(code===2?'poster_unavailable':'poster_unreadable'));
   const text=Buffer.concat(chunks).toString('utf8').trim();if(!text||text.length>50000)return reject(Error('poster_unreadable'));resolve(text);
  });
 });
}
