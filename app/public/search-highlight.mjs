// @ts-check
/** @typedef {{words?:boolean,trim?:boolean,caseSensitive?:boolean}} HighlightOptions */
/** @type {WeakMap<Element,string>} */
const previous=new WeakMap();
// Presentation only: highlight text that actually occurs in a visible field.
/** @param {string} text */
const escapePattern=text=>text.replace(/[.*+?^\x24{}()|[\]\\]/g,'\\$&');
/** @param {unknown} value @param {unknown} query @param {HighlightOptions} [options] */
export function searchTextParts(value,query,{words=false,trim=true,caseSensitive=false}={}){
 const text=String(value??''),raw=String(query??''),term=trim?raw.trim():raw;
 if(!term.trim()||!text)return [{text,match:false}];
 const needles=words?[...new Set(term.split(/\s+/).filter(Boolean))].sort((a,b)=>b.length-a.length):[term];
 const pattern=new RegExp(needles.map(escapePattern).join('|'),caseSensitive?'gu':'giu');
 const parts=[];let end=0;
 for(const match of text.matchAll(pattern)){
  if(match.index>end)parts.push({text:text.slice(end,match.index),match:false});
  parts.push({text:match[0],match:true});end=match.index+match[0].length;
 }
 if(end<text.length)parts.push({text:text.slice(end),match:false});
 return parts;
}
/** @template {Element|null|undefined} T @param {T} element @param {unknown} value @param {unknown} query @param {HighlightOptions} [options] @returns {T} */
export function highlightSearch(element,value,query,options){
 if(!element)return element;
 const stamp=JSON.stringify([value,query,options]);
 if(previous.get(element)===stamp)return element;
 previous.set(element,stamp);
 const doc=element.ownerDocument;
 element.replaceChildren(...searchTextParts(value,query,options).map(({text,match})=>{
  if(!match)return doc.createTextNode(text);
  const mark=doc.createElement('mark');mark.className='workbench-search-match';mark.textContent=text;return mark;
 }));
 return element;
}
/** @param {unknown} value @param {unknown} query @param {(text:string)=>string} escapeText @param {HighlightOptions} [options] */
export function highlightSearchHtml(value,query,escapeText,options){
 return searchTextParts(value,query,options).map(({text,match})=>{
  const safe=escapeText(text);
  return match?'<mark class="workbench-search-match">'+safe+'</mark>':safe;
 }).join('');
}
