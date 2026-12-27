// @ts-check
import {buildRecruitmentVerification} from './recruitment-verification.mjs';
import {transitionJobOpportunity,opportunityView,mergeOpportunityUpdate,normalizeJobOpportunity,JOBRADAR_SOURCE_ID} from './job-opportunities.mjs';
import {editJobContext} from './job-context.mjs';
import {editJobActionPlan} from './job-action-plan.mjs';

/**
 * @import Database from 'better-sqlite3'
 * @import {StoredOpportunity} from './opportunity-record'
 * @import {JobContext,JobPlan,PlanChange,ContextChange} from '../ui/src/career-contract'
 * @typedef {StoredOpportunity & {recruitmentVerification?:{checkedAt?:string}}} Job
 * @typedef {Pick<Job,'source'|'sourceUrl'|'externalId'|'title'|'company'>} Match
 * @typedef {{status:string,checkedAt:string,reason:string}} Check
 * @typedef {{data:Partial<StoredOpportunity>,expectedVersion:number}} FactChange
 * @typedef {{
 *  requireJob:(id:string)=>Job,put:(item:StoredOpportunity)=>void,
 *  context:(id:string)=>JobContext|null,putContext:(item:JobContext)=>void,
 *  plan:(id:string)=>JobPlan|null,putPlan:(item:JobPlan)=>void
 * }} EditPorts
 */

/** Keep reads and their writes inside the same transaction. Only a verified
 * observation can update a matching vacancy, and only a current edit can
 * replace its canonical content.
 * @param {Database} db @param {EditPorts} ports */
export function createJobEdits(db,{requireJob,put,context,putContext,plan,putPlan}){
  /** @param {string} id @param {Check} observed @param {Match} identity */
  function verify(id,observed,identity){
    const old=requireJob(id);
    if((/** @type {const} */ (['source','sourceUrl','externalId','title','company'])).some(field=>old[field]!==identity[field]))throw Error('opportunity_version_conflict');
    if(Date.parse(/** @type {string} */ (old.recruitmentVerification?.checkedAt))>=Date.parse(observed.checkedAt)||
       Date.parse(/** @type {string} */ (old.publisherAvailability?.checkedAt))>Date.parse(observed.checkedAt))return old;
    const next={...old,recruitmentVerification:buildRecruitmentVerification(old,observed)};
    put(next);return opportunityView(next);
  }

  /** @param {string} id @param {FactChange} input */
  function updateFacts(id,input){
    const old=requireJob(id),allowed=['title','company','location','salary','education','experience','employmentType','description','requirements','sourceName','sourceUrl','externalId','publishedAt','recruitmentStatus'];
    if(!input||Object.keys(input).sort().join()!=='data,expectedVersion'||!input.data||typeof input.data!=='object'||Array.isArray(input.data)||Object.keys(input.data).some(field=>!allowed.includes(field)))throw new Error('invalid_job_opportunity');
    if(input.expectedVersion!==old.contentVersion)throw new Error('opportunity_version_conflict');
    const data={...old,...input.data};
    if('recruitmentStatus'in input.data&&input.data.recruitmentStatus!==old.recruitmentStatus)
      data.lastVerifiedAt=input.data.recruitmentStatus==='unknown'?null:new Date().toISOString();
    const textEdited=data.description!==old.description||data.requirements!==old.requirements;
    const sameIdentity=data.sourceUrl===old.sourceUrl&&data.externalId===old.externalId;
    if(textEdited)data.rawContent=[data.description,data.requirements].filter(Boolean).join('\n\n');
    if(!sameIdentity)delete data.jobRadarObservation;
    else if(textEdited&&data.jobRadarObservation)data.jobRadarObservation={...data.jobRadarObservation,textObservedAt:null};
    const incoming=normalizeJobOpportunity(data,{sourceId:old.source,sourceType:old.sourceType});
    if(old.source===JOBRADAR_SOURCE_ID&&sameIdentity&&old.sourceUpdatedAt)incoming.sourceUpdatedAt=old.sourceUpdatedAt;
    if(old.sourceDetails)incoming.sourceDetails=old.sourceDetails;
    const next={...mergeOpportunityUpdate(old,incoming),...(old.discoverySourceHash?{discoverySourceHash:old.discoverySourceHash}:{})};put(next);return next;
  }

  /** @param {string} id @param {string} status */
  function editStatus(id,status){
    const next=transitionJobOpportunity(requireJob(id),status);
    put(next);
    return next;
  }

  /** @param {string} id @param {ContextChange} input */
  function editContext(id,input){
    requireJob(id);
    const next=editJobContext(context(id),id,input);
    putContext(next);
    return next;
  }

  /** @param {string} id @param {PlanChange} input */
  function editPlan(id,input){
    requireJob(id);
    const next=editJobActionPlan(plan(id),id,input);
    putPlan(next);
    return next;
  }

  /** @param {string} id */
  function remove(id){
    requireJob(id);
    db.prepare('DELETE FROM job_opportunities WHERE id=?').run(id);
  }

  return {
    updateRecruitmentVerification:db.transaction(verify),
    editStatus:db.transaction(editStatus),
    editContext:db.transaction(editContext),
    updateFacts:db.transaction(updateFacts),
    editPlan:db.transaction(editPlan),
    delete:db.transaction(remove)
  };
}
