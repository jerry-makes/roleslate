// @ts-check
/**
 * @typedef {import('../../ui/src/resume-guidance.ts').Guidance} Guidance
 * @typedef {import('../../ui/src/resume-guidance.ts').Pending} Pending
 * @typedef {import('../../ui/src/resume-guidance.ts').DocumentDraft} DocumentDraft
 * @typedef {import('../../ui/src/resume-guidance.ts').Startup} Startup
 * @typedef {import('../../ui/src/resume-guidance.ts').References} References
 * @typedef {import('../../ui/src/resume-guidance.ts').Personal} Personal
 * @typedef {import('../../ui/src/resume-guidance.ts').Layout} Layout
 * @typedef {import('../../ui/src/resume-guidance.ts').FieldMap} FieldMap
 */
import {RESUME_EXPERIENCE_KINDS} from './resume-experience-source.mjs';

// Legacy view-only helpers stay compatible. Initial drafts use the document
// editor and real resume save API, never the shared Profile write API.
/** @param {Layout} [presentation] */
export function exampleResume(presentation){return {
  previewOnly:'example',presentation,basics:{name:'林知夏',phone:'138 0000 0000',email:'example@example.com',location:'杭州',education:[{title:'示例大学',institution:'示例大学（虚构）',major:'信息管理与信息系统',degree:'本科',start:'2021.09',end:'2025.06',courses:'数据库、统计学、项目管理'}]},
  targetRole:'产品运营 / 业务分析',
  experiences:[
    {experienceId:'example-project',kind:'project',title:'校园活动信息平台（虚构项目）',resumeDetails:{role:'项目成员',start:'2024.03',end:'2024.06'},bullets:[{text:'访谈同学并整理活动报名流程，使用流程图描述需求与关键页面。'},{text:'参与原型设计与可用性测试，根据反馈优化信息分类和检索方式。'}]},
    {experienceId:'example-internship',kind:'internship',title:'示例科技公司（虚构实习）',resumeDetails:{role:'运营实习生',start:'2024.07',end:'2024.09'},bullets:[{text:'协助维护内容台账，整理用户反馈并输出每周问题清单。'},{text:'使用电子表格汇总活动数据，支持团队复盘与改进。'}]},
    {experienceId:'example-campus',kind:'campus',title:'校园志愿服务队（虚构经历）',resumeDetails:{role:'活动协调',start:'2022.09',end:'2024.06'},bullets:[{text:'协助安排志愿活动、物料及人员分工，记录活动过程并整理总结。'}]}
  ],skills:[{id:'example-skill-1',name:'Excel / SQL 基础'},{id:'example-skill-2',name:'需求整理 / 原型设计'}],certificates:[],summary:'关注用户需求，习惯用清晰的记录和数据辅助判断；愿意在协作中持续学习并承担具体任务。以上全部为虚构示例。'
};}

// Compose a disposable view, never enrich the editor's factual document.
// Explicitly cleared fields restore the example; absent fields may use shared data.
/** @param {DocumentDraft} draft @param {Personal} [shared] */
export function guidedResume(draft,shared={}){
  const sample=exampleResume(draft.presentation),real=structuredClone(draft),basics=real.basics??{};
  /** @param {unknown} value */
  const filled=value=>typeof value==='string'?!!value.trim():value!==undefined&&value!==null;
  /** @param {"name"|"phone"|"email"|"location"} key @param {string} fallback */
  const pick=(key,fallback)=>{const value=Object.hasOwn(basics,key)?basics[key]:shared[key];return filled(value)?value:fallback;};
  const education=Object.hasOwn(basics,'education')?basics.education:shared.education;
    const experiences=[...(real.experiences??[])];
  for(const section of /** @type {const} */(['work','project','campus'])){
    const kinds=RESUME_EXPERIENCE_KINDS[section];
    if(!experiences.some(e=>kinds.includes(e.kind))&&!real.manualEntries?.some(e=>e.section===section&&(e.title?.trim()||e.body?.trim())))experiences.push(...sample.experiences.filter(e=>kinds.includes(e.kind)));
  }
  return {...real,previewOnly:'example',basics:{...sample.basics,...basics,
    ...Object.fromEntries(/** @type {const} */(['name','phone','email','location']).map(key=>[key,pick(key,sample.basics[key])])),
    education:education?.some(e=>e.title?.trim()||e.institution?.trim())?structuredClone(education):real.experiences?.some(e=>e.kind==='education')?[]:sample.basics.education},
    targetRole:filled(real.targetRole)?real.targetRole:sample.targetRole,experiences,
    skills:real.skills?.length?real.skills:sample.skills,summary:filled(real.summary)?real.summary:sample.summary};
}

export function editableDemoResume(){
 /** @param {string} section @param {string} title @param {string} body @param {Record<string,string>} [details] */
 const entry=(section,title,body,details={})=>({id:crypto.randomUUID(),section,source:'user_authored',title,body,details});
 return {id:crypto.randomUUID(),workspaceId:null,revision:0,status:'draft',editorVersion:2,
  basics:{photo:'',name:'林知行',phone:'138 0000 0000',email:'lin.zhixing@example.invalid',location:'杭州',expectedCity:'杭州 / 上海',employmentType:'应届全职',availability:'两周内',website:'https://portfolio.example.invalid/lin',languages:'英语：可阅读常见产品文档',education:[{institution:'江南信息大学',major:'信息管理与信息系统',degree:'本科',start:'2022-09',end:'2026-06',courses:'相关课程：统计学、数据库原理、产品设计与数据分析。\n在课程项目中完成需求梳理、数据清洗与成果展示。'}]},targetRole:'产品运营',experiences:[],skills:[],certificates:[],
  summary:'习惯先核对信息来源，再整理为可执行任务；愿意在协作中持续学习。',
  manualEntries:[
   entry('work','星舟科技','整理用户访谈与反馈，按使用场景归类问题，形成每周观察记录。\n维护活动报名与内容排期表，与设计同学核对上线素材。',{institution:'星舟科技',role:'产品运营实习生',start:'2025-07',end:'2025-10'}),
   entry('project','校园服务信息平台','访谈同学了解查找服务信息的困难，梳理任务流程并绘制页面原型。\n组织小组测试，根据反馈调整导航名称与表单提示，汇总改进说明。',{role:'项目负责人',start:'2025-03',end:'2025-06'}),
   entry('campus','校园志愿服务队','协助整理值班安排、活动材料与报名名单，及时核对变更信息。',{role:'活动协调',start:'2023-09',end:'2024-06'}),
   entry('skills','','Excel 数据整理、SQL 基础查询、Figma 原型'),
   entry('other','校园服务调研','整理公开服务入口，核对信息更新时间，形成供同学查阅的资料索引。',{role:'资料整理',start:'2025-03',end:'2025-05'}),
   entry('certificates','大学英语六级','',{role:'全国大学英语考试',start:'2025-06'})
  ],presentation:{template:'standard',color:'black',sectionOrder:['education','work','project','campus','other','skills','certificates','summary'],moduleOrder:['basics','education','work','project','campus','other','skills','certificates','summary'],sectionTitles:{},hiddenSections:[],deletedSections:[],hiddenExperienceIds:[],hiddenSkillIds:[]}};
}

// The reference structure is a starting view, not a write to the user's profile.
/** @param {DocumentDraft} base @param {Personal["education"]} [previousEducation] */
export function starterReferenceResume(base, previousEducation){
 const sample=editableDemoResume(),{id,workspaceId,revision,status,presentation}=base;
 const result={...base,...sample,id,workspaceId,revision,status,presentation:structuredClone(presentation)};
 result.basics.photo=base.basics?.photo??'';
 result.basics.education=sample.basics.education.map((entry,index)=>({...entry,id:previousEducation?.[index]?.id??crypto.randomUUID()}));
 return result;
}

/** @param {References} [profile] */
export function hasPersonalSource(profile={}){
  return !!profile.resumeText?.trim()||!!profile.evidence?.length||Object.values(profile.personalInformation??{}).some(v=>typeof v==='string'&&v.trim())||
    /** @type {const} */(['experiences','skills','certificates','sources']).some(k=>/** @type {number} */(profile[k]?.length)>0);
}
/** @param {Startup} state */
export function initialResumeDraft(state,{recovered=false}={}){
  return guidedInitialDraft(state,{recovered})?.document??null;
}

// Provenance is kept beside the local recovery document, never in Profile or
// the server document contract. Existing drafts, including empty ones, win.
/** @param {Startup} state */
export function guidedInitialDraft(state,{recovered=false}={}){
  if(recovered||state.draft||state.expectedRevision||state.history?.length)return null;
  const sample=editableDemoResume(),document=structuredClone(state.variant);
  /** @type {Pending[]} */
  const pending=[];
  document.editorVersion=2;document.schemaVersion??=1;document.language??='zh';
  document.basics??={};document.manualEntries??=[];document.experiences??=[];
  document.skills??=[];document.certificates??=[];document.presentation??=sample.presentation;
  const deleted=new Set(document.presentation?.deletedSections??[]);
  /** @param {unknown} v */
  const filled=v=>typeof v==='string'?!!v.trim():!!v;
  // Real personal sources are applied only after the user selects a saved snapshot.
  /** @param {string} section @param {string[]} path @param {unknown} value */
  const put=(section,path,value)=>{let target=/** @type {FieldMap} */(document);for(const key of path.slice(0,-1))target=/** @type {FieldMap} */(target[key]);target[/** @type {string} */(path.at(-1))]=structuredClone(value);pending.push({section,path});};
  for(const [key,value]of Object.entries(sample.basics)){
    if(key==='education'||deleted.has('basics'))continue;
    if(['phone','email'].includes(key)&&filled(document.basics.contact)&&!filled(document.basics.phone)&&!filled(document.basics.email))continue;
    if(filled(value)&&!filled(document.basics[/** @type {keyof Personal} */(key)]))put('basics',['basics',key],value);
  }
  if(!deleted.has('basics')&&!filled(document.targetRole))put('basics',['targetRole'],sample.targetRole);
  if(!deleted.has('education')&&!document.basics.education?.length&&!document.experiences.some(e=>e.kind==='education')){
    put('education',['basics','education'],sample.basics.education);
  }
  /** @param {string} k */
  const kindSection=k=>(/** @type {Record<string,string>} */({internship:'work',organization:'campus'})[k]??k);
  for(const section of ['work','project','campus','other','skills','certificates']){
    if(deleted.has(section))continue;
    const exists=document.manualEntries.some(e=>e.section===section)||document.experiences.some(e=>kindSection(e.kind)===section)||(section==='skills'&&document.skills.length)||(section==='certificates'&&document.certificates.length);
    if(!exists)for(const entry of sample.manualEntries.filter(e=>e.section===section)){
      document.manualEntries.push(entry);pending.push({section,entryId:entry.id});
    }
  }
  if(!deleted.has('summary')&&!filled(document.summary)&&!document.manualEntries.some(e=>e.section==='summary'))put('summary',['summary'],sample.summary);
  // Track factual leaves independently. Typing a project title never adopts its
  // unchanged dates or body, and reordering education cannot transfer consent.
  /** @type {Guidance[]} */
  const leaves=[];
  /** @param {unknown} value @param {{section:string;entryId?:string;educationId?:string}} marker @param {string[]} [path] */
  const collect=(value,marker,path=[])=>{
    for(const [key,child]of Object.entries(value??{})){
      if(['id','source','section'].includes(key))continue;
      if(child&&typeof child==='object')collect(child,marker,[...path,key]);
      else if(typeof child==='string'&&child)leaves.push({...marker,path:[...path,key],referenceValue:child});
    }
  };
  for(const item of pending){
    if(item.entryId)collect(document.manualEntries.find(e=>e.id===item.entryId),{section:item.section,entryId:item.entryId});
    else if(/** @type {string[]} */(item.path).join('.')==='basics.education')for(const row of /** @type {NonNullable<Personal['education']>} */(document.basics.education)){row.id??=crypto.randomUUID();collect(row,{section:'education',educationId:row.id});}
    else leaves.push({...item,referenceValue:/** @type {string[]} */(item.path).reduce((o,k)=>/** @type {FieldMap} */(o)?.[k],/** @type {unknown} */(document))});
  }
  return leaves.length?{document,pending:leaves}:null;
}

/** @param {DocumentDraft} document @param {Guidance} item */
function guidanceRoot(document,item){
  return item.entryId?document.manualEntries?.find(e=>e.id===item.entryId):item.educationId?document.basics?.education?.find(e=>e.id===item.educationId):document;
}
/** @param {DocumentDraft} document @param {Guidance[]} [pending] */
export function pendingGuidance(document,pending=[]){
  return pending.filter(item=>{
    const root=guidanceRoot(document,item),value=item.path?.reduce((o,k)=>/** @type {FieldMap} */(o)?.[k],/** @type {unknown} */(root))??(!item.path?root:undefined);
    if(Object.hasOwn(item,'referenceValue'))return value===item.referenceValue;
    return typeof value==='string'?!!value.trim():Array.isArray(value)?!!value.length:!!value;
  });
}
/** @param {DocumentDraft} document @param {Guidance[]} [pending] @param {string[]} [approved] */
export function confirmedGuidanceDocument(document,pending=[],approved=[]){
  const result=structuredClone(document);
  for(const item of pendingGuidance(document,pending)){if(approved.includes(item.section))continue;
    if(item.entryId&&!item.path)result.manualEntries=result.manualEntries?.filter(e=>e.id!==item.entryId)??[];
    else{
      let target=/** @type {FieldMap|undefined} */(guidanceRoot(result,item));
      for(const key of /** @type {string[]} */(item.path).slice(0,-1))target=/** @type {FieldMap|undefined} */(target?.[key]);
      if(target)target[/** @type {string} */(/** @type {string[]} */(item.path).at(-1))]=Array.isArray(target[/** @type {string} */(/** @type {string[]} */(item.path).at(-1))])?[]:'';
    }
  }
  result.manualEntries=result.manualEntries?.filter(e=>e.title?.trim()||e.body?.trim()||Object.values(e.details??{}).some(v=>typeof v==='string'&&v.trim()))??[];
  if(result.basics?.education)result.basics.education=result.basics.education.filter(e=>Object.entries(e).some(([k,v])=>k!=='id'&&typeof v==='string'&&v.trim()));
  // Contact is derived, and must not retain an excluded sample phone or email.
  if(result.basics&&(result.basics.phone||result.basics.email||pending.some(i=>i.path?.[0]==='basics'&&['phone','email'].includes(i.path[1]))))result.basics.contact=[result.basics.phone,result.basics.email].filter(Boolean).join(' · ');
  return result;
}
