import {setTimeout as delay} from 'node:timers/promises';
import regions from './geography-cities.json' with {type:'json'};
import {NCSS_SOURCE,ncssListUrl,parseNcssListing} from './ncss-jobs-adapter.mjs';
import {activateLicensedPublicBoard,authorizedBoardReader} from './licensed-public-board.mjs';
import {aiRole,jobScopeReason} from './ai-job-search-scope.mjs';
import {plainText,sourceDate} from './job-source.mjs';
import {createPublicHttpFetcher} from './public-source.mjs';

// These are public operator board identifiers, not seeded vacancies. Every role
// is looked up again on the employer's documented official details endpoint.
const BOARDS=Object.freeze(['BoschGroup','Aumovio','ContinentalGroupSectorContiTech','AveryDennison','Eurofins','AECOM','Nagarro1','QIMA']);
const terms=new Map([
 ['\u8d28\u91cf\u5de5\u7a0b\u5e08',{search:['quality','\u8d28\u91cf'],matches:/\u8d28\u91cf.*\u5de5\u7a0b\u5e08|quality[\w\s-]{0,38}\bengineer\b|\bengineer\b[\w\s-]{0,24}quality/i}],
 ['\u9500\u552e',{search:['sales','\u9500\u552e'],matches:/\u9500\u552e|\bsales\b/i}],
 ['\u9500\u552e\u5de5\u7a0b\u5e08',{search:['sales','\u9500\u552e'],matches:/\u9500\u552e.*\u5de5\u7a0b\u5e08|\bsales[\w\s-]{0,30}\bengineer\b/i}],
 ['\u8f6f\u4ef6\u6d4b\u8bd5',{search:['test','QA','\u6d4b\u8bd5'],matches:/\u8f6f\u4ef6.*(?:\u6d4b\u8bd5|\u9a8c\u8bc1)|(?:\u6d4b\u8bd5|\u9a8c\u8bc1).*\u8f6f\u4ef6|software[\w\s-]{0,20}\b(?:test|qa|validation)|\b(?:test|qa|validation)[\w\s-]{0,20}\bsoftware\b/i,
   candidate:/\b(?:QA|SDET|test(?:ing)?|verification|validation)\b|\u6d4b\u8bd5|\u9a8c\u8bc1/i,
   detail:/\u8f6f\u4ef6(?:\u7248\u672c)?(?:\u7684)?(?:\u96c6\u6210|\u56de\u5f52|\u529f\u80fd|\u81ea\u52a8\u5316|\u53d1\u5e03)?(?:\u6d4b\u8bd5|\u9a8c\u8bc1)|\u8f6f\u4ef6.{0,14}\u6d4b\u8bd5|software.{0,32}\b(?:tests?|testing|validation|verification|qa)\b|\b(?:api|web|browser|mobile application|frontend|backend)\s+(?:automation |functional )?(?:tests?|testing)\b/i}],
 ['\u8f6f\u4ef6\u5f00\u53d1\u5de5\u7a0b\u5e08',{search:['software','\u8f6f\u4ef6'],matches:/\u8f6f\u4ef6.*\u5f00\u53d1.*\u5de5\u7a0b\u5e08|software[\w\s-]{0,30}\b(?:developer|development engineer)\b/i}]
]);
const clean=value=>typeof value==='string'?plainText(value).normalize('NFKC').replace(/\s+/g,' ').trim():'';
const base='https://api.smartrecruiters.com';
const cn=value=>typeof value==='string'&&value.toLowerCase()==='cn';
const technicalTestTitle=/\b(?:QA|SDET|HIL)\b|\u5d4c\u5165\u5f0f|\u5e95\u8f6f|\u81ea\u52a8\u5316\u6d4b\u8bd5/i;

const recent=(value,days,now)=>{if(!days)return true;const time=Date.parse(sourceDate(value)??'');return time<=now&&now-time<=days*86400000;};
export function publicDirectoryQuery(input){
 const term=clean(input).replace(/^(?:\u67e5\u627e|\u641c\u7d22)(?=\S)/,'').replace(/^(?:\u4e2d\u56fd\u5927\u9646|\u5168\u56fd)(?=\S)/,'').trim();
 if(!term)return {search:[''],matches:()=>true};
 if(/^(?:ai|人工智能)$/i.test(term))return {search:['AI','人工智能'],matches:title=>aiRole.test(clean(title))};
 // Recognise complete role names only. A location, employer or requirement
  // must not be silently stripped or converted into a broader query.
  if(/^(?:(?:AI|人工智能|互联网|高级|资深)?\s*产品经理|(?:内容|产品|电商|社群|用户|新媒体|活动|市场|平台|数据|直播|游戏|品牌)?运营(?:专员|经理|助理)?|(?:Java|Python|Web|前端|后端|全栈|C\+\+|Go|Android|iOS)\s*开发(?:工程师)?|HR(?:BP)?|(?:UI\/UX|UX\/UI|UI|UX)\s*设计师|(?:AI|ML|Software|Data|Backend|Frontend)\s*Engineer|Product\s*Manager|Data\s*Analyst)$/iu.test(term)){
    const compact=value=>clean(value).replace(/\s+/gu,'').toLowerCase();
    const role=compact(term);
    return {search:[term],matches:title=>/^hr(?:bp)?$/i.test(term)
      ?new RegExp('(?:^|[^a-z])'+role+'(?:$|[^a-z])','i').test(clean(title))
      :compact(title).includes(role)};
  }
  const alias=terms.get(term);
 if(alias)return {search:alias.search,matches:title=>alias.matches.test(clean(title)),listMatch:title=>alias.matches.test(clean(title))||alias.candidate?.test(clean(title))===true,detail:alias.detail};
 // A short literal job title may be sent as-is. A sentence, location, employer
 // or compound filter must stay in the existing mixed path, never be ignored.
 if(!/^[\p{L}\p{N}+#.-]{2,28}$/u.test(term)||!/\u5de5\u7a0b\u5e08|\u8bbe\u8ba1\u5e08|\u5206\u6790\u5e08|\u987e\u95ee|\u4e13\u5458|\u7ecf\u7406|\u7ba1\u7406\u5458|\u62a4\u58eb|\u4f1a\u8ba1|\u5f00\u53d1|\u5b9e\u4e60\u751f|teacher|nurse|accountant/i.test(term))return null;
 const value=term.toLowerCase();
 return {search:[term],matches:title=>clean(title).toLowerCase().includes(value)};
}
const cityCodes=new Map(regions.flatMap(region=>region.children.map(city=>[city.name,String(city.code??'').padEnd(6,'0')])));
for(const region of regions)if(/^(?:北京市|天津市|上海市|重庆市)$/.test(region.name))cityCodes.set(region.name,String(region.code??'').padEnd(6,'0'));
export function createPublicDirectorySearch({fetch=createPublicHttpFetcher(),boards=BOARDS,now=Date.now,licensedPublicBoards}={}){
 const ncss=activateLicensedPublicBoard(NCSS_SOURCE,NCSS_SOURCE,licensedPublicBoards);
 let ncssTail=Promise.resolve(),nextNcss=0;
 function paceNcss(signal){
  const reserve=ncssTail.then(async()=>{signal?.throwIfAborted();const wait=Math.max(0,nextNcss-Date.now());if(wait)await delay(wait,undefined,{signal});signal?.throwIfAborted();nextNcss=Date.now()+ncss.limits.intervalMs;});
  ncssTail=reserve.catch(()=>{});return reserve;
 }
 async function campusCatalogue(scope,days,signal){
  const areaCode=cityCodes.get(scope?.city);
  if(!ncss.authorizedPublicRead||!/^[1-9]\d{5}$/.test(areaCode??'')||!scope.role)return [];
  try{
   const fetchBoard=async(url,options)=>{await paceNcss(signal);return fetch(url,{...options,signal,aiDetail:true,publicFeed:true});};
   const read=await authorizedBoardReader(ncss,fetchBoard);
   const url=new URL(ncssListUrl(1));url.searchParams.set('jobName',scope.role);url.searchParams.set('areaCode',areaCode);
   const list=await read(url.href);
   const groups=new Map();
   for(const row of parseNcssListing(list)){
    if(row.announcement||!recent(row.publishedAt,days,now()))continue;
    const match=job=>job.title===row.title&&job.company===row.company;
    const cue={type:'url',url:row.sourceUrl,title:row.title,company:row.company,priority:0,match,
      pace:paceNcss,publication:{title:row.title,company:row.company,date:row.publishedAt}};
    if(!groups.has(row.company))groups.set(row.company,[]);
    groups.get(row.company).push(cue);
   }
   return [...groups.values()];
  }catch(error){signal?.throwIfAborted();return [];}
 }

 return async ({query,scope,days=0,limit=0,signal})=>{
  const extra=/(?:薪资|月薪|年薪|元[\/每]月|\d+\s*[kK万元]|本科|专科|学历|研究生|硕士|博士|经验|应届|届毕业|校招|实习|社招|近\s*\d+\s*天)/u.test(query);
  const plan=publicDirectoryQuery(scope?.city&&scope.role&&!extra?scope.role:query);
  if(!plan)return null;
  const perCompany=[],used=new Set();let directoryResponses=0,directoryFailures=0;
  const campus=!extra&&scope?.city?campusCatalogue(scope,days,signal).catch(()=>[]):Promise.resolve([]);
  const finish=async rateLimitedBoard=>{const groups=await campus;signal?.throwIfAborted();return {...collect([...groups,...perCompany]),directoryResponses,...(directoryFailures?{directoryFailures}:{}),...(rateLimitedBoard?{rateLimitedBoard}:{})};};
  // A single page per search term limits routine traffic. This is the documented
  // provider page size, not a user result cap; additional mixed search remains available.
  for(const board of boards){
   signal?.throwIfAborted();
   if(typeof board!=='string'||!/^[a-z0-9_-]{1,80}$/i.test(board)||used.has(board.toLowerCase()))continue;
   used.add(board.toLowerCase());
   const bucket=new Map();
   for(const q of plan.search){
    signal?.throwIfAborted();
    const url=base+'/v1/companies/'+board+'/postings?'+new URLSearchParams({country:'cn',limit:'100',offset:'0',...(q?{q}:{})});
    let data;
    try{
     const response=await fetch(url,{signal,aiDetail:true,beforeRead:next=>{if(next.href!==url)throw Error('source_identity_conflict');}});
     if(response.url!==url||!/json/i.test(response.type)){directoryFailures++;continue;}
     data=JSON.parse(response.text);
    }catch(error){signal?.throwIfAborted();directoryFailures++;if(error.httpStatus===429){if(bucket.size)perCompany.push([...bucket.values()]);return finish(board);}continue;}
    if(!Array.isArray(data?.content)||data.content.length>100){directoryFailures++;continue;}
    directoryResponses++;
    for(const row of data.content){
     if(!cn(row?.location?.country)||typeof row.company?.identifier!=='string'||row.company.identifier.toLowerCase()!==board.toLowerCase()||
        !/^\d{6,24}$/.test(String(row.id))||!(plan.listMatch??plan.matches)(row.name)||!recent(row.releasedDate,days,now()))continue;
     const title=clean(row.name),company=clean(row.company.name);
     if(!title||!company)continue;
     if(scope?.city&&jobScopeReason(scope,{title,location:row.location.fullLocation||row.location.city,country:row.location.country,remote:row.location.remote}))continue;
     const id=String(row.id),url='https://jobs.smartrecruiters.com/'+board+'/'+id;
     bucket.set(id,{type:'url',title,url,company,priority:plan.matches(title)?0:technicalTestTitle.test(title)?1:2,match:job=>cn(job.country)&&(plan.matches(job.title)||(plan.listMatch?.(job.title)&&plan.detail?.test(clean(job.description))===true))});
    }
   }
   if(bucket.size)perCompany.push([...bucket.values()]);
  }
  return finish();
 };
}
function collect(groups){
 const sources=[];
 for(let i=0,more=true;more;i++){more=false;for(const group of groups)if(group[i]){sources.push(group[i]);more=true;}}
 sources.sort((a,b)=>a.priority-b.priority);
 return {sources,citations:sources.map(row=>row.url),text:'',employers:new Set(sources.map(row=>row.company)).size};
}
