import { mkdir, readFile, open, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

export async function atomicJson(path, value) {
  const temporary = path + '.' + randomUUID() + '.tmp';
  try {
    const file = await open(temporary, 'wx', 0o600);
    try { await file.writeFile(JSON.stringify(value)); await file.sync(); } finally { await file.close(); }
    await rename(temporary, path);
  } finally { await rm(temporary, { force: true }); }
}
export async function readJson(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return fallback; throw new Error('local_settings_unavailable'); }
}
export async function prepareDirectories(root) {
  const directories = Object.fromEntries(['data', 'settings', 'credentials', 'logs', 'diagnostics'].map(name => [name, join(root, name)]));
  await Promise.all(Object.values(directories).map(path => mkdir(path, { recursive: true })));
  return directories;
}
