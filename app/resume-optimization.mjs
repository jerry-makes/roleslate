// @ts-check
/**
 * @typedef {import('./independent-resume-contract').LibraryState} State
 * @typedef {import('../ui/src/resume-library-contract').StoredOptimization} Plan
 * @typedef {import('./resume-optimization-contract').WholeResponse} WholeResponse
 * @typedef {import('./resume-optimization-contract').WholeRequest} WholeRequest
 * @typedef {import('./resume-optimization-contract').MaterialResponse} MaterialResponse
 * @typedef {import('./resume-optimization-contract').MaterialRequest} MaterialRequest
 * @typedef {import('./resume-optimization-contract').Execute} Execute
 * @typedef {import('./resume-optimization-contract').SourceDoc} SourceDoc
 * @typedef {import('./resume-optimization-contract').Target} Target
 * @typedef {import('./resume-optimization-contract').ProposalState} ProposalState
 * @typedef {import('./resume-optimization-contract').Editable} Editable
 * @typedef {import('./resume-optimization-contract').OptimizationInput} OptimizationInput
 * @typedef {import('./resume-optimization-contract').CommittedAnalysis} CommittedAnalysis
 */
import {createHash,randomUUID} from 'node:crypto';
import {managedJobs} from './career-management.mjs';
import {readFileSync} from 'node:fs';
import {expressResumeExperience,validateResumeExpression} from './resume-expression.mjs';
import {evidenceSnapshotId} from './profile.mjs';
import {reconcileResumeClaims} from './resume-fact-reconciliation.mjs';
import {jobMaterialSelection} from './resume-job-materials.mjs';
import {descriptionChanged,resumeOptimizationChoices} from './public/resume-optimization-choices.mjs';
/** @param {unknown} v */
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const prompt=readFileSync(new URL('./contracts/resume-optimization-v1.md',import.meta.url),'utf8');
const schema=JSON.parse(readFileSync(new URL('./contracts/resume-optimization-v1.schema.json',import.meta.url),'utf8'));
const materialsPrompt=readFileSync(new URL('./contracts/resume-job-materials-v1.md',import.meta.url),'utf8');
const materialsSchema=JSON.parse(readFileSync(new URL('./contracts/resume-job-materials-v1.schema.json',import.meta.url),'utf8'));
/** @param {string} s */
const tokens=s=>String(s).match(/[A-Za-z][A-Za-z0-9+#.-]*/g)?.map(t=>t.toLowerCase())??[];
/** @param {string} text */
const pointCount=text=>text.split(/\r?\n/).filter(line=>line.trim()).length;
// Literal guards complement the semantic contract; they do not prove every claim.
/** @param {WholeResponse} value @param {WholeRequest} input */
export function validateWholeOptimization(value,input,{allowSubset=false}={}){
 const errors=[],choices=new Map(input.resume.editable.map(b=>[b.bulletId,b])),facts=new Map(input.resume.facts.map(f=>[f.id,f.text]));
 if(!Array.isArray(value?.strengths)||!Array.isArray(value?.gaps)||[...value.strengths,...value.gaps].some(x=>typeof x?.text!=='string'||!x.text.trim()))return ['Invalid analysis summary'];
 if(!Array.isArray(value?.suggestions)||!value.suggestions.length||!allowSubset&&value.suggestions.length!==choices.size)return ['Every supplied description must be returned once'];
 const seen=new Set();
 for(const s of value.suggestions){const b=choices.get(s.bullet_id);if(!b||seen.has(s.bullet_id)){errors.push('Unknown or duplicate description');continue;}seen.add(s.bullet_id);if(typeof s.text!=='string'||!s.text.trim()){errors.push('Description must be nonempty and bounded');continue;}if(s.text===b.text)continue;
  if(pointCount(s.text)!==pointCount(b.text))errors.push('Return each original point on its own line within its description');
  errors.push(...validateResumeExpression({experience_id:b.experienceId,bullets:[{text:s.text,evidence_ids:[b.bulletId]}]},{experience:{id:b.experienceId,evidence:[{id:b.bulletId,text:b.text}]},mode:'rewrite'}));
  if(tokens(s.text).some(t=>!tokens(b.text).includes(t)))errors.push('Description introduces an unsupported technology or English term');
 }
 for(const s of value.strengths??[]){if(!Array.isArray(s.source_ids)||!s.source_ids.length||new Set(s.source_ids).size!==s.source_ids.length||s.source_ids.some(id=>!facts.has(id)))errors.push('Strength must cite supplied facts');}
 for(const gap of value.gaps??[])if(!gap.requirement_quote?.trim()||!input.job.text.includes(gap.requirement_quote))errors.push('Gap must quote the supplied JD');
 return errors;
}
/** @param {SourceDoc} document @param {Editable[]} choices */
function resumeFacts(document,choices){
 const hidden=new Set([...(document.presentation?.hiddenSections??[]),...(document.presentation?.deletedSections??[])]),facts=choices.map(b=>({id:b.bulletId,text:b.title+'：'+b.text}));
 /** @param {string} id @param {string|undefined} text */
 const add=(id,text)=>{if(text?.trim())facts.push({id,text});};
 if(!hidden.has('education'))for(const [i,e]of (document.basics?.education??[]).entries())add('education:'+i,[e.institution,e.title,e.major,e.degree,e.start,e.end,e.courses].filter(Boolean).join(' · '));
 if(!hidden.has('skills'))for(const s of document.skills??[])if(!document.presentation?.hiddenSkillIds?.includes(s.id))add('skill:'+s.id,s.name);
 if(!hidden.has('certificates'))for(const [i,c]of (document.certificates??[]).entries())add('certificate:'+i,[c.name,c.date,c.issuer,c.description].filter(Boolean).join(' · '));
 if(!hidden.has('summary'))add('summary',document.summary);
 return facts;
}
/** @param {State} state @param {string|null} id @param {string|null} jobKey */
export function optimizationContext(state,id,jobKey){
 const item=state.resumeLibrary?.items.find(r=>r.id===id),job=/** @type {Target[]} */ (managedJobs(state)).find(j=>j.key===jobKey);
 if(!item?.savedAt)throw Error('resume_saved_required');
 if(!job)throw Error('resume_job_not_found');
 const w=job.workspace,analysis=w?.job?.session?.committedAnalysis;
 const ready=!!analysis&&!analysis.stale&&!!w.confirmed_job_text&&analysis.evidenceSnapshotId===evidenceSnapshotId(state.profile)&&(!w.job.jdText||w.job.jdText===w.confirmed_job_text);
 const jobText=w?.confirmed_job_text?.trim()||job.opportunity?.description?.trim()||w?.job?.jdText?.trim()||'';
 const facts=reconcileResumeClaims(state,item.document,resumeOptimizationChoices(item.document),job);
 return {item,job,analysis,ready,jobText,facts,jobTextSource:w?.confirmed_job_text?.trim()?'confirmed':'saved',fingerprint:hash([item.revision,item.document,state.profile.revision,jobKey,w?.confirmed_job_text,analysis,jobText,job.opportunity?.contentVersion,job.opportunity?.contentHash,...(facts.conflicts.length||facts.rows.some(row=>row.correctedText||row.currentEvidenceIds)?[facts]:[])]),requirements:ready?(analysis.requirements??[]).map(r=>({id:r.requirement_id,text:r.requirement})):[]};
}
// Both proposal creation and save reconstruct the same strictly scoped input.
/** @param {State} state @param {string|null} id @param {string|null} jobKey */
export function jobMaterialsContext(state,id,jobKey){
 const base=optimizationContext(state,id,jobKey),required=base.job.workspace?.confirmed_job_text?'':base.job.opportunity?.requirements;
 const published=typeof required==='string'?required.trim():'';
 const c={...base,jobText:[base.jobText,...(published&&!base.jobText.includes(published)?[published]:[])].filter(Boolean).join('\n')};
 const materials=jobMaterialSelection(state,c);
 return {...c,materials,fingerprint:hash([c.fingerprint,materials.hasDraft,materials.exclusive,materials.job,materials.editable,materials.candidates])};
}

/** @param {MaterialResponse} value @param {MaterialRequest} request */
function validateJobMaterials(value,request){
 const selected=new Map(request.resume.editable.map(b=>[b.bulletId,b]));
 const additions=new Set(request.candidates.map(c=>c.id)),usedBullet=new Set(),usedFact=new Set();
 const errors=[];
 if(!Array.isArray(value?.replacements)||value.replacements.length>6||!Array.isArray(value?.rewrites)||value.rewrites.length>12)return ['Invalid recommendation'];
 for(const row of value.replacements){
  if(!selected.get(row?.remove_bullet_id)?.replaceable||usedBullet.has(row.remove_bullet_id)||!additions.has(row.add_evidence_id)||usedFact.has(row.add_evidence_id)||typeof row.requirement_quote!=='string'||row.requirement_quote.trim().length<2||row.requirement_quote.length>240||!request.job.text.includes(row.requirement_quote))errors.push('Replacement must pair a unique supplied bullet and sourced fact with an exact job quote');
  else{usedBullet.add(row.remove_bullet_id);usedFact.add(row.add_evidence_id);}
 }
 if(value.rewrites.some(row=>usedBullet.has(row?.bullet_id)||typeof row?.text!=='string'||row.text.length>1500))errors.push('Do not rewrite a removed bullet');
 if(value.rewrites.length)errors.push(...validateWholeOptimization({strengths:[],gaps:[],suggestions:value.rewrites},{resume:{editable:request.resume.editable,facts:[]},job:request.job},{allowSubset:true}));
 return errors;
}

/** @param {State} state @param {OptimizationInput} input @param {Execute} execute */
async function proposeJobMaterials(state,input,execute){
 const c=jobMaterialsContext(state,input.id,input.jobKey);
 if(c.item.revision!==input.expectedRevision)throw Error('resume_revision_conflict');
 if(!c.materials.exclusive)throw Error('resume_job_scope_required');
 if(c.materials.hasDraft)throw Error('resume_job_unsaved_draft');
 if(c.facts.conflicts.length)throw Error('resume_fact_conflict');
 if(!c.materials.job.text)throw Error('resume_job_text_required');
 if(!c.materials.editable.length)throw Error('resume_optimization_empty');
 const editable=c.materials.editable.map(row=>({experienceId:row.experienceId,bulletId:row.bulletId,title:row.title.slice(0,200),text:row.correctedText??row.text,entryType:row.entryType,replaceable:c.materials.replacable.has(row.bulletId)}));
 if(new Set(editable.map(row=>row.bulletId)).size!==editable.length)throw Error('resume_optimization_ambiguous');
 const request={kind:'resume_job_materials',job:c.materials.job,resume:{editable},candidates:c.materials.candidates.map(({id,title,text})=>({id,title:title.slice(0,200),text}))};
 const answer=await execute({stage:'F',input:request,prompt:materialsPrompt,schema:materialsSchema,validateResult:/** @param {MaterialResponse} value */ value=>validateJobMaterials(value,request)});
 if(!answer.ok)throw Error(/^ai_/.test(answer.error??'')?answer.error:'ai_invalid_response');
 if(validateJobMaterials(answer.value,request).length)throw Error('ai_invalid_response');
 const before=new Map(c.materials.editable.map(row=>[row.bulletId,row])),added=new Map(c.materials.candidates.map(row=>[row.id,row]));
 const replacements=answer.value.replacements.map((row,i)=>({id:'replacement-'+i,before:before.get(row.remove_bullet_id),addition:added.get(row.add_evidence_id),requirement:row.requirement_quote}));
 const suggestions=answer.value.rewrites.map(row=>({.../** @type {typeof c.materials.editable[number]} */ (before.get(row.bullet_id)),after:row.text})).filter(row=>descriptionChanged(row.correctedText??row.text,row.after));
 return {id:randomUUID(),mode:'job_materials',sourceId:c.item.id,sourceRevision:c.item.revision,jobKey:input.jobKey,jobTitle:[c.job.company,c.job.title].filter(Boolean).join(' · '),profileRevision:state.profile.revision,fingerprint:c.fingerprint,createdAt:new Date().toISOString(),suggestions,replacements,corrections:c.materials.editable.filter(row=>row.correctedText||row.currentEvidenceIds),keptCount:c.materials.editable.length-replacements.length-suggestions.length,pending:false};
}

/** @param {ProposalState} state @param {OptimizationInput} input @param {Execute} execute @param {(pending:Plan)=>Promise<void>} [onProgress] */
export async function proposeResumeOptimization(state,input,execute,onProgress=async()=>{}){
 if(input.mode==='job_materials')return proposeJobMaterials(state,input,execute);
 const c=optimizationContext(state,input.id,input.jobKey);
 if(c.item.revision!==input.expectedRevision)throw Error('resume_revision_conflict');
 if(c.facts.conflicts.length)throw Error('resume_fact_conflict');
 if(input.mode==='whole'){
  if(!c.jobText)throw Error('resume_job_text_required');
  const choices=c.facts.rows;
  if(!choices.length)throw Error('resume_optimization_empty');
  if(new Set(choices.map(b=>b.bulletId)).size!==choices.length)throw Error('resume_optimization_ambiguous');
  const place=state.resumeLibrary.optimizations?.findLast(p=>p.pending&&p.mode==='whole'&&p.fingerprint===c.fingerprint&&p.sourceId===input.id&&p.jobKey===input.jobKey);
  const received=new Map((place?.suggestions??[]).map(s=>[s.bulletId,s]));
  const remaining=choices.filter(b=>!received.has(b.bulletId));
  /** @param {typeof choices} rows */
  const material=rows=>rows.map(({experienceId,bulletId,title,text,entryType,correctedText})=>({experienceId,bulletId,title,text:correctedText??text,entryType}));
  const request={kind:'resume_optimization',job:{title:c.job.title,text:c.jobText,requirements:c.requirements,analysisReused:c.ready},resume:{targetRole:c.item.document.targetRole??'',facts:resumeFacts(c.item.document,material(choices)),editable:material(remaining)}};
  const result=await execute({stage:'F',input:request,prompt,schema,validateResult:/** @param {WholeResponse} value */ value=>validateWholeOptimization(value,request,{allowSubset:true})});
  if(!result.ok)throw Error(/^ai_/.test(result.error??'')?result.error:'ai_invalid_response');
  const byId=new Map(remaining.map(b=>[b.bulletId,b]));
  for(const suggestion of result.value.suggestions){
   const source=/** @type {typeof choices[number]} */ (byId.get(suggestion.bullet_id));
   const basis=source.correctedText??source.text;
   const after=descriptionChanged(basis,suggestion.text)?suggestion.text:basis;
   received.set(source.bulletId,{...source,after});
  }
  const proposal={id:place?.id??randomUUID(),mode:'whole',sourceId:c.item.id,sourceRevision:c.item.revision,jobKey:input.jobKey,jobTitle:[c.job.company,c.job.title].filter(Boolean).join(' · '),...(c.ready?{analysisId:/** @type {CommittedAnalysis} */ (c.analysis).analysisId}:{}),analysisReused:c.ready,assessment:{strengths:result.value.strengths,gaps:result.value.gaps},profileRevision:state.profile.revision,fingerprint:c.fingerprint,createdAt:place?.createdAt??new Date().toISOString(),suggestions:choices.flatMap(b=>received.has(b.bulletId)?[/** @type {Plan["suggestions"][number]} */ (received.get(b.bulletId))]:[])};
  if(received.size!==choices.length){
   await onProgress({...proposal,pending:true});throw Error('resume_optimization_partial');
  }
  return proposal;
 }
 if(!c.ready)throw Error('resume_job_analysis_required');
 const choices=c.facts.rows;
 if(!Array.isArray(input.bulletIds)||!input.bulletIds.length||new Set(input.bulletIds).size!==input.bulletIds.length||input.bulletIds.some(id=>!choices.some(b=>b.bulletId===id)))throw Error('resume_optimization_selection_required');
 const selection=hash([...input.bulletIds].sort());
 const place=state.resumeLibrary.optimizations?.findLast(p=>p.pending&&p.selection===selection&&p.fingerprint===c.fingerprint&&p.sourceId===input.id&&p.jobKey===input.jobKey);
 const proposal={id:place?.id??randomUUID(),selection,sourceId:c.item.id,sourceRevision:c.item.revision,jobKey:input.jobKey,jobTitle:[c.job.company,c.job.title].filter(Boolean).join(' · '),analysisId:/** @type {CommittedAnalysis} */ (c.analysis).analysisId,profileRevision:state.profile.revision,fingerprint:c.fingerprint,createdAt:place?.createdAt??new Date().toISOString(),suggestions:[...(place?.suggestions??[])]};
 const completed=new Set(proposal.suggestions.map(b=>b.bulletId));
 for(const id of input.bulletIds){
  if(completed.has(id))continue;
  const b=/** @type {typeof choices[number]} */ (choices.find(b=>b.bulletId===id));
  const result=await expressResumeExperience(execute,{id:b.experienceId,title:b.title,evidence:[{id:b.bulletId,text:b.correctedText??b.text}]},c.requirements.map(r=>r.text),'relevance','rewrite');
  if(!result.ok)throw Error(/^ai_/.test(result.error??'')?result.error:'ai_invalid_response');
  proposal.suggestions.push({...b,after:result.value.bullets[0].text});
  if(proposal.suggestions.length<input.bulletIds.length)await onProgress({...proposal,pending:true});
 }
 return proposal;
}
