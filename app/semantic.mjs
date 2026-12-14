import {extractionFailureCode,supportsDirectExtraction} from './extraction-response.mjs';
import { randomUUID } from "node:crypto";
import { providerTimeout } from "./ai-timing.mjs";
import { aiProviderConfig } from "./app-settings.mjs";

const RETRYABLE_HTTP = new Set([408, 429, 500, 502, 503, 504]);
const SCHEMA_KEYWORDS = new Set(["$schema", "type", "additionalProperties", "required", "properties", "items", "minItems", "minLength", "enum"]);

function assertSupportedSchema(schema) {
  if (!schema || typeof schema !== "object") throw new Error("Invalid structural schema");
  for (const key of Object.keys(schema)) if (!SCHEMA_KEYWORDS.has(key)) throw new Error(`Unsupported structural schema keyword: ${key}`);
  if (schema.type === "array" && !schema.items) throw new Error("Array schema requires items");
  for (const child of Object.values(schema.properties ?? {})) assertSupportedSchema(child);
  if (schema.items) assertSupportedSchema(schema.items);
}

export function validateShape(value, schema, path = "$", errors = []) {
  if (schema.type === "object") {
    if (value === null || typeof value !== "object" || Array.isArray(value)) { errors.push(`${path}: object required`); return errors; }
    for (const key of schema.required ?? []) if (!(key in value)) errors.push(`${path}.${key}: required`);
    for (const [key, item] of Object.entries(value)) {
      if (!(key in (schema.properties ?? {}))) {
        if (schema.additionalProperties === false) errors.push(`${path}.${key}: unexpected`);
      } else validateShape(item, schema.properties[key], `${path}.${key}`, errors);
    }
  } else if (schema.type === "array") {
    if (!Array.isArray(value)) { errors.push(`${path}: array required`); return errors; }
    if (value.length < (schema.minItems ?? 0)) errors.push(`${path}: too few items`);
    for (const [index, item] of value.entries()) validateShape(item, schema.items, `${path}[${index}]`, errors);
  } else if (schema.type === "string") {
    if (typeof value !== "string" || value.length < (schema.minLength ?? 0)) errors.push(`${path}: non-empty string required`);
  } else if (schema.type === "integer") {
    if (!Number.isInteger(value)) errors.push(`${path}: integer required`);
  } else if (schema.type === "number") {
    if (typeof value !== "number" || !Number.isFinite(value)) errors.push(`${path}: number required`);
  } else if (schema.type === "boolean") {
    if (typeof value !== "boolean") errors.push(`${path}: boolean required`);
  } else if (schema.type) {
    errors.push(`${path}: unsupported schema type`);
  }
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${path}: invalid enum`);
  return errors;
}

function validateBoundary(stage, input, value) {
  const errors = [];
  if (value === null || typeof value !== "object" || Array.isArray(value)) return errors;
  if (stage === "A" && Array.isArray(value.requirements)) {
    const ids = new Set();
    for (const requirement of value.requirements) {
      if (ids.has(requirement.requirement_id)) errors.push("duplicate requirement_id");
      ids.add(requirement.requirement_id);
      if (typeof requirement.jd_source_quote !== "string" || !requirement.jd_source_quote.trim() ||
          !input.jd_text.includes(requirement.jd_source_quote)) errors.push("JD quote not traceable");
    }
  }
  if (stage === "X" && Array.isArray(value.experiences)) {
    for (const experience of value.experiences) for (const fact of experience.evidence ?? []) {
      if (typeof fact.source_quote !== "string" || !fact.source_quote.trim() ||
          !input.resume_text.includes(fact.source_quote)) errors.push("Extraction quote not traceable");
      if (fact.needs_confirmation === false && fact.text !== fact.source_quote) {
        errors.push("Unconfirmed interpretation cannot become direct Resume fact");
      }
    }
  }
  if (["B", "B2"].includes(stage) && Array.isArray(value.assessments)) {
    const allowed = new Map(input.requirements.map((item) => [item.requirement_id, item]));
    const seen = new Set();
    for (const item of value.assessments) {
      const requirement = allowed.get(item.requirement_id);
      if (!requirement || requirement.classification === "bonus" || requirement.gate_type === "minimum_duration") errors.push("unauthorized requirement_id");
      if (seen.has(item.requirement_id)) errors.push("duplicate assessment ID");
      seen.add(item.requirement_id);
      if ("classification" in item || "importance" in item || "jd_source_quote" in item) errors.push("Stage A ownership field in Stage B");
      const evidence = item.candidate_evidence ?? [];
      for (const link of evidence) {
        const sources = stage === "B2" ? input.evidence_sources.filter((source) =>
          source.id === link.source_id && source.source === link.source).map((source) => source.raw_text) :
          link.source === "resume" ? [input.resume_text] :
            link.source === "user_provided" ? input.user_evidence.map((entry) => entry.raw_text) : [];
        if (typeof link.source_quote !== "string" || !link.source_quote.trim() ||
            !sources.some((source) => typeof source === "string" && source.includes(link.source_quote))) errors.push("Candidate quote not traceable");
      }
      if (["not_met", "confirmed_gap"].includes(item.status) &&
          !evidence.some((link) => link.relation_to_requirement === "explicit_negative")) errors.push("negative assessment missing cited evidence");
      if (["met", "strong_support", "partial_support"].includes(item.status) &&
          !evidence.some((link) => link.relation_to_requirement === "supports")) errors.push("positive assessment missing cited evidence");
    }
    for (const item of [...(value.follow_up_candidates ?? []), ...(value.explanation_candidates ?? []),
      ...(value.resume_presentation_suggestion_candidates ?? [])]) {
      const ids = item.requirement_ids ?? [item.requirement_id];
      if (ids.some((id) => !allowed.has(id))) errors.push("candidate references unknown requirement_id");
      if (item.candidate_source_quote !== undefined &&
          (typeof item.candidate_source_quote !== "string" || !item.candidate_source_quote.trim() ||
            !(stage === "B2" ? input.evidence_sources.filter((source) =>
              source.id === item.candidate_source_id) :
              [input.resume_text, ...input.user_evidence.map((entry) => entry.raw_text)]
                .map((raw_text) => ({ raw_text })))
              .some((source) => typeof source.raw_text === "string" && source.raw_text.includes(item.candidate_source_quote)))) errors.push("suggestion quote not traceable");
    }
  }
  return errors;
}

function validateInput(stage, input, prompt, schema, allowNoMatches) {
  if (!["A", "B", "B2", "X", "R", "E", "F", "JOB_SIMPLE_CLASSIFICATION", "JOB_RISK_REVIEW"].includes(stage) || typeof prompt !== "string" || !prompt.trim() ||
      schema?.type !== "object" || !input || typeof input !== "object") throw new Error("Invalid semantic action configuration");
  assertSupportedSchema(schema);
  if(stage==='JOB_RISK_REVIEW'&&(Object.keys(input).sort().join()!=='company,jd_text,job_title'||typeof input.jd_text!=='string'||!input.jd_text.trim()||typeof input.company!=='string'||typeof input.job_title!=='string'))throw Error('Invalid risk review input');
  if(stage==='F'&&input.kind==='resume_job_materials'){
    const keys=(value,allowed)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(',')===allowed;
    const text=(v,limit)=>typeof v==='string'&&v.trim()&&v.length<=limit;
    const rows=input.resume?.editable, candidates=input.candidates;
    if(!keys(input,'candidates,job,kind,resume')||!keys(input.job,'text,title')||!text(input.job.text,6500)||!text(input.job.title,200)||!keys(input.resume,'editable')||
      !Array.isArray(rows)||!rows.length||new Set(rows.map(b=>b.bulletId)).size!==rows.length||rows.reduce((n,b)=>n+(b.text?.length??0),0)>8500||
      rows.some(b=>!keys(b,'bulletId,entryType,experienceId,replaceable,text,title')||!text(b.bulletId,120)||!text(b.experienceId,100)||!text(b.text,1500)||!text(b.title,200)||!['experience','manual'].includes(b.entryType)||typeof b.replaceable!=='boolean')||
      !Array.isArray(candidates)||candidates.length>6||new Set(candidates.map(c=>c.id)).size!==candidates.length||candidates.some(c=>!keys(c,'id,text,title')||!text(c.id,100)||!text(c.title,200)||!text(c.text,900)))throw Error('Resume job material selection requires bounded visible descriptions and distinct confirmed facts');
  }else if(stage==='F'&&input.kind==='resume_optimization'){
    if(Object.keys(input).some(k=>!['kind','job','resume'].includes(k))||typeof input.job?.text!=='string'||!input.job.text.trim()||!Array.isArray(input.job.requirements)||!Array.isArray(input.resume?.facts)||!Array.isArray(input.resume?.editable)||!input.resume.editable.length||new Set(input.resume.editable.map(b=>b.bulletId)).size!==input.resume.editable.length||input.resume.editable.some(b=>typeof b.bulletId!=='string'||typeof b.experienceId!=='string'||typeof b.text!=='string'||!b.text.trim()))throw Error('Whole resume optimization requires source-bound descriptions and separate JD');
  }else if (stage === "F" && (!input.experience || !Array.isArray(input.experience.evidence) ||
      !input.experience.evidence.length || !Array.isArray(input.requirements) ||
      !["concise", "relevance", "restate"].includes(input.goal) ||
      !["generate", "rewrite"].includes(input.mode ?? "generate") ||
      Object.keys(input).some((key) => !["experience", "requirements", "goal", "mode"].includes(key)))) {
    throw new Error("Resume expression requires one Experience and selected facts");
  }
  if (stage === "E" && (!Array.isArray(input.evidence) || !Array.isArray(input.skills) ||
      !input.evidence.length && !input.skills.length || typeof input.context !== "string" ||
      typeof input.requested_direction !== "string" || Object.keys(input).some((key) =>
        !["evidence", "skills", "context", "requested_direction"].includes(key))))
    throw new Error("Role exploration requires active Profile facts and separate context");
  if (stage === "A" && (Object.keys(input).join() !== "jd_text" || typeof input.jd_text !== "string" || !input.jd_text.trim())) throw new Error("Stage A accepts JD text only");
  if (stage === "X" && (Object.keys(input).join() !== "resume_text" ||
      typeof input.resume_text !== "string" || !input.resume_text.trim())) {
    throw new Error("Resume fact extraction accepts confirmed Resume text only");
  }
  if (stage === "B" && (!Array.isArray(input.requirements) || typeof input.resume_text !== "string" || !Array.isArray(input.user_evidence))) throw new Error("Stage B requires fixed requirements and candidate sources");
  if (stage === "B" && input.user_evidence.some((item) => item?.source !== "user_provided" || typeof item.raw_text !== "string" || !item.raw_text.trim())) throw new Error("Stage B user evidence requires source and raw text");
  if (stage === "B" && input.requirements.some((item) => item.classification === "bonus" || item.gate_type === "minimum_duration")) throw new Error("Stage B accepts assessable Gate/Core requirements only");
  if ((stage === "B" || stage === "B2") && input.previous_analysis !== undefined) {
    const prior = input.previous_analysis;
    if (input.mode !== "localized_update" || typeof prior?.jd_text !== "string" || !prior.jd_text.trim() ||
        !prior.previous_decision || !Array.isArray(prior.prior_assessments) ||
        !Array.isArray(prior.follow_ups) || !Array.isArray(prior.submitted_answers)) {
      throw new Error("A historical supplement requires its original decision and evidence");
    }
  }
  if (stage === "B2") {
    if (!Array.isArray(input.requirements) || !Array.isArray(input.evidence_sources) || (!allowNoMatches && !input.evidence_sources.length) ||
        Object.keys(input).some((key) => !["requirements", "evidence_sources", "mode", "target_requirement_id", "previous_analysis"].includes(key)) ||
        (input.mode !== undefined && (input.mode !== "localized_update" ||
          typeof input.target_requirement_id !== "string" || !input.target_requirement_id)) ||
        input.requirements.some((item) => item.classification === "bonus" || item.gate_type === "minimum_duration") ||
        input.evidence_sources.some((item) => !item || typeof item.id !== "string" || !item.id ||
          !["resume", "user_provided"].includes(item.source) || typeof item.raw_text !== "string" || !item.raw_text.trim()) ||
        new Set(input.evidence_sources.map((item) => item.id)).size !== input.evidence_sources.length ||
        "resume_text" in input || "user_evidence" in input) throw new Error("Stage B V2 requires active, distinct candidate sources");
  }
  if (stage === "R" && (!Array.isArray(input.requirements) || !Array.isArray(input.experiences) ||
      !input.experiences.length || !Array.isArray(input.skills) ||
      !["generate", "rewrite"].includes(input.mode))) {
    throw new Error("Resume generation requires fixed Job and active Profile facts");
  }
}

function completedText(body) {
  if (body?.status !== "completed") return "";
  return (body.output ?? []).filter((item) => item.type === "message")
    .flatMap((item) => item.content ?? []).filter((item) => item.type === "output_text")
    .map((item) => item.text).join("");
}

function waitForGovernedResponse(promise, signal) {
  return new Promise((resolve,reject) => {
    const abort=()=>{cleanup();reject(new Error('governed_provider_timeout'));};
    const cleanup=()=>signal.removeEventListener('abort',abort);
    if(signal.aborted)return abort();signal.addEventListener('abort',abort,{once:true});
    promise.then(value=>{cleanup();resolve(value);},error=>{cleanup();reject(error);});
  });
}

// Pure production serializer shared with the read-only consent planner. No keys or I/O.
export function serializeSemanticRequest({stage,input,prompt,schema,provider,maxOutputTokens,validationErrors=[]}) {
  return JSON.stringify({ model: provider.model,
    instructions: prompt + (validationErrors.length ? `\n\nRegenerate the complete JSON object. Structural issues: ${validationErrors.join("; ")}` : ""),
    input: JSON.stringify(input), reasoning: { effort: stage==="X"&&supportsDirectExtraction(provider) ? "none" : provider.reasoning ?? "high" }, max_output_tokens: maxOutputTokens === undefined ? provider.maxOutputTokens ?? 32768 : Math.min(maxOutputTokens, provider.maxOutputTokens ?? 32768), stream: false,
    text: { format: { type: "json_schema", name: stage === "A" ? "stage_a" :
      stage === 'JOB_SIMPLE_CLASSIFICATION' ? 'job_screening' : stage === "B2" ? "stage_b_v2" : stage === "X" ? "resume_facts" :
        stage === "R" ? "resume_variant" : stage === "F" ? "resume_expression" : stage === "E" ? "role_exploration" : "stage_b", schema } } });
}

export function createSemanticExecutor({ fetchImpl = fetch, provider = aiProviderConfig(), getApiKey = provider.getApiKey, getProvider,
  log = () => {}, timeoutMs = providerTimeout(), governanceHooks, requestModel, getSignal } = {}) {
  return async function execute({ stage, input, prompt, schema, validateResult = () => [], prepareResult, allowNoMatches = false,
    primaryExtraction = false, maxAttempts = primaryExtraction&&!requestModel ? 1 : 2, maxOutputTokens, onUsage = () => {}, providerSnapshot, requestTimeoutMs = timeoutMs }) {
    validateInput(stage, input, prompt, schema, allowNoMatches);
    if (typeof validateResult !== "function") throw new Error("Invalid structural validator");
    if (![1,2].includes(maxAttempts) || maxOutputTokens !== undefined && (!Number.isSafeInteger(maxOutputTokens) || maxOutputTokens < 1)) throw new Error('Invalid request budget');
    if(requestModel){
      let issues=[],recovery;
      const started=Date.now(),windowMs=Math.min(timeoutMs,requestTimeoutMs);
      const record=usage=>onUsage({input_tokens:usage.inputTokens,output_tokens:usage.outputTokens,total_tokens:usage.totalTokens});
      for(let attempt=1;attempt<=maxAttempts;attempt++){
        const idle=new AbortController();
        const signal=AbortSignal.any([idle.signal,getSignal?.()].filter(Boolean));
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
          if(value!==undefined)issues=[...validateShape(value,schema),...validateBoundary(stage,input,value),...validateResult(value)];
          if(!issues.length)return {ok:true,attempts:attempt,value};
          if(attempt===maxAttempts||primaryExtraction)return {ok:false,attempts:attempt,error:'invalid_structure'};
        }catch(e){
          if(e.extractionUsage)record(e.extractionUsage);
          if(stage==='X'&&signal.aborted)return {ok:false,attempts:attempt,error:idle.signal.aborted?'ai_timeout':'ai_cancelled'};
          if(stage==='X'&&attempt<maxAttempts&&e.extractionRetry){
            recovery={...e.extractionRetry,error:e.message};
            continue;
          }
          return {ok:false,attempts:attempt,error:/^ai_/.test(e.message)?e.message:'provider_transport'};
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
      if (providerSnapshot) activeProvider = providerSnapshot;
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
    let validationErrors = [];
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const started = Date.now();
      let category = "provider_error";
      let retryable = false;
      let phase = "connection_or_headers";
      const signal = AbortSignal.any([AbortSignal.timeout(Math.min(timeoutMs,requestTimeoutMs)),getSignal?.()].filter(Boolean));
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
          validationErrors = [...validateShape(value, schema), ...validateBoundary(stage, input, value)];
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
          errorCode: /^[A-Z_0-9]+$/.test(error.cause?.code ?? "") ? error.cause.code : null });
        if (!retryable || attempt === maxAttempts) return { ok: false, attempts: attempt, error: category,
          ...(stage === 'X' ? { failure: { stage: ['response_parse','structured_parse','validation'].includes(phase) ? 'structure' : 'network', timeout: signal.aborted } } : {}) };
      }
    }
  };
}
