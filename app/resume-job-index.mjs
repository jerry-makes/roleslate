// @ts-check
import {managedJobs} from './career-management.mjs';
import {resumeHasDraft} from './public/resume-document-state.mjs';

/**
 * @typedef {import('../ui/src/resume-job-contract.ts').ResumeJobState} State
 * @typedef {import('../ui/src/resume-job-contract.ts').LinkedResume} Resume
 * @typedef {ReturnType<typeof managedJobs>[number]} Job
 * @typedef {Map<string,Job>} Index
 * @typedef {{items:Resume[],hasLinkedResume:boolean}} Links
 */

/** @param {Job[]} jobs */
export function resumeJobIndex(jobs){
  const index=new Map(jobs.map(job=>[job.key,job]));
  /** @type {Map<string,Job|null>} */
  const aliases=new Map();
  for(const job of jobs){
    const w=job.workspace;
    if(!w)continue;
    for(const alias of ['w:'+w.id,w.origin_opportunity_id&&'o:'+w.origin_opportunity_id]){
      // Explicit keys win. An ambiguous legacy alias cannot select a job.
      if(!alias||index.has(alias))continue;
      aliases.set(alias,aliases.has(alias)?null:job);
    }
  }
  for(const [alias,job] of aliases)if(job)index.set(alias,job);
  return index;
}

/** @param {State} state @param {Index} index */
function resumeJobLinks(state,index){
  /** @type {Map<string|undefined,Links>} */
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
  // Only keys from this index are passed to this lookup.
  return (/** @type {Job} */ job)=>/** @type {Links} */(links.get(job.key));
}

/** @param {State} state */
export function jobsWithResumeStatus(state){
  const jobs=managedJobs(state),links=resumeJobLinks(state,resumeJobIndex(jobs));
  return jobs.map(job=>({...job,hasLinkedResume:links(job).hasLinkedResume}));
}

/** @param {State} state @returns {import('../ui/src/resume-job-contract.ts').ResumeJobChoice[]} */
export function resumeJobOptions(state){
  const jobs=managedJobs(state);
  /** @type {Map<string,string[]>} */
  const aliases=new Map();
  for(const [key,job] of resumeJobIndex(jobs)){
    if(key===job.key)continue;
    const list=aliases.get(job.key)??[];
    list.push(key);
    aliases.set(job.key,list);
  }
  return jobs.map(job=>({key:job.key,title:job.title,company:job.company,workspaceId:job.workspace?.id??null,aliases:aliases.get(job.key)??[]}));
}

/** @param {State} state @param {string} key */
export function resumeJob(state,key){
  const index=resumeJobIndex(managedJobs(state)),job=index.get(key);
  if(!job)throw Error('resume_job_not_found');
  return {job,index,links:resumeJobLinks(state,index)(job)};
}

/** @param {Resume[]} rows @param {ReturnType<typeof resumeJob>} target */
export function jobDraft(rows,target){
  return rows.find(row=>row.kind==='custom'&&target.index.get(/** @type {string} */(row.pendingJobKey))?.key===target.job.key);
}

/** @param {State} state @param {string} key @param {{includeAvailable?:boolean}} options */
export function readResumeJobEntry(state,key,{includeAvailable=false}={}){
  const target=resumeJob(state,key),{job,links}=target,rows=state.resumeLibrary?.items??[];
  return {
    key:job.key,title:job.title,company:job.company,hasLinkedResume:links.hasLinkedResume,
    pendingResumeId:jobDraft(rows,target)?.id??null,
    items:links.items.map(item=>({id:item.id,name:item.name,savedAt:item.savedAt,kind:item.kind??'base',hasDraft:resumeHasDraft(item)})),
    ...(includeAvailable?{available:rows.filter(item=>item.savedAt&&!item.pendingJobKey&&(item.kind!=='custom'||links.items.includes(item))).map(({id,name,revision,jobKeys,savedAt})=>({id,name,revision,jobKeys,savedAt}))}:{}),
  };
}
