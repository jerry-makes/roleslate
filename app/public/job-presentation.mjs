// Display projection only. Original descriptions, requirements and source records remain untouched.
import {showLinks,indexRecord} from './job-index-links.mjs';
const labels={duties:['岗位职责','职位职责','工作职责','工作内容','职责描述'],requirements:['任职要求','任职资格','岗位要求','职位要求','任职条件','希望你是'],benefits:['福利待遇','薪酬福利','薪资福利','岗位福利','福利']};
const aliases=Object.values(labels).flat().sort((a,b)=>b.length-a.length).join('|');
const titles={general:'岗位描述',duties:'岗位职责',requirements:'任职要求',benefits:'福利待遇'};
const kind=label=>Object.keys(labels).find(k=>labels[k].includes(label));
// Sort only the current report's displayed rows; keep the original report and order within groups.
const requirementStatusOrder = new Map([
  ['not_met', 0], ['confirmed_gap', 0],
  ['uncertain', 1], ['partial_support', 1],
  ['met', 2], ['strong_support', 2],
]);

export function requirementsInDisplayOrder(items) {
  const group = item => item.classification === 'bonus' ? 3 : (requirementStatusOrder.get(item.status) ?? 3);
  return [...items].sort((a, b) => group(a) - group(b));
}

export function splitJobContent(item={}){
 let description=String(item.description??''),requirements=String(item.requirements??'');
 const opening=description.match(/([【[(（])\s*$/)?.[1],closing={'【':'】','[':']','（':'）','(':')'}[opening];
 const divided=closing?new RegExp('^\\s*('+aliases+')'+closing.replace(/[\])]/g,'\\$&')):null;
 if(divided?.test(requirements)){
  description=description.replace(/[【[(（]\s*$/,'');requirements=requirements.replace(divided,(_,label)=>'【'+label+'】');
 }
 const result=[];
 function append(type,text){text=text.trim();if(!text)return;const existing=result.find(s=>s.title===titles[type]);if(existing){if(existing.text!==text&&!existing.text.split('\n\n').includes(text))existing.text+='\n\n'+text;}else result.push({title:titles[type],text});}
 function read(text,initial){
  const wrapped=[['【','】'],['\\[','\\]'],['（','）'],['\\(','\\)']].map(([left,right])=>left+'\\s*('+aliases+')\\s*'+right).join('|');
  const marker=new RegExp('(?:'+wrapped+')\\s*[:：]?|(?:^|\\n)[\\t ]*(?:(?:[一二三四五六七八九十]+|\\d+)[、.．)）]\\s*)?('+aliases+')[\\t ]*(?:[:：][\\t ]*|(?=\\n|$))','g');
  let current=initial,start=0;for(const match of text.matchAll(marker)){append(current,text.slice(start,match.index));current=kind(match.slice(1).find(Boolean));start=match.index+match[0].length;}append(current,text.slice(start));
 }
 read(description,'general');read(requirements,'requirements');return result;
}
const leadIns=['学历与专业','学历背景','工作经验','专业能力','综合素质','教学工作','课后监督','家校沟通','成就自我','讲解达人','最强大脑','善于沟通','抗压能力','团队合作','工作地点','工资构成','高途特供','晋升通道','区域大客户开拓与商机挖掘','销售全流程管控与业绩达成','客户关系深度维护与价值深挖','方案协同与跨部门协作','市场洞察与生态建设'];
export function contentBlocks(text){
 const marker=/(?<![\d.．])(?:\d{1,2}[.．、](?!\d)|[一二三四五六七八九十]+、|[（(](?:\d{1,2}|[一二三四五六七八九十]+)[)）])\s*(?=[\u3400-\u9fffA-Za-z【])/g;
 const matches=[...String(text).matchAll(marker)].filter(m=>m.index===0||/[\s；;。！!？?：:]/.test(text[m.index-1])||/[\u3400-\u9fff]/.test(text[m.index-1])&&leadIns.some(label=>text.slice(m.index+m[0].length).startsWith(label)));
 const cuts=matches.length>=2?matches.map(m=>m.index):[];
 if(cuts[0]>0)cuts.unshift(0);if(!cuts.length)cuts.push(0);
 return cuts.flatMap((start,i)=>String(text).slice(start,cuts[i+1]??text.length).split(/\n+/)).filter(s=>s.trim()).map(value=>{
  let body=value.trim(),prefix=body.match(/^(?:\d{1,2}[.．、](?!\d)|[一二三四五六七八九十]+、|[（(](?:\d{1,2}|[一二三四五六七八九十]+)[)）])\s*/)?.[0]??'';
  if(prefix)body=body.slice(prefix.length);const lead=leadIns.find(label=>body.startsWith(label)&&/^[\s：:。]/.test(body.slice(label.length)));
  return{prefix,text:lead?body.slice(lead.length).replace(/^[\s：:。]+/,''):body,lead:lead??null};
 });
}
export function renderJobInformation(parent,item){
 parent.replaceChildren();for(const part of splitJobContent(item)){const section=document.createElement('section'),heading=document.createElement('h3');section.className='job-information-block';heading.textContent=part.title;section.append(heading);
  const body=document.createElement('div');body.className='job-information-text';
  for(const block of contentBlocks(part.text)){const p=document.createElement('p');p.className='job-information-item';if(block.lead){const title=document.createElement('strong');title.className='job-information-lead';title.textContent=block.prefix+block.lead+'：';p.append(title,document.createTextNode(block.text));}else p.textContent=block.prefix+block.text;body.append(p);}section.append(body);parent.append(section);
 }
 parent.hidden=!parent.childElementCount;
 return parent.childElementCount;
}
export function salaryLabel(item={}){
 let value=String(item.salary??item.sourceDetails?.salary??'').trim();
 if(!value||/^(?:未说明|薪资未说明|暂无|未知)$/.test(value)){
  const raw=String(item.rawContent??item.normalizedContent??'');return /(?:薪资|薪酬|工资)(?:待遇)?\s*[:：]?\s*面议/.test(raw)?'薪资面议':'薪资未说明';
 }
 if(/^(?:薪资|薪酬|工资)?\s*[:：]?\s*面议$/.test(value))return '薪资面议';
 return value.replace(/(\d+(?:\.\d+)?)([kKwW千万]?元?)\s*[-–—~～至]\s*([$￥¥€]?)\s*(\d+(?:\.\d+)?)([kKwW千万]?元?)/g,(match,a,u,currency,b,v,offset)=>{
  const left=value.slice(0,offset).trim().at(-1);if(currency&&currency!==left)return match;
  const factor=unit=>/k|千/i.test(unit)?1000:/w|万/i.test(unit)?10000:1;
  const first=u||v,second=v||u;return Number(a)*factor(first)===Number(b)*factor(second)?a+first:match;
 });
}
const recruitmentLabels={unknown:'待核验',active:'招聘中',open:'招聘中',expired:'已过期',closed:'已关闭',paused:'暂停招聘'};
export const indexLabels={seen:'本轮在索引中出现',historical:'历史未复核',unconfirmed:'本轮未确认'};
export const sourceLabels={manual:'手动录入',public_url:'公开链接',jsonld:'结构化网页',html:'普通网页',api:'公开接口',mock:'模拟来源'};
export const visibleSourceName=value=>(Object.hasOwn(sourceLabels,value)?sourceLabels[value]:null)??(/^(greenhouse|lever|beisen_html)(:|$)/i.test(value??'')?'公开招聘页面':value);
const factDate=value=>value&&Number.isFinite(Date.parse(value))?new Date(value).toLocaleString():null;
export const jobPublishedLabel=item=>factDate(item.publishedAt)??factDate(item.sourceDetails?.publishedAt);
export function jobSourceLabel(item){
 const name=String(item.sourceName??'').trim(),id=String(item.source??'').trim();
 if(name&&(Object.hasOwn(sourceLabels,name)||name!==id||/\p{Script=Han}/u.test(name)))return visibleSourceName(name)||'未说明';
 if(Object.hasOwn(sourceLabels,id))return sourceLabels[id];
 if(item.sourceType==='manual')return sourceLabels.manual;
 if(id||name)return '公开招聘页面';
 return '未说明';
}
// Compare facts, not the concatenated raw projection. Keep the first copy of
// an identical line within its section; a labeled line beats a general copy.
export function comparisonJobContent(item,limit=300){
 const groups=splitJobContent(item).map(part=>({...part,blocks:contentBlocks(part.text)}));
 const line=block=>[block.lead,block.text].filter(Boolean).join('：');
 const identity=block=>line(block).replace(/^\s*[-*•·▪●]+\s*/u,'').replace(/\s+/gu,' ').replace(/[。；;.!！?？]+$/u,'').trim();
 const labeled=new Set(groups.filter(g=>g.title!==titles.general).flatMap(g=>g.blocks.map(identity)));
 const content=groups.map(g=>{
  const seen=new Set(),lines=[];
  for(const block of g.blocks){const key=identity(block);if(!key||seen.has(key)||g.title===titles.general&&labeled.has(key))continue;seen.add(key);lines.push(line(block).replace(/^\s*[-*•·▪●]+\s*/u,''));}
  return lines.length?(g.title===titles.general?'':g.title+'：\n')+lines.join('\n'):'';
 }).filter(Boolean).join('\n\n');
 const chars=Array.from(content||(!groups.length?String(item.normalizedContent??'').trim():''));
 return chars.length>limit?chars.slice(0,limit-1).join('').trimEnd()+'…':chars.join('');
}

export function renderJobFacts(parent,item,{index}={}){
 const kind=item.employmentType??'';
 const recruitment=/实习/.test(kind)?'实习':/校园|校招/.test(kind)?'校招':/社会|社招/.test(kind)?'社招':null;
 const employment=kind.match(/全职|兼职|实习|劳务|合同工/)?.[0]||(!/校园|社会|校招|社招/.test(kind)?kind:'');
 const recorded=item.recruitmentStatus??'unknown',status=recorded==='unknown'?item.publisherAvailability?.status??'unknown':recorded;
 const observation=item.jobRadarObservation;
 const snapshot=index??(item.source==='jobradar-local'?{state:'unconfirmed',lastSeenAt:observation?.lastSeenAt??item.sourceUpdatedAt,
  textObservedAt:observation?.textObservedAt,sourceLastSuccessAt:observation?.lastSeenAt}:null);
 const statusLabel=snapshot?(recorded==='unknown'?'待原站核验':(recruitmentLabels[recorded]??'待核验')+'（手动标记）'):recruitmentLabels[status]??'待核验';
 const freshness=snapshot?[
  ['索引状态',indexLabels[snapshot.state]],['岗位最近出现',factDate(snapshot.lastSeenAt)],
  ['正文最近观测',factDate(snapshot.textObservedAt)],['上游来源最近成功采集',factDate(snapshot.sourceLastSuccessAt)],['本地读取',factDate(item.fetchedAt)],
 ]:[['更新时间',factDate(item.sourceUpdatedAt)],['本地读取',factDate(item.fetchedAt)]]
   .filter(([label,value])=>value||label==='更新时间'&&!item.fetchedAt);
 parent.replaceChildren();
 const fact=(label,value)=>{
  const group=document.createElement('div'),name=document.createElement('dt'),content=document.createElement('dd');
  name.textContent=label;if(typeof value==='object'&&value)content.append(value);else content.textContent=value||'未说明';
  group.append(name,content);parent.append(group);
 };
 for(const [label,value]of [['地点',item.location],['薪资',salaryLabel(item)],['学历要求',item.education],['工作经验',item.experience],
  ['招聘类型',recruitment],['用工性质',employment],['招聘状态',statusLabel],['发布时间',jobPublishedLabel(item)],...freshness])fact(label,value);
 const closing=item.sourceDetails?.validThrough;
 if(closing&&Number.isFinite(Date.parse(closing))){
  const time=document.createElement('time');time.dateTime=closing;
  time.textContent=/T\d{2}:\d{2}/.test(closing)?new Date(closing).toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):factDate(closing);
  fact('招聘截止',time);
 }
}

export function renderJobSource(parent,item,hasJobInformation){
 parent.replaceChildren();
 const row=document.createElement('span');row.className='job-source-meta';parent.append(row);
 const part=(container,text,cls)=>{const span=document.createElement('span');if(cls)span.className=cls;span.textContent=text;container.append(span);};
 let original;
 try{const url=new URL(item.sourceUrl);if(['http:','https:'].includes(url.protocol)&&!url.username&&!url.password)original=url.href;}catch{/* Missing original source. */}
 const name=jobSourceLabel(item),entry=indexRecord(item);
 part(row,'来源：'+name+(!original&&!hasJobInformation?'，暂无岗位描述':''));
 if(original){
  const link=document.createElement('a');link.className='pool-detail-source-link workbench-text-link';link.href=original;
  link.textContent=entry?(original===entry.officialUrl?'招聘官网':name+'详情'):'原始招聘链接';link.target='_blank';link.rel='noopener noreferrer';row.append(link);
 }
 if(entry){
  part(row,name+'首见 '+(factDate(entry.firstSeenAt)??'未提供'));
  showLinks(parent,entry,name);
 }
 if(item.pendingSourceUpdate)part(parent,'显示已保存的岗位内容','job-source-note');
}

export function pageTarget(value,pages){const s=String(value).trim(),n=Number(s);if(!/^\d+$/.test(s)||!Number.isSafeInteger(n)||n<1||n>pages)throw Error('invalid_page');return n;}
