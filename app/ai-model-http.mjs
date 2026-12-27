// @ts-check
import {readJson, sendJson} from './workbench-http.mjs';

/**
 * This dispatcher forwards wire values without interpreting credentials or
 * normalizing flags. Settings validation and consent stay in the services.
 * @typedef {import('node:http').IncomingMessage & {url:string}} Request
 * @typedef {import('node:http').ServerResponse} Response
 * @typedef {{
 *   action:string, feature?:unknown, id?:unknown, materialsScope?:unknown,
 *   target?:unknown, confirmed?:unknown, configurationSignature?:unknown,
 *   capability?:unknown, connectionId?:unknown, revision?:unknown,
 *   version?:unknown, force?:unknown
 * }} Input
 * @typedef {{
 *   usage(key:string,zone:string,connection:string|null):Promise<unknown>,
 *   catalog:{
 *     read(key:string,id:string|null):Promise<unknown>,
 *     refresh(key:string,id:unknown,options:{version:unknown,force:boolean}):Promise<unknown>
 *   },
 *   view(key:string):Promise<unknown>,
 *   describe(key:string,feature:unknown,id:unknown,scope:unknown,target?:unknown):Promise<unknown>,
 *   organizationReadiness(key:string,id:unknown):Promise<object>,
 *   test(key:string,id:unknown,options:{
 *     signal:AbortSignal,confirmed:unknown,configurationSignature:unknown,capability:unknown
 *   }):Promise<unknown>,
 *   selectionProbe(key:string,input:Input,signal:AbortSignal):Promise<unknown>,
 *   balance(key:string,id:unknown,options:{connectionId:unknown,revision:unknown}):Promise<unknown>,
 *   edit(key:string,input:Input):Promise<unknown>
 * }} Models
 */

/**
 * @param {Request} request
 * @param {Response} response
 * @param {Models} models
 * @param {string} key
 * @param {boolean} modelExecution
 */
export async function handleAIModels(request, response, models, key, modelExecution) {
  try {
    const {searchParams: query} = new URL(request.url, 'http://localhost');
    if (request.method === 'GET') {
      const result = query.has('ledger')
        ? await models.usage(key, query.get('zone') || 'UTC', query.get('connectionId'))
        : query.has('catalog') ? await models.catalog.read(key, query.get('catalog'))
        : await models.view(key);
      sendJson(response, 200, result);
      return;
    }
    if (request.method !== 'POST') {
      sendJson(response, 405, {error:'method_not_allowed'});
      return;
    }
    const input = /** @type {Input} */ (await readJson(request));
    let result;
    switch (input.action) {
      case 'describeJobAnalysis':
        result = modelExecution ? {
          modelExecution:true, description:await models.describe(key, 'analysis', undefined, input.materialsScope),
        } : {modelExecution:false};
        break;
      case 'describe':
        result = await models.describe(key, input.feature, input.id, input.materialsScope, input.target);
        break;
      case 'automationInfo':
      case 'authorizeAutomation':
      case 'revokeAutomation':
        throw Error('ai_invalid_settings');
      case 'organizationReadiness':
        result = modelExecution
          ? {modelExecution:true, ...await models.organizationReadiness(key, input.id)}
          : {modelExecution:false};
        break;
      case 'test':
      case 'describeSelection':
      case 'testSelection': {
        const controller = new AbortController();
        const abort = () => { if (!response.writableEnded) controller.abort(); };
        response.once('close', abort);
        try {
          const {signal} = controller;
          result = input.action === 'test'
            ? await models.test(key, input.id, {
              signal, confirmed:input.confirmed,
              configurationSignature:input.configurationSignature, capability:input.capability,
            })
            : await models.selectionProbe(key, input, signal);
        } finally {
          response.off('close', abort);
        }
        break;
      }
      case 'balance':
        result = await models.balance(key, input.id, {connectionId:input.connectionId, revision:input.revision});
        break;
      case 'refreshCatalog':
        result = await models.catalog.refresh(key, input.id, {version:input.version, force:input.force===true});
        break;
      default:
        result = await models.edit(key, input);
    }
    if (!response.destroyed) sendJson(response, 200, result);
  } catch (cause) {
    if (!response.destroyed) {
      const {message} = /** @type {Error} */ (cause);
      sendJson(response, 409, {error:/^ai_/.test(message) ? message : 'ai_settings_unavailable'});
    }
  }
}
