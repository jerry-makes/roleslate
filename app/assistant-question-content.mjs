// @ts-check
/** @typedef {Omit<Extract<import('../ui/src/agent-store-contract').DocumentSection,{type:'qa'}>,'id'>} Question */
/** @typedef {Record<string,unknown> & {status:string, title?:unknown}} QuestionEnvelope */
import {convert} from 'html-to-text';

/** @type {()=>never} */
const invalid=()=>{throw Error('document_model_output')};
/** @type {(v:unknown)=>v is string} */
const nonempty=v=>typeof v==='string'&&v.trim().length>0;
/** @param {unknown} question @param {unknown} answer @returns {Question} */
function pair(question,answer){
 if(!nonempty(question)||!nonempty(answer))invalid();
 return {type:'qa',heading:question.trim(),answer:answer.trim()};
}
/** @param {Record<string, unknown>} obj @param {string[]} keys */
function single(obj,keys) {
 const values=keys.filter(key=>Object.hasOwn(obj,key)).map(key=>obj[key]);
 if(values.length!==1)invalid();
 return values[0];
}
/** @param {unknown} value */
function structured(value){
 if(!value||typeof value!=='object')invalid();
 let obj=/** @type {QuestionEnvelope} */ (value);
 while(!Array.isArray(obj)&&obj&&typeof obj==='object'){
  const wrappers=['data','document','result'].filter(k=>Object.hasOwn(obj,k));
  if(wrappers.length!==1||!Object.keys(obj).every(k=>[wrappers[0],'status','success'].includes(k)))break;
  if(obj.success===false||['partial','incomplete','failed','cancelled'].includes(obj.status))invalid();
  obj=/** @type {QuestionEnvelope} */ (obj[wrappers[0]]);
 }
 if(!obj||typeof obj!=='object'||obj.complete===false||obj.truncated===true||['partial','incomplete','failed','cancelled'].includes(obj.status))invalid();
 const rows=Array.isArray(obj)?obj:single(obj,['sections','questions','qaPairs','items','qas']);
 if(!Array.isArray(rows)||!rows.length)invalid();
 const sections=rows.map(row=>{
  if(!row||typeof row!=='object'||row.type&&!['qa','question','question_answer'].includes(row.type))invalid();
  return pair(single(row,['heading','question','q','问题']),single(row,['answer','a','回答','答案']));
 });
 return {title:obj.title??'面试问答',sections};
}
/** @param {string} html */
const plain=html=>convert(html,{wordwrap:false,limits:{maxInputLength:Infinity,maxChildNodes:Infinity,maxDepth:Infinity},selectors:[{selector:'a',options:{ignoreHref:true}},{selector:'img',format:'skip'}]}).trim();
/** @param {string} raw */
function htmlDocument(raw){
 // Only extract closed, explicit question/answer pairs. No model markup is rendered or exported.
 let title='面试问答',html=raw.trim();
 if(/^<!doctype|^<html\b/i.test(html)){
  const body=html.match(/<body\b[^>]*>([\s\S]*)<\/body>\s*<\/html>\s*$/i);if(!body)invalid();html=body[1].trim();
 }
 // The head (including styles) is discarded. Reject active body elements rather than interpreting them.
 if(/<(?:script|style|iframe|object|svg|form|embed|img|link)\b|\bon\w+\s*=/i.test(html))invalid();
 for(const tag of ['main','article']){
  const wrapper=html.match(new RegExp('^<'+tag+'\\b[^>]*>([\\s\\S]*)</'+tag+'>\\s*$','i'));
  if(wrapper)html=wrapper[1].trim();
 }
 html=html.replace(/^<h1\b[^>]*>([\s\S]*?)<\/h1>\s*/i,(_,v)=>{title=plain(v);return ''});
 const sections=[];
 if(/^<h[2-4]\b/i.test(html)){
  const item=/<h([2-4])\b[^>]*>([\s\S]*?)<\/h\1>\s*((?:(?:<p\b[^>]*>[\s\S]*?<\/p>|<ul\b[^>]*>[\s\S]*?<\/ul>|<ol\b[^>]*>[\s\S]*?<\/ol>)\s*)+)/iy;
  while(item.lastIndex<html.length){
   const found=item.exec(html);
   if(!found||/<h[1-6]\b/i.test(found[2]+found[3]))invalid();
   const heading=plain(found[2]);
   if(!/[?？]$/.test(heading)&&!/^(?:问(?:题)?|Q)[\s\d:：]/i.test(heading))invalid();
   sections.push(pair(heading,plain(found[3])));
  }
  return {title,sections};
 }
 const row=/<details\b[^>]*>\s*<summary\b[^>]*>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>\s*/iy;
 while(row.lastIndex<html.length){
  const match=row.exec(html);if(!match||/<\/?(?:details|summary)\b/i.test(match[1]+match[2]))invalid();
  sections.push(pair(plain(match[1]),plain(match[2])));
 }
 if(!sections.length)invalid();return {title,sections};
}
/** @param {string} raw */
function markdown(raw){
 let title='面试问答',question=/** @type {string|null} */ (null),answer=/** @type {string[]|null} */ (null),number=/** @type {string|null} */ (null),implicit=false;
 /** @type {Question[]} */
 const sections=[];
 const finish=()=>{if(question===null||answer===null)invalid();sections.push(pair(question,answer.join('\n')))};
 for(const original of raw.split(/\r?\n/)){
  const line=original.trim(),label=line.replace(/^#{1,6}\s+/,'').replace(/\*\*/g,'');
  const q=label.match(/^(?:问题|面试题|问|Q)\s*([\d一二三四五六七八九十百]*)\s*[:：.、]\s*(.*)$/i)
    ??label.match(/^([\d一二三四五六七八九十百]+)[.、)]\s*(.+[？?])$/)
    ??(/^#{2,6}\s+/.test(line)&&/[？?]$/.test(label)?[label,'',label]:null);
  const a=label.match(/^(?:参考答案|参考回答|回答|答案|答|A)\s*([\d一二三四五六七八九十百]*)\s*(?:[:：]\s*(.*)|$)/i);
  if(q){if(question!==null)finish();number=q[1];question=q[2];answer=null;implicit=/^#{2,6}\s+/.test(line)&&/[？?]$/.test(label);if(!nonempty(question))invalid();continue}
  if(a){if(question===null||answer!==null||(number&&a[1]&&a[1]!==number))invalid();answer=[a[2]??''];continue}
  if(question===null){if(!line)continue;if(!sections.length&&/^#\s+\S/.test(line)&&title==='面试问答'){title=line.replace(/^#\s+/,'');continue}invalid()}
  if(!line&&answer===null)continue;
  if(/^#{1,6}\s/.test(line))invalid();
  if(answer===null){if(!implicit)invalid();answer=[]}
  answer.push(original);
 }
 finish();return {title,sections};
}
/** @param {string} text */
export function normalizeQuestions(text){
 if(!nonempty(text))invalid();
 let raw=text.trim();
 const fence=raw.match(/^(?:(?:以下是|这是|下面是|Here is)[^\n]*[：:]\s*\n)?\x60{3}(?:json|markdown|md|html)?[ \t]*\r?\n([\s\S]*?)\r?\n\x60{3}$/i);
 if(fence)raw=fence[1].trim();
 if(/^[{[]/.test(raw)){let value;try{value=JSON.parse(raw)}catch{invalid()}return structured(value)}
 if(raw.startsWith('<'))return htmlDocument(raw);
 if(/^\x60{3}|\n\x60{3}/.test(raw))invalid();
 return markdown(raw);
}
