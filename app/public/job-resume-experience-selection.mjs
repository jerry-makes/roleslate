// @ts-check
/** @typedef {import('../independent-resume-contract').MaterialType} MaterialType */
/** @typedef {import('../independent-resume-contract').MaterialProfile} MaterialProfile */
/** @typedef {import('../independent-resume-contract').AvailableExperience} AvailableExperience */
/** @typedef {import('../independent-resume-contract').SelectedMaterials} SelectedMaterials */
/** @typedef {import('../independent-resume-contract').Selection} Selection */
/** @typedef {import('../independent-resume-contract').MaterialRow} MaterialRow */
import {RESUME_EXPERIENCE_KINDS,RESUME_SECTION_LIMITS} from './resume-experience-source.mjs';

/** @type {[string,MaterialType,...string[]][]} */
const labels=[
  ['教育经历','education'],
  ['实习与工作','experiences',...RESUME_EXPERIENCE_KINDS.work],
  ['项目经历','experiences',...RESUME_EXPERIENCE_KINDS.project],
  ['校园与组织','experiences',...RESUME_EXPERIENCE_KINDS.campus],
  ['竞赛及其他','experiences',...RESUME_EXPERIENCE_KINDS.other],
  ['技能与工具（选填）','skills'],
];

// The picker and draft builder share the same eligible rows and source IDs.
/** @param {MaterialProfile} profile @param {AvailableExperience[]} available */
export function jobResumeMaterialGroups(profile,available){
  const sources=new Map(profile.experiences.map(e=>[e.id,e]));
  const experiences=available.filter(e=>e.kind!=='education').map(e=>({...e,details:sources.get(e.id)?.resumeDetails??{}}));
  const education=profile.experiences.filter(e=>e.kind==='education').map(e=>({id:e.id,title:e.title,kind:e.kind,details:e.resumeDetails??{}}));
  const skills=profile.skills.filter(s=>!s.supportLost).map(s=>({id:s.id,title:s.name}));
  /** @type {Record<MaterialType,MaterialRow[]>} */
  const collections={education,experiences,skills};
  return labels.map(([label,type,...kinds])=>({label,type,entries:collections[type].filter(e=>!kinds.length||kinds.includes(/** @type {string} */(e.kind)))})).filter(g=>g.entries.length);
}

/** @param {MaterialProfile} profile @param {AvailableExperience[]} available
 * @param {Selection | undefined} input @returns {SelectedMaterials} */
export function selectedJobResumeMaterials(profile,available,input){
  /** @type {()=>never} */
  const required=()=>{throw Error('resume_job_material_selection_required');};
  if(!input||typeof input!=='object'||!Number.isSafeInteger(input.profileRevision))required();
  if(input.profileRevision!==profile.revision)throw Error('resume_sources_changed');
  const groups=jobResumeMaterialGroups(profile,available),result=/** @type {Record<MaterialType,MaterialRow[]>} */({});
  for(const type of /** @type {const} */(['education','experiences','skills'])){
    const ids=input[type];
    if(!Array.isArray(ids)||ids.length>RESUME_SECTION_LIMITS[type]||ids.some(id=>typeof id!=='string')||new Set(ids).size!==ids.length)required();
    const selected=new Set(ids);
    result[type]=groups.filter(g=>g.type===type).flatMap(g=>g.entries).filter(e=>selected.has(e.id));
    if(result[type].length!==ids.length)throw Error('resume_sources_changed');
  }
  if(!Object.values(result).some(rows=>rows.length))required();
  // Each slot is populated exclusively from its validated source group.
  return /** @type {SelectedMaterials} */(result);
}
