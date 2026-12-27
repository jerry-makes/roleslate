// @ts-check
/**
 * @typedef {import('../independent-resume-contract').ResumeDoc} Doc
 * @typedef {import('../independent-resume-contract').Entry} Entry
 * @typedef {import('../../ui/src/resume-library-contract').StoredOptimization} Plan
 * @typedef {{id:string; owner:string; title:string; text:string; evidenceIds?:string[]}} Point
 */

import {EXPERIENCE_SECTION as kindSection} from './resume-experience-source.mjs';

// Treat paragraph breaks, spacing and sentence punctuation alone as presentation edits.
/** @param {string} before @param {string} after */
export function descriptionChanged(before,after){
 /** @param {string} text */
 const words=text=>text.replace(/[\s。，、；！？：…!?;,]+/gu,'').replace(/\.(?=\s|$)/gu,'');
 return words(before)!==words(after);
}

// The saved document is the source of truth, including manually authored entries.
/** @param {Doc} document */
export function resumeOptimizationChoices(document){
 const hidden=new Set(document.presentation?.hiddenExperienceIds??[]);
 const sections=new Set([...(document.presentation?.hiddenSections??[]),...(document.presentation?.deletedSections??[])]);
 return [
  ...(document.experiences??[]).filter(e=>kindSection[e.kind]&&!sections.has(kindSection[e.kind])&&!hidden.has(e.experienceId)&&!(e.kind==='education'&&document.basics?.education?.length)).flatMap(e=>e.bullets.filter(b=>b.text?.trim()).map(b=>({experienceId:e.experienceId,bulletId:b.id,title:e.title,text:b.text,entryType:'experience'}))),
  ...(document.manualEntries??[]).filter(e=>['work','project','campus','other'].includes(e.section)&&e.body?.trim()&&!sections.has(e.section)).map(e=>({experienceId:e.id,bulletId:'manual:'+e.id,title:e.title||'手动填写的经历',text:e.body,entryType:'manual'}))
 ];
}

// Shared projection: preview and save show the same improvements. The caller of
// this pure function never establishes permission or validates a source.
/** @param {Doc} document @param {{replacements: NonNullable<Plan["replacements"]>;rewrites: Plan["suggestions"];corrections: NonNullable<Plan["corrections"]>;additionIds: string[]}} selection */
export function projectJobResumeMaterials(document,{replacements,rewrites,corrections,additionIds}){
 const next=structuredClone(document);
 const removed=new Set(replacements.map(r=>r.before.bulletId)),edits=new Map(rewrites.map(r=>[r.bulletId,r])),facts=new Map(corrections.map(r=>[r.bulletId,r]));
 /** @param {string} text @param {string} id */
 const change=(text,id)=>edits.get(id)?.after??facts.get(id)?.correctedText??text;
 const emptied=new Set();
 for(const row of next.manualEntries)row.body=change(row.body,'manual:'+row.id);
 for(const row of next.experiences){
  const hadRemoval=row.bullets.some(b=>removed.has(b.id));
  row.bullets=row.bullets.filter(b=>!removed.has(b.id)).map(b=>{
   const text=change(b.text,b.id),ids=facts.get(b.id)?.currentEvidenceIds;
   return {...b,text,edited:b.edited||descriptionChanged(b.text,text),...(ids?{evidenceIds:ids}:{})};
  });
  if(hadRemoval&&!row.bullets.length)emptied.add(row.experienceId);
 }
 replacements.forEach(({addition:row},i)=>{
  let owner=next.experiences.find(e=>e.experienceId===row.experienceId);
  if(!owner){owner={experienceId:row.experienceId,title:row.title,kind:row.kind,resumeDetails:structuredClone(row.details),bullets:[]};next.experiences.push(owner);}
  owner.bullets.push({id:additionIds[i],text:row.text,evidenceIds:[row.id],edited:false});
 });
 next.experiences=next.experiences.filter(e=>e.bullets.length||!emptied.has(e.experienceId));
 return next;
}

/** @param {Doc} document */
function historyPoints(document){
 /** @type {Map<string, Point|null>} */
 const rows=new Map();
 /** @param {Point} row */
 const insert=row=>rows.set(row.id,rows.has(row.id)?null:row);
 for(const e of document?.experiences??[])for(const b of e.bullets)insert({id:b.id,owner:e.experienceId,title:e.title,text:b.text,evidenceIds:b.evidenceIds});
 for(const e of document?.manualEntries??[])insert({id:'manual:'+e.id,owner:e.id,title:e.title||'手动填写的经历',text:e.body});
 return rows;
}

// Only actual, attributable changes between the two committed documents.
// Accepted IDs alone do not establish a change, nor do current profile facts.
/** @param {Doc} before @param {Doc} after @param {Plan} record */
export function appliedResumeChanges(before,after,record){
 const start=historyPoints(before),end=historyPoints(after),used=new Set(),added=new Set();
 /** @type {NonNullable<Plan['appliedChanges']>} */
 const rows=[];
 const proposals=new Map((record.suggestions??[]).map(s=>[s.bulletId,s]));
 const factual=new Map([...(record.suggestions??[]),...(record.corrections??[])].filter(s=>typeof s.correctedText==='string').map(s=>[s.bulletId,s]));
 const edits=new Map((record.edits??[]).map(s=>[s.bulletId,s.text]));
 const replacements=new Set(record.acceptedReplacementIds??[]);
 const accepted=new Set(record.acceptedIds??[]);
 for(const r of record.replacements??[]){
  if(!replacements.has(r.id)||used.has(r.before.bulletId))continue;
  const old=start.get(r.before.bulletId);
  if(!old||old.owner!==r.before.experienceId||old.text!==r.before.text||end.has(old.id))continue;
  const matched=[...end.values()].filter(/** @returns {p is Point} */ p=>!!p&&!start.has(p.id)&&!added.has(p.id)&&p.owner===r.addition.experienceId&&p.text===r.addition.text&&p.evidenceIds?.length===1&&p.evidenceIds[0]===r.addition.id);
  if(matched.length!==1)continue;
  used.add(old.id);added.add(matched[0].id);rows.push({id:old.id,kind:'replacement',title:r.addition.title,before:old.text,after:matched[0].text,sourceTitle:r.addition.title});
 }
 for(const [id,original]of start){
  if(!original||used.has(id))continue;
  const a=end.get(id),s=proposals.get(id),c=factual.get(id);
  if(end.has(id)&&(!a||a.owner!==original.owner))continue;
  const actual=a?.text??'';
  if(actual===original.text)continue;
  const correction=!!c&&c.experienceId===original.owner&&c.text===original.text;
  const chosen=accepted.has(id)&&s?.experienceId===original.owner&&s.text===original.text;
  const expected=edits.get(id)??s?.after;
  if(correction&&actual===c.correctedText){
   rows.push({id,kind:'correction',title:original.title,before:original.text,after:actual});
  }else if(chosen&&actual===expected){
   rows.push({id,kind:edits.has(id)&&actual!==s.after?'manual':'rewrite',title:original.title,before:original.text,after:actual,...(correction&&actual.includes(/** @type {string} */ (c.correctedText))?{includesCorrection:true}:{})});
  }
 }
 return rows;
}

// Old receipts are read from their own saved pair, never from the latest edit.
// If an exact pair cannot be identified, keep the receipt but don't invent rows.
/** @param {Plan} record @param {Entry[]} items @param {Entry} displayItem */
export function readResumeOptimizationHistory(record,items,displayItem){
 if(Array.isArray(record.appliedChanges))return {changes:record.appliedChanges,source:record.sourceVersionRevision??null,target:record.savedVersionRevision??null,verified:true};
 const original=items.find(r=>r.id===record.sourceId);
 const result=record.appliedTo?items.find(r=>r.id===record.appliedTo):displayItem.optimization?.id===record.id?displayItem:null;
 const versions=result?.versions;
 let saved;
 if(record.savedVersionId)saved=versions?.find(v=>v.id===record.savedVersionId&&v.savedAt===record.savedAt);
 else if(record.mode!=='job_materials')saved=versions?.find(v=>v.revision===versions[0]?.revision&&v.savedAt===record.savedAt);
 let prior;
 if(original&&result&&saved&&record.savedAt){
  if(record.sourceVersionId)prior=original.versions?.find(v=>v.id===record.sourceVersionId);
  else if(record.mode==='job_materials'&&original.id===result.id&&saved.revision===record.sourceRevision+1){
   const history=/** @type {NonNullable<Entry['versions']>} */ (original.versions);
   const index=history.findIndex(v=>v.id===saved.id);
   if(index>0&&history[index-1].revision<=record.sourceRevision)prior=history[index-1];
  }else if(record.mode!=='job_materials'&&original.id!==result.id)prior=original.versions?.find(v=>v.revision===record.sourceRevision);
 }
 if(prior?.document&&saved?.document){
  return {changes:appliedResumeChanges(prior.document,saved.document,record),source:prior.revision??null,target:saved.revision??null,verified:true};
 }
 return {changes:[],source:prior?.revision??null,target:saved?.revision??null,verified:false};
}
