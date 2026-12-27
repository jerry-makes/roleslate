// @ts-check
/** @import {JobPlan,PlanChange} from '../ui/src/career-contract.ts' */
// User preparation, never discovery status, JD or Candidate Evidence.
export const NEXT_ACTIONS = Object.freeze(['NONE','RESEARCH','UPDATE_RESUME','PREPARE_MATERIAL','APPLY_READY']);
export const JOB_PLAN_LIMITS = Object.freeze({ tasks:50, titleLength:200 });
/** @type {()=>never} */
const invalid=()=>{throw new Error('invalid_job_action_plan');};
/** @param {JobPlan|null|undefined} previous @param {string} jobOpportunityId @param {PlanChange} input @returns {JobPlan} */
export function editJobActionPlan(previous,jobOpportunityId,input,now=new Date().toISOString()) {
  if(!input||typeof input!=='object'||Array.isArray(input)||!Object.keys(input).length||
    Object.keys(input).some(key=>!['nextAction','checklist','dueDate'].includes(key)))invalid();
  const nextAction=input.nextAction??previous?.nextAction??'NONE';
  if(!NEXT_ACTIONS.includes(nextAction)||('nextAction' in input && input.nextAction===null))invalid();
  const checklist='checklist' in input?input.checklist:previous?.checklist??[];
  if(!Array.isArray(checklist)||checklist.length>JOB_PLAN_LIMITS.tasks)invalid();
  const ids=new Set();
  const tasks=checklist.map(item=>{
    if(!item||typeof item!=='object'||Array.isArray(item)||Object.keys(item).sort().join()!=='completed,id,title'||
      typeof item.id!=='string'||!/^[a-f0-9-]{36}$/.test(item.id)||ids.has(item.id)||
      typeof item.title!=='string'||!item.title.trim()||item.title.trim().length>JOB_PLAN_LIMITS.titleLength||typeof item.completed!=='boolean')invalid();
    ids.add(item.id);return {id:item.id,title:item.title.trim(),completed:item.completed};
  });
  const dueDate='dueDate' in input?input.dueDate:previous?.dueDate??null;
  if(dueDate!==null && (typeof dueDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)||dueDate.startsWith('0000')||
    !Number.isFinite(Date.parse(dueDate+'T00:00:00Z'))||new Date(dueDate+'T00:00:00Z').toISOString().slice(0,10)!==dueDate))invalid();
  return {jobOpportunityId,nextAction,checklist:tasks,dueDate,createdAt:previous?.createdAt??now,updatedAt:now};
}
/** @param {import('./job-pool.mjs').ActionPlan|null|undefined} plan */
export const hasJobActionPlan=plan=>!!plan && (plan.nextAction!=='NONE'||plan.checklist.length>0||plan.dueDate!==null);
/** @param {JobPlan[]} plans @param {{id:string}[]} opportunities */
export function validateJobActionPlans(plans,opportunities) {
  if(!Array.isArray(plans)||new Set(plans.map(item=>item?.jobOpportunityId)).size!==plans.length)invalid();
  const ids=new Set(opportunities.map(row=>row.id));
  return plans.map(item=>{
    if(!item||Object.keys(item).some(key=>!['jobOpportunityId','nextAction','checklist','dueDate','createdAt','updatedAt'].includes(key))||
      !ids.has(item.jobOpportunityId)||typeof item.createdAt!=='string'||typeof item.updatedAt!=='string'||
      !Number.isFinite(Date.parse(item.createdAt))||!Number.isFinite(Date.parse(item.updatedAt))||
      !['nextAction','checklist','dueDate'].every(key=>Object.hasOwn(item,key)))invalid();
    const next=editJobActionPlan(item,item.jobOpportunityId,{nextAction:item.nextAction,checklist:item.checklist,dueDate:item.dueDate},item.updatedAt);
    if(next.checklist.some((task,index)=>task.title!==item.checklist[index].title))invalid();return next;
  });
}
