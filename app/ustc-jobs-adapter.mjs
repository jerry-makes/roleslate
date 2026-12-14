import { plainText,sourceDate } from './job-source.mjs';

export const USTC_ENDPOINT='https://job.ustc.edu.cn/Ajax/jywapi.ashx';
export const USTC_SOURCE=Object.freeze({id:'ustc-jobs',adapterId:'ustc_jobs',name:'中国科学技术大学就业信息网',
  sourceUrl:'https://job.ustc.edu.cn/Jobinformation/index.aspx',sourceType:'html',category:'高校岗位信息',recruitmentTypes:['campus','social','internship'],
  coverage:'最多三页列表、三十条岗位详情',limits:{pages:3,details:30,intervalMs:1000,runMs:100000}});
// Server-built read-only website forms. No arbitrary POST, authentication or private fields.
export function ustcReadForm(url,form){
  if(url!==USTC_ENDPOINT||!form||typeof form!=='object'||Array.isArray(form))throw Error('invalid_source_request');
  const keys=Object.keys(form).sort().join(',');
  const list=keys==='action,pageindex,pagesize,type'&&form.action==='joblist'&&/^[1-3]$/.test(form.pageindex)&&form.type==='1'&&/^(?:[1-9]|[12]\d|30)$/.test(form.pagesize);
  const detail=keys==='action,jid'&&form.action==='jobinfo'&&/^[1-9]\d{0,9}$/.test(form.jid);
  if(!list&&!detail)throw Error('invalid_source_request');
  return new URLSearchParams(form).toString();
}
function payload(response){
  let body;try{body=JSON.parse(response.text);}catch{throw Error('discovery_source_structure_changed');}
  if(String(body.r)!=='0')throw Error('discovery_source_structure_changed');
  return body.data??body;
}
export function parseUstcListing(response){
  const data=payload(response);
  if(!Array.isArray(data)||data.length>100)throw Error('discovery_source_structure_changed');
  return [...new Map(data.map(row=>{
    const id=String(row.JobID??row.ID??'');
    if(!/^[1-9]\d{0,9}$/.test(id)||typeof row.JobName!=='string'||!row.JobName.trim()||typeof row.CompanyName!=='string'||!row.CompanyName.trim())throw Error('discovery_source_structure_changed');
    return [id,{id,title:plainText(row.JobName),company:plainText(row.CompanyName)}];
  })).values()];
}
export function parseUstcDetail(response,listing){
  const data=payload(response),row=Array.isArray(data)?data.length===1?data[0]:null:data;
  if(!row||String(row.ID??row.JobID)!==listing.id||plainText(row.JobName)!==listing.title||plainText(row.CompanyName)!==listing.company)throw Error('discovery_source_identity_mismatch');
  for(const field of ['Workplace','Salary','EducationRequired','WorkKind','Describe','Require','UpdateTime'])if(row[field]!=null&&typeof row[field]!=='string')throw Error('discovery_source_structure_changed');
  const description=plainText(row.Describe),requirements=plainText(row.Require);
  if(!description&&!requirements)throw Error('discovery_source_structure_changed');
  return {title:listing.title,company:listing.company,location:plainText(row.Workplace),salary:plainText(row.Salary)||null,
    education:plainText(row.EducationRequired)||null,employmentType:plainText(row.WorkKind),description,requirements,
    rawContent:[description,requirements].filter(Boolean).join('\n\n'),publishedAt:null,sourceUpdatedAt:sourceDate(row.UpdateTime?.slice(0,10)),
    sourceName:USTC_SOURCE.name,externalId:listing.id,sourceUrl:'https://job.ustc.edu.cn/Jobinformation/list.aspx?itemid='+listing.id,
    recruitmentStatus:'unknown',parserStatus:'structured'};
}
export function createUstcJobsAdapter(){
  return {adapterId:USTC_SOURCE.adapterId,fixtureOnly:false,sourceType:'html',parser:'HTML',
    canHandle:url=>url===USTC_SOURCE.sourceUrl,validateSource:url=>{if(url!==USTC_SOURCE.sourceUrl)throw Error('invalid_discovery_source');},normalizeCandidate:row=>row,
    async discover(source,{fetch,signal,criteria={}}){
      if(source.sourceUrl!==USTC_SOURCE.sourceUrl)throw Error('invalid_discovery_source');
      const candidates=[],seen=new Set();let pages=0;
      for(let page=1;page<=USTC_SOURCE.limits.pages;page++){
        signal?.throwIfAborted();
        const list=await fetch(USTC_ENDPOINT,{form:{action:'joblist',pageindex:String(page),pagesize:'30',type:'1'}});
        if(list.url!==USTC_ENDPOINT)throw Error('discovery_source_identity_mismatch');
        const rows=parseUstcListing(list);pages++;
        const fresh=rows.filter(row=>!seen.has(row.id));for(const row of fresh){seen.add(row.id);candidates.push(row);}
        if(rows.length<30||!fresh.length)break;
      }
      // Prioritize explicit title wishes locally. No Candidate data or search terms leave this device.
      const ordered=[...candidates].sort((a,b)=>Number(criteria.directions?.some(t=>b.title.toLowerCase().includes(t.toLowerCase()))??false)-Number(criteria.directions?.some(t=>a.title.toLowerCase().includes(t.toLowerCase()))??false));
      const items=[];let failed=0,failureReason=null;
      for(const row of ordered.slice(0,USTC_SOURCE.limits.details)){
        signal?.throwIfAborted();
        try{const response=await fetch(USTC_ENDPOINT,{form:{action:'jobinfo',jid:row.id}});if(response.url!==USTC_ENDPOINT)throw Error('discovery_source_identity_mismatch');items.push(parseUstcDetail(response,row));}
        catch(error){if(signal?.aborted||error.httpStatus===429||error.message==='source_access_required')throw error;failed++;failureReason=/^(source_|discovery_)/.test(error.message)?error.message:'source_fetch_failed';}
      }
      return {items,diagnostics:{failed,failureReason,pages,listed:candidates.length,announcements:0,roles:items.length,details:Math.min(ordered.length,USTC_SOURCE.limits.details),pagination:'partial',coverage:USTC_SOURCE.coverage}};
    }};
}
