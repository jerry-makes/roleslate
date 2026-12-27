// @ts-check
/** @import {JobContext,ContextChange} from '../ui/src/career-contract.ts' */
// User-authored context is not a source fact or semantic input.
export const JOB_CONTEXT_LIMITS = Object.freeze({ tags: 20, tagLength: 40, noteLength: 10000 });
/** @type {()=>never} */
const invalid = () => { throw new Error('invalid_job_context'); };
/** @param {{id?:string,status?:string}} job @param {ContextChange | null} [context] */
export function jobUserState(job,context) {
  const favorite=context?.favorite??job.status==='saved',inMyJobs=context?.inMyJobs??job.status==='converted';
  return {favorite,inMyJobs,status:inMyJobs?'my_jobs':favorite?'saved':'unfollowed'};
}
/** @param {JobContext|null|undefined} previous @param {string} jobOpportunityId @param {ContextChange} input @returns {JobContext} */
export function editJobContext(previous, jobOpportunityId, input, now = new Date().toISOString()) {
  if (!input || Array.isArray(input) || typeof input !== 'object' || !Object.keys(input).length ||
      Object.keys(input).some(key => !['tags','note','favorite','inMyJobs'].includes(key))) invalid();
  /** @type {Pick<JobContext,'favorite'|'inMyJobs'>} */
  const flags={};
  for(const field of /** @type {const} */ (['favorite','inMyJobs'])){
    if(field in input&&typeof input[field]!=='boolean')invalid();
    if(field in input||previous?.[field]!==undefined){flags[field]=input[field]??/** @type {JobContext} */ (previous)[field];if(typeof flags[field]!=='boolean')invalid();}
  }
  let tags = previous?.tags ?? [], note = previous?.note ?? '';
  if ('tags' in input) {
    if (!Array.isArray(input.tags) || input.tags.length > JOB_CONTEXT_LIMITS.tags) invalid();
    tags = []; const seen = new Set();
    for (const value of input.tags) {
      if (typeof value !== 'string' || !value.trim() || value.trim().length > JOB_CONTEXT_LIMITS.tagLength) invalid();
      const tag = value.trim(), identity = tag.toLowerCase();
      if (!seen.has(identity)) { seen.add(identity); tags.push(tag); }
    }
  }
  if ('note' in input) {
    if (typeof input.note !== 'string' || input.note.length > JOB_CONTEXT_LIMITS.noteLength) invalid();
    note = input.note;
  }
  return { jobOpportunityId, tags, note, ...flags, createdAt: previous?.createdAt ?? now, updatedAt: now };
}
/** @param {JobContext[]} contexts @param {{id:string}[]} opportunities */
export function validateJobContexts(contexts, opportunities) {
  if (!Array.isArray(contexts) || new Set(contexts.map(item => item?.jobOpportunityId)).size !== contexts.length) invalid();
  const ids=new Set(opportunities.map(row=>row.id));
  return contexts.map(item => {
    if (!item || Object.keys(item).some(key => !['jobOpportunityId','tags','note','favorite','inMyJobs','createdAt','updatedAt'].includes(key)) ||
        !ids.has(item.jobOpportunityId) ||
        typeof item.createdAt !== 'string' || typeof item.updatedAt !== 'string' ||
        !Number.isFinite(Date.parse(item.createdAt)) || !Number.isFinite(Date.parse(item.updatedAt))) invalid();
    const next = editJobContext(item, item.jobOpportunityId, {tags:item.tags,note:item.note}, item.updatedAt);
    if (JSON.stringify(next.tags) !== JSON.stringify(item.tags)) invalid();
    return next;
  });
}
/** @template {{id:string}} Row @param {Row[]} rows @param {JobContext[]} contexts @param {string[]} ids */
export function compareJobOpportunities(rows, contexts, ids) {
  if (!Array.isArray(ids) || ids.length < 2 || ids.length > 4 || new Set(ids).size !== ids.length || ids.some(id => !rows.some(row => row.id === id)))
    throw new Error('invalid_job_compare');
  return ids.map(id => ({ opportunity: structuredClone(rows.find(row => row.id === id)), tags: [...(contexts.find(item => item.jobOpportunityId === id)?.tags ?? [])] }));
}
