// @ts-check
/**
 * @typedef {import('./semantic-execution').SemanticRequest} SemanticRequest
 * @typedef {import('./semantic-execution').SemanticResult} SemanticResult
 * @typedef {import('./semantic-execution').ModelError} ModelError
 * @typedef {import('./semantic-execution').Ticket} Ticket
 * @typedef {{cause?:{code?:string}}} TransportFailure
 * @typedef {import('./semantic-structure').InputFields} InputFields
 */
import {validateShape, validateInput, validateBoundary} from './semantic-validation.mjs';
export {validateShape};
import {extractionFailureCode,supportsDirectExtraction} from './extraction-response.mjs';
import { randomUUID } from "node:crypto";
import { providerTimeout } from "./ai-timing.mjs";
import { aiProviderConfig } from "./app-settings.mjs";

const RETRYABLE_HTTP = new Set([408, 429, 500, 502, 503, 504]);

/** @param {import('./semantic-execution').ResponseBody | null} body */
function completedText(body) {
  if (body?.status !== "completed") return "";
  return (body.output ?? []).filter((item) => item.type === "message")
    .flatMap((item) => item.content ?? []).filter((item) => item.type === "output_text")
    .map((item) => item.text).join("");
}

/** @template T @param {Promise<T>} promise @param {AbortSignal} signal @returns {Promise<T>} */
function waitForGovernedResponse(promise, signal) {
  return new Promise((resolve,reject) => {
    const abort=()=>{cleanup();reject(new Error('governed_provider_timeout'));};
    const cleanup=()=>signal.removeEventListener('abort',abort);
    if(signal.aborted)return abort();signal.addEventListener('abort',abort,{once:true});
    promise.then(value=>{cleanup();resolve(value);},error=>{cleanup();reject(error);});
  });
}

// Pure production serializer shared with the read-only consent planner. No keys or I/O.
/** @param {import('./semantic-execution').WireRequest} request */
export function serializeSemanticRequest({stage,input,prompt,schema,provider,maxOutputTokens,validationErrors=[]}) {
  return JSON.stringify({ model: provider.model,
    instructions: prompt + (validationErrors.length ? `\n\nRegenerate the complete JSON object. Structural issues: ${validationErrors.join("; ")}` : ""),
    input: JSON.stringify(input), reasoning: { effort: stage==="X"&&supportsDirectExtraction(provider) ? "none" : provider.reasoning ?? "high" }, max_output_tokens: maxOutputTokens === undefined ? provider.maxOutputTokens ?? 32768 : Math.min(maxOutputTokens, provider.maxOutputTokens ?? 32768), stream: false,
    text: { format: { type: "json_schema", name: stage === "A" ? "stage_a" :
      stage === 'JOB_SIMPLE_CLASSIFICATION' ? 'job_screening' : stage === "B2" ? "stage_b_v2" : stage === "X" ? "resume_facts" :
        stage === "R" ? "resume_variant" : stage === "F" ? "resume_expression" : stage === "E" ? "role_exploration" : "stage_b", schema } } });
}

/** @param {import('./semantic-execution').ExecutionOptions} [options] */
export function createSemanticExecutor({ fetchImpl = fetch, provider = aiProviderConfig(), getApiKey = provider.getApiKey, getProvider,
  log = () => {}, timeoutMs = providerTimeout(), governanceHooks, requestModel, getSignal } = {}) {
  // maxAttempts is checked below. Either final attempt always returns or throws.
  return /** @type {import('./semantic-execution').Execute} */ (
  /** @param {SemanticRequest} request @returns {Promise<SemanticResult | undefined>} */ async function execute({ stage, input, prompt, schema, validateResult = () => [], prepareResult, allowNoMatches = false,
    primaryExtraction = false, maxAttempts = primaryExtraction&&!requestModel ? 1 : 2, maxOutputTokens, onUsage = () => {}, providerSnapshot, requestTimeoutMs = timeoutMs }) {
    validateInput(stage, /** @type {InputFields} */ (input), prompt, schema, allowNoMatches);
    if (typeof validateResult !== "function") throw new Error("Invalid structural validator");
    if (![1,2].includes(maxAttempts) || maxOutputTokens !== undefined && (!Number.isSafeInteger(maxOutputTokens) || maxOutputTokens < 1)) throw new Error('Invalid request budget');
    if(requestModel){
      /** @type {string[]} */
      let issues=[];
      /** @type {import('./semantic-execution').Recovery | undefined} */
      let recovery;
      const started=Date.now(),windowMs=Math.min(timeoutMs,requestTimeoutMs);
      /** @param {import('./semantic-execution').Usage} usage */
      const record=usage=>onUsage({input_tokens:usage.inputTokens,output_tokens:usage.outputTokens,total_tokens:usage.totalTokens});
      for(let attempt=1;attempt<=maxAttempts;attempt++){
        const idle=new AbortController();
        const signal=AbortSignal.any(/** @type {AbortSignal[]} */ ([idle.signal,getSignal?.()].filter(Boolean)));
        if(stage==='X'&&signal.aborted)return {ok:false,attempts:attempt-1,error:'ai_cancelled'};
        const remaining=windowMs-(Date.now()-started);
        if(recovery&&remaining<=0)return {ok:false,attempts:attempt-1,error:recovery.error};
        const timer=setTimeout(()=>idle.abort(),recovery?remaining:windowMs);
        try{
          const correction=recovery?'\n上次没有完整正文。直接输出一个紧凑的 JSON 对象，不加解说或缩进。保留原文引用和所有有据事实，合并完全重复的内容，不推测缺失信息。':
            issues.length?'\n修正结构问题：'+issues.join('; '):'';
          const result=await requestModel({stage,messages:[{role:'system',content:prompt+correction},{role:'user',content:JSON.stringify(input)}],
            format:{type:'json_schema',json_schema:{name:'career_'+stage.toLowerCase(),strict:true,schema}},signal,
            onActivity:()=>{if(!recovery)timer.refresh();},
            ...(stage==='X'?{maxOutputTokens:recovery?.limit??maxOutputTokens,extractionSignature:recovery?.signature}:{})});
          record(result.usage);
          if(stage==='X'&&signal.aborted)return {ok:false,attempts:attempt,error:idle.signal.aborted?'ai_timeout':'ai_cancelled'};
          let value;try{value=JSON.parse(result.text);}catch{issues=['invalid JSON'];}
          if(value!==undefined&&prepareResult)value=prepareResult(value,schema);
          if(value!==undefined)issues=[...validateShape(value,schema),...validateBoundary(stage,/** @type {InputFields} */ (input),value),...validateResult(value)];
          if(!issues.length)return {ok:true,attempts:attempt,value};
          if(attempt===maxAttempts||primaryExtraction)return {ok:false,attempts:attempt,error:'invalid_structure'};
        }catch(e){
          if(/** @type {ModelError} */(e).extractionUsage)record(/** @type {ModelError} */(e).extractionUsage);
          if(stage==='X'&&signal.aborted)return {ok:false,attempts:attempt,error:idle.signal.aborted?'ai_timeout':'ai_cancelled'};
          if(stage==='X'&&attempt<maxAttempts&&/** @type {ModelError} */(e).extractionRetry){
            recovery={.../** @type {ModelError} */(e).extractionRetry,error:/** @type {ModelError} */(e).message};
            continue;
          }
          return {ok:false,attempts:attempt,error:/^ai_/.test(/** @type {ModelError} */(e).message)?/** @type {ModelError} */(e).message:'provider_transport'};
        }finally{clearTimeout(timer);}
      }
    }
    if(governanceHooks) {
      try {governanceHooks.assertAction({stage});}
      catch {return {ok:false,attempts:0,error:'governance_action_denied',governanceStop:true};}
    }
    const requestId = randomUUID();
    // Resolve one immutable provider/key snapshot per action. Desktop never falls back to .env.
    let activeProvider = provider, apiKey;
    try {
      if (providerSnapshot) activeProvider = /** @type {import('./semantic-execution').SemanticProvider} */ (providerSnapshot);
      else if (getProvider) activeProvider = await getProvider(stage);
      apiKey = getProvider || providerSnapshot ? activeProvider.getApiKey() : getApiKey();
    } catch {
      log({ event: 'credential_unavailable', requestId, stage });
      return { ok: false, attempts: 0, error: 'credential_unavailable',...(governanceHooks?{governanceStop:true}:{}) };
    }
    if (!apiKey) {
      log({ event: "provider_not_configured", requestId, stage });
      return { ok: false, attempts: 0, error: "provider_not_configured",...(governanceHooks?{governanceStop:true}:{}) };
    }
    /** @type {string[]} */
    let validationErrors = [];
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const started = Date.now();
      let category = "provider_error";
      let retryable = false;
      let phase = "connection_or_headers";
      const signal = AbortSignal.any(/** @type {AbortSignal[]} */ ([AbortSignal.timeout(Math.min(timeoutMs,requestTimeoutMs)),getSignal?.()].filter(Boolean)));
      /** @type {Ticket | undefined} */
      let governanceTicket;
      try {
        const serializedBody = serializeSemanticRequest({stage,input,prompt,schema,provider:activeProvider,maxOutputTokens,validationErrors});
        if(governanceHooks) {
          governanceTicket = await governanceHooks.prepare({stage,input,provider:activeProvider,endpoint:activeProvider.endpoint,serializedBody,attempt});
          signal.throwIfAborted();
          governanceHooks.dispatch(governanceTicket);
        }
        log({ event: "provider_request_started", requestId, stage, attempt,
          timestamp: new Date(started).toISOString(), timeoutMs });
        const responsePromise = Promise.resolve().then(() => {
          if(governanceHooks)signal.throwIfAborted();
          return (governanceHooks ? governanceHooks.transport : fetchImpl)(activeProvider.endpoint, {
          method:"POST", headers:{authorization:`Bearer ${apiKey}`,"content-type":"application/json"},body:serializedBody,signal,
          },governanceTicket);
        });
        if(governanceHooks)responsePromise.then(response=>{
          if(signal.aborted)return response.text().then(raw=>governanceHooks.late(governanceTicket,raw));
        }).catch(()=>{});
        const response = governanceHooks ? await waitForGovernedResponse(responsePromise,signal) : await responsePromise;
        log({ event: "provider_response_received", requestId, stage, attempt,
          status: response.status, latencyMs: Date.now() - started });
        if (!response.ok) {
          if(governanceHooks) {
            const bodyPromise=Promise.resolve().then(()=>response.text());
            bodyPromise.then(raw=>{if(signal.aborted)governanceHooks.late(governanceTicket,raw);}).catch(()=>{});
            const raw=await waitForGovernedResponse(bodyPromise,signal),body=JSON.parse(raw);
            governanceHooks.finish(governanceTicket,{responseModel:body.model,usage:body.usage,success:false,failureReason:'provider_http'});
            return {ok:false,attempts:attempt,error:'provider_http',governanceStop:true};
          }
          category = "provider_http";
          retryable = RETRYABLE_HTTP.has(response.status);
          log({ requestId, stage, attempt, latencyMs: Date.now() - started, status: response.status, errorCategory: category });
          if (!retryable || attempt === maxAttempts) return { ok: false, attempts: attempt, error: category,
            ...(stage === 'X' ? { failure: { stage: 'provider', httpStatus: response.status } } : {}) };
          continue;
        }
        phase = "response_body";
        const bodyPromise = Promise.resolve().then(()=>response.text());
        if(governanceHooks)bodyPromise.then(raw=>{if(signal.aborted)governanceHooks.late(governanceTicket,raw);}).catch(()=>{});
        const rawBody = governanceHooks ? await waitForGovernedResponse(bodyPromise,signal) : await bodyPromise;
        log({ event: "provider_body_completed", requestId, stage, attempt,
          latencyMs: Date.now() - started, responseBytes: Buffer.byteLength(rawBody) });
        phase = "response_parse";
        const body = JSON.parse(rawBody);
        onUsage(body.usage ?? null);
        log({ event: "provider_parse_completed", requestId, stage, attempt, latencyMs: Date.now() - started });
        if(stage==='X'){
          const error=extractionFailureCode(body);
          if(error){
            governanceHooks?.finish(governanceTicket,{responseModel:body.model,usage:body.usage,success:false,failureReason:error});
            log({requestId,stage,attempt,errorCategory:error});
            return {ok:false,attempts:attempt,error,...(governanceHooks?{governanceStop:true}:{})};
          }
        }
        phase = "structured_parse";
        let value;
        try { value = JSON.parse(completedText(body)); }
        catch { validationErrors = ["structured response is not valid JSON"]; }
        if (value !== undefined) {
          phase = "validation";
          if(prepareResult)value=prepareResult(value,schema);
          validationErrors = [...validateShape(value, schema), ...validateBoundary(stage, /** @type {InputFields} */ (input), value)];
          if (!validationErrors.length) validationErrors = validateResult(value);
        }
        if (validationErrors.length) {
          category = "invalid_structure";
          if(governanceHooks) {
            governanceHooks.finish(governanceTicket,{responseModel:body.model,usage:body.usage,success:false,failureReason:category});
            return {ok:false,attempts:attempt,error:category,governanceStop:true};
          }
          log({ requestId, stage, attempt, latencyMs: Date.now() - started, errorCategory: category });
          if (attempt === maxAttempts) return { ok: false, attempts: attempt, error: category };
          continue;
        }
        log({ event: "validation_completed", requestId, stage, attempt, latencyMs: Date.now() - started });
        if(governanceHooks && !governanceHooks.finish(governanceTicket,{responseModel:body.model,usage:body.usage,success:true}).permit)
          return {ok:false,attempts:attempt,error:'governance_result_unavailable',governanceStop:true};
        log({ requestId, stage, attempt, latencyMs: Date.now() - started, status: response.status,
          inputTokens: body.usage?.input_tokens ?? null, outputTokens: body.usage?.output_tokens ?? null,
          reasoningTokens: body.usage?.output_tokens_details?.reasoning_tokens ?? null });
        return { ok: true, attempts: attempt, value };
      } catch (error) {
        if(governanceHooks) {
          try {governanceHooks.fail(governanceTicket);}catch { /* Persistent holds remain; never fall through to retry. */ }
          return {ok:false,attempts:governanceTicket?.sent?attempt:0,error:'governance_stopped',governanceStop:true};
        }
        category = "provider_transport";
        retryable = true;
        log({ requestId, stage, attempt, latencyMs: Date.now() - started, errorCategory: category,
          failurePhase: phase, timeout: signal.aborted,
          errorCode: /^[A-Z_0-9]+$/.test(/** @type {TransportFailure} */(error).cause?.code ?? "") ? /** @type {{cause:{code:string}}} */(error).cause.code : null });
        if (!retryable || attempt === maxAttempts) return { ok: false, attempts: attempt, error: category,
          ...(stage === 'X' ? { failure: { stage: ['response_parse','structured_parse','validation'].includes(phase) ? 'structure' : 'network', timeout: signal.aborted } } : {}) };
      }
    }
  });
}
