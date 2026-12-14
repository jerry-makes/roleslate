import { appendFile } from 'node:fs/promises';
import { join } from 'node:path';

export function sanitizeEvent(event) {
  const safe = { timestamp: new Date().toISOString() };
  for (const key of ['event', 'requestId', 'taskId', 'stage', 'errorCategory', 'state']) {
    if (typeof event[key] === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(event[key])) safe[key] = event[key];
  }
  for (const key of ['port', 'attempt', 'latencyMs', 'status', 'inputTokens', 'outputTokens']) {
    if (Number.isFinite(event[key])) safe[key] = event[key];
  }
  if (['pending', 'running', 'completed', 'failed', 'interrupted'].includes(event.status)) safe.state = event.status;
  if (typeof event.action === 'string' && /^\/api\/[a-z0-9_/-]{1,80}$/.test(event.action)) safe.action = event.action;
  if (Number.isFinite(event.elapsedMs)) safe.elapsedMs = event.elapsedMs;
  return safe;
}
export function createMetadataLogger(directory) {
  let pending = Promise.resolve();
  return event => {
    const line = JSON.stringify(sanitizeEvent(event)) + '\n';
    pending = pending.then(() => appendFile(join(directory, 'desktop.log'), line, { mode: 0o600 })).catch(() => {});
  };
}
