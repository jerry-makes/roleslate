// @ts-check
import {plainText,sourceDate,sourceURL} from './job-source.mjs';

// The publisher documents this anonymous endpoint as its public Posting API.
// Company and job ID both bind the requested visible permalink to the response.
/** @param {unknown} value */
export function smartRecruitersDetail(value){
 let u;try{u=sourceURL(value);}catch{return null;}
 if(u.protocol!=='https:'||u.hostname!=='jobs.smartrecruiters.com'||u.port)return null;
 const m=u.pathname.match(/^\/([a-zA-Z0-9_-]{1,80})\/(\d{6,24})(?:-[^/]{1,200})?\/?$/);
 if(!m)return null;
 const [,company,id]=m;
 return {company,id,apiUrl:'https://api.smartrecruiters.com/v1/companies/'+company+'/postings/'+id};
}
/** @param {string} raw @param {{company:string;id:string}} expected */
export function parseSmartRecruitersDetail(raw,expected){
 let value;try{value=JSON.parse(raw);}catch{throw Error('source_insufficient');}
 if(String(value?.id)!==expected.id||value?.company?.identifier?.toLowerCase()!==expected.company.toLowerCase())throw Error('source_identity_conflict');
 if(value.active===false)throw Error('source_job_closed');
 if(value.active!==true||value.visibility!=='PUBLIC')throw Error('source_access_required');
 const posting=smartRecruitersDetail(value.postingUrl),application=smartRecruitersDetail(value.applyUrl);
 if(!posting||!application||[posting,application].some(u=>u.id!==expected.id||u.company.toLowerCase()!==expected.company.toLowerCase()))throw Error('source_identity_conflict');
 const title=plainText(value.name),company=plainText(value.company.name),sections=value.jobAd?.sections;
 const duties=plainText(sections?.jobDescription?.text),requirements=plainText(sections?.qualifications?.text);
 if(!title||!company||duties.length<25||requirements.length<12)throw Error('source_insufficient');
 const location=plainText(value.location?.fullLocation)||[value.location?.city,value.location?.region,value.location?.country].map(plainText).filter(Boolean).join(' · ');
 return {url:sourceURL(value.postingUrl).href,job:{title,company,location,country:typeof value.location?.country==='string'?value.location.country.toLowerCase():null,description:[duties,requirements].join('\n\n'),remote:typeof value.location?.remote==='boolean'?value.location.remote:null,
  employmentType:plainText(value.typeOfEmployment?.label)||null,externalId:expected.id,publishedAt:sourceDate(value.releasedDate),applicantLocations:[],jobUrl:sourceURL(value.postingUrl).href}};
}
