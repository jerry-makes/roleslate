// @ts-check
import {MAIL_BODY_BYTES,MAIL_BODY_CHARS} from './mail-content-status.mjs';
import {simpleParser} from 'mailparser';
import {htmlToText} from 'html-to-text';

/** @typedef {import('../ui/src/mail-body-contract.ts').MailContent} MailContent
 * @typedef {import('../ui/src/mail-body-contract.ts').PartReader} PartReader
 * @typedef {import('../ui/src/mail-body-contract.ts').BodyNode} BodyNode
 */
export {MAIL_BODY_BYTES,MAIL_BODY_CHARS};
const options={skipHtmlToText:false,skipTextToHtml:true,skipImageLinks:true,maxHtmlLengthToParse:MAIL_BODY_BYTES};
/** @param {unknown} value */
const clean=value=>String(value??'').replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').trim();
/** @param {string} body
 * @param {MailContent['bodyState']} bodyState
 * @param {MailContent['bodyFormat']} [bodyFormat]
 * @param {boolean} [truncated]
 * @returns {MailContent} */
const result=(body,bodyState,bodyFormat='text',truncated=false)=>({body:body.slice(0,MAIL_BODY_CHARS),bodyState,bodyFormat,bodyTextVersion:2,truncated:truncated||body.length>MAIL_BODY_CHARS});

const comments=/<!--[\s\S]*?-->|&lt;!--[\s\S]*?--&gt;/gi;
const markup=/<(?:html|head|body|table|tbody|div|span|p|br|a|style|script|img|font|td|tr)\b[^>]*>/i;
const address=/https?:\/\/[^\s<>\u3000\u3002\uff0c\uff1b\uff09\u3011\]"']+/gi;
/** @param {string} value */
function redirect(value){
 try{
  const u=new URL(value);
  return /^(?:click|track|tracking|links?|trk|email-click)\./i.test(u.hostname)&&
    (u.searchParams.has('qs')||u.href.length>100||/^\/(?:click|track|open)\//i.test(u.pathname));
 }catch{return false}
}
/** @param {string} text */
function noisy(text){
 return /<!--|&lt;!--/i.test(text)||markup.test(text)||(text.match(address)??[]).some(redirect);
}
/** @param {unknown} value */
function plainText(value){
 const raw=clean(value);
 if(!noisy(raw))return raw;
 const text=raw.replace(comments,'');
 return clean(markup.test(text)?readableHtml(text):text.replace(/\n(?:[ \t\u00a0]*\n){2,}/g,'\n\n'));
}
// Noise reduction for existing caches as well as newly synced messages.
// Keep redirect targets copyable, out of the prose. Never navigate to a URL.
/** @param {unknown} value
 * @returns {import('../ui/src/mail-body-contract.ts').ReadableLetter} */
export function mailReading(value){
 let body=clean(value);
 if(!body||!noisy(body)&&!body.includes('http'))return {body};
 if(noisy(body)){
  try{body=plainText(body)}catch{body=body.replace(comments,'')}
 }
 /** @type {Set<string>} */
 const extra=new Set();
 /** @type {Set<string>} */
 const seen=new Set();
 const lines=body.split('\n').map(line=>{
  let v=line.replace(address,url=>{
   if(!redirect(url))return url;
   extra.add(url);return '';
  });
  if(v!==line)v=v.replace(/\[\s*\]|\(\s*\)|<\s*>/g,'').trimEnd();
  const key=v.trim();
  if(/^https?:\/\/\S+$/i.test(key)){if(seen.has(key))return '';seen.add(key)}
  return v;
 });
 const display=lines.join('\n').trim();
 return {body:extra.size?display.replace(/\n(?:[ \t]*\n){2,}/g,'\n\n'):display,...(extra.size?{redirectLinks:[...extra]}:{})};
}
/** @param {string|undefined} plain
 * @param {string} html
 * @returns {{body:string,format:MailContent['bodyFormat']}} */
function selectBody(plain,html){
 const raw=clean(plain);
 if(html&&(!raw||noisy(raw))){
  try{
   const converted=clean(readableHtml(html));
   if(converted){
    // Preserve unique actionable addresses, even if only present in text/plain.
    const prior=mailReading(raw).body;
    const links=[...new Set((raw.match(address)??[]).filter(url=>!converted.includes(url)))];
    // A sparse HTML alternative must not replace a complete plain message.
    const visible=prior.replace(address,'').trim();
    const content=mailReading(converted).body.replace(address,'').trim();
    // Do not drop a time, code or date which appears only in the text part.
    const figures=visible.match(/\d+(?:[:./-]\d+)*/g)??[];
    if(!visible||content.length>=visible.length*.65&&figures.every(number=>content.includes(number)))return {body:[converted,...links].join('\n'),format:'html'};
   }
  }catch(e){if(!raw)throw e;}
 }
 return {body:plainText(raw),format:'text'};
}

/** @param {string} html */
function readableHtml(html){
  // A separate conversion config is needed: MailParser's built-in conversion
  // wraps at 80 columns, so storing it fixes visual line breaks into the body.
  let depth=0;const voids=new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);
  for(const match of html.matchAll(/<\/?([a-z][a-z0-9]*)\b[^>]*>/gi)){
    if(match[0][1]==='/')depth=Math.max(0,depth-1);else if(!voids.has(match[1].toLowerCase())&&!/\/\s*>$/.test(match[0])&&++depth>1000)throw Error('mail_html_depth');
  }
  const text=htmlToText(html,{wordwrap:false,formatters:{
    safeLink:(node,walk,builder)=>{
      const href=String(node.attribs.href??'').trim();
      walk(node.children,builder);
      if(!/^(?:https?:\/\/|mailto:)/i.test(href)||/[\r\n<>]/.test(href))return;
      const label=node.children.filter(x=>x.type==='text').map(x=>x.data).join('').trim();
      if(href===label||href==='mailto:'+label)return;
      builder.addInline(' ['+href+'] ');
    }
   },limits:{maxInputLength:MAIL_BODY_BYTES,maxDepth:1000},selectors:[...['.gmail_quote','.yahoo_quoted','#divRplyFwdMsg','.moz-cite-prefix'].map(selector=>({selector,format:'blockquote'})),{selector:'img',format:'skip'},{selector:'a',format:'safeLink'},...['[hidden]','script','style','template','iframe','object','svg','input','head'].map(selector=>({selector,format:'skip'})),{selector:'h1',options:{uppercase:false}},{selector:'h2',options:{uppercase:false}},{selector:'h3',options:{uppercase:false}}]});
  // Collapse only redundant blank spacer lines. Keep a paragraph break, never
  // join non-empty lines or list items. A preformatted block can deliberately
  // contain blank lines, so leave spacing intact for those HTML documents.
  return /<pre\b/i.test(html)?text:text.replace(/\n(?:[ \t\u00a0]*\n){2,}/g,'\n\n');
}
// HTML is converted locally to inert text. Raw HTML, embedded files and image URLs
// are never returned to the browser, fetched or retained in the mail cache.
/** @param {Buffer|string} source
 * @returns {Promise<MailContent & {parsed?:import('mailparser').ParsedMessage}>} */
export async function parseMailBody(source){
  if(!source?.length)throw Error('mail_body_unavailable');
  if(source.length>MAIL_BODY_BYTES)return result('','too_large');
  try{
    const parsed=await simpleParser(source,{...options,skipHtmlToText:true}),html=typeof parsed.html==='string'?parsed.html:'';
    const {body,format}=selectBody(parsed.text,html);
    if(body)return {...result(body,'ready',format),parsed};
    const type=parsed.headers.get('content-type')?.value??'';
    const encrypted=/multipart\/encrypted|application\/(?:x-)?pkcs7-mime/i.test(type)||parsed.attachments.some(a=>/pgp-encrypted|pkcs7-mime/.test(a.contentType));
    return {...result('',encrypted?'encrypted':/<img\b/i.test(html)?'images':parsed.attachments.length?'attachments':'empty'),parsed};
  }catch{return result('','parse_failed');}
}

// BODYSTRUCTURE is metadata only. Never descend into attachments or forwarded
// message/rfc822 files, even if they contain text that resembles a body.
/** @param {BodyNode | null | undefined} structure
 * @returns {import('../ui/src/mail-body-contract.ts').PartSelection}
 */
export function mailBodyParts(structure) {
  /** @type {import('../ui/src/mail-body-contract.ts').InlinePart[]} */
  const parts = [];
  let seen = 0, groupCount = 0, encrypted = false, attachments = false, images = false;

  /** @param {BodyNode | null | undefined} node
   * @param {number} [depth]
   * @param {number | null} [group]
   */
  function visit(node,depth=0,group=null) {
    if (!node || ++seen > 200 || depth > 20) return;
    const type = String(node.type ?? '').toLowerCase();
    const disposition = String(node.disposition ?? '').toLowerCase();
    if (/encrypted|pkcs7-mime/.test(type)) {
      encrypted = true;
      return;
    }
    if (disposition === 'attachment' || node.dispositionParameters?.filename ||
        node.parameters?.name || type === 'message/rfc822') {
      attachments = true;
      return;
    }
    if (node.childNodes) {
      const alternative = type === 'multipart/alternative' ? (group ?? groupCount++) : group;
      for (const child of node.childNodes) visit(child,depth+1,alternative);
      return;
    }
    if (type === 'text/plain' || type === 'text/html') {
      const part = node.part || '1';
      if (/^[1-9]\d*(?:\.[1-9]\d*)*$/.test(part)) {
        parts.push({...node,part,type,group:group ?? groupCount++});
      }
    } else if (type.startsWith('image/')) images = true;
  }

  visit(structure);
  parts.sort((a,b) => a.group-b.group || Number(a.type === 'text/html')-Number(b.type === 'text/html'));
  const emptyState = encrypted ? 'encrypted' : images ? 'images' : attachments ? 'attachments' : 'unsupported';
  return {parts,emptyState};
}

/** @param {PartReader} client
 * @param {number|string} uid
 * @param {string} part
 * @param {number} remaining
 * @param {AbortSignal} signal
 */
async function readChunkedText(client,uid,part,remaining,signal) {
  const download = await client.download(String(uid),part,{uid:true,maxBytes:remaining+1,chunkSize:16384});
  if (!download?.content) throw Error('mail_body_unavailable');
  const chunks = [];
  let length = 0;
  try {
    for await (const chunk of download.content) {
      signal.throwIfAborted();
      length += chunk.length;
      if (length > remaining) break;
      chunks.push(chunk);
    }
  } finally {
    download.content.destroy();
  }
  // ImapFlow already decodes transfer encoding and converts text to UTF-8.
  return {length,text:length > remaining ? null : Buffer.concat(chunks).toString('utf8')};
}

/** @param {PartReader} client
 * @param {string|number} uid
 * @param {BodyNode | null | undefined} structure
 * @param {import('../ui/src/mail-body-contract.ts').ReadOperation} operation
 * @param {AbortSignal} signal
 */
export async function readMailBodyParts(client,uid,structure,operation,signal) {
  const {parts,emptyState} = mailBodyParts(structure);
  if (!parts.length) return result('',emptyState);
  let bytes = 0, last = result('','empty'), oversize = false, attempts = 0;
  /** @type {Map<number,import('../ui/src/mail-body-contract.ts').Alternative>} */
  const bodies = new Map();

  // Prefer plain text, then try HTML only when needed. All parts share a budget.
  for (const part of parts) {
    const prior = bodies.get(part.group);
    if (prior && !(prior.preferHtml && part.type === 'text/html')) continue;
    if (++attempts > 8 || bytes >= MAIL_BODY_BYTES) {
      oversize = true;
      break;
    }
    const remaining = MAIL_BODY_BYTES - bytes;
    let read;
    try {
      read = await operation('body',async () => {
        const chunk = await readChunkedText(client,uid,part.part,remaining,signal);
        bytes += chunk.length;
        return chunk.text;
      });
    } catch (error) {
      if (!prior || signal.aborted) throw error;
      continue;
    }
    if (read === null) {
      oversize = true;
      continue;
    }
    last = await operation('parsing',() =>
      parseMailBody(Buffer.from('Content-Type: '+part.type+'; charset=utf-8\r\n\r\n'+read)));
    if (!last.body) continue;
    if (prior) {
      const chosen = selectBody(prior.original,read);
      if (chosen.format !== 'html') continue;
      last = result(chosen.body,'ready','html');
    }
    bodies.set(part.group,{
      ...last,original:read,preferHtml:part.type === 'text/plain' && noisy(read),
      bodyFormat:part.type === 'text/html' ? 'html' : 'text'
    });
  }
  if (!bodies.size) return oversize ? result('','too_large') : last;
  const chosen = [...bodies.values()];
  const incomplete = oversize || chosen.some(b => b.truncated) ||
    new Set(parts.map(p => p.group)).size > bodies.size;
  return result(chosen.map(b => b.body).join('\n\n'),'ready',
    chosen.some(b => b.bodyFormat === 'html') ? 'html' : 'text',incomplete);
}
