// @ts-check
/**
 * @typedef {import('./independent-resume-contract').AvailableExperience} Available
 * @typedef {import('./resume-editor-contract').EditorProfile} Profile
 * @typedef {import('./resume-editor-contract').EditorWorkspace} Workspace
 * @typedef {import('./resume-editor-contract').EditableVariant} Variant
 * @typedef {import('./resume-editor-contract').LegacyArchive} Archive
 */
import {RESUME_SKILL_LIMIT,RESUME_SECTION_LIMITS} from './public/resume-experience-source.mjs';
import {randomUUID} from 'node:crypto';
import {availableResumeFacts,resumeVariantSnapshotId,reviewVariantEdits} from './resume-variant.mjs';
import {presentation,hasResumeContent} from './public/resume-layout.mjs';
import {resumePersonalInformation,TARGET_ROLE_LIMIT} from './public/profile-fields.mjs';

import {invalidEditor as fail, editorBasics, manualEntries, validDetails, editorPresentation} from './resume-editor-fields.mjs';

/** @param {Profile} profile @param {{education?:import("../ui/src/resume-paper-contract").Education[]}} [options] */
export function sharedResumeBasics(profile, {education}={}){
  const p=resumePersonalInformation(profile.personalInformation);
  return {...p,name:p.name??'',contact:[p.phone,p.email].filter(Boolean).join(' · '),education:education??profile.experiences.filter(e=>e.kind==='education').map(e=>({title:e.title,...e.resumeDetails}))};
}
/** @param {Profile} profile @param {Workspace} workspace */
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
/** @param {Partial<Variant>} input @param {Profile} profile @param {Workspace} workspace */
export function validateEditorDocument(input,profile,workspace,{formal=false,detached=false}={}){
  if(input?.previewOnly)fail('resume_example_not_savable');
  if(input?.workspaceId!==workspace.id)fail('resume_workspace_conflict');
  if(!input||input.schemaVersion!==1||!Array.isArray(input.experiences)||input.experiences.length>RESUME_SECTION_LIMITS.experiences||!Array.isArray(input.skills)||input.skills.length>RESUME_SKILL_LIMIT||!Array.isArray(input.certificates)||input.certificates.length>RESUME_SECTION_LIMITS.certificates)fail();
  const next=/** @type {Variant} */ (structuredClone(Object.fromEntries(['schemaVersion','revision','id','status','language','targetRole','summary','presentation','experiences','skills','certificates'].filter(k=>input[/** @type {keyof Variant} */(k)]!==undefined).map(k=>[k,input[/** @type {keyof Variant} */(k)]])))),facts=availableResumeFacts(profile),ids=/** @type {Set<string>} */(new Set()),bulletIds=/** @type {Set<string>} */(new Set());
  if(input.editorVersion!==undefined&&input.editorVersion!==2)fail();
  if(input.editorVersion===2){
    next.editorVersion=2;
    next.basics=editorBasics(input.basics);
    next.manualEntries=manualEntries(input.manualEntries);
  }
  if(typeof next.id!=='string'||!/^[-_a-zA-Z0-9]{1,100}$/.test(next.id)||!['zh','en'].includes(next.language))fail();
  for(const e of next.experiences){
    if(detached){
      if(typeof e.experienceId!=='string'||e.experienceId.length>100||ids.has(e.experienceId)||typeof e.title!=='string'||e.title.length>500||!['education','work','internship','project','campus','organization','competition','other'].includes(e.kind)||!Array.isArray(e.bullets)||e.bullets.length>100)fail();
      ids.add(e.experienceId);
      if(!validDetails(e.resumeDetails))fail();
      for(const b of e.bullets){if(typeof b.id!=='string'||b.id.length>100||bulletIds.has(b.id)||typeof b.text!=='string'||!b.text.trim()||b.text.length>10000||!Array.isArray(b.evidenceIds)||b.evidenceIds.length>100||b.evidenceIds.some(id=>typeof id!=='string'||id.length>100))fail();bulletIds.add(b.id);}
      continue;
    }
    const source=facts.find(f=>f.id===e.experienceId);
    if(!source||ids.has(e.experienceId)||e.title!==source.title||e.kind!==source.kind||!Array.isArray(e.bullets)||e.bullets.length>100)fail('resume_sources_changed');ids.add(e.experienceId);
    // Metadata is factual, not a free-form per-job rewrite.
    e.resumeDetails=structuredClone(profile.experiences.find(f=>f.id===source.id)?.resumeDetails??{});
    for(const b of e.bullets){
      if(typeof b.id!=='string'||b.id.length>100||bulletIds.has(b.id)||typeof b.text!=='string'||!b.text.trim()||b.text.length>10000||!Array.isArray(b.evidenceIds)||!b.evidenceIds.length||new Set(b.evidenceIds).size!==b.evidenceIds.length||b.evidenceIds.some(id=>!source.evidence.some(f=>f.id===id)))fail('resume_sources_changed');
      bulletIds.add(b.id);b.edited=b.text!==b.evidenceIds.map(id=>/** @type {Available["evidence"][number]} */ (source.evidence.find(f=>f.id===id)).text).join('；');
    }
  }
  next.experiences=next.experiences.map(e=>({experienceId:e.experienceId,title:e.title,kind:e.kind,resumeDetails:e.resumeDetails,bullets:e.bullets.map(b=>({id:b.id,text:b.text,evidenceIds:b.evidenceIds,edited:b.edited}))}));
  /** @template {{id:string}} T @param {{id:string}[]} items @param {T[]} source */
  const select=(items,source)=>{const seen=new Set();return items.map(i=>{const row=source.find(x=>x.id===i.id);if(!row||seen.has(i.id))fail('resume_sources_changed');seen.add(i.id);return structuredClone(row);});};
  if(detached){
    for(const rows of [next.skills,next.certificates]){const seen=new Set();for(const s of rows){if(!s||typeof s.id!=='string'||s.id.length>100||seen.has(s.id)||typeof s.name!=='string'||s.name.length>1000||Object.values(s).some(v=>!['string','boolean'].includes(typeof v)&&!Array.isArray(v)))fail();seen.add(s.id);}}
  }else{next.skills=select(next.skills,profile.skills.filter(s=>!s.supportLost)).map(s=>({id:s.id,name:s.name}));next.certificates=select(next.certificates,profile.certificates??[]);}
  if(typeof next.targetRole!=='string'||next.targetRole.length>TARGET_ROLE_LIMIT||typeof (next.summary??'')!=='string'||(next.summary??'').length>3000)fail();
  next.presentation=editorPresentation(/** @type {Record<string,unknown>} */(next.presentation??{}),ids,next.skills);
  // Formal versions capture shared data; later Profile edits never rewrite them.
  if(next.editorVersion!==2)next.basics=sharedResumeBasics(profile);next.jobJdText=workspace.scope==='general'?null:workspace.confirmed_job_text;
  if(formal&&!hasResumeContent(next))fail('resume_real_content_required');
  if(workspace.scope==='general')next.scope='general';
  next.workspaceId=workspace.id;next.profileSnapshotId=detached?(input.profileSnapshotId??null):resumeVariantSnapshotId(profile);const analysis=workspace.job?.session?.committedAnalysis;next.analysisId=detached?(input.analysisId??null):analysis&&!analysis.stale?analysis.analysisId:null;delete next.needsCheck;
  if(formal&&!detached){const errors=reviewVariantEdits(next,profile);if(errors.length)fail(errors[0]);}
  return next;
}
/** @param {Archive} saved @param {Profile} profile @param {Workspace} workspace */
export function copyHistoricalResume(saved,profile,workspace){
  if(saved.variantSnapshot)return structuredClone({...saved.variantSnapshot,id:randomUUID(),workspaceId:workspace.id,jobJdText:workspace.confirmed_job_text,status:'draft'});
  // Legacy archives have display content, not source IDs. Rebind only exact factual titles.
  const base=editorVariant(profile,{...workspace,variant:null}),available=availableResumeFacts(profile);
  const experiences=saved.content.experiences.map(e=>{const f=available.find(a=>a.title===e.title&&a.kind===e.kind);if(!f)fail('resume_sources_changed');return {...e,experienceId:f.id,bullets:e.bullets.map(b=>({id:randomUUID(),text:b.text,evidenceIds:f.evidence.map(x=>x.id),edited:true}))};});
  return {...base,...structuredClone(saved.content),experiences,skills:saved.content.skills.map(s=>{const f=profile.skills.find(x=>x.name===s.name);if(!f)fail('resume_sources_changed');return {id:f.id,name:f.name};})};
}
