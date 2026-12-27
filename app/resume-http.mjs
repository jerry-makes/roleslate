// @ts-check
import {optimizationContext, jobMaterialsContext} from './resume-optimization.mjs';
import {printResumeHtml} from './resume-variant.mjs';
import {readJson, sendJson} from './workbench-http.mjs';

/** @typedef {import('node:http').IncomingMessage & {url: string}} Request */
/** @typedef {import('node:http').ServerResponse} Response */
/** @typedef {import('../ui/src/resume-library-contract').StoredResumeLibrary<import('./resume-print.mjs').PrintDocument>} Library */
/** @typedef {{
 * readResumeJobEntry(key: string, job: string | null, options: {includeAvailable: boolean}): Promise<unknown>,
 * readIndependentResumes(key: string): Promise<{library?: Library | null}>,
 * editIndependentResume(key: string, input: unknown): Promise<unknown>,
 * readResumeEditor(key: string, workspace: string | null): Promise<unknown>,
 * editResumeEditor(key: string, workspace: string | null, input: unknown): Promise<unknown>,
 * recordResumeSubmission(key: string, input: unknown): Promise<unknown>
 * }} Store */
/** @typedef {(key: string, filter: {jobKey: string | null}) => Promise<import("./independent-resume-contract").LibraryState>} WorkflowSnapshot */

const editorErrors = new Set([
  'job_workspace_not_found', 'variant_revision_conflict', 'resume_draft_conflict',
  'resume_workspace_conflict', 'resume_sources_changed', 'invalid_resume_editor',
  'new_fact_requires_profile_evidence', 'edited_text_review_required', 'career_item_not_found',
  'invalid_personal_information', 'invalid_experience', 'invalid_experience_details',
  '请输入有效的邮箱地址', '请输入有效的手机或联系电话',
]);

/** @param {unknown} error */
function message(error) {
  return /** @type {Error} */ (error).message;
}

/**
 * @param {Request} request @param {Response} response
 * @param {WorkflowSnapshot} snapshot @param {string} key
 */
export async function handleResumeContext(request, response, snapshot, key) {
  try {
    const query = new URL(request.url, 'http://localhost').searchParams;
    const job = query.get('job');
    const state = await snapshot(key, {jobKey: job});
    const project = query.get('mode') === 'job_materials' ? jobMaterialsContext : optimizationContext;
    /** @type {ReturnType<typeof optimizationContext> & Partial<Pick<ReturnType<typeof jobMaterialsContext>, 'materials'>>} */
    const c = project(state, query.get('id'), job);
    const {materials} = c;
    sendJson(response, 200, {
      ...(materials ? {
        editableCount: materials.editable.length,
        materialCandidates: materials.candidates.length,
        exclusive: materials.exclusive,
        editingDraft: materials.hasDraft,
      } : {}),
      ready: c.ready, jobText: c.jobText, jobTextSource: c.jobTextSource, requirements: c.requirements,
      factConflict: c.facts.conflicts.length > 0,
      analysisId: c.analysis?.analysisId, workspaceId: c.job.workspace?.id,
      workspaceUpdatedAt: c.job.workspace?.updated_at, applicationRevision: c.job.application?.revision ?? 0,
      alreadySubmitted: !!(c.job.application?.applied_at || c.job.application?.submitted_resume_snapshot),
      fingerprint: c.fingerprint,
    });
  } catch (error) {
    sendJson(response, 409, {error: message(error)});
  }
}

/**
 * @param {Request} request @param {Response} response
 * @param {Pick<Store, 'recordResumeSubmission'>} store @param {string} key
 */
export async function handleResumeSubmission(request, response, store, key) {
  try {
    sendJson(response, 200, await store.recordResumeSubmission(key, await readJson(request)));
  } catch (error) {
    sendJson(response, 409, {error: message(error)});
  }
}

/**
 * @param {Request} request @param {Response} response
 * @param {Pick<Store, 'readResumeJobEntry' | 'readIndependentResumes' | 'editIndependentResume'>} store
 * @param {string} key
 */
export async function handleResumeLibrary(request, response, store, key) {
  try {
    const query = new URL(request.url, 'http://localhost').searchParams;
    if (request.method === 'GET') {
      if (query.has('forJob')) {
        sendJson(response, 200, await store.readResumeJobEntry(key, query.get('forJob'), {
          includeAvailable: query.get('available') === '1',
        }));
        return;
      }
      const result = await store.readIndependentResumes(key);
      const id = query.get('print');
      if (!id) {
        sendJson(response, 200, result);
        return;
      }
      const item = result.library?.items.find(row => row.id === id);
      if (!item) throw Error('resume_not_found');
      const revision = query.get('version');
      const saved = revision ? item.versions?.find(row => row.id === revision) : null;
      if (revision && !saved) throw Error('resume_version_not_found');
      response.writeHead(200, {'content-type': 'text/html; charset=utf-8'});
      response.end(printResumeHtml(saved?.document ?? item.document));
    } else if (request.method === 'POST') {
      sendJson(response, 200, await store.editIndependentResume(key, await readJson(request)));
    } else {
      sendJson(response, 405, {error: 'method_not_allowed'});
    }
  } catch (error) {
    const detail = message(error);
    const code = /^(resume_|invalid_resume)/.test(detail) ? detail : 'resume_library_unavailable';
    sendJson(response, code === 'resume_not_found' ? 404 : 409, {error: code});
  }
}

/**
 * @param {Request} request @param {Response} response
 * @param {Pick<Store, 'readResumeEditor' | 'editResumeEditor'>} store @param {string} key
 */
export async function handleResumeEditor(request, response, store, key) {
  const general = request.headers['x-resume-scope'] === 'general';
  const workspace = request.headers['x-job-workspace-id'];
  try {
    if (general ? !!workspace : typeof workspace !== 'string' || !workspace) throw Error('resume_workspace_conflict');
    const id = general ? null : /** @type {string} */ (workspace);
    const result = request.method === 'GET' ? await store.readResumeEditor(key, id)
      : request.method === 'POST' ? await store.editResumeEditor(key, id, await readJson(request)) : null;
    sendJson(response, result ? 200 : 405, result ?? {error: 'method_not_allowed'});
  } catch (error) {
    const code = message(error);
    sendJson(response, 409, {error: editorErrors.has(code) ? code : 'resume_editor_unavailable'});
  }
}
