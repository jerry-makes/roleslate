import {DomUtils,parseDocument} from 'htmlparser2';
import {canonicalURL,plainText} from './job-source.mjs';
import {parsePublicJob} from './public-job-parser.mjs';
import {inferRecruitmentAvailability} from './recruitment-verification.mjs';

const normalize=value=>String(value??'').replace(/\s+/g,' ').trim();
const hidden=node=>['script','style','template','noscript','nav','aside','footer'].includes(node.name)||
  node.attribs?.hidden!==undefined||node.attribs?.['aria-hidden']==='true'||/\b(?:display\s*:\s*none|visibility\s*:\s*hidden)\b/i.test(node.attribs?.style??'');
const skipHidden=node=>{
  for(const child of [...(node.children??[])]){if(hidden(child))DomUtils.removeElement(child);else if(child.children)skipHidden(child);}
};
const descendants=(node,test)=>DomUtils.findAll(test,node.children??[]);
const separateBlocks=html=>html.replace(/<(?=(?:p|div|section|h[1-6]|li|dl|dt|dd|tr|article)\b)/gi,'\n<');
const duty=/^(?:\u5c97\u4f4d\u804c\u8d23|\u5de5\u4f5c\u804c\u8d23|\u804c\u4f4d\u804c\u8d23|\u5c97\u4f4d\u63cf\u8ff0|\u5de5\u4f5c\u5185\u5bb9|(?:job )?(?:duties|description)|(?:key (?:job )?)?responsibilities)\s*[:\uff1a]?$/iu;
const requirement=/^(?:\u4efb\u804c\u8981\u6c42|\u5c97\u4f4d\u8981\u6c42|\u804c\u4f4d\u8981\u6c42|\u8d44\u683c\u8981\u6c42|\u5e94\u8058\u6761\u4ef6|(?:job )?requirements|(?:(?:minimum|basic|required) )?qualifications)\s*[:\uff1a]?$/iu;
const workplace=/^(?:工作地点|工作地址|工作城市|办公地点|办公地址|岗位地点|岗位所在地|职务地点|job location|work location|location of this job)\s*(?:[:：]\s*(.{2,120}))?$/iu;
const generic=/^(?:\u804c\u4f4d\u8be6\u60c5|\u5c97\u4f4d\u8be6\u60c5|\u62db\u8058\u8be6\u60c5|\u62db\u8058(?:\u516c\u544a|\u804c\u4f4d|\u5c97\u4f4d)?|\u4eba\u624d\u62db\u8058|\u804c\u4f4d\u5217\u8868|\u5c97\u4f4d\u5217\u8868|\u793e\u4f1a\u62db\u8058|\u6821\u56ed\u62db\u8058|\u6240\u6709\u804c\u4f4d|(?:job|position)(?: details| listings)?|careers?|open positions)$/iu;
const employer=/^(?:\u62db\u8058\u5355\u4f4d|\u7528\u4eba\u5355\u4f4d|\u62db\u8058\u516c\u53f8|\u516c\u53f8\u540d\u79f0|\u96c7\u4e3b|employer|hiring organization|company)\s*[:\uff1a]\s*(.{2,120})$/iu;
const apply=/^(?:\u7acb\u5373\u6295\u9012|\u6295\u9012\u7b80\u5386|\u7533\u8bf7\u804c\u4f4d|\u7acb\u5373\u7533\u8bf7|apply now|apply for this (?:job|position))$/iu;
const escaped=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const stableUrl=(value,base)=>{try{return canonicalURL(new URL(value,base).href);}catch{return null;}};

function structuredJob(root,doc){
  const scripts=descendants(doc,node=>node.name==='script'&&['application/json','application/ld+json'].includes(node.attribs?.type?.trim().toLowerCase()));
  const matches=new Map();
  for(const script of scripts){
    if(script.attribs?.src)continue;
    let parent=script.parent,excluded=false;
    while(parent){if(hidden(parent)){excluded=true;break;}parent=parent.parent;}
    if(excluded)continue;
    let data;try{data=JSON.parse(DomUtils.textContent(script));}catch{continue;}
    const stack=[data];
    while(stack.length){
      const value=stack.pop();if(!value||typeof value!=='object')continue;
      if([value['@type']].flat().includes('JobPosting')){
        // State may contain recommended jobs. Require this exact public URL, not just a title or an ID.
        if(typeof value.url==='string'&&value.url&&stableUrl(value.url,root.url)===canonicalURL(root.url)){
          const parsed=parsePublicJob(JSON.stringify(value),'application/ld+json',root.url);
          if(parsed.status==='structured'){
            const job=parsed.job;
            matches.set(JSON.stringify(job),parsed);
          }
        }
      }else for(const child of Object.values(value))if(child&&typeof child==='object')stack.push(child);
    }
  }
  if(matches.size>1)throw Error('source_identity_conflict');
  return matches.values().next().value??null;
}
function workLocations(lines){
 const result=new Set();
 for(const [i,line] of lines.entries()){
  if(duty.test(line)||requirement.test(line)||i>28)break;
  const hit=line.match(workplace);
  if(hit){const value=hit[1]??lines[i+1];if(value&&value.length<=120&&!workplace.test(value)&&!employer.test(value)&&!apply.test(value)&&!duty.test(value)&&!requirement.test(value))result.add(value);}
 }
 return [...result];
}
export function readPublisherWorkLocations(html){
 const doc=parseDocument(html);skipHidden(doc);
 const areas=descendants(doc,node=>['main','article'].includes(node.name)||node.attribs?.role==='main');
 const scope=areas.length===1?areas[0]:areas.length?null:descendants(doc,node=>node.name==='body')[0]??doc;
 if(!scope)return [];
 const content=separateBlocks(DomUtils.getOuterHTML(scope).replace(/<(\/?)(?:header|dt|dd|tr|td|th)\b[^>]*>/gi,'<$1div>'));
 return workLocations(plainText(content).split('\n').map(normalize).filter(Boolean));
}
export function readAIPublicJobEvidence(requested,root,now,{structuredOnly=false,acceptEnded=false}={}){
  if(!/^https?:/i.test(requested)||!['text/html','application/xhtml+xml'].includes(root.type)||canonicalURL(requested)!==canonicalURL(root.url))return null;
  const doc=parseDocument(root.text);
  // Parse inert state as data, never execute a source page's scripts or follow embedded URLs.
  const structured=structuredJob(root,doc);
  skipHidden(doc);
  const sanitized=separateBlocks(DomUtils.getOuterHTML(doc));
  if(structured){
    const headings=descendants(doc,node=>node.name==='h1').map(node=>normalize(DomUtils.textContent(node))).filter(title=>title&&!generic.test(title));
    if(headings.length&&(headings.length!==1||headings[0]!==structured.job.title))throw Error('source_identity_conflict');
    const availability=inferRecruitmentAvailability({...structured.job,sourceUrl:root.url},{...root,text:sanitized},now,{identityConfirmed:true});
    const end=structured.job.validThrough;
    const status=end&&Date.parse(end.length===10?end+'T23:59:59.999+08:00':end)<now?'expired':availability.status;
    if(!acceptEnded&&['closed','paused','expired'].includes(status))throw Error('source_job_closed');
    return {...structured,publisherStatus:status};
  }
  if(structuredOnly)return null;
  const headings=descendants(doc,node=>node.name==='h1');
  if(headings.length!==1)return null;
  const title=normalize(DomUtils.textContent(headings[0]));
  if(title.length<3||title.length>160||generic.test(title)||duty.test(title)||requirement.test(title))return null;
  let section=headings[0].parent;
  while(section&&!['main','article'].includes(section.name)&&section.attribs?.role!=='main')section=section.parent;
  const documentBody=descendants(doc,node=>node.name==='body')[0],scope=section??documentBody;
  if(!scope)return null;
  const body=separateBlocks(DomUtils.getOuterHTML(scope).replace(/<(\/?)(?:header|dt|dd|tr|td|th|h[1-6])\b[^>]*>/gi,'<$1div>'));
  const lines=plainText(body).split('\n').map(normalize).filter(Boolean);
  const url=new URL(root.url),urlParts=new Set([...url.pathname.split('/'),...url.searchParams.values()]);
  const numbered=lines.flatMap(line=>{
    const match=line.match(/^(?:job\s*(?:ID|number)|position\s*ID|\u5c97\u4f4d\u7f16\u53f7|\u804c\u4f4d\u7f16\u53f7)\s*[:\uff1a#]?\s*([a-z0-9-]{4,40})\s*[|\uff5c]\s*(.{2,110})$/iu);
    return match&&urlParts.has(match[1])?[match[2]]:[];
  });
  if(!section&&!numbered.length)return null;
  const companies=new Set([...numbered,...lines.map(line=>line.match(employer)?.[1]).filter(Boolean)]);
  if(companies.size!==1)return null;
  const headingsAt=(pattern)=>lines.flatMap((line,i)=>pattern.test(line)?[i]:[]);
  const broadDescription=/^(?:description|job description|\u5c97\u4f4d\u63cf\u8ff0)\s*[:\uff1a]?$/iu;
  const allDuties=headingsAt(duty),specific=allDuties.filter(i=>!broadDescription.test(lines[i])),reqs=headingsAt(requirement);
  if(specific.length>1||allDuties.filter(i=>broadDescription.test(lines[i])).length>1||!allDuties.length||reqs.length!==1)return null;
  const dutyIndex=specific[0]??allDuties[0],reqIndex=reqs[0];
  const detail=index=>{const line=lines[index+1];return line&&line.length>=12&&!duty.test(line)&&!requirement.test(line)&&!employer.test(line)&&!apply.test(line);};
  if(!detail(dutyIndex)||!detail(reqIndex))return null;
  const first=Math.min(dutyIndex,reqIndex),last=Math.max(dutyIndex,reqIndex);
  const footer=lines.findIndex((line,index)=>index>last+1&&/^(?:job details|share this job|related jobs|similar jobs|\u804c\u4f4d\u8be6\u60c5|\u5206\u4eab\u804c\u4f4d|\u76f8\u4f3c\u5c97\u4f4d)$/iu.test(line));
  const locations=workLocations(lines);
  const company=[...companies][0],job={title,company,location:locations.join(' / ')||null,workLocations:locations,description:lines.slice(first,footer<0?undefined:footer).join('\n'),applicantLocations:[],remote:null};
  // Use the same availability rules used by the normal recruitment verifier.
  const observed=inferRecruitmentAvailability({...job,sourceUrl:root.url},{...root,text:'<h1>'+escaped(title)+'</h1>'+body},now,{identityConfirmed:true});
  if(['closed','paused','expired'].includes(observed.status))throw Error('source_job_closed');
  if(observed.status!=='active')return null;
  return {parser:'HTML',status:'complete',job,publisherStatus:'active'};
}
