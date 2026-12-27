// @ts-check
/** @import {MediaOptions,MediaLocation} from '../ui/source-transport' */
import {observeResolutionAbort} from './source-resolution-abort.mjs';
import {parseDocument,DomUtils} from 'htmlparser2';
import {readPublicPoster} from './public-poster-reader.mjs';
import {officialArticleUrl,publicNoticeLink} from './public-notice.mjs';
import {readPublicPage,resolveSourceTarget} from './job-source.mjs';
import {extractPdfText} from './pdf.mjs';

/** @param {string} value */
export function recruitmentMediaKind(value){
 try{const path=new URL(value).pathname;return /\.pdf$/i.test(path)?'pdf':/\.(?:jpe?g|png)$/i.test(path)?'image':null;}catch{return null;}
}
/** @param {string} text @param {string} url */
export function recruitmentMediaLinks(text,url){
 if(!/<img\b|\.pdf/i.test(text))return [];
 const document=parseDocument(text);
 const scope=DomUtils.findOne(n=>n.attribs?.id==='js_content'||n.name==='article'||n.name==='main',document.children)??document;
 const base=new URL(url);
 /** @type {Map<string,MediaLocation&{priority:number}>} */
 const links=new Map();
 for(const node of DomUtils.findAll(n=>n.name==='img'||n.name==='a',scope.children)){
  const a=node.attribs??{},image=node.name==='img';
  const address=publicNoticeLink(image?a['data-src']||a['data-original']||a.src:a.href,url);
  if(!address)continue;
  const target=new URL(address);
  if(target.protocol!=='https:'||!(target.origin===base.origin||image&&officialArticleUrl(url)&&['mmbiz.qpic.cn','mmbiz.qlogo.cn'].includes(target.hostname)))continue;
  if(!image&&recruitmentMediaKind(address)!=='pdf')continue;
  if(image&&(/(?:logo|avatar|icon|qrcode|\u4e8c\u7ef4\u7801|\u5934\u50cf|\u56fe\u6807)/i.test(target.pathname+' '+(a.alt??''))||Number(a.width)>0&&Number(a.width)<120||Number(a.height)>0&&Number(a.height)<120))continue;
  links.set(address,{url:address,kind:image?'image':'pdf',priority:/\u62db[\u8058\u52df]|\u5c97\u4f4d|\u6d77\u62a5|poster|recruit/i.test((a.alt??'')+' '+(a.title??'')+' '+DomUtils.textContent(node))?0:1});
 }
 return [...links.values()].sort((a,b)=>a.priority-b.priority).slice(0,3);
}
/** @param {MediaLocation} location @param {MediaOptions} options */
export async function readRecruitmentMedia({url,kind},{signal,resolve=resolveSourceTarget,read=readPublicPage,ocr}){
 const bounded=AbortSignal.any([signal,AbortSignal.timeout(22000)]);
 if(new URL(url).protocol!=='https:')throw Error('source_access_required');
 if(kind==='image'){
  const {bytes}=await readPublicPoster(url,{signal:bounded,resolve,read,maxBytes:2000000});
  return ocr(/** @type {Buffer} */(bytes).toString('base64'),{signal:bounded});
 }
 const pending=observeResolutionAbort(bounded,()=>bounded.reason);
 let target;
 try{bounded.throwIfAborted();target=await Promise.race([resolve(url),pending.interrupted]);}
 finally{pending.dispose();}
 bounded.throwIfAborted();
 const {status,type,bytes}=await read(target,{signal:bounded,maxBytes:4000000,pdfAttachment:true});
 if(status!==200||type!=='application/pdf'||!Buffer.isBuffer(bytes)||bytes.length>4000000||bytes.subarray(0,5).toString('ascii')!=='%PDF-')throw Error('source_content_type');
 try{
  const pdfjs=await import('pdfjs-dist/legacy/build/pdf.mjs');
  const text=await extractPdfText(bytes,pdfjs,{preserveLines:true,maxPages:8});
  bounded.throwIfAborted();
  if(text.replace(/\s/g,'').length>=40)return text;
 }catch{bounded.throwIfAborted();}
 return ocr(bytes.toString('base64'),{signal:bounded,pdf:true});
}
