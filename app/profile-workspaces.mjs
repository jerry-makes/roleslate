// @ts-check
import {randomUUID} from 'node:crypto';
import {JOB_LOCATION_LIMIT} from './job-opportunities.mjs';
import {validateStoredAIRisk} from './job-ai-risk.mjs';
import {validateStoredTask} from './profile-task-scope.mjs';

/** @typedef {{session:{committedAnalysis:{stageBContractVersion:string,jdText:string,stale?:boolean,decision?:{applicationAdvice?:string}}},sources:unknown[]}} Job */
/** @typedef {{schemaVersion:number,experiences:unknown[],jobJdText?:string,needsCheck?:boolean,status?:string}} Variant */
/**
 * @typedef {object} Workspace
 * @property {string} id
 * @property {string|null} [origin_opportunity_id]
 * @property {number|null} [origin_opportunity_version]
 * @property {string} jdText
 * @property {string|null} [confirmed_job_text]
 * @property {string} [title]
 * @property {string} [company]
 * @property {string} [location]
 * @property {Job|null} [job]
 * @property {Variant|null} [variant]
 * @property {unknown} [task]
 * @property {unknown} [aiRiskReview]
 * @property {boolean} [migrated]
 * @property {string} [created_at]
 * @property {string} [updated_at]
 */
/** @typedef {{workspaces:Workspace[],job?:Job|null,variant?:Variant|null,workspaceMigration?:boolean}} Envelope */
/** @typedef {{jdText:string,title?:string,company?:string,location?:string,source_url?:string|null,roleDirectionContext?:unknown,origin?:object}} NewWorkspace */

const textLimit=100000, labelLimit=200;
/** @param {unknown} text @returns {text is string} */
const validText=text=>typeof text==='string'&&!!text.trim()&&text.length<=textLimit;

/** @param {NewWorkspace} input */
export function workspaceRecord({jdText,title='',company='',location='',source_url=null,roleDirectionContext=null,origin={}}){
  if(!validText(jdText)||typeof title!=='string'||typeof company!=='string'||
     title.length>labelLimit||company.length>labelLimit||typeof location!=='string'||location.length>JOB_LOCATION_LIMIT){
    throw new Error('invalid_job_workspace');
  }
  const stamp=new Date().toISOString();
  return {id:randomUUID(),jdText,confirmed_job_text:jdText,title:title.trim()||'未命名岗位',company:company.trim(),location,source_url,
    job:null,variant:null,task:null,...(roleDirectionContext?{roleDirectionContext}:{}),
    ...origin,created_at:stamp,updated_at:stamp};
}

/** @param {Job|null|undefined} value */
export function checkStoredJob(value){
  if(value&&(value.session?.committedAnalysis?.stageBContractVersion!=='v2'||
     typeof value.session.committedAnalysis.jdText!=='string'||!Array.isArray(value.sources)))throw new Error('invalid_job');
}

// Workspace variants predate the required top-level revision field.
/** @param {Variant|null|undefined} value */
export function isWorkspaceVariant(value){
  return value?.schemaVersion===1&&Array.isArray(value.experiences);
}

// The caller clones the whole envelope once. Normalize only that owned copy,
// including legacy jobs with empty text and no confirmed_job_text field.
/** @param {Workspace[]} workspaces */
export function normalizeStoredWorkspaces(workspaces){
  if(!Array.isArray(workspaces)||new Set(workspaces.map(item=>item.id)).size!==workspaces.length)throw new Error('invalid_workspaces');
  for(const item of workspaces){
    if(typeof item.id!=='string'||!/^[A-Za-z0-9_-]+$/.test(item.id)||typeof item.jdText!=='string')throw new Error('invalid_workspace');
    item.confirmed_job_text??=item.jdText;
    if(typeof item.confirmed_job_text!=='string'||item.confirmed_job_text.length>textLimit)throw new Error('invalid_workspace');
    item.jdText=item.confirmed_job_text;
    checkStoredJob(item.job);
    validateStoredTask(item.task);
    validateStoredAIRisk(item.aiRiskReview);
    if(item.variant&&!isWorkspaceVariant(item.variant))throw new Error('invalid_variant');
    const analysis=item.job?.session?.committedAnalysis;
    if(analysis?.jdText!==undefined&&analysis.jdText!==item.jdText)analysis.stale=true;
  }
  return workspaces;
}

/** @template {Envelope} RecordType @param {RecordType} current */
export function migrateEnvelope(current){
  if(current.workspaceMigration)return current;
  const workspaces=[...current.workspaces];
  if(!workspaces.some(item=>item.id==='legacy')&&(current.job||current.variant)){
    const text=current.job?.session.committedAnalysis.jdText??current.variant?.jobJdText??'';
    workspaces.unshift({id:'legacy',title:'迁移的岗位',company:'',jdText:text,confirmed_job_text:text,
      job:current.job,variant:current.variant,task:null,migrated:true,
      created_at:new Date().toISOString(),updated_at:new Date().toISOString()});
  }
  return {...current,workspaces,workspaceMigration:true};
}

/**
 * Manual edits cap all three labels. Creation accepts the longer imported
 * location field. Keep confirmation independent of metadata-only changes.
 * @param {Workspace} existing
 * @param {{title?:string,company?:string,location?:string,jdText?:string,confirmed?:boolean}} input
 */
export function editWorkspaceRecord(existing,input){
  const fields=/** @type {const} */ (['title','company','location']);
  for(const field of fields){
    const value=input[field];
    if(value!==undefined&&(typeof value!=='string'||value.length>labelLimit))throw new Error('invalid_job_workspace');
  }
  if(input.jdText!==undefined&&(input.confirmed!==true||!validText(input.jdText)))throw new Error('jd_confirmation_required');
  const next={...existing,updated_at:new Date().toISOString(),metadata_source:'user_edit'};
  for(const field of fields){
    const value=input[field];
    if(value!==undefined)next[field]=value.trim();
  }
  if(input.jdText!==undefined&&input.jdText!==existing.confirmed_job_text){
    next.jdText=input.jdText;
    next.confirmed_job_text=input.jdText;
    if(next.job)next.job.session.committedAnalysis.stale=true;
    if(next.variant)next.variant.needsCheck=true;
  }
  return next;
}
