// @ts-check
import {sourceHash} from './job-source.mjs';

/**
 * @typedef {{actual:number,estimated?:number,actualCostCnyNano:string,costUnknown:boolean}} Usage
 * @typedef {{provider:string,model:string}} Provider
 * @typedef {{id:string,createdAt?:string,finishedAt?:string,status?:string,
 *   usage?:Partial<Usage>,provider?:Provider|null}} HistoryUsage
 * @typedef {{jobId:string,screeningState:string,shortReason:string,supportingEvidenceIds:string[],unknowns:string[]}} Result
 * @typedef {{contentVersion?:string|number|null,normalizedContent?:string,title:string,company:string}} Job
 * @typedef {{id:string,startedAt:string|number,mode:string,criteria:object,tokenBudget:number,
 *   screenVersion:string,rows:(Result & {job:Job})[],provider?:Provider|null,usage:Usage,reason?:string}} Run
 */

// Do not derive accepted stored states from new or incomplete provider output.
const evaluated=['potential_fit','needs_verification','lower_priority'];
const storedStates=[...evaluated,'not_screened','screening_failed'];
export const SCREEN_STATES=[...storedStates];

/** @param {unknown} rows */
export function validateMatchHistory(rows){
  if(!Array.isArray(rows)||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('invalid_match_history');
  for(const r of rows){
    if(typeof r.id!=='string'||r.id.length>100||!Number.isFinite(Date.parse(r.createdAt))||
       !['completed','partial','failed'].includes(r.status)||!Number.isInteger(r.profileRevision)||
       !Array.isArray(r.rows)||r.rows.length>100||!r.criteria||typeof r.criteria!=='object'||
       !r.usage||!Number.isSafeInteger(r.usage.actual)||r.usage.actual<0||
       typeof r.usage.costUnknown!=='boolean'||!/^\d{1,30}$/.test(r.usage.actualCostCnyNano))
      throw Error('invalid_match_history');
    for(const e of r.rows){
      if(typeof e.jobId!=='string'||!storedStates.includes(e.screeningState)||
         typeof e.shortReason!=='string'||e.shortReason.length>500||
         !Array.isArray(e.supportingEvidenceIds)||!Array.isArray(e.unknowns)||typeof e.jdHash!=='string')
        throw Error('invalid_match_history');
    }
  }
  return rows;
}

/** @param {Run['rows'][number]} row */
function savedResult(row){
  const {job}=row;
  return {
    jobId:row.jobId,jdVersion:job.contentVersion??null,jdHash:sourceHash(job.normalizedContent??''),
    title:job.title,company:job.company,screeningState:row.screeningState,shortReason:row.shortReason,
    supportingEvidenceIds:[...row.supportingEvidenceIds],unknowns:[...row.unknowns]
  };
}

/** @param {Run} run @param {{revision:number}} profile @param {{taskId?:string|null,grantId?:string|null}} [options] */
export function matchSnapshot(run,profile,{taskId=null,grantId=null}={}){
  const rows=run.rows.map(savedResult);
  const done=rows.filter(row=>evaluated.includes(row.screeningState)).length;
  return {
    id:run.id,createdAt:new Date(run.startedAt).toISOString(),finishedAt:new Date().toISOString(),
    criteria:structuredClone(run.criteria),mode:run.mode,tokenBudget:run.tokenBudget,
    screenVersion:run.screenVersion,profileRevision:profile.revision,rows,
    status:done===rows.length?'completed':done?'partial':'failed',reason:run.reason,
    provider:run.provider?{provider:run.provider.provider,model:run.provider.model}:null,
    taskId,grantId,usage:structuredClone(run.usage),
    costSource:run.usage.costUnknown?'unavailable':run.usage.actual===0&&run.usage.estimated===0?'no_request':'configured_estimator',
    evidenceIds:[...new Set(rows.flatMap(r=>r.supportingEvidenceIds))]
  };
}
