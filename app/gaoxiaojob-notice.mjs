import {plainText,sourceDate} from './job-source.mjs';
import {requiresAccess} from './public-notice.mjs';

const official=value=>{
 try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&['www.gaoxiaojob.com','m.gaoxiaojob.com'].includes(url.hostname)?url:null;}catch{return null;}
};
export const gaoxiaojobNotice=value=>official(value)?.pathname.match(/^\/announcement\/detail\/(\d+)\.html$/)?.[1]??null;
const jobId=value=>official(value)?.pathname.match(/^\/job\/detail\/(\d+)\.html$/)?.[1]??null;
const listingId=value=>{const u=official(value);return u?.pathname==='/announcement/job-list'?u.searchParams.get('id'):null;};
const clean=html=>html.replace(/<!--[\s\S]*?-->/g,'').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'');
const links=(html,base)=>[...html.matchAll(/<a\b[^>]*\shref\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>/gi)].flatMap(m=>{
 try{return [new URL((m[1]??m[2]).replaceAll('&amp;','&'),base).href];}catch{return [];}
});
const heading=html=>plainText(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i)?.[1]);
const publicHTML=page=>/^text\/html\b/i.test(page?.type??'')&&!requiresAccess(page.text);
export async function gaoxiaojobNoticeRows(root,read,check){
 const id=gaoxiaojobNotice(root.url),body=clean(root.text);
 const desktop=official(root.url).hostname==='m.gaoxiaojob.com'
  ? [...body.matchAll(/<link\b[^>]*\brel=["']canonical["'][^>]*\bhref=["']([^"']+)["']/gi)].map(m=>m[1]).find(url=>official(url)?.hostname==='www.gaoxiaojob.com'&&gaoxiaojobNotice(url)===id)
  : null;
 const expectedTitle=heading(body);
 const pageFor=async (url,match)=>{
  try{const page=await read(url,match);return match(page.url)&&publicHTML(page)?page:null;}catch{check();return null;}
 };
 let list=links(body,root.url).find(url=>listingId(url)===id);
 if(!list&&desktop){
  const page=await pageFor(desktop,url=>gaoxiaojobNotice(url)===id);
  if(page&&heading(clean(page.text))===expectedTitle)list=links(clean(page.text),page.url).find(url=>listingId(url)===id);
 }
 const rows=[],seen=new Set();
 if(!list||!expectedTitle)return {rows,limited:false,failed:0};
 let total=null,failed=0;
 // These are numbered public pages for one announcement, not a site-wide feed.
 for(let page=1;page<=5;page++){
  const url=new URL(list);url.search='';url.searchParams.set('id',id);if(page>1)url.searchParams.set('page',page);
  const result=await pageFor(url.href,value=>listingId(value)===id&&Number(new URL(value).searchParams.get('page')??1)===page);
  if(!result){failed++;break;}
  const html=clean(result.text);
  if(heading(html)!==expectedTitle||!links(html,result.url).some(target=>gaoxiaojobNotice(target)===id)){failed++;break;}
  if(page===1)total=Number(plainText(html).match(/共计\s*(\d+)\s*个岗位/)?.[1]??NaN);
  let added=0;
  for(const m of html.matchAll(/<tr\b[^>]*\bdata-href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/tr\s*>/gi)){
   let rowId;try{rowId=jobId(new URL(m[1],result.url).href);}catch{continue;}
   const target=rowId&&links(m[2],result.url).find(value=>jobId(value)===rowId);
   if(!target||seen.has(rowId)||seen.size>=100)continue;
   seen.add(rowId);added++;
   if(/已下线|停止招聘|报名结束/.test(plainText(m[2])))continue;
   rows.push({url:target,gaoxiaojobNoticeId:id});
  }
  if(!Number.isFinite(total)||seen.size>=total)break;
  if(!added){failed++;break;}
 }
 return {rows,limited:!failed&&Number.isFinite(total)&&seen.size<total,failed};
}
export function gaoxiaojobPosting(page,target,noticeId){
 if(!jobId(target)||jobId(page.url)!==jobId(target)||!publicHTML(page))return null;
 const html=clean(page.text);
 if(!links(html,page.url).some(url=>gaoxiaojobNotice(url)===noticeId))return null;
 if(/已下线|停止招聘|报名结束/.test(plainText(html.split(/<div class=["']detail-main["']/i)[0])))return null;
 const title=plainText(html.match(/<h1\b[^>]*\btitle=["']([^"']+)["']/i)?.[1])||heading(html);
 const company=plainText(html.match(/<div class=["']name["'][^>]*>\s*<h3\b[^>]*>([\s\S]*?)<\/h3\s*>/i)?.[1]);
 const details=html.match(/<div class=["']detail-subtitle is-job["'][^>]*>[\s\S]*?<\/div\s*>([\s\S]*?)(?=<div class=["'](?:see-analysis|detail-subtitle)\b|<\/section\s*>)/i)?.[1]??'';
 const text=plainText(details);
 if(!title||!company||!/(?:岗位职责|任职要求|岗位要求|应聘条件)/.test(text)||text.length<45)return null;
 const publishedAt=sourceDate(plainText(html.match(/<div class=["']tips["'][^>]*>[\s\S]*?<\/div>\s*<\/div>/i)?.[0]).match(/(\d{4}-\d\d-\d\d)\s*发布/)?.[1])
  ??sourceDate([...html.matchAll(/<meta\b[^>]*\bproperty=["']bytedance:published_time["'][^>]*\bcontent=["']([^"']+)["']/gi)][0]?.[1]);
 const location=text.match(/工作地点\s*[：:]\s*([^\r\n]+)/)?.[1]?.trim()??null;
 const validThrough=sourceDate(text.match(/截止(?:时间|日期)\s*[：:]\s*(\d{4}-\d\d-\d\d)/)?.[1]);
 const salary=plainText(html.match(/<span class=["']color-salary["'][^>]*>([\s\S]*?)<\/span>/i)?.[1])||null;
 return {parser:'HTML',status:'structured',job:{title,company,description:text,location,validThrough,publishedAt,salary,externalId:jobId(page.url),jobUrl:page.url}};
}
export const sameGaoxiaojobPosting=(target,page)=>!!jobId(target)&&jobId(target)===jobId(page);
