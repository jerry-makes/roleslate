import {RESUME_SKILL_LIMIT,RESUME_SECTION_LIMITS} from './public/resume-experience-source.mjs';
import {randomUUID} from 'node:crypto';
import {availableResumeFacts,resumeVariantSnapshotId,reviewVariantEdits} from './resume-variant.mjs';
import {presentation,SECTIONS,OPTIONAL_STYLE_CHOICES,hasResumeContent} from './public/resume-layout.mjs';
import {resumePersonalInformation,TARGET_ROLE_LIMIT,PROFILE_URL_LIMIT,profileUrlFields,profileUrlError} from './public/profile-fields.mjs';

const fail=code=>{throw Error(code??'invalid_resume_editor');};
export function sharedResumeBasics(profile, {education}={}){
  const p=resumePersonalInformation(profile.personalInformation);
  return {...p,name:p.name??'',contact:[p.phone,p.email].filter(Boolean).join(' · '),education:education??profile.experiences.filter(e=>e.kind==='education').map(e=>({title:e.title,...e.resumeDetails}))};
}
export function editorVariant(profile,workspace){
  const old=workspace.variant;
  const eligibleSkills=profile.skills.filter(skill=>!skill.supportLost);
  const facts=availableResumeFacts(profile);
  return old?structuredClone({...old,workspaceId:workspace.id,presentation:presentation(old.presentation)}):{
    schemaVersion:1,id:randomUUID(),workspaceId:workspace.id,revision:0,status:'draft',language:'zh',jobJdText:workspace.confirmed_job_text,
    analysisId:workspace.job?.session?.committedAnalysis?.analysisId??null,profileSnapshotId:resumeVariantSnapshotId(profile),
    basics:sharedResumeBasics(profile),targetRole:workspace.scope==='general'?(profile.personalInformation?.targetRole??''):workspace.title,experiences:facts.filter(e=>e.kind!=='education').map(e=>({experienceId:e.id,title:e.title,kind:e.kind,
      resumeDetails:structuredClone(profile.experiences.find(x=>x.id===e.id)?.resumeDetails??{}),bullets:e.evidence.map(f=>({id:randomUUID(),text:f.text,evidenceIds:[f.id],edited:false}))})),
    skills:eligibleSkills.length<=RESUME_SKILL_LIMIT?eligibleSkills.map(s=>({id:s.id,name:s.name})):[],certificates:[],presentation:presentation()};
}
export function validateEditorDocument(input,profile,workspace,{formal=false,detached=false}={}){
  if(input?.previewOnly)fail('resume_example_not_savable');
  if(input?.workspaceId!==workspace.id)fail('resume_workspace_conflict');
  if(!input||input.schemaVersion!==1||!Array.isArray(input.experiences)||input.experiences.length>RESUME_SECTION_LIMITS.experiences||!Array.isArray(input.skills)||input.skills.length>RESUME_SKILL_LIMIT||!Array.isArray(input.certificates)||input.certificates.length>RESUME_SECTION_LIMITS.certificates)fail();
  const next=structuredClone(Object.fromEntries(['schemaVersion','revision','id','status','language','targetRole','summary','presentation','experiences','skills','certificates'].filter(k=>input[k]!==undefined).map(k=>[k,input[k]]))),facts=availableResumeFacts(profile),ids=new Set(),bulletIds=new Set();
  if(input.editorVersion!==undefined&&input.editorVersion!==2)fail();
  if(input.editorVersion===2){
    next.editorVersion=2;const basics=input.basics;if(!basics||typeof basics!=='object'||Array.isArray(basics))fail();
    const keys=['name','phone','email','contact','location','gender','birthMonth','birthYear','birthDate','weight','targetRole','website','github','portfolio','expectedCity','employmentType','availability','photo','province','city','wechat','linkedin','hometown','languages','height','ethnicity','politicalStatus','maritalStatus'];
    if(Object.keys(basics).some(k=>!keys.includes(k)&&k!=='education'))fail();
    for(const k of keys)if(basics[k]!==undefined&&(typeof basics[k]!=='string'||basics[k].length>(k==='photo'?300000:Object.hasOwn(profileUrlFields,k)?PROFILE_URL_LIMIT:1000)))fail();
    for(const key of Object.keys(profileUrlFields))if(profileUrlError(key,basics[key]))fail();
    if(basics.photo&&!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(basics.photo))fail();
    if(basics.education!==undefined&&(!Array.isArray(basics.education)||basics.education.length>RESUME_SECTION_LIMITS.education||basics.education.some(e=>!e||typeof e!=='object'||Array.isArray(e)||Object.entries(e).some(([k,x])=>!['id','title','institution','major','degree','start','end','courses','expectedGraduation','location','role'].includes(k)||typeof x!=='string'||x.length>2000))))fail();
    next.basics=structuredClone(basics);next.manualEntries=[];
    if(input.manualEntries!==undefined&&(!Array.isArray(input.manualEntries)||input.manualEntries.length>100))fail();
    const seen=new Set();for(const e of input.manualEntries??[]){if(!e||typeof e.id!=='string'||!/^[-_a-zA-Z0-9]{1,100}$/.test(e.id)||seen.has(e.id)||!SECTIONS.includes(e.section)||e.source!=='user_authored'||typeof e.title!=='string'||e.title.length>500||typeof e.body!=='string'||e.body.length>10000||!e.details||typeof e.details!=='object'||Array.isArray(e.details)||Object.entries(e.details).some(([k,v])=>!['start','end','institution','role','major','degree','courses','expectedGraduation','location'].includes(k)||typeof v!=='string'||v.length>2000))fail();seen.add(e.id);next.manualEntries.push({id:e.id,section:e.section,source:'user_authored',title:e.title,body:e.body,details:structuredClone(e.details)});}
  }
  if(typeof next.id!=='string'||!/^[-_a-zA-Z0-9]{1,100}$/.test(next.id)||!['zh','en'].includes(next.language))fail();
  for(const e of next.experiences){
    if(detached){
      if(typeof e.experienceId!=='string'||e.experienceId.length>100||ids.has(e.experienceId)||typeof e.title!=='string'||e.title.length>500||!['education','work','internship','project','campus','organization','competition','other'].includes(e.kind)||!Array.isArray(e.bullets)||e.bullets.length>100)fail();
      ids.add(e.experienceId);
      if(!e.resumeDetails||typeof e.resumeDetails!=='object'||Array.isArray(e.resumeDetails)||Object.entries(e.resumeDetails).some(([k,v])=>!['start','end','institution','role','major','degree','courses','expectedGraduation','location'].includes(k)||typeof v!=='string'||v.length>2000))fail();
      for(const b of e.bullets){if(typeof b.id!=='string'||b.id.length>100||bulletIds.has(b.id)||typeof b.text!=='string'||!b.text.trim()||b.text.length>10000||!Array.isArray(b.evidenceIds)||b.evidenceIds.length>100||b.evidenceIds.some(id=>typeof id!=='string'||id.length>100))fail();bulletIds.add(b.id);}
      continue;
    }
    const source=facts.find(f=>f.id===e.experienceId);
    if(!source||ids.has(e.experienceId)||e.title!==source.title||e.kind!==source.kind||!Array.isArray(e.bullets)||e.bullets.length>100)fail('resume_sources_changed');ids.add(e.experienceId);
    // Metadata is factual, not a free-form per-job rewrite.
    e.resumeDetails=structuredClone(profile.experiences.find(f=>f.id===source.id)?.resumeDetails??{});
    for(const b of e.bullets){
      if(typeof b.id!=='string'||b.id.length>100||bulletIds.has(b.id)||typeof b.text!=='string'||!b.text.trim()||b.text.length>10000||!Array.isArray(b.evidenceIds)||!b.evidenceIds.length||new Set(b.evidenceIds).size!==b.evidenceIds.length||b.evidenceIds.some(id=>!source.evidence.some(f=>f.id===id)))fail('resume_sources_changed');
      bulletIds.add(b.id);b.edited=b.text!==b.evidenceIds.map(id=>source.evidence.find(f=>f.id===id).text).join('；');
    }
  }
  next.experiences=next.experiences.map(e=>({experienceId:e.experienceId,title:e.title,kind:e.kind,resumeDetails:e.resumeDetails,bullets:e.bullets.map(b=>({id:b.id,text:b.text,evidenceIds:b.evidenceIds,edited:b.edited}))}));
  const select=(items,source)=>{const seen=new Set();return items.map(i=>{const row=source.find(x=>x.id===i.id);if(!row||seen.has(i.id))fail('resume_sources_changed');seen.add(i.id);return structuredClone(row);});};
  if(detached){
    for(const rows of [next.skills,next.certificates]){const seen=new Set();for(const s of rows){if(!s||typeof s.id!=='string'||s.id.length>100||seen.has(s.id)||typeof s.name!=='string'||s.name.length>1000||Object.values(s).some(v=>!['string','boolean'].includes(typeof v)&&!Array.isArray(v)))fail();seen.add(s.id);}}
  }else{next.skills=select(next.skills,profile.skills.filter(s=>!s.supportLost)).map(s=>({id:s.id,name:s.name}));next.certificates=select(next.certificates,profile.certificates??[]);}
  if(typeof next.targetRole!=='string'||next.targetRole.length>TARGET_ROLE_LIMIT||typeof (next.summary??'')!=='string'||(next.summary??'').length>3000)fail();
  const p=next.presentation??{};
  if(p.template&&!['standard','outline','arc','badge'].includes(p.template)||p.color&&!['black','red','green','gray'].includes(p.color))fail();
  for(const [key,options] of Object.entries(OPTIONAL_STYLE_CHOICES))if(p[key]!==undefined&&!options.some(([id])=>id===p[key]))fail();
  for(const k of ['sectionOrder','hiddenSections','hiddenExperienceIds','hiddenSkillIds','deletedSections','moduleOrder'])if(p[k]!==undefined&&(!Array.isArray(p[k])||p[k].length>100||new Set(p[k]).size!==p[k].length||p[k].some(x=>typeof x!=='string')))fail();
  const modules=['basics',...SECTIONS];if(p.sectionOrder?.some(x=>!SECTIONS.includes(x))||p.hiddenSections?.some(x=>!modules.includes(x))||p.deletedSections?.some(x=>!modules.includes(x))||p.moduleOrder?.some(x=>!modules.includes(x))||p.hiddenExperienceIds?.some(x=>!ids.has(x))||p.hiddenSkillIds?.some(x=>!next.skills.some(s=>s.id===x)))fail();
  if(p.sectionTitles&&(!p.sectionTitles||typeof p.sectionTitles!=='object'||Array.isArray(p.sectionTitles)||Object.entries(p.sectionTitles).some(([k,v])=>!modules.includes(k)||typeof v!=='string'||v.length>80)))fail();
  next.presentation=presentation(p);
  // Formal versions capture shared data; later Profile edits never rewrite them.
  if(next.editorVersion!==2)next.basics=sharedResumeBasics(profile);next.jobJdText=workspace.scope==='general'?null:workspace.confirmed_job_text;
  if(formal&&!hasResumeContent(next))fail('resume_real_content_required');
  if(workspace.scope==='general')next.scope='general';
  next.workspaceId=workspace.id;next.profileSnapshotId=detached?(input.profileSnapshotId??null):resumeVariantSnapshotId(profile);const analysis=workspace.job?.session?.committedAnalysis;next.analysisId=detached?(input.analysisId??null):analysis&&!analysis.stale?analysis.analysisId:null;delete next.needsCheck;
  if(formal&&!detached){const errors=reviewVariantEdits(next,profile);if(errors.length)fail(errors[0]);}
  return next;
}
export function copyHistoricalResume(saved,profile,workspace){
  if(saved.variantSnapshot)return structuredClone({...saved.variantSnapshot,id:randomUUID(),workspaceId:workspace.id,jobJdText:workspace.confirmed_job_text,status:'draft'});
  // Legacy archives have display content, not source IDs. Rebind only exact factual titles.
  const base=editorVariant(profile,{...workspace,variant:null}),available=availableResumeFacts(profile);
  const experiences=saved.content.experiences.map(e=>{const f=available.find(a=>a.title===e.title&&a.kind===e.kind);if(!f)fail('resume_sources_changed');return {...e,experienceId:f.id,bullets:e.bullets.map(b=>({id:randomUUID(),text:b.text,evidenceIds:f.evidence.map(x=>x.id),edited:true}))};});
  return {...base,...structuredClone(saved.content),experiences,skills:saved.content.skills.map(s=>{const f=profile.skills.find(x=>x.name===s.name);if(!f)fail('resume_sources_changed');return {id:f.id,name:f.name};})};
}
