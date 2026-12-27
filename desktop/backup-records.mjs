// @ts-check
import {validateAiUsage} from './ai-usage.mjs';

/** @typedef {import('../ui/backup-contract.ts').BackupPreferences} Preferences */

// Only the original group names and their successors are accepted. Unknown
// entries must be rejected at inspection time before anything is restored.
const navigation = /** @type {const} */ ([
  'collapsed','开始','求职准备','岗位','配置','系统','工作台','找机会',
  '求职管理','效率工具','我的资料','更多工具','底部设置','当前岗位'
]);

/** @param {unknown} value @param {readonly string[]} allowed @returns {asserts value is Record<string,unknown>} */
export function exactKeys(value, allowed) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(key => !allowed.includes(key))) {
    throw new Error('backup_unknown_entry');
  }
}

/** @returns {never} */
function invalid() {
  throw new Error('backup_invalid_settings');
}

/** @param {unknown} value @returns {Preferences} */
export function validatePreferences(value) {
  exactKeys(value, ['main','lightweight','aiUsage','ui']);
  const normalized = structuredClone(value);
  /** @param {unknown} slot @returns {asserts slot is Record<string,unknown>} */
  function checkSlot(slot) {
    exactKeys(slot, ['provider','strength','strategy']);
    if (typeof slot.provider !== 'string' || !/^[a-z][a-z0-9_-]{0,63}$/.test(slot.provider) ||
        typeof slot.strength !== 'string' || !['basic','standard','strong'].includes(slot.strength)) invalid();
  }
  const {main, lightweight} = value;
  checkSlot(main);
  checkSlot(lightweight);
  if (typeof lightweight.strategy !== 'string' || !['follow_main','independent','disabled'].includes(lightweight.strategy)) invalid();
  if (main.strategy !== undefined) invalid();
  if (normalized.aiUsage !== undefined) {
    try {
      normalized.aiUsage = validateAiUsage(normalized.aiUsage);
    } catch {
      invalid();
    }
  }
  if (value.ui !== undefined) {
    exactKeys(value.ui, navigation);
    if (Object.values(value.ui).some(item => typeof item !== 'boolean')) invalid();
  }
  // The object is cloned before validation so normalization never changes the source.
  return /** @type {Record<string,unknown> & Preferences} */ (normalized);
}

/** @typedef {Partial<Record<typeof navigation[number],boolean>>} NavigationPreferences */

// A backup may retain task progress, never its input or result. Active tasks
// reopen as interrupted. Keep the key order used by existing logical archives.
const historyFields = /** @type {const} */ ([
  'task_id','task_type','job_workspace_id','created_at','started_at','finished_at','updated_at','status','attempts'
]);

/** @param {Partial<Record<typeof historyFields[number],unknown>> & {status?: string} | null | undefined} value */
export function taskHistory(value) {
  if (!value) return null;
  const active = value.status === 'pending' || value.status === 'running';
  const interrupted = active || value.status === 'interrupted';
  const kept = historyFields.filter(name => value[name] !== undefined).map(name => [name,value[name]]);
  return {
    ...Object.fromEntries(kept),
    input:{},
    result:null,
    error:value.status === 'failed' ? 'task_execution_failed' : interrupted ? 'task_interrupted' : null,
    ...(active ? {status:'interrupted'} : {})
  };
}
