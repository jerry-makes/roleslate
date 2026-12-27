// @ts-check
/** @typedef {import('../experience-document.mjs').Details} Details */
// Visible fields are type-specific; changing type never removes stored fields.
/** @param {import('../../ui/experience-contract.ts').DetailKey} key @param {string} label */
const field=(key,label)=>({key,label});
const period=[field('start','开始年月'),field('end','结束年月')];
const place=field('location','地点');
const layouts={
 education:{title:'教育经历名称',fields:[field('institution','学校'),field('major','专业'),field('degree','学历'),...period,field('expectedGraduation','预计毕业年月'),field('courses','相关课程'),place]},
 work:{title:'工作经历名称',fields:[field('institution','公司或单位'),field('role','职位'),...period,place]},
 internship:{title:'实习经历名称',fields:[field('institution','实习单位'),field('role','实习职位'),...period,place]},
 project:{title:'项目名称',fields:[field('role','项目角色'),field('institution','所属组织'),...period,place]},
 competition:{title:'竞赛名称',fields:[field('role','参赛角色'),field('institution','所属团队或组织'),...period,place]},
 organization:{title:'组织经历名称',fields:[field('institution','组织名称'),field('role','职务或角色'),...period,place]},
 campus:{title:'校园经历名称',fields:[field('institution','学校或组织'),field('role','职务或角色'),...period,place]},
 other:{title:'经历名称',fields:[field('institution','相关组织'),field('role','角色或身份'),...period,place]}
};
// Report archival asks only for the missing employment fields. The same projection
// is used when accepting an answer from an older, still-pending proposal.
/** @param {import('../../ui/experience-contract.ts').Report} candidate */
export function reportArchiveFieldQuestions(candidate){
 const questions=[];
 for(const [index,e] of candidate.experiences.entries()){
  if(!['work','internship'].includes(e.kind))continue;
  const item=candidate.organizationItems?.find(item=>item.experienceId===e.id);
  if(item&&item.category!=='experience')continue;
  const kind=e.kind==='work'?'工作':'实习';
  for(const [field,question] of [
   ['role',`这段${kind}的职位是什么？`],
   ['start',`这段${kind}从哪年哪月开始？`],
   ['end',`这段${kind}何时结束，还是目前仍在进行？`]
  ]){
   if(e.resumeDetails?.[field]?.trim()||e.resumeDetailSources?.[field]?.cleared)continue;
   if(candidate.organizationQuestions?.some(q=>q.item_index===index&&(q.field===field||q.question===question)))continue;
   if(candidate.organizationAnswers?.some(a=>a.owner===e.id&&(a.field===field||a.question===question)))continue;
   questions.push({key:'required:'+e.id+':'+field,experienceId:e.id,field,question});
  }
 }
 return questions;
}

/** @param {string} kind */
export const experienceLayout=kind=>layouts[/** @type {keyof typeof layouts} */ (kind)]??layouts.other;
/** @param {Details|null|undefined} original @param {Details} draft @param {string} kind @param {string[]} [touched] */
export function experienceDetailsPatch(original,draft,kind,touched=[]){
 const keys=new Set([...Object.keys(original??{}),...experienceLayout(kind).fields.map(f=>f.key),...touched]);
 return Object.fromEntries([...keys].filter(k=>Object.hasOwn(draft,k)&&['institution','role','start','end','major','degree','courses','expectedGraduation','location'].includes(k)).map(k=>[k,draft[k]]));
}
