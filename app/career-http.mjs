// @ts-check
import {createHash} from 'node:crypto';
import {applicationOverview} from './applications.mjs';
import {printResumeHtml, variantIsStale} from './resume-variant.mjs';
import {readJson, sendJson} from './workbench-http.mjs';

/** @typedef {import('node:http').IncomingMessage & {url:string}} Request */
/** @typedef {import('node:http').ServerResponse} Response */
/** @typedef {import('../ui/src/career-contract').CareerState} CareerState */
/** @typedef {Pick<CareerState['jobOpportunities'][number], 'id'|'title'|'company'>} JobOption */
/** @typedef {CareerState['workspaces'][number] & {
 *   updated_at:string, variant?:{status:string}|null,
 *   job?:{session?:{committedAnalysis?:{stale?:boolean}}}
 * }} Workspace */
/** @typedef {{content:import('./resume-print.mjs').PrintDocument}} Snapshot */
/** @typedef {{
 *   readCareer(key:string):Promise<{career:{resumes:(Snapshot & {id:string})[]}}>,
 *   readPoolApplication(key:string, opportunity:string|null):Promise<unknown>,
 *   readCareerNotes(key:string, filter:{compact:boolean,jobKey:string|null}):Promise<unknown>,
 *   queryJobOpportunities(key:string, params:URLSearchParams):Promise<{items:JobOption[],total:number}>,
 *   readCareerResources(key:string, job:string|null, stage:string|null, mail:string|null):Promise<unknown>,
 *   editCareer(key:string, input:unknown):Promise<object>
 * }} CareerStore */
/** @typedef {{
 *   readApplications(key:string):Promise<(CareerState['applications'][number] & {submitted_resume_snapshot?:Snapshot|null})[]>,
 *   readWorkspaces(key:string):Promise<Workspace[]>,
 *   read(key:string):Promise<import("./resume-variant-contract").Profile>,
 *   startApplication(key:string, id:unknown):Promise<unknown>,
 *   editApplication(key:string, input:unknown):Promise<unknown>
 * }} ApplicationStore */

// These sets deliberately differ. Errors outside the endpoint's contract stay private.
const careerErrors = new Set([
  'invalid_career_input', 'career_job_not_found', 'career_item_not_found', 'career_revision_conflict',
  'no_active_evidence', 'variant_required', 'jd_confirmation_required', 'invalid_job_workspace',
  'invalid_application_input', 'invalid_application_date', 'application_revision_conflict',
  'current_reviewed_resume_required', 'submitted_snapshot_immutable'
]);
const applicationErrors = new Set([
  'application_revision_conflict', 'application_workspace_conflict', 'career_revision_conflict',
  'invalid_career_input', 'invalid_application_input', 'invalid_application_date', 'invalid_application_url',
  'invalid_application_operation', 'application_event_not_found', 'application_key_event_required',
  'current_reviewed_resume_required', 'submitted_snapshot_immutable', 'application_event_limit', 'job_workspace_not_found'
]);

/** @param {Response} response @param {unknown} error @param {Set<string>} allowed @param {string} fallback */
function sendFailure(response, error, allowed, fallback) {
  const {message} = /** @type {Error} */ (error);
  const code = allowed.has(message) ? message : fallback;
  sendJson(response, code === fallback ? 502 : code.endsWith('conflict') ? 409 : 400, {error:code});
}

/** @param {Response} response @param {Snapshot} resume */
function printSnapshot(response, resume) {
  response.writeHead(200, {
    'content-type':'text/html; charset=utf-8',
    'cache-control':'no-store',
    'content-security-policy':"default-src 'none'; script-src 'self'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'",
    'x-content-type-options':'nosniff'
  });
  response.end(printResumeHtml(resume.content));
}

/** @param {Request} request @param {Response} response @param {CareerStore} store @param {string} key */
export async function handleCareerRequest(request, response, store, key) {
  const {pathname,searchParams:params} = new URL(request.url, 'http://localhost');
  try {
    if (request.method === 'GET') {
      switch (pathname) {
        case '/api/profile/career':
          return sendJson(response, 200, await store.readCareer(key));
        case '/api/profile/career/pool-application':
          return sendJson(response, 200, {application:await store.readPoolApplication(key, params.get('opportunity'))});
        case '/api/profile/career/notes':
          return sendJson(response, 200, await store.readCareerNotes(key, {
            compact:params.get('compact') === '1', jobKey:params.get('jobKey')
          }));
        case '/api/profile/career/job-options': {
          const result = await store.queryJobOpportunities(key, new URLSearchParams({
            q:params.get('q') ?? '', status:'all', riskGroup:'all', sort:'titleAZ', pageSize:'20'
          }));
          const items = result.items.map(item => ({key:'o:'+item.id, title:item.title, company:item.company}));
          return sendJson(response, 200, {items, total:result.total});
        }
        case '/api/profile/career/resources':
          return sendJson(response, 200, await store.readCareerResources(key,
            params.get('jobKey'), params.get('stageId'), params.get('mailId')));
        case '/api/profile/career/print': {
          const {career} = await store.readCareer(key);
          const resume = career.resumes.find(row => row.id === params.get('id'));
          if (!resume) return sendJson(response, 404, {error:'career_item_not_found'});
          return printSnapshot(response, resume);
        }
      }
    }
    if (request.method === 'POST' && pathname === '/api/profile/career/edit') {
      const result = await store.editCareer(key, await readJson(request));
      return sendJson(response, 200, {saved:true, ...result});
    }
    sendJson(response, 404, {error:'not_found'});
  } catch (error) {
    sendFailure(response, error, careerErrors, 'career_unavailable');
  }
}

/** @param {Request} request @param {Response} response @param {ApplicationStore} store @param {string} key */
export async function handleApplicationRequest(request, response, store, key) {
  const {pathname,searchParams:params} = new URL(request.url, 'http://localhost');
  try {
    if (request.method === 'GET') {
      const apps = await store.readApplications(key);
      const workspaces = await store.readWorkspaces(key);
      if (pathname === '/api/profile/applications/print') {
        const app = apps.find(row => row.id === params.get('id'));
        if (!app?.submitted_resume_snapshot) return sendJson(response, 404, {error:'submitted_resume_not_found'});
        return printSnapshot(response, app.submitted_resume_snapshot);
      }
      if (pathname !== '/api/profile/applications') return sendJson(response, 404, {error:'not_found'});
      const profile = await store.read(key);
      const visible = workspaces.map(w => ({
        id:w.id, title:w.title, company:w.company, updated_at:w.updated_at,
        jdHash:createHash('sha256').update(w.confirmed_job_text).digest('hex'),
        hasResume:!!w.variant,
        resumeNeedsCheck:!!w.variant && (w.variant.status !== 'reviewed' ||
          variantIsStale(w.variant, profile, {jdText:w.confirmed_job_text}) ||
          !!w.job?.session?.committedAnalysis?.stale)
      }));
      return sendJson(response, 200, applicationOverview(apps, visible, {
        status:params.get('status') ?? '', query:params.get('query') ?? ''
      }));
    }
    if (request.method !== 'POST') return sendJson(response, 405, {error:'method_not_allowed'});
    const input = /** @type {{job_workspace_id?:unknown}} */ (await readJson(request));
    if (pathname === '/api/profile/applications/start') {
      return sendJson(response, 200, {application:await store.startApplication(key, input.job_workspace_id)});
    }
    if (pathname === '/api/profile/applications/edit') {
      return sendJson(response, 200, {application:await store.editApplication(key, input)});
    }
    sendJson(response, 404, {error:'not_found'});
  } catch (error) {
    sendFailure(response, error, applicationErrors, 'application_unavailable');
  }
}
