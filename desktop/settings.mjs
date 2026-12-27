// @ts-check
import { mkdir, readFile, open, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

/** @param {string} path @param {unknown} value */
export async function atomicJson(path, value) {
  const temporary = path + '.' + randomUUID() + '.tmp';
  try {
    const file = await open(temporary, 'wx', 0o600);
    try { await file.writeFile(JSON.stringify(value)); await file.sync(); } finally { await file.close(); }
    await rename(temporary, path);
  } finally { await rm(temporary, { force: true }); }
}
/**
 * Always validate the decoded payload at the caller, including for legacy files.
 * @param {string} path
 * @param {unknown} fallback
 * @returns {Promise<unknown>}
 */
export async function readJson(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch (error) { if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return fallback; throw new Error('local_settings_unavailable'); }
}
/** @param {string} root */
export async function prepareDirectories(root) {
  const names = /** @type {const} */ (['data', 'settings', 'credentials', 'logs', 'diagnostics']);
  const directories = /** @type {Record<typeof names[number], string>} */ (
    Object.fromEntries(names.map(name => [name, join(root, name)]))
  );
  await Promise.all(Object.values(directories).map(path => mkdir(path, { recursive: true })));
  return directories;
}
