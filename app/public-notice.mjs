import {DomUtils,parseDocument} from 'htmlparser2';
import {isIP} from 'node:net';
import {canonicalURL,isPublicAddress,sourceHash,sourceURL} from './job-source.mjs';

const headers={
 title:['招聘岗位','岗位名称','职位名称','岗位','职位','招聘职位','position','jobtitle'],
 company:['招聘单位','用人单位','单位名称','公司名称','单位','公司','company','employer'],
 location:['工作地点','工作城市','地点','城市','location'],
 code:['岗位代码','职位代码','岗位编号','职位编号','jobid'],
 dept:['招聘部门','用人部门','部门','department'],
 apply:['报名链接','投递链接','申请链接','岗位链接','详情链接','报名入口','投递入口','apply','申请入口']
};
const compact=s=>s.replace(/[\s：:]/g,'').toLowerCase();
const field=s=>Object.keys(headers).find(k=>headers[k].includes(compact(s)));
function *walk(root,stopAt='',omit){
 const stack=[root];
 while(stack.length){const n=stack.pop();if(!n||omit?.has(n.name)||['script','style','template','noscript'].includes(n.name)||n.attribs?.hidden!==undefined||n.attribs?.inert!==undefined||n.attribs?.['aria-hidden']==='true'||/(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)\s*(?:!important\s*)?(?:;|$)/i.test(n.attribs?.style||''))continue;
  yield n;if(stopAt&&n!==root&&n.name===stopAt)continue;
  for(let i=(n.children?.length??0)-1;i>=0;i--)stack.push(n.children[i]);
 }
}
function content(node){return [...walk(node)].map(n=>n.type==='text'?n.data:['br','p','div','li','section'].includes(n.name)?'\n':'').join('').trim();}
export function publicNoticeLink(value,base){
 if(!value||value.startsWith('#'))return null;
 try{const u=sourceURL(new URL(value,base).href),h=u.hostname.replace(/^\[|\]$/g,'');
  if(isIP(h)?!isPublicAddress(h):!h.includes('.')||/\.(local|internal|localhost|home|corp|lan)$/.test(h))return null;
  return u.href;
 }catch{return null;}
}
const web=publicNoticeLink;
export function officialArticleUrl(value,base){
 const target=publicNoticeLink(value,base);if(!target)return null;
 const u=new URL(target);
 if(u.origin!=='https://mp.weixin.qq.com'||!/^\/s(?:\/[\w-]+)?$/.test(u.pathname))return null;
 if(u.pathname!=='/s')return u.origin+u.pathname;
 const keys=['__biz','mid','idx','sn'];
 if(keys.some(k=>u.searchParams.getAll(k).length!==1||!u.searchParams.get(k)))return null;
 return u.origin+u.pathname+'?'+new URLSearchParams(keys.map(k=>[k,u.searchParams.get(k)]));
}
const noticeBlocks=new Set(['address','article','blockquote','dd','div','dt','h1','h2','h3','h4','h5','h6','li','p','pre','section','td','th']);
const omitNoticeLinks=new Set(['nav','footer','aside','form']);
const applicationLabel=/^\s*(?:【(?:报名|投递|申请)(?:地址|网址|链接|入口)】\s*[：:]?|(?:报名|投递|申请)(?:地址|网址|链接|入口)\s*[：:])\s*/u;

// Classify the linked item, independently of other entries in a recruitment roundup.
const otherPurpose=/(?:拟(?:录用|聘用)(?:人员|名单|公示)|(?:录用|聘用)(?:结果|名单|人员公示)|(?:面试|笔试)(?:成绩|结果)公示|职业规划(?:与发展)?培训(?!师|专员|岗位)|培训(?:报名|安排|通知|课程)|讲座(?:报名|通知)|(?:直播|讲座)[：:｜|]|(?:招聘|校招)(?:攻略|经验分享|复盘|避坑)|(?:直播|讲座)(?:预告|回放|预约)|(?:求职|就业指导)培训|招聘(?:已截止|结束|取消|结果公示)|拟聘(?:名单|公示)|反诈(?:提醒|宣传|指南)|规范(?:网络|线上)招聘|(?:严打|打击|治理|整治|防范|警惕|防止)(?:各类)?(?:网络)?(?:虚假招聘|招聘诈骗)|虚假招聘(?:引流|整治|警示|骗局)|招聘(?:诈骗|陷阱)(?:提醒|警示|指南)|入校(?:预约|通行)|防骗(?:提醒|指南))/u;
export const isNonRecruitmentReference=value=>typeof value==='string'&&otherPurpose.test(value);
export function isRecruitingReference(value){
 return typeof value==='string'&&!otherPurpose.test(value)&&/(?:招聘|校招|社招|招考公告|公开招考|实习生招募|招贤纳士|开放.{0,18}(?:岗位|职位)|\b(?:hiring|vacancies)\b)/iu.test(value);
}
function articleContext(node,scope,headersByTable){
 let nearest,cell;
 for(let n=node.parent;n;n=n.parent){
  if(!cell&&n.name==='td')cell=n;
  if(n.name==='tr'){
   const row=content(n).replace(/\s+/g,' ').trim(),cells=n.children.filter(c=>c.name==='td'||c.name==='th');
   let table=n.parent;
   while(table&&table.name!=='table')table=table.parent;
   if(!table||!cell)return row;
   if(!headersByTable.has(table)){
    const first=[...walk(table,'tr')].find(c=>c.name==='tr');
    headersByTable.set(table,(first?.children??[]).filter(c=>c.name==='td'||c.name==='th').map(c=>content(c).replace(/\s/g,'')));
   }
   const cols=headersByTable.get(table),role=cols.findIndex(h=>/^(?:招聘内容|招聘岗位|岗位名称|招聘职位|职位名称)$/.test(h));
   const col=cells.indexOf(cell);
   if(cols.length===cells.length&&role>=0&&col>=0&&/^(?:信息来源链接|招聘链接|投递链接|原文链接|报名链接)$/.test(cols[col])&&content(cells[role]))
    return '招聘岗位 '+row;
   return row;
  }
  if(!nearest&&noticeBlocks.has(n.name))nearest=n;
  if(n===scope)break;
 }
 if(!nearest||nearest===scope)return '';
 const local=content(nearest).replace(/\s+/g,' ').trim();
 if(!/^(?:https?:\/\/\S+|原文|详情|点击查看)$/u.test(local))return local;
 for(let p=nearest.prev;p;p=p.prev){
  if(p.type==='comment')continue;
  const prior=content(p).trim();
  if(!prior)continue;
  if(/^(?:[▼↓]\s*)?(?:岗位详情|招聘(?:链接|原文)|投递链接|报名链接|公告原文)\s*[：:（(]?/u.test(prior)&&/(?:链接|原文|下方)/u.test(prior))return prior+' '+local;
  break;
 }
 return local;
}

export function announcementLinks(html,base,{recruitmentTitle}={}){
 const doc=parseDocument(html);
 const scope=[...walk(doc)].find(n=>n.attribs?.id==='js_content'||n.name==='article')??doc;
 const articles=new Set(),applications=new Set(),text=[];
 const contexts=new WeakMap(),headersByTable=new WeakMap();
 function collectArticle(url,node,label=''){
  const article=officialArticleUrl(url);if(!article)return false;
  const parent=node.parent??scope;
  if(!contexts.has(parent))contexts.set(parent,articleContext(node,scope,headersByTable));
  const local=contexts.get(parent);
  if(!isNonRecruitmentReference(recruitmentTitle)&&!otherPurpose.test(label)&&!otherPurpose.test(local)&&
    (recruitmentTitle===undefined||isRecruitingReference(label)||isRecruitingReference(local)||
     isRecruitingReference(recruitmentTitle)&&/(?:微信|公众号|公告)原文|岗位详情|招聘链接|原文(?:地址|链接)/u.test(label+' '+local)))articles.add(article);
  return true;
 }
 let lastBlock;
 for(const node of walk(scope,'a',omitNoticeLinks)){
  if(node.name==='br'){text.push('\n');continue;}
  if(node.type!=='text'&&node.name!=='a')continue;
  let block=node.parent;
  while(block&&block!==scope&&!noticeBlocks.has(block.name))block=block.parent;
  if(lastBlock!==block){text.push('\n');lastBlock=block;}
  if(node.name!=='a'){
   text.push(node.data);
   for(const match of node.data.matchAll(/https?:\/\/mp\.weixin\.qq\.com\/[^\s<>"'“”’【】《》。，；！？、（）]+/giu))collectArticle(match[0].replace(/\)$/,''),node);
   continue;
  }
  const url=publicNoticeLink(node.attribs?.href,base);
  if(!collectArticle(url,node,content(node))&&url&&/投递|报名入口|申请岗位/.test(content(node)))applications.add(url);
  // A linked label may display different text from its actual destination.
  text.push(url?' '+url+' ':'\n');
 }
 for(const line of text.join('').split(/[\r\n]/u)){
  const matches=[...line.matchAll(/https?:\/\/[^\s<>"'“”’【】《》。，；！？、（）]+/giu)];
  for(const match of matches){
   let literal=match[0];
   if(literal.endsWith(')')&&!literal.includes('('))literal=literal.slice(0,-1);
   const url=publicNoticeLink(literal,base);
   if(!url)continue;
   const article=officialArticleUrl(url);
   if(article)continue;
   if(matches.length!==1)continue;
   const prefix=line.slice(0,match.index);
   const label=prefix.match(applicationLabel);
   if(!label)continue;
   const lead=prefix.slice(label[0].length).trim();
   if(!lead||/^[（(]$/u.test(lead)||/^(?:详见|见)[^：:。；（）()]+[（(]$/u.test(lead))applications.add(url);
  }
 }
 return {articles:[...articles],applications:[...applications]};
}
const mediaNamespace='http://search.yahoo.com/mrss/';
function xmlName(node,uri,name){
 const [prefix,local]=node.name?.includes(':')?node.name.split(':'):['',node.name];
 if(local!==name)return false;
 const key=prefix?'xmlns:'+prefix:'xmlns';
 for(let parent=node;parent;parent=parent.parent){
  if(Object.hasOwn(parent.attribs??{},key))return parent.attribs[key]===uri;
 }
 return false;
}
const openImageLicenses=new Map([
 ['https://creativecommons.org/publicdomain/zero/1.0/','cc0'],
 ['https://creativecommons.org/licenses/by/4.0/','by']
]);
// Only the publisher's actual attachment and the license attached to that media object apply.
// A feed link, an article copyright line, or a thumbnail alone grants no attachment permission.
function licensedMedia(entry,base){
 const result=new Map(),denied=new Set();
 for(const node of walk(entry)){
  if(!xmlName(node,mediaNamespace,'content'))continue;
  const type=node.attribs.type,url=web(node.attribs.url,base);
  if(!['image/png','image/jpeg'].includes(type)||!url||new URL(url).protocol!=='https:'||new URL(url).origin!==new URL(base).origin)continue;
  const children=node.children??[];
  const licenses=children.filter(child=>xmlName(child,mediaNamespace,'license'));
  const license=licenses.length===1&&licenses[0].attribs.href;
  const kind=openImageLicenses.get(license);
  const credit=content(children.find(child=>xmlName(child,mediaNamespace,'credit')));
  let restricted=false;
  for(let scope=node;scope;scope=scope.parent){
   if(scope.children?.some(child=>xmlName(child,mediaNamespace,'restriction')||xmlName(child,mediaNamespace,'price')||xmlName(child,mediaNamespace,'rights')&&child.attribs.status!=='official'))restricted=true;
  }
  if(!kind||kind==='by'&&!credit||credit.length>200||restricted){denied.add(url);continue;}
  const length=Number(node.attribs.fileSize);
  if(Number.isFinite(length)&&length>720000)continue;
  const hash=children.find(child=>xmlName(child,mediaNamespace,'hash'));
  result.set(url,{url,type,license,credit,version:JSON.stringify([node.attribs.fileSize??'',hash?.attribs?.algo??'',content(hash)])});
 }
 return [...result.values()].filter(media=>!denied.has(media.url));
}
function feedArticleLinks(nodes,atom,target,title){
 const urls=new Set();
 for(const node of nodes){
  const isText=atom?['content','summary'].includes(node.name):node.name==='description'||xmlName(node,'http://purl.org/rss/1.0/modules/content/','encoded');
  if(!isText||node.attribs?.src)continue;
  const kind=node.attribs?.type??'text';
  if(atom&&!['html','text','xhtml'].includes(kind))continue;
  const text=content(node);
  const doc=atom&&kind==='xhtml'?DomUtils.getInnerHTML(node):atom&&kind==='text'?text.replaceAll('&','&amp;').replaceAll('<','&lt;'):text;
  if(!doc.includes('mp.weixin.qq.com'))continue;
  for(const url of announcementLinks(doc,target,{recruitmentTitle:title}).articles)urls.add(url);
 }
 return [...urls];
}
export function feedCandidates(raw,type,url,{metadata=false}={}){
 if(!['application/rss+xml','application/atom+xml','text/xml','application/xml'].includes(type))return [];
 const doc=parseDocument(raw,{xmlMode:true}),container=doc.children.find(n=>n.type==='tag');
 const parent=container?.name==='rss'?container.children.find(n=>n.name==='channel'):container?.name==='feed'?container:null;
 if(!parent)return [];
 const entries=parent.children.filter(n=>n.name==='item'||n.name==='entry'),rows=[];
 for(const entry of entries){
  const nodes=entry.children,title=content(nodes.find(n=>n.name==='title'));
  const link=nodes.find(n=>n.name==='link'&&(!n.attribs.rel||n.attribs.rel==='alternate'));
  const target=web(link?.attribs?.href||content(link),url);
  if(target&&title){
   const id=content(nodes.find(n=>n.name==='guid'||n.name==='id')),updated=content(nodes.find(n=>n.name==='updated'));
   const published=content(nodes.find(n=>n.name==='published'||n.name==='pubDate'));
   const media=metadata?licensedMedia(entry,url):[];
   const embedded=metadata?feedArticleLinks(nodes,container.name==='feed',target,title):[];
   rows.push({url:target,title,...(embedded.length?{embedded}:{}),...(media.length?{media}:{}),...(metadata?{id:id||null,updated:Number.isFinite(Date.parse(updated))?updated:null,published:Number.isFinite(Date.parse(published))?new Date(published).toISOString():null}:{})});
  }
 }
 return rows;
}
// Encode plain text nodes only. This is not an HTML or URL sanitizer.
export function escapeNoticeText(text) {
 return text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
}

export function clipboardTable(raw,format){
 if(format==='html')return raw;
 return '<table>'+raw.split(/\r?\n/).filter(line=>line.trim()).map(line=>'<tr>'+line.split('\t').map(value=>'<td>'+escapeNoticeText(value)+'</td>').join('')+'</tr>').join('')+'</table>';
}
// Match the publisher's rights declaration to an image actually visible in this article.
function articleImageLicenses(doc,resources,base){
 const visible=new Set(resources.filter(r=>r.kind==='image'&&new URL(r.url).origin===new URL(base).origin).map(r=>r.url));
 if(!visible.size)return [];
 const result=new Map(),denied=new Set(),dom=[doc];
 while(dom.length){
  const node=dom.pop();
  if(node.name!=='script'){
   if(!['template','noscript','iframe'].includes(node.name))for(const child of node.children??[])dom.push(child);
   continue;
  }
  if(node.attribs?.type?.trim().toLowerCase()!=='application/ld+json')continue;
  let root;
  try{root=JSON.parse(node.children.map(child=>child.data??'').join(''));}catch{continue;}
  const graph=[{value:root,schema:false}];
  while(graph.length){
   const {value,schema}=graph.pop();
   if(!value||typeof value!=='object')continue;
   if(Array.isArray(value)){for(const child of value)graph.push({value:child,schema});continue;}
   const context=value['@context'],active=context===undefined?schema:/^https?:\/\/schema\.org\/?$/.test(typeof context==='string'?context:'');
   for(const [key,child] of Object.entries(value))if(key!=='@context'&&typeof child==='object'&&child)graph.push({value:child,schema:active});
   if(!active||value['@type']!=='ImageObject'||typeof value.contentUrl!=='string')continue;
   const url=web(value.contentUrl,base);
   if(!visible.has(url)||new URL(url).protocol!=='https:')continue;
   const license=value.license,kind=openImageLicenses.get(license);
   const credit=typeof value.creditText==='string'?value.creditText.trim():'';
   const path=new URL(url).pathname,type=value.encodingFormat??(/\.png$/i.test(path)?'image/png':/\.jpe?g$/i.test(path)?'image/jpeg':null);
   if(!kind||kind==='by'&&!credit||credit.length>200||!['image/png','image/jpeg'].includes(type)||value.isAccessibleForFree===false||value.conditionsOfAccess){
    denied.add(url);continue;
   }
   result.set(url,{url,type,license,credit,version:JSON.stringify([value.dateModified??null,value.sha256??null])});
  }
 }
 return [...result.values()].filter(media=>!denied.has(media.url));
}
export function noticeParts(raw,type,url,{imageGrants=false}={}){
 const rows=[],resources=[];let hasJobTable=false;if(!/html/i.test(type)||!/<table\b|<img\b|js_content|mp-miniprogram|wx-open-launch-weapp|data-miniprogram-appid/i.test(raw))return {rows,resources,hasJobTable};
 const doc=parseDocument(raw),nodes=[...walk(doc)],scope=nodes.find(n=>n.attribs?.id==='js_content')??nodes.find(n=>n.name==='article')??nodes.find(n=>n.name==='main')??doc;
 const body=scope===doc?nodes:[...walk(scope)],resourceKeys=new Set(),cardPictures=new Set();
 const add=r=>{const key=JSON.stringify(r);if(!resourceKeys.has(key)){resourceKeys.add(key);resources.push(r);}};
 for(const n of body){
  const a=n.attribs??{};
  if(n.name==='mp-miniprogram'||n.name==='wx-open-launch-weapp'||a['data-miniprogram-appid']||a['data-miniprogram-appid-nickname']){
   const img=[...walk(n)].find(c=>c.name==='img');if(img)cardPictures.add(img);
   add({kind:'card',title:a['data-miniprogram-title']||a.title||content(n)||img?.attribs?.alt||'小程序卡片',
    url:web(a.href,url),cover:web(img?.attribs?.['data-src']||img?.attribs?.src||a['data-miniprogram-imageurl'],url)});
  }else if(n.name==='img'&&scope!==doc&&!cardPictures.has(n)){
   const src=web(a['data-src']||a.src,url);
   if(src&&!['1','0'].includes(a.width)&&!['1','0'].includes(a.height))add({kind:'image',title:a.alt||'公告图片',url:src});
  }
  if(n.name!=='table')continue;
  let labels=null,fields=null,carry=[];
  for(const tr of [...walk(n,'table')].filter(x=>x.name==='tr')){
   const cells=(tr.children||[]).filter(c=>c.name==='td'||c.name==='th');
   if(!cells.length)continue;
   if(!labels){
    const texts=cells.map(content),mapped=texts.map(field);
    if(mapped.includes('title')&&texts.length>1){hasJobTable=true;labels=texts;fields=mapped;}continue;
   }
   // Merged headers or ambiguous shapes must not shift one job's facts into another column.
   if(cells.some(c=>Number(c.attribs?.colspan||1)!==1)){carry=[];continue;}
   const grid=[],next=[];let j=0;
   for(let k=0;k<labels.length;k++){
    if(carry[k]){grid[k]=carry[k].node;if(carry[k].left>1)next[k]={node:grid[k],left:carry[k].left-1};}
    else if(cells[j]){grid[k]=cells[j++];const span=Number(grid[k].attribs?.rowspan);if(Number.isSafeInteger(span)&&span>1)next[k]={node:grid[k],left:span-1};}
   }
   carry=next;if(j!==cells.length||grid.length!==labels.length||grid.includes(undefined))continue;
   const value=k=>content(grid[fields.indexOf(k)]),title=value('title');if(!title||field(title)==='title')continue;
   const company=value('company'),location=value('location'),code=value('code'),dept=value('dept');
   const original=grid.map((c,i)=>labels[i]+'：'+content(c)).join('\n');
   const linkCell=grid[fields.indexOf('apply')]||grid[fields.indexOf('title')];
   const anchor=[...walk(linkCell)].find(x=>x.name==='a'&&web(x.attribs?.href,url));
   const link=web(anchor?.attribs?.href,url)||(fields.includes('apply')&&/^https?:\/\//i.test(value('apply'))?web(value('apply'),url):null);
   const key=sourceHash(JSON.stringify([canonicalURL(url),company,code||[title,location,dept,link?canonicalURL(link):null]]));
   const job={title,company,location,description:original,externalId:code||null,noticeRowKey:key,jobUrl:link||null,publishedAt:null,validThrough:null,applicantLocations:[],remote:null};
   rows.push({notice:true,key,url,title,rawContent:original+(link?'\n'+link:''),parsed:{job,parser:'HTML',status:'partial'}});
  }
 }
 const ids=new Map();for(const row of rows){const prev=ids.get(row.key);if(prev){row.conflict=prev.conflict=true;}else ids.set(row.key,row);}
 return {rows,resources,hasJobTable,...(imageGrants?{licensedImages:articleImageLicenses(doc,resources,url)}:{}),articleText:scope.attribs?.id==='js_content'?content(scope):null,
  articleTitle:content(nodes.find(n=>n.attribs?.id==='activity-name')??nodes.find(n=>n.name==='h1')??nodes.find(n=>n.name==='title'))};
}
export function sourceFailure(error){
 if([401,403,451].includes(error.httpStatus))return 'source_access_required';
 if(error.httpStatus===404)return 'source_not_found';
 if(error.httpStatus===410)return 'source_gone';
 if(error.httpStatus===429||error.httpStatus===408||error.httpStatus>=500)return 'source_temporary';
 return /^source_[a-z_]+$|^invalid_source_url$/.test(error.message)?error.message:'source_fetch_failed';
}
export function requiresAccess(raw){
 return /<input\b[^>]*type\s*=\s*["']?password|g-recaptcha|h-captcha|cf-chl-|challenge-platform/i.test(raw)||
 /<(?:title|h1)\b[^>]*>\s*(?:登录|用户登录|请先登录|登录后查看|访问受限|身份验证|安全验证|环境异常|验证码|sign in|access denied)\s*<\//i.test(raw);
}
