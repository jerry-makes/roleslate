import {createHash,randomUUID} from 'node:crypto';
import {TARGET_ROLE_LIMIT} from './public/profile-fields.mjs';
import {emptyProfile} from './profile.mjs';
import {validateEditorDocument,copyHistoricalResume,sharedResumeBasics} from './resume-editor.mjs';
import {availableResumeFacts,resumeVariantSnapshotId} from './resume-variant.mjs';
import {selectedJobResumeMaterials} from './public/job-resume-experience-selection.mjs';
import {isSavedResumeMother,resumeHasDraft,resumeSignature} from './public/resume-document-state.mjs';
import {presentation} from './public/resume-layout.mjs';
import {hasJobResumeContent} from './public/resume-document-state.mjs';
import {starterReferenceResume} from './public/resume-example.mjs';
import {isResumePlaceholder} from './public/resume-avatar.mjs';
import {managedJobs} from './career-management.mjs';
import {optimizationContext,jobMaterialsContext} from './resume-optimization.mjs';
import {applyJobMaterialChoices} from './resume-job-materials.mjs';
import {reconcileResumeClaims,reintroducesRetiredQuantity} from './resume-fact-reconciliation.mjs';
import {appliedResumeChanges,resumeOptimizationChoices} from './public/resume-optimization-choices.mjs';

const fail=code=>{throw Error(code??'invalid_resume_library');};
export function independentDocument(value){
  const input=structuredClone(value);
  input.workspaceId=null;input.editorVersion=2;input.manualEntries??=[];input.basics??={};input.presentation=presentation(input.presentation);
  return validateEditorDocument(input,emptyProfile(),{id:null,scope:'general'},{detached:true});
}
export function blankResume(template='standard',photo){
  return independentDocument({schemaVersion:1,id:randomUUID(),revision:0,status:'draft',language:'zh',targetRole:'',basics:isResumePlaceholder(photo)?{}:{photo},experiences:[],skills:[],certificates:[],presentation:{template}});
}
function jobResumeFromSelectedExperience(profile,selection){
   const {education,experiences,skills}=selectedJobResumeMaterials(profile,availableResumeFacts(profile),selection);
   return {...blankResume(),profileSnapshotId:resumeVariantSnapshotId(profile),
     basics:sharedResumeBasics(profile,{education:education.map(e=>({id:e.id,title:e.title,...e.details}))}),
     experiences:experiences.map(e=>({experienceId:e.id,title:e.title,kind:e.kind,resumeDetails:e.details,
       bullets:e.evidence.map(f=>({id:randomUUID(),text:f.text,evidenceIds:[f.id],edited:false}))})),
     skills:skills.map(s=>({id:s.id,name:s.title}))
   };
}
const starterModes=['blank','reference'];
function starterDigest(document){
 const next=structuredClone(document);
 // A newly rendered sample receives new education IDs without changing its content.
 for(const row of next.basics?.education??[])delete row.id;
 return createHash('sha256').update(resumeSignature(next)).digest('hex');
}
function untouchedStarter(item,mode){
 const current=item.document;
 if(item.jobKeys.length||item.pendingJobKey||item.legacySource!==undefined||item.archiveSourceId||item.sourceResumeId||item.kind==='custom')return false;
 if(item.starterMode!==undefined){
   if(item.starterMode!==mode||item.starterEdited)return false;
   const digest=starterDigest(current);
   if(digest===item.starterDigest)return true;
   // The unsaved sample shows its reference text in the editor, while the
   // persisted shell remains blank until the user saves.
   return mode==='reference'&&!item.savedAt&&digest===starterDigest(blankResume(item.document.presentation.template,item.document.basics?.photo));
 }
 if(mode!=='blank'||item.savedAt)return false;
 return starterDigest(current)===starterDigest(blankResume(item.document.presentation.template,item.document.basics?.photo));
}
export function validateResumeLibrary(library){
  if(!library||library.schemaVersion!==1||!Array.isArray(library.items)||new Set(library.items.map(r=>r.id)).size!==library.items.length)fail();
  const optimization=p=>{if(!p||typeof p.id!=='string'||typeof p.sourceId!=='string'||!Number.isSafeInteger(p.sourceRevision)||!Number.isSafeInteger(p.profileRevision)||typeof p.jobKey!=='string'||typeof p.fingerprint!=='string'||!Array.isArray(p.suggestions)||!Number.isFinite(Date.parse(p.createdAt)))fail();for(const s of p.suggestions)if(['experienceId','bulletId','title','text','after'].some(k=>typeof s[k]!=='string'))fail();if(p.edits!==undefined&&(!Array.isArray(p.edits)||new Set(p.edits.map(e=>e.bulletId)).size!==p.edits.length||p.edits.some(e=>typeof e.text!=='string'||!p.suggestions.some(s=>s.bulletId===e.bulletId))))fail();if(p.appliedChanges!==undefined&&(!Array.isArray(p.appliedChanges)||new Set(p.appliedChanges.map(change=>change.id)).size!==p.appliedChanges.length||p.appliedChanges.some(change=>!['replacement','correction','rewrite','manual'].includes(change.kind)||['id','title','before','after'].some(k=>typeof change[k]!=='string')||change.before===change.after||change.sourceTitle!==undefined&&typeof change.sourceTitle!=='string'||change.includesCorrection!==undefined&&change.includesCorrection!==true)))fail();for(const name of ['sourceVersionRevision','savedVersionRevision'])if(p[name]!==undefined&&(!Number.isSafeInteger(p[name])||p[name]<1))fail();if(p.assessment!==undefined){for(const key of ['strengths','gaps'])if(!Array.isArray(p.assessment[key])||p.assessment[key].some(x=>typeof x.text!=='string'))fail();}};
  if(library.optimizations!==undefined){if(!Array.isArray(library.optimizations))fail();library.optimizations.forEach(optimization);}
  for(const r of library.items){
    if((r.starterMode!==undefined||r.starterDigest!==undefined)&&(!starterModes.includes(r.starterMode)||!(/^[0-9a-f]{64}$/).test(r.starterDigest)))fail();
    if(r.starterEdited!==undefined&&(!r.starterMode||r.starterEdited!==true))fail();
    if(r.kind!==undefined&&!['base','custom'].includes(r.kind))fail();
    if(r.targetDirection!==undefined&&(typeof r.targetDirection!=='string'||r.targetDirection.length>TARGET_ROLE_LIMIT))fail();
    if(r.optimization){optimization(r.optimization);if(!Array.isArray(r.optimization.acceptedIds)||r.optimization.acceptedIds.some(id=>!r.optimization.suggestions.some(s=>s.bulletId===id)))fail();}
    if(r.archiveSourceId!==undefined&&(typeof r.archiveSourceId!=='string'||!/^[-_a-zA-Z0-9]{1,100}$/.test(r.archiveSourceId)))fail();
    if(typeof r.id!=='string'||!/^[-_a-zA-Z0-9]{1,100}$/.test(r.id)||typeof r.name!=='string'||!r.name.trim()||r.name.length>200||!Number.isSafeInteger(r.revision)||r.revision<1||!Number.isFinite(Date.parse(r.updatedAt))||!Array.isArray(r.jobKeys)||r.jobKeys.some(k=>typeof k!=='string'||k.length>110))fail();
    independentDocument(r.document);
    if(r.versions!==undefined){if(!Array.isArray(r.versions)||new Set(r.versions.map(v=>v.id)).size!==r.versions.length)fail();for(const v of r.versions){if(typeof v.id!=='string'||!/^[-_a-zA-Z0-9]{1,100}$/.test(v.id)||!Number.isSafeInteger(v.revision)||v.revision<1||!Number.isFinite(Date.parse(v.savedAt)))fail();independentDocument(v.document);}}
    if(r.pendingJobKey!==undefined&&(r.savedAt||r.jobKeys.length||typeof r.pendingJobKey!=='string'||!/^[ow]:[-_a-zA-Z0-9]{1,108}$/.test(r.pendingJobKey)))fail();
    if(r.draft){if(!Number.isSafeInteger(r.draft.revision)||r.draft.revision<1||r.draft.baseRevision!==r.revision)fail();independentDocument(r.draft.document);}
  }return library;
}
const version=item=>({id:randomUUID(),revision:item.revision,savedAt:item.savedAt,document:structuredClone(item.document)});
const record=(name,document,now,extra={})=>{const item={id:randomUUID(),name,document:independentDocument(document),revision:1,jobKeys:[],createdAt:now,updatedAt:now,savedAt:null,draft:null,...extra};if(item.savedAt)item.versions=[version(item)];return item;};
function captureOptimization(proposal,before,prior,result){
  proposal.savedVersionId=result.id;
  proposal.savedVersionRevision=result.revision;
  if(prior?.document&&resumeSignature(prior.document)===resumeSignature(before)){
    proposal.sourceVersionId=prior.id;
    proposal.sourceVersionRevision=prior.revision;
  }
  proposal.appliedChanges=appliedResumeChanges(before,result.document,proposal);
}
const title=value=>{if(typeof value!=='string'||!value.trim()||value.trim().length>200)fail('resume_name_required');return value.trim();};
// Additive copies only: the legacy editors, archives and Application snapshots stay intact.
export function initializeResumes(state,now=new Date().toISOString()){
  if(state.resumeLibrary)return state.resumeLibrary;
  const items=[],general=state.career?.generalResume;
  for(const w of [{id:null,scope:'general',...general},...state.workspaces]){
    const value=w.resumeEditorDraft?.document??w.variant;if(!value)continue;
    const r=record(w.id===null?'通用简历':w.title+'简历',w.variant??blankResume(),now,{legacySource:w.id??'general',savedAt:['saved','reviewed'].includes(w.variant?.status)?now:null,jobKeys:w.id?['w:'+w.id]:[]});
    if(w.resumeEditorDraft)r.draft={revision:1,baseRevision:1,document:independentDocument(w.resumeEditorDraft.document),updatedAt:now};
    items.push(r);
  }
  if(!items.length)items.push(record('通用简历',blankResume(),now));
  return validateResumeLibrary({schemaVersion:1,items});
}
// A workspace can acquire an opportunity key after a résumé has already been saved.
function resumeJobIndex(jobs){
  const index=new Map(jobs.map(job=>[job.key,job]));
  const aliases=new Map();
  for(const job of jobs){
    const w=job.workspace;
    if(!w)continue;
    for(const alias of ['w:'+w.id,w.origin_opportunity_id&&'o:'+w.origin_opportunity_id]){
      if(!alias||index.has(alias))continue;
      aliases.set(alias,aliases.has(alias)?null:job);
    }
  }
  for(const [alias,job] of aliases)if(job)index.set(alias,job);
  return index;
}

function resumeJobLinks(state,index){
  const links=new Map([...index.values()].map(job=>[job.key,{items:[],hasLinkedResume:false}]));
  for(const item of state.resumeLibrary?.items??[]){
    const keys=new Set(item.jobKeys.map(key=>index.get(key)?.key));
    for(const key of keys){
      const entry=links.get(key);
      if(!entry)continue;
      entry.items.push(item);
      if(item.savedAt)entry.hasLinkedResume=true;
    }
  }
  const archivedIds=new Set(state.career?.resumes?.map(item=>item.id));
  for(const item of state.career?.resumeLinks??[]){
    const entry=links.get(index.get('w:'+item.workspaceId)?.key);
    if(entry&&archivedIds.has(item.resumeId))entry.hasLinkedResume=true;
  }
  return links;
}

export function jobsWithResumeStatus(state){
  const jobs=managedJobs(state),links=resumeJobLinks(state,resumeJobIndex(jobs));
  return jobs.map(job=>({...job,hasLinkedResume:links.get(job.key).hasLinkedResume}));
}

export function resumeJobOptions(state){
  const jobs=managedJobs(state),aliases=new Map();
  for(const [key,job] of resumeJobIndex(jobs)){
    if(key===job.key)continue;
    if(!aliases.has(job.key))aliases.set(job.key,[]);
    aliases.get(job.key).push(key);
  }
  return jobs.map(job=>({key:job.key,title:job.title,company:job.company,workspaceId:job.workspace?.id??null,aliases:aliases.get(job.key)??[]}));
}

function resumeJob(state,key){
  const index=resumeJobIndex(managedJobs(state)),job=index.get(key);
  if(!job)fail('resume_job_not_found');
  return {job,index,links:resumeJobLinks(state,index).get(job.key)};
}

const jobDraft=(rows,target)=>rows.find(row=>row.kind==='custom'&&target.index.get(row.pendingJobKey)?.key===target.job.key);

export function readResumeJobEntry(state,key,{includeAvailable=false}={}){
  const target=resumeJob(state,key),{job,links}=target,rows=state.resumeLibrary?.items??[];
  return {
    key:job.key,title:job.title,company:job.company,hasLinkedResume:links.hasLinkedResume,
    pendingResumeId:jobDraft(rows,target)?.id??null,
    items:links.items.map(item=>({id:item.id,name:item.name,savedAt:item.savedAt,kind:item.kind??'base',hasDraft:resumeHasDraft(item)})),
    ...(includeAvailable?{available:rows.filter(item=>item.savedAt&&!item.pendingJobKey&&(item.kind!=='custom'||links.items.includes(item))).map(({id,name,revision,jobKeys,savedAt})=>({id,name,revision,jobKeys,savedAt}))}:{})
  };
}

function jobVariantDocument(state,source,job){
  const document={...structuredClone(source.document),id:randomUUID(),revision:0,status:'draft'};
  const facts=reconcileResumeClaims(state,document,resumeOptimizationChoices(document),job);
  if(facts.conflicts.length)fail('resume_fact_conflict');
  const corrections=new Map(facts.rows.map(row=>[row.bulletId,row]));
  for(const entry of document.manualEntries){
    const correction=corrections.get('manual:'+entry.id);
    if(correction?.correctedText)entry.body=correction.correctedText;
  }
  for(const entry of document.experiences)for(const bullet of entry.bullets){
    const correction=corrections.get(bullet.id);
    if(correction?.correctedText){bullet.text=correction.correctedText;bullet.edited=true;}
    if(correction?.currentEvidenceIds)bullet.evidenceIds=correction.currentEvidenceIds;
  }
  return document;
}

export function editIndependentResume(state,input,now=new Date().toISOString()){
  const library=structuredClone(state.resumeLibrary??(input.operation==='from_archive'?initializeResumes(state,now):{schemaVersion:1,items:[]}));
  if(input.operation==='from_archive'){
    const saved=state.career?.resumes.find(r=>r.id===input.archiveId);if(!saved)fail('resume_not_found');const existing=library.items.find(r=>r.archiveSourceId===saved.id);if(existing)return{library,item:existing};
    const workspace=state.workspaces.find(w=>w.id===saved.workspaceId)??{id:null,scope:'general',confirmed_job_text:''},document=copyHistoricalResume(saved,state.profile,workspace),item=record((saved.name.slice(0,180)+' · 编辑副本'),document,now,{savedAt:now,archiveSourceId:saved.id});library.items.push(item);return{library:validateResumeLibrary(library),item};
  }

  if(input.operation==='initialize')return {library:initializeResumes(state,now),item:null};
  const old=library.items.find(r=>r.id===input.id);
  if(!['create','save_as'].includes(input.operation)&&!old)fail('resume_not_found');
  const saveDocument=input.operation==='save'&&input.confirmed===true?independentDocument(input.document):null;
  const unchanged=!!(saveDocument&&old?.savedAt&&resumeSignature(saveDocument)===resumeSignature(old.document));
  if(old&&input.expectedRevision!==old.revision){
    if(unchanged&&!old.draft&&Number.isSafeInteger(input.expectedDraftRevision)&&input.expectedDraftRevision>=0&&input.expectedRevision===old.revision-1&&old.document.revision===old.revision)return {library,item:old};
    fail('resume_revision_conflict');
  }
  let item;
  if(['apply_job_materials','reject_job_materials'].includes(input.operation)){
    const proposal=library.optimizations?.find(p=>p.id===input.proposalId&&p.mode==='job_materials'&&!p.pending&&p.sourceId===old.id&&p.jobKey===input.jobKey);
    if(!proposal)fail('resume_optimization_not_found');
    if(proposal.savedAt||proposal.declinedAt)fail('resume_optimization_already_used');
    if(input.operation==='reject_job_materials'){proposal.declinedAt=now;return {library:validateResumeLibrary(library),item:old};}
    const context=jobMaterialsContext(state,old.id,proposal.jobKey);
    if(!context.materials.exclusive)fail('resume_job_scope_required');
    if(context.materials.hasDraft)fail('resume_job_unsaved_draft');
    if(context.facts.conflicts.length)fail('resume_fact_conflict');
    if(context.fingerprint!==proposal.fingerprint)fail('resume_optimization_stale');
    const before=old.document,document=independentDocument(applyJobMaterialChoices(context,proposal,input.replacementIds,input.rewriteIds));
    item=old;item.versions??=[version(item)];const prior=item.versions.at(-1);
    item.revision++;item.document={...document,revision:item.revision};
    item.savedAt=now;item.updatedAt=now;item.draft=null;item.versions.push(version(item));
    proposal.appliedTo=item.id;proposal.savedAt=now;
    proposal.acceptedReplacementIds=[...input.replacementIds];proposal.acceptedIds=[...input.rewriteIds];
    captureOptimization(proposal,before,prior,item.versions.at(-1));
  }else if(input.operation==='customize'){
    const proposal=library.optimizations?.find(p=>p.id===input.proposalId&&p.mode!=='job_materials'&&!p.pending&&p.sourceId===old.id);
    if(!proposal)fail('resume_optimization_not_found');
    if(proposal.appliedTo){const copy=library.items.find(r=>r.id===proposal.appliedTo);if(copy)return {library,item:copy};fail('resume_optimization_already_used');}
    const context=optimizationContext(state,old.id,proposal.jobKey);
    if(context.facts.conflicts.length)fail('resume_fact_conflict');
    if(context.fingerprint!==proposal.fingerprint)fail('resume_optimization_stale');
    if(!Array.isArray(input.acceptedIds)||new Set(input.acceptedIds).size!==input.acceptedIds.length||input.acceptedIds.some(id=>!proposal.suggestions.some(s=>s.bulletId===id)))fail('invalid_resume_library');
    const edits=input.edits??[];
    if(!Array.isArray(edits)||new Set(edits.map(e=>e?.bulletId)).size!==edits.length||edits.some(e=>!e||typeof e.text!=='string'||!input.acceptedIds.includes(e.bulletId)))fail('invalid_resume_library');
    const document=structuredClone(old.document);
    const currentClaims=new Map(context.facts.rows.map(row=>[row.bulletId,row]));
    for(const s of proposal.suggestions){
      const claim=currentClaims.get(s.bulletId),accepted=input.acceptedIds.includes(s.bulletId);
      if(!accepted&&!claim?.correctedText&&!claim?.currentEvidenceIds)continue;
      const text=accepted?(edits.find(e=>e.bulletId===s.bulletId)?.text??s.after):(claim.correctedText??s.text);
      if(claim?.correctedText&&reintroducesRetiredQuantity(text,claim.text,claim.correctedText))fail('resume_fact_correction_required');
      if(s.entryType==='manual'){const e=document.manualEntries.find(e=>e.id===s.experienceId);if(!e||e.body!==s.text)fail('resume_optimization_stale');e.body=text;}
      else{const e=document.experiences.find(e=>e.experienceId===s.experienceId),b=e?.bullets.find(b=>b.id===s.bulletId);if(!b||b.text!==s.text)fail('resume_optimization_stale');if(text.trim()){b.text=text;b.edited=true;if(claim?.currentEvidenceIds)b.evidenceIds=claim.currentEvidenceIds;}else e.bullets=e.bullets.filter(row=>row.id!==s.bulletId);}
    }
    item=record(title(input.name),document,now,{savedAt:now,kind:'custom',sourceResumeId:old.id,sourceResumeName:old.name,targetDirection:old.targetDirection??old.document.targetRole??'',jobKeys:[proposal.jobKey]});
    proposal.appliedTo=item.id;proposal.acceptedIds=[...input.acceptedIds];proposal.edits=structuredClone(edits);proposal.savedAt=now;
    captureOptimization(proposal,old.document,old.versions?.at(-1),item.versions.at(-1));
    item.optimization=structuredClone(proposal);
    library.items.push(item);
  }else if(input.operation==='describe'){
    if(typeof input.targetDirection!=='string'||input.targetDirection.length>TARGET_ROLE_LIMIT)fail('invalid_resume_library');item=old;item.targetDirection=input.targetDirection.trim();item.revision++;if(item.draft)item.draft.baseRevision=item.revision;item.updatedAt=now;
  }else if(input.operation==='from_version'){
    const saved=old.versions?.find(v=>v.id===input.versionId);if(!saved)fail('resume_version_not_found');
    item=record(title(input.name??old.name.slice(0,170)+' · v'+saved.revision+' 副本'),saved.document,now,{savedAt:now});library.items.push(item);
  }else if(['create','save_as','duplicate'].includes(input.operation)){
    const requestedJobKey=input.operation==='create'?input.jobKey:input.operation==='save_as'?old?.pendingJobKey:undefined;
    const target=requestedJobKey===undefined?null:resumeJob(state,requestedJobKey);
    const pendingJobKey=target?.job.key;
    if(input.operation==='create'&&target){
      if(input.additionalForJob!==true&&target.links.hasLinkedResume){
        const item=target.links.items.find(row=>row.savedAt)??null;
        return {library,item,reused:true,linkedJobKey:pendingJobKey};
      }
      const existing=jobDraft(library.items,target);
      if(existing)return {library,item:existing,reused:true};
      const mode=input.jobStart??'copy',source=library.items.find(row=>row.id===input.sourceResumeId);
      if(!['copy','experience','blank'].includes(mode))fail();
      if(mode==='copy'){
        if(input.jobStart? !source?.savedAt : !isSavedResumeMother(source))fail('resume_mother_required');
        if(source.revision!==input.expectedSourceRevision)fail('resume_mother_changed');
      }else if(input.sourceResumeId!==undefined||input.expectedSourceRevision!==undefined)fail();
      const metadata=mode==='copy'?{sourceResumeId:source.id,sourceResumeName:source.name,targetDirection:source.targetDirection??source.document.targetRole??''}:{};
      if(mode!=='experience'&&input.experienceSelection!==undefined)fail();
      const document=mode==='copy'?jobVariantDocument(state,source,target.job):mode==='experience'?jobResumeFromSelectedExperience(state.profile,input.experienceSelection):blankResume();
      if(mode!=='copy')document.targetRole=target.job.title.slice(0,TARGET_ROLE_LIMIT);
      item=record(title(input.name),document,now,{kind:'custom',pendingJobKey,...metadata});
      library.items.push(item);
      return {library:validateResumeLibrary(library),item};
    }
    const name=title(input.name);
    const mode=input.startMode??'blank';
    if(input.operation==='create'&&!starterModes.includes(mode))fail();
    const starter=input.operation==='create'&&pendingJobKey===undefined;
    if(starter){
      // Before starting mode was stored server-side, the reference choice
      // lived in this browser. Recover it only for verified empty old shells.
      const hinted=new Set(Array.isArray(input.legacyReferenceIds)?input.legacyReferenceIds:[]);
      for(const row of library.items){
        if(!row.starterMode&&hinted.has(row.id)&&untouchedStarter(row,'blank')){
          row.starterMode='reference';
          row.starterDigest=starterDigest(independentDocument(starterReferenceResume(row.document)));
        }
      }
      const existing=library.items.find(row=>untouchedStarter(row,mode));
      if(existing)return {library,item:existing,reused:true};
    }
    const document=input.operation==='create'?blankResume(input.template,state.profile?.personalInformation?.photo):input.operation==='duplicate'?old.document:input.document;
    const meta=input.operation==='create'
      ?{kind:'base',starterMode:mode,starterDigest:starterDigest(mode==='reference'?independentDocument(starterReferenceResume(document)):document)}
      :old?.kind==='custom'?{kind:'custom',sourceResumeId:old.sourceResumeId,sourceResumeName:old.sourceResumeName,targetDirection:old.targetDirection}:{};
    item=record(name,document,now,{...meta,...(pendingJobKey===undefined?{}:{jobKeys:[pendingJobKey]})});
    if(input.operation==='save_as'&&pendingJobKey!==undefined){
      if(!hasJobResumeContent(item.document))fail('resume_job_content_required');
      delete old.pendingJobKey;
      old.revision++;
      if(old.draft)old.draft.baseRevision=old.revision;
      old.updatedAt=now;
      if(old.starterMode)old.starterEdited=true;
    }
    if(input.operation!=='create')item.savedAt=now;
    if(item.savedAt)item.versions=[version(item)];
    if(input.operation==='duplicate'&&input.copyBindings===true)item.jobKeys=[...old.jobKeys];
    library.items.push(item);
  }else if(['delete','delete_draft'].includes(input.operation)){
    if(input.confirmed!==true)fail('resume_delete_confirmation_required');
    if(input.operation==='delete_draft'&&(old.savedAt||input.expectedDraftRevision!==(old.draft?.revision??0)))fail('resume_draft_conflict');
    library.items=library.items.filter(r=>r.id!==old.id);item=null;
  }else if(['draft','discard','save','rename','bind'].includes(input.operation)){
    item=old;
    if(['draft','discard','save'].includes(input.operation)&&input.expectedDraftRevision!==(old.draft?.revision??0))fail('resume_draft_conflict');
    if(input.operation==='draft')item.draft={revision:(old.draft?.revision??0)+1,baseRevision:old.revision,document:independentDocument(input.document),updatedAt:now};
    if(input.operation==='discard')item.draft=null;
    if(input.operation==='save'){
      if(input.confirmed!==true)fail('resume_overwrite_confirmation_required');
      if(input.alsoSaveGeneral!==undefined&&typeof input.alsoSaveGeneral!=='boolean')fail();
      if(input.alsoSaveGeneral===true&&(!item.pendingJobKey||item.kind!=='custom'||item.savedAt))fail('resume_general_copy_not_available');
      if(item.pendingJobKey){
        if(!hasJobResumeContent(saveDocument))fail('resume_job_content_required');
        const job=resumeJobIndex(managedJobs(state)).get(item.pendingJobKey);
        if(!job)fail('resume_job_not_found');
        item.jobKeys=[job.key];
        delete item.pendingJobKey;
      }
      // Additive snapshots. An old library is not rewritten merely by being read.
      if(unchanged){item.draft=null;return {library,item};}
      item.versions??=item.savedAt?[version(item)]:[];
      if(item.starterMode&&starterDigest(saveDocument)!==item.starterDigest)item.starterEdited=true;
      item.document=saveDocument;item.draft=null;item.savedAt=now;item.revision++;item.document.revision=item.revision;
      item.versions.push(version(item));
      if(input.alsoSaveGeneral===true){
        const general={...structuredClone(saveDocument),id:randomUUID(),revision:1};
        library.items.push(record(item.name.replace(/ · 岗位简历$/u,'').slice(0,187)+' · 通用简历',general,now,{savedAt:now,kind:'base'}));
      }
    }
    if(input.operation==='rename'){item.name=title(input.name);item.revision++;}
    if(input.operation==='bind'){
      if(item.pendingJobKey)fail('resume_save_first_for_job');
      const jobs=managedJobs(state);if(!Array.isArray(input.jobKeys)||new Set(input.jobKeys).size!==input.jobKeys.length||input.jobKeys.some(k=>!jobs.some(j=>j.key===k)&&!old.jobKeys.includes(k)))fail('resume_job_not_found');
      item.jobKeys=[...input.jobKeys];item.revision++;
    }
    if(item.draft)item.draft.baseRevision=item.revision;
    item.updatedAt=now;
  }else fail();
  return {library:validateResumeLibrary(library),item};
}
