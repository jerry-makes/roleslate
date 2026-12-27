// @ts-check
/**
 * @typedef {import('./independent-resume-contract').ResumeDoc} Doc
 * @typedef {import('./independent-resume-contract').Library} Library
 * @typedef {import('./independent-resume-contract').Entry} Entry
 * @typedef {import('./independent-resume-contract').LibraryState} State
 * @typedef {import('./independent-resume-contract').Version} Version
 * @typedef {import('./independent-resume-contract').Correction} Correction
 * @typedef {import('../ui/src/resume-library-contract').StoredOptimization} Optimization
 */
import {checkResumeLibrary,isStarterMode} from './resume-library-validation.mjs';
import {saveRevision,draftMatches} from './resume-save-revision.mjs';
import {archiveSource,savedVersionSource} from './resume-restore-source.mjs';
import {createHash,randomUUID} from 'node:crypto';
import {TARGET_ROLE_LIMIT} from './public/profile-fields.mjs';
import {emptyProfile} from './profile.mjs';
import {validateEditorDocument,copyHistoricalResume,sharedResumeBasics} from './resume-editor.mjs';
import {availableResumeFacts,resumeVariantSnapshotId} from './resume-variant.mjs';
import {selectedJobResumeMaterials} from './public/job-resume-experience-selection.mjs';
import {isSavedResumeMother,resumeSignature} from './public/resume-document-state.mjs';
import {presentation} from './public/resume-layout.mjs';
import {hasJobResumeContent} from './public/resume-document-state.mjs';
import {starterReferenceResume} from './public/resume-example.mjs';
import {isResumePlaceholder} from './public/resume-avatar.mjs';
import {managedJobs} from './career-management.mjs';
import {jobDraft,resumeJob,resumeJobIndex} from './resume-job-index.mjs';
export {resumeJobOptions,jobsWithResumeStatus,readResumeJobEntry} from './resume-job-index.mjs';
import {optimizationContext,jobMaterialsContext} from './resume-optimization.mjs';
import {applyJobMaterialChoices} from './resume-job-materials.mjs';
import {reconcileResumeClaims,reintroducesRetiredQuantity} from './resume-fact-reconciliation.mjs';
import {appliedResumeChanges,resumeOptimizationChoices} from './public/resume-optimization-choices.mjs';

/** @type {(code?:string)=>never} */
const fail=code=>{throw Error(code??'invalid_resume_library');};
/** @param {unknown} value @returns {Doc} */
export function independentDocument(value){
  const input=/** @type {Partial<Doc> & {workspaceId?: null; editorVersion?: number}} */(structuredClone(value));
  input.workspaceId=null;input.editorVersion=2;input.manualEntries??=[];input.basics??={};input.presentation=presentation(input.presentation);
  return /** @type {Doc} */(validateEditorDocument(input,emptyProfile(),{id:null,scope:'general'},{detached:true}));
}
/** @param {string} [template] @param {string} [photo] */
export function blankResume(template='standard',photo){
  return independentDocument({schemaVersion:1,id:randomUUID(),revision:0,status:'draft',language:'zh',targetRole:'',basics:isResumePlaceholder(photo)?{}:{photo},experiences:[],skills:[],certificates:[],presentation:{template}});
}
/** @param {State['profile']} profile @param {import('./independent-resume-contract').Mutation['experienceSelection']} selection */
function jobResumeFromSelectedExperience(profile,selection){
   const {education,experiences,skills}=
     selectedJobResumeMaterials(profile,availableResumeFacts(profile),selection);
   return {...blankResume(),profileSnapshotId:resumeVariantSnapshotId(profile),
     basics:sharedResumeBasics(profile,{education:education.map(e=>({id:e.id,title:e.title,...e.details}))}),
     experiences:experiences.map(e=>({experienceId:e.id,title:e.title,kind:e.kind,resumeDetails:e.details,
       bullets:e.evidence.map(f=>({id:randomUUID(),text:f.text,evidenceIds:[f.id],edited:false}))})),
     skills:skills.map(s=>({id:s.id,name:s.title}))
   };
}
/** @param {Doc} document */
function starterDigest(document){
 const next=structuredClone(document);
 // A newly rendered sample receives new education IDs without changing its content.
 for(const row of next.basics?.education??[])delete row.id;
 return createHash('sha256').update(resumeSignature(next)).digest('hex');
}
/** @param {Entry} item @param {Entry['starterMode']} mode */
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
/** @param {Library} library */
export function validateResumeLibrary(library){
  return checkResumeLibrary(library,independentDocument);
}
/** @param {Entry} item @returns {Version} */
const version=item=>({id:randomUUID(),revision:item.revision,savedAt:/** @type {string} */(item.savedAt),document:structuredClone(item.document)});
/** @param {string} name @param {unknown} document @param {string} now @param {Partial<Entry>} [extra] @returns {Entry} */
const record=(name,document,now,extra={})=>{
  /** @type {Entry} */
  const item={id:randomUUID(),name,document:independentDocument(document),revision:1,jobKeys:[],createdAt:now,updatedAt:now,savedAt:null,draft:null,...extra};if(item.savedAt)item.versions=[version(item)];return item;};
/** @param {Optimization} proposal @param {Doc} before @param {Version|undefined} prior @param {Version} result */
function captureOptimization(proposal,before,prior,result){
  proposal.savedVersionId=result.id;
  proposal.savedVersionRevision=result.revision;
  if(prior?.document&&resumeSignature(prior.document)===resumeSignature(before)){
    proposal.sourceVersionId=prior.id;
    proposal.sourceVersionRevision=prior.revision;
  }
  proposal.appliedChanges=/** @type {Optimization['appliedChanges']} */(appliedResumeChanges(before,result.document,proposal));
}
/** @param {unknown} value */
const title=value=>{if(typeof value!=='string'||!value.trim()||value.trim().length>200)fail('resume_name_required');return value.trim();};
// Additive copies only: the legacy editors, archives and Application snapshots stay intact.
/** @param {State} state */
export function initializeResumes(state,now=new Date().toISOString()){
  if(state.resumeLibrary)return state.resumeLibrary;
  const items=[],general=state.career?.generalResume;
  for(const w of [{id:null,scope:'general',...general},...state.workspaces]){
    const value=w.resumeEditorDraft?.document??w.variant;if(!value)continue;
    const r=record(w.id===null?'通用简历':w.title+'简历',w.variant??blankResume(),now,{legacySource:w.id??'general',savedAt:['saved','reviewed'].includes(/** @type {string} */(w.variant?.status))?now:null,jobKeys:w.id?['w:'+w.id]:[]});
    if(w.resumeEditorDraft)r.draft={revision:1,baseRevision:1,document:independentDocument(w.resumeEditorDraft.document),updatedAt:now};
    items.push(r);
  }
  if(!items.length)items.push(record('通用简历',blankResume(),now));
  return validateResumeLibrary({schemaVersion:1,items});
}
/** @param {State} state @param {Entry} source @param {ReturnType<typeof managedJobs>[number]} job */
function jobVariantDocument(state,source,job){
  const document={...structuredClone(source.document),id:randomUUID(),revision:0,status:'draft'};
  const facts=reconcileResumeClaims(state,document,resumeOptimizationChoices(document),job);
  if(facts.conflicts.length)fail('resume_fact_conflict');
  /** @type {Map<string,Correction>} */
  const corrections=new Map(facts.rows.map(/** @param {Correction} row */ row=>[row.bulletId,row]));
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

/** @param {State} state @param {import('./independent-resume-contract').Mutation} input */
export function editIndependentResume(state,input,now=new Date().toISOString()){
  /** @type {Library} */
  const library=structuredClone(state.resumeLibrary??(input.operation==='from_archive'?initializeResumes(state,now):{schemaVersion:1,items:[]}));
  if(input.operation==='from_archive'){
    const origin=archiveSource(state,library.items,input);
    if(origin.existing)return {library,item:origin.existing};
    const document=copyHistoricalResume(/** @type {typeof origin.saved & import("./resume-editor-contract").LegacyArchive} */ (origin.saved),state.profile,origin.workspace);
    const item=record(origin.name,document,now,{savedAt:now,archiveSourceId:origin.saved.id});
    library.items.push(item);
    return {library:validateResumeLibrary(library),item};
  }

  if(input.operation==='initialize')return {library:initializeResumes(state,now),item:null};
  // An absent source is valid only for the guarded create/save-as paths below.
  const old=/** @type {Entry} */(library.items.find(r=>r.id===input.id));
  if(!['create','save_as'].includes(input.operation)&&!old)fail('resume_not_found');
  const saveDocument=input.operation==='save'&&input.confirmed===true?independentDocument(input.document):null;
  const unchanged=!!(saveDocument&&old?.savedAt&&resumeSignature(saveDocument)===resumeSignature(old.document));
  if(old){
    const revision=saveRevision(old,input,unchanged);
    if(revision==='replay')return {library,item:old};
    if(revision==='conflict')fail('resume_revision_conflict');
  }
  /** @type {Entry|null} */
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
    proposal.acceptedReplacementIds=[.../** @type {string[]} */(input.replacementIds)];proposal.acceptedIds=[.../** @type {string[]} */(input.rewriteIds)];
    captureOptimization(proposal,before,prior,/** @type {Version} */((/** @type {Version[]} */(item.versions)).at(-1)));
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
    /** @type {Map<string,Correction>} */
    const currentClaims=new Map(context.facts.rows.map(/** @param {Correction} row */ row=>[row.bulletId,row]));
    for(const s of proposal.suggestions){
      const claim=currentClaims.get(s.bulletId),accepted=input.acceptedIds.includes(s.bulletId);
      if(!accepted&&!claim?.correctedText&&!claim?.currentEvidenceIds)continue;
      const text=accepted?(edits.find(e=>e.bulletId===s.bulletId)?.text??s.after):((/** @type {Correction} */(claim)).correctedText??s.text);
      if(claim?.correctedText&&reintroducesRetiredQuantity(text,claim.text,claim.correctedText))fail('resume_fact_correction_required');
      if(s.entryType==='manual'){const e=document.manualEntries.find(e=>e.id===s.experienceId);if(!e||e.body!==s.text)fail('resume_optimization_stale');e.body=text;}
      else{const e=/** @type {Doc['experiences'][number]} */(document.experiences.find(e=>e.experienceId===s.experienceId)),b=e?.bullets.find(b=>b.id===s.bulletId);if(!b||b.text!==s.text)fail('resume_optimization_stale');if(text.trim()){b.text=text;b.edited=true;if(claim?.currentEvidenceIds)b.evidenceIds=claim.currentEvidenceIds;}else e.bullets=e.bullets.filter(row=>row.id!==s.bulletId);}
    }
    item=record(title(input.name),document,now,{savedAt:now,kind:'custom',sourceResumeId:old.id,sourceResumeName:old.name,targetDirection:old.targetDirection??old.document.targetRole??'',jobKeys:[proposal.jobKey]});
    proposal.appliedTo=item.id;proposal.acceptedIds=[...input.acceptedIds];proposal.edits=structuredClone(edits);proposal.savedAt=now;
    captureOptimization(proposal,old.document,old.versions?.at(-1),/** @type {Version} */((/** @type {Version[]} */(item.versions)).at(-1)));
    item.optimization=/** @type {Entry['optimization']} */(structuredClone(proposal));
    library.items.push(item);
  }else if(input.operation==='describe'){
    if(typeof input.targetDirection!=='string'||input.targetDirection.length>TARGET_ROLE_LIMIT)fail('invalid_resume_library');item=old;item.targetDirection=input.targetDirection.trim();item.revision++;if(item.draft)item.draft.baseRevision=item.revision;item.updatedAt=now;
  }else if(input.operation==='from_version'){
    const snapshot=savedVersionSource(old,input);
    item=record(title(snapshot.name),snapshot.document,now,{savedAt:now});
    library.items.push(item);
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
      const mode=input.jobStart??'copy',source=/** @type {Entry} */(library.items.find(row=>row.id===input.sourceResumeId));
      if(!['copy','experience','blank'].includes(mode))fail();
      if(mode==='copy'){
        if(input.jobStart? !source?.savedAt : !isSavedResumeMother(source))fail('resume_mother_required');
        if(source.revision!==input.expectedSourceRevision)fail('resume_mother_changed');
      }else if(input.sourceResumeId!==undefined||input.expectedSourceRevision!==undefined)fail();
      const metadata=mode==='copy'?{sourceResumeId:source.id,sourceResumeName:source.name,targetDirection:source.targetDirection??source.document.targetRole??''}:{};
      if(mode!=='experience'&&input.experienceSelection!==undefined)fail();
      const document=mode==='copy'?jobVariantDocument(state,source,target.job):mode==='experience'?jobResumeFromSelectedExperience(state.profile,input.experienceSelection):blankResume();
      if(mode!=='copy')document.targetRole=(/** @type {string} */(target.job.title)).slice(0,TARGET_ROLE_LIMIT);
      item=record(title(input.name),document,now,{kind:'custom',pendingJobKey,...metadata});
      library.items.push(item);
      return {library:validateResumeLibrary(library),item};
    }
    const name=title(input.name);
    const mode=input.startMode??'blank';
    if(input.operation==='create'&&!isStarterMode(mode))fail();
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
    /** @type {Partial<Entry>} */
    const meta=input.operation==='create'
      ?{kind:'base',starterMode:mode,starterDigest:starterDigest(mode==='reference'?independentDocument(starterReferenceResume(/** @type {Doc} */(document))):/** @type {Doc} */(document))}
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
    if(input.operation==='delete_draft'&&(old.savedAt||!draftMatches(old,input)))fail('resume_draft_conflict');
    library.items=library.items.filter(r=>r.id!==old.id);item=null;
  }else if(['draft','discard','save','rename','bind'].includes(input.operation)){
    item=old;
    if(['draft','discard','save'].includes(input.operation)&&!draftMatches(old,input))fail('resume_draft_conflict');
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
      if(item.starterMode&&starterDigest(/** @type {Doc} */(saveDocument))!==item.starterDigest)item.starterEdited=true;
      item.document=/** @type {Doc} */(saveDocument);item.draft=null;item.savedAt=now;item.revision++;item.document.revision=item.revision;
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
