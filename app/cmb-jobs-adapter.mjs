import {plainText,sourceDate} from './job-source.mjs';

const ORIGIN='https://career.cmbchina.com';
export const CMB_SOURCE=Object.freeze({id:'cmb-official',adapterId:'cmb_official',name:'招商银行官方招聘',sourceUrl:ORIGIN+'/',
  sourceType:'html',category:'企业官方招聘',coverage:'官方校招、实习与社招，分类型最多两页、合计三十五个详情',recruitmentTypes:['campus','social','internship'],
  limits:{pages:2,details:35,intervalMs:1000,runMs:75000}});
const TYPES=Object.freeze([
  {api:'campusRecruitmentWebsite',kind:'校招',id:'96574F8D-C7ED-4772-AE7C-BAC896D190C1',route:'school'},
  {api:'campusRecruitmentWebsite',kind:'实习',id:'DF94FD6D-26D3-4A19-9E69-577C4BA1DE82',route:'school'},
  {api:'socialRecruitmentWebsite',kind:'社招',route:'social'}
]);
const endpoint=type=>`${ORIGIN}/api/${type.api}/job/getList`;
const guid=value=>typeof value==='string'&&/^[A-F0-9]{8}-(?:[A-F0-9]{4}-){3}[A-F0-9]{12}$/i.test(value);
export function cmbReadRequest(url,body){
  const type=TYPES.find(t=>url===endpoint(t)&&(t.id?body?.recruitmentTypeId===t.id:!Object.hasOwn(body??{},'recruitmentTypeId')));
  const keys=['orgIdList','keywords','locationIdList','pageIndex','pageSize',type?.id?'recruitmentTypeId':'jobTypeIdList'].sort().join(',');
  if(!type||!body||Object.keys(body).sort().join(',')!==keys||!Array.isArray(body.orgIdList)||body.orgIdList.length||
    !Array.isArray(body.locationIdList)||body.locationIdList.length||body.keywords!==''||![1,2].includes(body.pageIndex)||body.pageSize!==10||
    !type.id&&(!Array.isArray(body.jobTypeIdList)||body.jobTypeIdList.length))throw Error('invalid_source_request');
  return JSON.stringify(body);
}
function payload(response){
  let data;try{data=JSON.parse(response.text);}catch{throw Error('discovery_source_structure_changed');}
  if(data.returnCode!=='SUC0000'||!data.body)throw Error('discovery_source_structure_changed');
  return data.body;
}
export function parseCmbListing(response,type){
  const body=payload(response);
  if(!Array.isArray(body.data)||body.data.length>100)throw Error('discovery_source_structure_changed');
  return body.data.map(row=>{
    if(!guid(row.publishGID)||typeof row.jobDisplay!=='string'||!row.jobDisplay.trim()||typeof row.branchCodeName!=='string'||!row.branchCodeName.trim()||typeof row.locationName!=='string')throw Error('discovery_source_structure_changed');
    return {id:row.publishGID,title:plainText(row.jobDisplay),branch:plainText(row.branchCodeName),location:plainText(row.locationName),type};
  });
}
export function parseCmbDetail(response,row){
  const data=payload(response);
  if(data.publishGID!==row.id||plainText(data.jobDisplay)!==row.title||plainText(data.branchCodeName)!==row.branch||plainText(data.locationName)!==row.location||
    row.type.id&&data.recruitmentTypeID!==row.type.id)throw Error('discovery_source_identity_mismatch');
  for(const field of ['jobResponsibility','jobRequirement'])if(data[field]!=null&&typeof data[field]!=='string')throw Error('discovery_source_structure_changed');
  const description=plainText(data.jobResponsibility),requirements=plainText(data.jobRequirement);
  if(!description&&!requirements)throw Error('discovery_source_structure_changed');
  // expiredOn is a deadline, never a publication date. Do not invent salary/degree fields.
  const deadline=sourceDate(data.expiredOn);
  return {title:row.title,company:row.branch.startsWith('招商银行')?row.branch:`招商银行 · ${row.branch}`,location:row.location,
    salary:null,education:null,experience:null,employmentType:row.type.kind,description,requirements,
    rawContent:[description,requirements,deadline?`招聘截止日期：${deadline}`:''].filter(Boolean).join('\n\n'),
    publishedAt:null,sourceName:CMB_SOURCE.name,externalId:row.id,
    sourceUrl:`${ORIGIN}/positionDetail/${row.type.route}?publishId=${row.id}`,recruitmentStatus:'unknown',parserStatus:'structured'};
}
export function createCmbJobsAdapter(){
  return {adapterId:CMB_SOURCE.adapterId,fixtureOnly:false,sourceType:'html',parser:'HTML',canHandle:url=>url===CMB_SOURCE.sourceUrl,
    validateSource:url=>{if(url!==CMB_SOURCE.sourceUrl)throw Error('invalid_discovery_source');},normalizeCandidate:row=>row,
    async discover(source,{fetch,signal,criteria={}}){
      if(source.sourceUrl!==CMB_SOURCE.sourceUrl)throw Error('invalid_discovery_source');
      const candidates=new Map();let pages=0,failed=0,failureReason=null;
      const selected=TYPES.filter(type=>!criteria.recruitmentType||type.kind===({campus:'校招',internship:'实习',social:'社招'}[criteria.recruitmentType]));
      for(const type of selected)for(let page=1;page<=CMB_SOURCE.limits.pages;page++){
        signal?.throwIfAborted();
        const body={orgIdList:[],keywords:'',locationIdList:[],pageIndex:page,pageSize:10,...(type.id?{recruitmentTypeId:type.id}:{jobTypeIdList:[]})};
        const response=await fetch(endpoint(type),{json:body});
        if(response.url!==endpoint(type))throw Error('discovery_source_identity_mismatch');
        const rows=parseCmbListing(response,type);pages++;
        const before=candidates.size;for(const row of rows)candidates.set(row.id,row);
        if(rows.length<10||candidates.size===before)break;
      }
      const ordered=[...candidates.values()].sort((a,b)=>Number(criteria.directions?.some(t=>b.title.toLowerCase().includes(t.toLowerCase()))??false)-Number(criteria.directions?.some(t=>a.title.toLowerCase().includes(t.toLowerCase()))??false));
      const items=[];
      for(const row of ordered.slice(0,CMB_SOURCE.limits.details)){
        signal?.throwIfAborted();
        try{const url=`${ORIGIN}/api/${row.type.api}/job/getDetail?publishId=${row.id}`,response=await fetch(url);if(response.url!==url)throw Error('discovery_source_identity_mismatch');items.push(parseCmbDetail(response,row));}
        catch(error){if(signal?.aborted||error.httpStatus===429||error.message==='source_access_required')throw error;failed++;failureReason=/^(source_|discovery_)/.test(error.message)?error.message:'source_fetch_failed';}
      }
      return {items,diagnostics:{failed,failureReason,pages,listed:candidates.size,announcements:0,roles:items.length,details:Math.min(candidates.size,CMB_SOURCE.limits.details),pagination:'partial',coverage:CMB_SOURCE.coverage}};
    }};
}
