// Local facts/wishes only. No formal Eligibility, AI call or user-visible score.
import {emptyDiscoveryPreferences} from './discovery-preferences.mjs';
const typeOf=value=>/实习/.test(value)?'internship':/校招|校园/.test(value)?'campus':/社招|社会招聘/.test(value)?'social':null;
const degreeOf=value=>/(?:未获|没有|无|非).{0,3}(?:本科|硕士|博士|学位)|肄业|结业/.test(value)?null:/博士/.test(value)?4:/硕士/.test(value)?3:/本科|学士/.test(value)?2:/大专|专科/.test(value)?1:/高中|中专/.test(value)?0:null;
const degreeRequirement=value=>{
  if(!value||/不限|优先|或|\/|、/.test(value))return null;
  return degreeOf(value);
};
export function localPersonalScreening(job,{preferences=emptyDiscoveryPreferences(),profile,now=new Date()}={}){
  const directions=preferences.directions.length?preferences.directions:profile?.personalInformation?.targetRole?[profile.personalInformation.targetRole]:[];
  const checks=[];
  const add=(dimension,state,reason,jobQuote='',profileQuote='')=>checks.push({dimension,state,reason,jobQuote,profileQuote});
  const term=directions.find(value=>(job.title+'\n'+job.description).toLowerCase().includes(value.toLowerCase()));
  add('direction',!directions.length?'unknown':term?'related':'different',!directions.length?'未设置求职方向':term?`岗位内容包含求职方向“${term}”`:'未发现与求职方向直接相关的文字',term??'');
  const city=preferences.cities.find(value=>job.location?.includes(value));
  add('city',!preferences.cities.length||!job.location?'unknown':city?'related':'different',city?`符合${city}地区偏好`:!preferences.cities.length?'未设置城市偏好':!job.location?'岗位地点未知':'岗位地点与城市偏好不同',job.location??'');
  const kind=typeOf(job.employmentType??''),label={campus:'校园招聘',internship:'实习',social:'社会招聘'};
  add('recruitmentType',!preferences.recruitmentType||!kind?'unknown':kind===preferences.recruitmentType?'related':'different',!kind?'招聘类型尚未明确':!preferences.recruitmentType?`来源标注为${label[kind]}`:kind===preferences.recruitmentType?`属于${label[kind]}`:'招聘类型与偏好不同',job.employmentType??'');
  const required=degreeRequirement(job.education??'');
  const degrees=(profile?.experiences??[]).filter(row=>row.kind==='education').map(row=>row.resumeDetails?.degree).filter(value=>value&&degreeOf(value)!==null);
  const highest=degrees.sort((a,b)=>degreeOf(b)-degreeOf(a))[0];
  add('education',required===null||!highest?'unknown':degreeOf(highest)>=required?'related':'review',required===null?'未识别到明确的学历层级要求':!highest?'档案缺少可核对的学历标注':degreeOf(highest)>=required?'学历标注与要求层级相符，毕业及学位状态仍需核实':'岗位学历层级高于档案标注，需核实可申请条件',job.education??'',highest??'');
  // Do not turn dates, internships, projects or omissions into total work years.
  const facts=(profile?.evidence??[]).filter(row=>row.state==='active'&&row.origin==='user_provided');
  const totals=facts.flatMap(row=>{
    const match=row.text.match(/^(?:我(?:有|具备|拥有)?|本人(?:有|具备|拥有)?|累计|总计|合计)\s*(\d+(?:\.\d+)?)\s*年(?:正式|全职)?工作经验[。.]?$/);
    return match?[{years:Number(match[1]),quote:row.text}]:/^(?:我)?(?:明确)?(?:没有|无)正式工作(?:经验|经历)[。！]?$/ .test(row.text)?[{years:0,quote:row.text}]:[];
  });
  const unique=[...new Set(totals.map(row=>row.years))],known=unique.length===1?totals[0]:null;
  const yearMatch=(job.experience??'').match(/^(?:至少|最低|要求)?\s*(\d+(?:\.\d+)?)(?:\s*[-–—至]\s*\d+)?\s*年(?:以上|及以上|工作经验|经验)?$/);
  const requiredYears=yearMatch?Number(yearMatch[1]):null;
  add('experience',requiredYears===null||!known?'unknown':known.years>=requiredYears?'related':'review',requiredYears===null?'未识别到明确的最低工作年限':!known?'缺少明确且一致的累计工作年限声明':known.years>=requiredYears?'已声明工作年限达到文字下限，经验领域仍需核实':'岗位年限高于已声明工作经验，需核实是否接受其他经历',job.experience??'',known?.quote??'');
  const published=job.publishedAt??job.sourceDetails?.publishedAt;
  const age=+now-Date.parse(published);
  add('publication',!published||age<0?'unknown':age>90*86400000?'review':'related',!published?'发布时间未知':age<0?'发布时间晚于当前时间，需要核实':age>90*86400000?'发布超过90天，建议核实仍否招聘':'发布时间在近90天内',published??'');
  const personal=checks.filter(row=>row.dimension!=='publication'&&(row.dimension!=='recruitmentType'||preferences.recruitmentType));
  const status=personal.some(row=>row.state==='review'||row.state==='different')?'review':personal.some(row=>row.state==='related')?'aligned':'unknown';
  return {status,label:{review:'有条件需要核对',aligned:'有相关偏好或条件线索',unknown:'个人匹配信息不足'}[status],checks,
    reasons:checks.filter(row=>row.state==='related').map(row=>row.reason),
    profileRevision:profile?.revision??null,contentHash:job.contentHash??null,scope:'本地文字初筛'};
}
