// @ts-check
import {PROFILE_BUNDLE_TYPE, PROFILE_FILE_LIMIT, readProfileBundle} from './public/profile-archive.mjs';
import {PROFILE_ARCHIVE_BYTES} from './public/profile-fields.mjs';

/** @typedef {import('node:http').IncomingMessage} Request */
/** @typedef {import('node:http').ServerResponse} Response */
/** @typedef {{action?: string, input?: unknown, organizerDraft?: {mode?: string}, analysis_origin?: unknown}} Envelope */

const jsonLimit = 1_000_000;
const importBytes = 64 * 1024 * 1024;
const extract = '/api/profile/organization/extract';
const organization = '/api/profile/organization';
const tasks = '/api/profile/tasks';

/** @param {Request} request */
export async function readArchiveRequest(request) {
  const type = request.headers['content-type']?.split(';')[0];
  const bundle = type === PROFILE_BUNDLE_TYPE;
  if (!bundle && type !== 'application/json') throw Error('json_required');
  const limit = bundle ? PROFILE_FILE_LIMIT : PROFILE_ARCHIVE_BYTES + 1024;
  const tooLarge = bundle ? 'profile_bundle_too_large' : 'input_too_large';
  if (Number(request.headers['content-length']) > limit) {
    request.resume();
    throw Error(tooLarge);
  }
  const revision = request.headers['x-archive-revision'];
  const action = request.headers['x-archive-action'];
  if (bundle && (!/^(0|[1-9]\d*)$/.test(String(revision ?? '')) || !Number.isSafeInteger(Number(revision)) ||
    (action !== 'validate' && action !== 'restore'))) {
    request.resume();
    throw Error('invalid_profile_archive');
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request.iterator({destroyOnReturn:false})) {
    bytes += chunk.length;
    if (bytes > limit) {
      request.resume();
      throw Error(tooLarge);
    }
    chunks.push(chunk);
  }
  const buffer = Buffer.concat(chunks,bytes);
  if (!bundle) return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buffer));
  return {
    expected_revision:Number(revision),
    profile:await readProfileBundle(buffer),
    ...(action === 'validate' ? {validateOnly:true} : {})
  };
}

/** @param {string | undefined} url @param {unknown} input @returns {boolean} */
export function importPayload(url,input) {
  const item = /** @type {Envelope | null} */ (input);
  if (url === tasks) return item?.action === extract && importPayload(item.action,item.input);
  if (url === extract) return item?.organizerDraft?.mode === 'import' && !item.analysis_origin;
  return url === organization && item?.action === 'saveImportCheckpoint';
}

/** @param {Request} request @returns {Promise<unknown>} */
export async function readJson(request) {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') throw Error('json_required');
  const largeImport = request.headers['x-workbench-import'] === '1' &&
    (request.url === tasks || request.url === extract || request.url === organization);
  // Normal JSON is limited by decoded characters. Profile imports count bytes
  // while streaming and still need a matching payload after decoding.
  let body = '';
  let bytes = 0;
  const decoder = new TextDecoder('utf-8',{fatal:true});
  for await (const chunk of request) {
    body += typeof chunk === 'string' ? chunk : decoder.decode(chunk,{stream:true});
    bytes += Buffer.byteLength(chunk);
    if (largeImport ? bytes > importBytes : body.length > jsonLimit) throw Error('input_too_large');
  }
  body += decoder.decode();
  const value = JSON.parse(body);
  if (body.length > jsonLimit && !importPayload(request.url,value)) throw Error('input_too_large');
  return value;
}

/** @type {WeakSet<Response>} */
const streaming = new WeakSet();
const ndjson = 'application/x-ndjson';

/**
 * The first progress message opens the stream. An earlier error still needs
 * the original HTTP status and JSON body even when the caller accepts NDJSON.
 * @param {Request} request
 * @param {Response} response
 * @param {'stage'|'source'} field
 * @returns {(stage:unknown)=>void}
 */
export function progressReporter(request,response,field) {
  if (request.headers.accept !== ndjson) return () => {};
  return stage => {
    if (response.destroyed || response.writableEnded) return;
    if (!streaming.has(response)) {
      response.writeHead(200,{'content-type':ndjson+'; charset=utf-8','cache-control':'no-store'});
      streaming.add(response);
    }
    response.write(JSON.stringify({[field]:stage})+'\n');
  };
}

/**
 * @template {unknown[]} Args
 * @template Result
 * @param {((stage:string)=>void) | undefined} report
 * @param {string} stage
 * @param {(...args:Args)=>Result} analyze
 * @returns {(...args:Args)=>Result}
 */
export function reportingStage(report,stage,analyze) {
  return (...args) => {
    report?.(stage);
    return analyze(...args);
  };
}

/** @param {Response} response @param {number} status @param {unknown} value */
export function sendJson(response,status,value) {
  if (streaming.has(response)) {
    if (!response.destroyed) response.end(JSON.stringify({status,value})+'\n');
    return;
  }
  response.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
  response.end(JSON.stringify(value));
}
