import {RESUME_SECTION_LIMITS} from './resume-experience-source.mjs';

const labels=[
  ['教育经历','education'],
  ['实习与工作','experiences','internship','work'],
  ['项目经历','experiences','project'],
  ['校园与组织','experiences','campus','organization'],
  ['竞赛及其他','experiences','competition','other'],
  ['技能与工具（选填）','skills'],
];

// The picker and draft builder share the same eligible rows and source IDs.
export function jobResumeMaterialGroups(profile,available){
  const sources=new Map(profile.experiences.map(e=>[e.id,e]));
  const experiences=available.filter(e=>e.kind!=='education').map(e=>({...e,details:sources.get(e.id)?.resumeDetails??{}}));
  const education=profile.experiences.filter(e=>e.kind==='education').map(e=>({id:e.id,title:e.title,kind:e.kind,details:e.resumeDetails??{}}));
  const skills=profile.skills.filter(s=>!s.supportLost).map(s=>({id:s.id,title:s.name}));
  const collections={education,experiences,skills};
  return labels.map(([label,type,...kinds])=>({label,type,entries:collections[type].filter(e=>!kinds.length||kinds.includes(e.kind))})).filter(g=>g.entries.length);
}

export function selectedJobResumeMaterials(profile,available,input){
  const required=()=>{throw Error('resume_job_material_selection_required');};
  if(!input||typeof input!=='object'||!Number.isSafeInteger(input.profileRevision))required();
  if(input.profileRevision!==profile.revision)throw Error('resume_sources_changed');
  const groups=jobResumeMaterialGroups(profile,available),result={};
  for(const type of ['education','experiences','skills']){
    const ids=input[type];
    if(!Array.isArray(ids)||ids.length>RESUME_SECTION_LIMITS[type]||ids.some(id=>typeof id!=='string')||new Set(ids).size!==ids.length)required();
    const selected=new Set(ids);
    result[type]=groups.filter(g=>g.type===type).flatMap(g=>g.entries).filter(e=>selected.has(e.id));
    if(result[type].length!==ids.length)throw Error('resume_sources_changed');
  }
  if(!Object.values(result).some(rows=>rows.length))required();
  return result;
}
