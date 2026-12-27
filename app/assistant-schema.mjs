// @ts-check
import {randomUUID} from 'node:crypto';
import {taskNames,nextSchedule} from './public/automation-schedule.mjs';
import {taskConditions} from './automation-conditions.mjs';
import {MAIL_BODY_CHARS} from './mail-content-status.mjs';

/** @typedef {import('../ui/assistant-contract.ts').AssistantSnapshot} AssistantSnapshot */
/** @returns {AssistantSnapshot} */
export const emptyAssistantData=()=>({revision:0,accounts:[],messages:[],automations:[],runs:[]});
/** @returns {never} */
export const fail=()=>{throw Error('assistant_invalid_input');};
/** @param {unknown} s */
export const text=(s,n=200)=>typeof s==='string'&&s.trim()&&s.length<=n;

export const MAIL_TYPES=['applied','screening','assessment','written_test','interview','offer','rejection','recruitment','unknown'];
export const AUTOMATION_TYPES=Object.keys(taskNames);
const buckets = /** @type {const} */ ([
  ['accounts',10],['messages',Infinity],['automations',50],['runs',Infinity],
]);
const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
const clockFields = /** @type {const} */ (['dailyTime','weeklyTime']);
const bodyStates = ['ready','empty','images','attachments','encrypted','too_large','unsupported','parse_failed'];
const runStates = ['running','completed','partial','failed','cancelled','interrupted','missed','deduplicated','waiting_authorization'];

/** @param {AssistantSnapshot['accounts'][number]} a */
function validateAccount(a) {
  if (a.manualSyncLimit !== undefined && (!Number.isSafeInteger(a.manualSyncLimit) || a.manualSyncLimit < 1)) fail();
  if (!text(a.id,100) || !text(a.email,254) || !text(a.host,253) || a.port !== 993 ||
      !Number.isSafeInteger(a.cursor) || a.cursor < 0 || typeof a.active !== 'boolean') fail();
}

/** @param {AssistantSnapshot['messages'][number]} m */
function validateMessage(m) {
  if (!text(m.id,100) || (m.accountId != null && m.accountId !== '' && !text(m.accountId,100)) ||
      !text(m.identity,200) || typeof m.subject !== 'string' || m.subject.length > 500 ||
      typeof m.body !== 'string' || m.body.length > MAIL_BODY_CHARS ||
      !MAIL_TYPES.includes(m.type) || !['pending','handled'].includes(m.status) ||
      m.bodyState !== undefined && !bodyStates.includes(m.bodyState) ||
      m.bodyTextVersion !== undefined && (!Number.isSafeInteger(m.bodyTextVersion) || m.bodyTextVersion < 1) ||
      m.bodyFormat !== undefined && !['text','html'].includes(m.bodyFormat) ||
      m.ignored !== undefined && typeof m.ignored !== 'boolean' ||
      m.readAt !== undefined && (typeof m.readAt !== 'string' || !Number.isFinite(Date.parse(m.readAt))) ||
      m.createdWorkspaceId !== undefined && !text(m.createdWorkspaceId,100)) fail();
}

/** @param {AssistantSnapshot['automations'][number]} task */
function validateSchedule(task) {
  if (!text(task.id,100) || !text(task.title) || !AUTOMATION_TYPES.includes(task.type) ||
      !clock.test(task.time) || typeof task.enabled !== 'boolean' || !Number.isSafeInteger(task.revision)) fail();
  try {
    new Intl.DateTimeFormat('en',{timeZone:task.timeZone}).format();
    nextSchedule(Date.now(),task);
    taskConditions(task.type,task.conditions);
  } catch {fail();}
  if (task.timeZoneMode !== undefined && !['system','fixed'].includes(task.timeZoneMode) ||
      (task.nextRunAt !== null || !(task.triggers ?? []).includes('startup') && task.frequency !== 'once') &&
      !Number.isFinite(Date.parse(/** @type {string} */ (task.nextRunAt)))) fail();
}

/** @param {AssistantSnapshot['automations'][number]} a */
function validateSummary(a) {
  if (a.aiModelId !== undefined && (!text(a.aiModelId,100) || a.type !== 'summarize_jobs')) fail();
  if (a.summaryRetryFrom !== undefined && (!a.aiModelId || typeof a.summaryRetryFrom !== 'string' ||
      !Number.isFinite(Date.parse(a.summaryRetryFrom)))) fail();
  if (a.aiConsent && (!/^[a-f0-9]{64}$/.test(a.aiConsent.configurationSignature) ||
      !/^[a-f0-9]{64}$/.test(a.aiConsent.planSignature) || !Number.isFinite(Date.parse(a.aiConsent.createdAt)))) fail();
}

/**
 * Check the stored object in place without normalizing historical fields.
 * Keep the original passes and rejection order for malformed snapshots.
 * @template {AssistantSnapshot} T
 * @param {T} d
 * @returns {T}
 */
export function validateAssistantData(d) {
  if (!d || Object.keys(d).some(k=>!['revision','accounts','messages','automations','runs'].includes(k)) ||
      !Number.isSafeInteger(d.revision) || d.revision < 0) fail();
  for (const [k,limit] of buckets) {
    if (!Array.isArray(d[k]) || d[k].length > limit || new Set(d[k].map(x=>x.id)).size !== d[k].length) fail();
  }
  for (const account of d.accounts) validateAccount(account);
  for (const message of d.messages) validateMessage(message);
  for (const task of d.automations) validateSchedule(task);
  for (const task of d.automations) validateSummary(task);
  for (const task of d.automations) {
    if (task.summaryCompletedJobIds !== undefined && (!task.aiModelId ||
        !Array.isArray(task.summaryCompletedJobIds) ||
        task.summaryCompletedJobIds.some(id => typeof id !== 'string' || !id))) fail();
  }
  for (const task of d.automations) {
    for (const k of clockFields) if (task[k] !== undefined && !clock.test(task[k])) fail();
  }
  for (const r of d.runs) if (!text(r.id,100) || !runStates.includes(r.status) || !text(r.startedAt)) fail();
  // Secrets belong only in the OS-encrypted vault, never the business snapshot/backup.
  /** @param {unknown} v */
  const visit=v=>{if(v&&typeof v==='object')for(const [k,x]of Object.entries(v)){if(/^(password|secret|credential|authorization|accessToken|encrypted)$/i.test(k))fail();visit(x);}};visit(d);return d;
}

/** @param {import('../ui/assistant-contract.ts').AccountInput} input */
export const accountConfig=input=>{
  if(!input||Object.keys(input).some(k=>!['id','provider','email','host','port'].includes(k))||input.id&&!/^[a-zA-Z0-9_-]{1,100}$/.test(input.id))fail();
  if(!text(input.email,254)||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim()))throw Error('mail_invalid_email');
  /** @type {Record<string,string>} */
  const hosts={gmail:'imap.gmail.com',qq:'imap.qq.com','163':'imap.163.com','126':'imap.126.com'};
  const host=hosts[input.provider]??input.host;
  if(!['qq','163','126','gmail','custom'].includes(input.provider)||!text(host,253)||!/^[a-zA-Z0-9.-]+$/.test(host)||!host.includes('.')||input.port!==undefined&&input.port!==993)fail();
  return {id:input.id??randomUUID(),provider:input.provider,email:input.email.trim(),host:host.toLowerCase(),port:993};
};
