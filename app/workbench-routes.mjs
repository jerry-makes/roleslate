// @ts-check
import {workbenchUrl as urls} from './public/workbench-paths.mjs';
import {assistantNotifications, poolNotification} from './notification-events.mjs';
import {validateToolArgs} from './agent-tools.mjs';
import {WORK_SCHEMAS, workbenchFormSchema} from './workbench-tools.mjs';
import {workbenchError} from './workbench-service.mjs';
import {readJson, sendJson} from './workbench-http.mjs';

/** @typedef {import('node:http').IncomingMessage & {url:string}} Request */
/** @typedef {import('node:http').ServerResponse} Response */
/** @typedef {import('../ui/src/notification-contract').ReplySession} ReplySession */
/** @typedef {import('../ui/src/notification-contract').PoolResult} PoolResult */
/** @typedef {Record<string,unknown> & {
 *  action:keyof typeof WORK_SCHEMAS, args:unknown, confirmed?:unknown,
 *  confirmedDestination?:unknown, confirmedRevision?:unknown, localOnly?:unknown, removeCache?:unknown,
 *  scheduleConfirmation?:unknown, expectedRevision?:unknown, targetVersion?:unknown,
 *  id?:unknown, limit?:unknown, runId?:unknown, accountId?:unknown
 * }} Input */
/** @typedef {{assistantData?:{revision?:number}}} Snapshot */
/** @typedef {Record<string,unknown> & {
 *   targetVersion?:unknown, expectedRevision?:unknown, scheduleConfirmation?:unknown
 * }} Prepared */
/** @typedef {(key:string, input:Input)=>Promise<unknown>} Mutation */
/** @typedef {{
 *   readPoolNotification(key:string):Promise<unknown>,
 *   readCalendarNotifications(key:string, checkedAt:number):Promise<unknown>,
 *   readAgent?(key:string):Promise<{sessions?:ReplySession[]}|undefined>,
 *   setMailOnOpen:Mutation
 * } & Omit<ReturnType<typeof import('./notification-store.mjs').createNotificationStore>,'waitForNotificationWrites'>} Store */
/** @typedef {{
 *   view(key:string, params:URLSearchParams|null):Promise<unknown>,
 *   historyPage(key:string, params:URLSearchParams):Promise<unknown>,
 *   notificationSnapshot(key:string):Promise<object>,
 *   summaryPage(key:string, run:string|null, page:number):Promise<unknown>,
 *   connectionProgress(key:string):unknown,
 *   mail(key:string, id:string|null):Promise<unknown>,
 *   mailAssociation(key:string, id:string|null):Promise<unknown>,
 *   saveAccount:Mutation, pasteMail:Mutation, refreshMailBody:Mutation,
 *   testAccount(key:string, input:Input, options?:{save:true}):Promise<unknown>,
 *   setManualSyncLimit(key:string, id:unknown, limit:unknown):Promise<unknown>,
 *   removeAccount(key:string, id:unknown, options:{removeCache:boolean}):Promise<unknown>,
 *   startSync(key:string, id:unknown):Promise<unknown>, stopMail(key:string, id:unknown):unknown,
 *   startTask(key:string, id:unknown, options:{localOnly:boolean, confirmedRevision:unknown, confirmedDestination:unknown}):Promise<unknown>,
 *   stopTask(key:string, runId:unknown):unknown,
 *   prepare(state:Snapshot, action:Input['action'], args:unknown, now:number):{input:Prepared, preview:unknown},
 *   action(key:string, input:Prepared):Promise<unknown>
 * }} Service */
/** @typedef {{
 *   baseStore:Store, workbench:Service, now:()=>number,
 *   workflowSnapshot(key:string, args:unknown):Promise<Snapshot>,
 *   opportunityDiscovery:{progress(key:string):PoolResult|null|undefined},
 *   sourceJobs:{notifications(key:string):unknown}
 * }} Context */

// The server has already checked origin, session, profile and task state.
// The service owns validation of the operation-specific payloads.
/** @param {Request} request @param {Response} response @param {string} key @param {Context} context */
export async function handleWorkbenchRequest(request, response, key, context) {
  const {baseStore, workbench, now, workflowSnapshot, opportunityDiscovery, sourceJobs} = context;
  try {
    const url = new URL(request.url, 'http://localhost');
    const path = url.pathname;
    const params = url.searchParams;
    let result;
    if (request.method === 'GET') {
      switch (path) {
        case urls.view:
          result = await workbench.view(key, params.has('page') ? params : null);
          break;
        case urls.notifications: {
          /** @type {unknown} */
          let pool = poolNotification(opportunityDiscovery.progress(key));
          if (!pool) pool = await baseStore.readPoolNotification(key);
          const settings = await baseStore.readNotificationSettings(key);
          const checkedAt = now();
          const [status, calendar, replies, inView, disposition] = await Promise.all([
            workbench.notificationSnapshot(key),
            settings.calendar === false ? [] : baseStore.readCalendarNotifications(key, checkedAt),
            settings.assistant === false ? [] :
              Promise.resolve(baseStore.readAgent?.(key)).then(a => assistantNotifications(a?.sessions ?? [], checkedAt)),
            baseStore.readNotificationInView(key),
            baseStore.readNotificationDisposition(key),
          ]);
          result = {...status, settings, calendar, replies, inView, disposition, sourceSearches: sourceJobs.notifications(key),
            motionObservedAt: checkedAt, motionReadAt: now(), pool};
          break;
        }
        case urls.history:
          result = await workbench.historyPage(key, params);
          break;
        case urls.summaryPage:
          result = await workbench.summaryPage(key, params.get('run'), Number(params.get('page')));
          break;
        case urls.connectionProgress:
          result = workbench.connectionProgress(key);
          break;
        case urls.association:
          result = await workbench.mailAssociation(key, params.get('id'));
          break;
        case urls.mail:
          result = await workbench.mail(key, params.get('id'));
          break;
        default:
          sendJson(response, 404, {error: 'not_found'});
          return;
      }
    } else if (request.method === 'POST') {
      // Even an unknown write uses the existing JSON reader and 400 error envelope.
      const input = /** @type {Input} */ (await readJson(request));
      switch (path) {
        case urls.notificationSettings:
          result = await baseStore.setNotificationSetting(key, input);
          break;
        case urls.inView:
          result = await baseStore.rememberNotificationInView(key, input);
          break;
        case urls.disposition:
          result = await baseStore.editNotificationDisposition(key, input);
          break;
        case urls.syncOnOpen:
          requireConfirmation(input);
          result = await baseStore.setMailOnOpen(key, input);
          break;
        case urls.saveAccount:
          result = await workbench.saveAccount(key, input);
          break;
        case urls.connect:
          result = await workbench.testAccount(key, input, {save: true});
          break;
        case urls.testAccount:
          result = await workbench.testAccount(key, input);
          break;
        case urls.syncLimit:
          requireConfirmation(input);
          result = await workbench.setManualSyncLimit(key, input.id, input.limit);
          break;
        case urls.removeAccount:
          requireConfirmation(input);
          result = await workbench.removeAccount(key, input.id, {removeCache: input.removeCache === true});
          break;
        case urls.sync:
          requireConfirmation(input);
          result = await workbench.startSync(key, input.accountId);
          break;
        case urls.paste:
          result = await workbench.pasteMail(key, input);
          break;
        case urls.mailBody:
          result = await workbench.refreshMailBody(key, input);
          break;
        case urls.stopMail:
          result = workbench.stopMail(key, input.accountId);
          break;
        case urls.run:
          requireConfirmation(input);
          result = await workbench.startTask(key, input.id, {
            localOnly: input.localOnly === true,
            confirmedRevision: input.confirmedRevision,
            confirmedDestination: input.confirmedDestination,
          });
          break;
        case urls.stop:
          result = workbench.stopTask(key, input.runId);
          break;
        case urls.preview:
        case urls.action: {
          const preview = path === urls.preview;
          if (!preview) requireConfirmation(input);
          if (!WORK_SCHEMAS[input.action]) throw Error('assistant_invalid_input');
          validateToolArgs(input.args, workbenchFormSchema(input.action, input.args));
          const state = await workflowSnapshot(key, input.args);
          const prepared = workbench.prepare(state, input.action, input.args, now());
          const proposal = prepared.input;
          if (preview) {
            if (input.targetVersion !== undefined && input.targetVersion !== proposal.targetVersion) {
              throw Error('assistant_revision_conflict');
            }
            result = {preview: prepared.preview, revision: proposal.expectedRevision, scheduleConfirmation: proposal.scheduleConfirmation};
          } else {
            if (proposal.scheduleConfirmation !== input.scheduleConfirmation) throw Error('ai_configuration_changed');
            if (proposal.expectedRevision !== input.expectedRevision &&
                (!Number.isSafeInteger(input.expectedRevision) || input.expectedRevision !== (state.assistantData?.revision ?? 0))) {
              throw Error('assistant_revision_conflict');
            }
            result = await workbench.action(key, {...proposal, expectedRevision: input.expectedRevision});
          }
          break;
        }
        default:
          throw Error('assistant_invalid_input');
      }
    } else {
      sendJson(response, 404, {error: 'not_found'});
      return;
    }
    sendJson(response, 200, result);
  } catch (cause) {
    const error = /** @type {Error & {failure?:{message?:string}}} */ (cause);
    const conflict = ['assistant_revision_conflict', 'career_revision_conflict'].includes(error.message);
    sendJson(response, conflict ? 409 : 400, {
      error: workbenchError(error), ...(error.failure ? {failure: error.failure} : {}),
    });
  }
}

/** @param {Input} input */
function requireConfirmation(input) {
  if (input.confirmed !== true) throw Error('assistant_invalid_input');
}
