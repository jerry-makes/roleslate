// Only the development entry uses this policy; production routing is unchanged.
import { lstatSync, readdirSync } from 'node:fs';
import { isAbsolute, relative, resolve, dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ISOLATED_PARENT = fileURLToPath(new URL('../.scratch/ai-job-assistant-mvp/phase-4b-isolated/', import.meta.url));
const inside = (parent, path) => { const r = relative(parent, path); return r !== '' && r !== '..' && !r.startsWith('..' + (process.platform === 'win32' ? '\\' : '/')) && !isAbsolute(r); };
const stat = path => { try { return lstatSync(path); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
const check = path => {
  const s = stat(path);
  if (s && (s.isSymbolicLink() || (!s.isDirectory() && !s.isFile()) || (s.isFile() && s.nlink > 1))) throw Error('isolated_path_redirected');
  return s;
};
export function assertIsolatedRoot(root, parent=ISOLATED_PARENT) {
  if(typeof parent!=='string'||!isAbsolute(parent))throw Error('isolated_root_required');
  const base=resolve(parent),kind=basename(base);
  // The two pre-existing acceptance profiles can remain in their own .qa-data
  // directory if the desktop acceptance launcher explicitly supplies it.
  const qa=kind==='.qa-data'&&['standard','blank'].includes(basename(root))&&stat(base)?.isDirectory();
  const scratch=kind==='phase-4b-isolated'&&basename(dirname(base))==='ai-job-assistant-mvp'&&basename(dirname(dirname(base)))==='.scratch';
  if(!qa&&!scratch)throw Error('isolated_root_required');
  if (!isAbsolute(root) || !inside(resolve(parent), resolve(root))) throw Error('isolated_root_required');
  if (dirname(root) !== resolve(parent) || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(relative(parent, root))) throw Error('isolated_run_name_required');
  if (stat(root) && !stat(root).isDirectory()) throw Error('isolated_directory_required');
  // Reject ancestor junctions and links inside the test tree, before any store reads.
  for (let p = resolve(root); ; p = dirname(p)) { check(p); if (p === dirname(p)) break; }
  const visit = p => { const s = check(p); if (s?.isDirectory()) for (const name of readdirSync(p)) visit(join(p, name)); };
  visit(root);
}
export function resolveWebDevIsolation(env = process.env) {
  if (env.WEB_DEV_ISOLATED === undefined || env.WEB_DEV_ISOLATED === 'false') return null;
  if (env.WEB_DEV_ISOLATED !== 'true' || !env.WEB_DEV_DATA_ROOT?.trim() || !isAbsolute(env.WEB_DEV_DATA_ROOT)) throw Error('invalid_isolation_configuration');
  const root = resolve(env.WEB_DEV_DATA_ROOT);
  assertIsolatedRoot(root);
  // Also reject overlap with an explicitly configured ordinary store (without reading it).
  if (env.PROFILE_STORE_DIR) {
    const ordinary = resolve(env.PROFILE_STORE_DIR);
    if (relative(ordinary, root) === '' || inside(ordinary, root) || inside(root, ordinary)) throw Error('isolated_root_overlap');
  }
  if (env.WEB_DEV_LIGHTWEIGHT_TASKS !== undefined && !['true','false'].includes(env.WEB_DEV_LIGHTWEIGHT_TASKS)) throw Error('invalid_task_configuration');
  return { root, main: false, resumeExtraction: false, lightweightLive: false, backgroundAI: false,
    userTriggeredLightweightTasks: env.WEB_DEV_LIGHTWEIGHT_TASKS === 'true' };
}

const localPosts = new Set(['/api/beta-access', '/api/profile/edit', '/api/profile/delete', '/api/profile/delete-resume',
  '/api/profile/restore', '/api/profile/workspaces', '/api/profile/workspaces/edit', '/api/profile/delete-workspace',
  '/api/profile/applications/start', '/api/profile/applications/edit', '/api/profile/opportunities',
  '/api/profile/roles/edit', '/api/profile/save-followup', '/api/profile/skip']);
export function isolationGuard(root, userTriggeredLightweightTasks = false) {
  let unsafe = false;
  return request => {
    try { if (unsafe) throw Error('isolated_path_redirected'); assertIsolatedRoot(root); }
    catch { unsafe = true; }
    let url; try { url = new URL(request.url, 'http://localhost'); } catch { return false; }
    const localJob = /^\/api\/profile\/opportunities\/[a-f0-9-]{36}(?:\/(?:context|plan|status|convert))?$/.test(url.pathname);
    const allowed = !unsafe && (['GET', 'HEAD'].includes(request.method) ||
      (request.method === 'POST' && (localPosts.has(request.url) ||
        (userTriggeredLightweightTasks && ['/api/profile/job-search/search','/api/profile/job-search/screen'].includes(request.url)))) ||
      (localJob && ['POST','PATCH','DELETE'].includes(request.method)));
    // Existing server owns the 403 response; guards must not write headers.
    return allowed;
  };
}
