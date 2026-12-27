// @ts-check
import { appendFile } from 'node:fs/promises';
import { join } from 'node:path';

/** @param {Record<string,unknown>} event */
export function sanitizeEvent(event) {
  /** @type {{timestamp:string, state?:string, action?:string, elapsedMs?:number} & Record<string,unknown>} */
  const safe = { timestamp: new Date().toISOString() };
  for (const key of ['event', 'requestId', 'taskId', 'stage', 'errorCategory', 'state']) {
    if (typeof event[key] === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(event[key])) safe[key] = event[key];
  }
  for (const key of ['port', 'attempt', 'latencyMs', 'status', 'inputTokens', 'outputTokens']) {
    if (Number.isFinite(event[key])) safe[key] = event[key];
  }
  if (['pending', 'running', 'completed', 'failed', 'interrupted'].includes(/** @type {string} */ (event.status))) safe.state = /** @type {string} */ (event.status);
  if (typeof event.action === 'string' && /^\/api\/[a-z0-9_/-]{1,80}$/.test(event.action)) safe.action = event.action;
  if (Number.isFinite(event.elapsedMs)) safe.elapsedMs = /** @type {number} */ (event.elapsedMs);
  return safe;
}
/** @param {string} directory @returns {(event:Record<string,unknown>)=>void} */
export function createMetadataLogger(directory) {
  let pending = Promise.resolve();
  return event => {
    const line = JSON.stringify(sanitizeEvent(event)) + '\n';
    pending = pending.then(() => appendFile(join(directory, 'desktop.log'), line, { mode: 0o600 })).catch(() => {});
  };
}
