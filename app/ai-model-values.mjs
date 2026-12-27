// @ts-check
import {ledgerSummary} from './ai-ledger-summary.mjs';

/**
 * @typedef {{inputTokens:number|null,outputTokens:number|null,totalTokens:number|null}} Tokens
 * @typedef {Tokens & {
 *   id:string, provider:string, modelId:string, time:string, connectionId?:string,
 *   status:'success'|'failed'|'cancelled'
 * }} RecordedUsage
 * @typedef {{input_tokens?:unknown,prompt_tokens?:unknown,output_tokens?:unknown,
 *            completion_tokens?:unknown,total_tokens?:unknown}} WireUsage
 */

/** @param {unknown} value @param {number} [limit] */
export const modelText = (value, limit=200) =>
  typeof value==='string' && value.trim().length>0 && value.length<=limit && !/[\r\n]/.test(value);

/** @param {unknown} value @returns {value is number} */
const count = value => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

/** @param {unknown} value */
export function usageCount(value) {
  return count(value) ? value : null;
}

/** @param {WireUsage | null | undefined} raw @returns {Tokens} */
export function officialUsage(raw) {
  return {
    inputTokens:usageCount(raw?.input_tokens ?? raw?.prompt_tokens),
    outputTokens:usageCount(raw?.output_tokens ?? raw?.completion_tokens),
    totalTokens:usageCount(raw?.total_tokens),
  };
}

/** @type {(keyof Tokens)[]} */
const totals = ['inputTokens','outputTokens','totalTokens'];

// Preserve optional history fields and record order. Never fill in a total
// from partial billing data or require a connection on an older receipt.
/** @param {unknown} rows @returns {RecordedUsage[]} */
export function validateLedger(rows) {
  if (!Array.isArray(rows) || new Set(rows.map(row=>row.id)).size!==rows.length) {
    throw Error('ai_invalid_ledger');
  }
  for (const row of rows) {
    if (!modelText(row.id) || !modelText(row.modelId) || !modelText(row.provider) ||
        !Number.isFinite(Date.parse(row.time)) || !['success','failed','cancelled'].includes(row.status) ||
        totals.some(key=>row[key]!==null && !count(row[key]))) {
      throw Error('ai_invalid_ledger');
    }
  }
  return rows;
}

/**
 * @template {RecordedUsage} Row
 * @param {Row[]} all
 * @param {string} zone
 * @param {string | null | undefined} connectionId
 * @param {()=>number} now
 */
export function usageReport(all, zone, connectionId, now) {
  const records = connectionId ? all.filter(row=>row.connectionId===connectionId) : all;
  return {records, summary:ledgerSummary(records, zone, now())};
}
