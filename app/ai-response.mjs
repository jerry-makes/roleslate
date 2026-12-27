// @ts-check
// Persist only known protocol metadata, never a provider's free-form message/body.
// Error messages can echo credentials, prompts or other private request fields.
const diagnosticCodes=new Set(['invalid_request_error','invalid_request','bad_request','invalid_model','model_not_found','unsupported_parameter','invalid_api_key','authentication_error','permission_denied','insufficient_balance','rate_limit_exceeded','server_error','invalid_function_parameters','invalid_tool_choice']);
const diagnosticParameters=new Set(['model','tool_choice','tools','tools.parameters','reasoning','reasoning.effort','thinking','thinking.type','response_format','text.format']);
/**
 * @param {number} status
 * @param {{error?:{code?:unknown,param?:unknown,message?:unknown}|null}|null|undefined} data
 */
export function providerDiagnostic(status,data){
  /** @type {{httpStatus?:number,code?:string,parameter?:string,reason?:'thinking_tool_choice'|'tool_schema'}} */
  const result={};if(Number.isInteger(status)&&status>=100&&status<=599)result.httpStatus=status;
  const error=data?.error,message=typeof error?.message==='string'?error.message.slice(0,4000).toLowerCase():'';
  if(typeof error?.code==='string'&&diagnosticCodes.has(error.code))result.code=error.code;
  if(typeof error?.param==='string'&&diagnosticParameters.has(error.param))result.parameter=error.param;
  if(/thinking|reasoning/.test(message)&&/tool[_ -]?choice|required|forced/.test(message)&&/not support|unsupported|disable|cannot|invalid/.test(message))result.reason='thinking_tool_choice';
  else if(/schema|parameters/.test(message)&&/tool|function/.test(message)&&/invalid|not support|unsupported|required/.test(message))result.reason='tool_schema';
  return result;
}
// Some transports acknowledge an abort only after the provider replies. Release the
// local analysis slot even when either the headers or the body never arrive.
/**
 * @template T
 * @param {T | PromiseLike<T>} pending
 * @param {AbortSignal} signal
 * @returns {Promise<T>}
 */
export function waitForAnalysisIO(pending,signal){
  return new Promise((resolve,reject)=>{
    const abort=()=>reject(signal.reason);
    signal.addEventListener('abort',abort,{once:true});
    Promise.resolve(pending).then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort));
    if(signal.aborted)abort();
  });
}

/**
 * @param {Pick<Response,'body'|'json'>} response
 * @param {AbortSignal} signal
 * @param {()=>void} onActivity
 * @returns {Promise<unknown>}
 */
export async function readProviderJson(response, signal, onActivity) {
  if (!response.body?.getReader) return waitForAnalysisIO(response.json(), signal);
  const reader = response.body.getReader(), decoder = new TextDecoder(), chunks = [];
  try {
    for (;;) {
      const {done,value} = await waitForAnalysisIO(reader.read(), signal);
      if (done) break;
      if (value.byteLength) {
        onActivity();
        chunks.push(decoder.decode(value, {stream:true}));
      }
    }
    chunks.push(decoder.decode());
    return JSON.parse(chunks.join(''));
  } finally {
    if (signal.aborted) void reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}

// Never persist a provider or transport message. Only these codes may be returned.
const groups = {
  timeout:['UND_ERR_CONNECT_TIMEOUT','ETIMEDOUT','ERR_CONNECTION_TIMED_OUT','ERR_TIMED_OUT'],
  dns:['ENOTFOUND','EAI_AGAIN','ERR_NAME_NOT_RESOLVED'],
  tls:['CERT_HAS_EXPIRED','DEPTH_ZERO_SELF_SIGNED_CERT','UNABLE_TO_VERIFY_LEAF_SIGNATURE','ERR_CERT_AUTHORITY_INVALID','ERR_CERT_DATE_INVALID','ERR_SSL_PROTOCOL_ERROR'],
  proxy:['ERR_PROXY_CONNECTION_FAILED','ERR_TUNNEL_CONNECTION_FAILED','ERR_NO_SUPPORTED_PROXIES'],
  connection:['ECONNRESET','ECONNREFUSED','ENETUNREACH','EHOSTUNREACH','ERR_CONNECTION_RESET','ERR_CONNECTION_REFUSED','ERR_INTERNET_DISCONNECTED'],
};

/**
 * @typedef {{code?:unknown,message?:unknown,cause?:TransportFailure}} TransportFailure
 * @param {TransportFailure | null | undefined} error
 */
export function networkDiagnostic(error) {
  const seen = new Set();
  let current = error;
  for(let depth=0;current && depth<4 && !seen.has(current);depth++,current=current.cause) {
    seen.add(current);
    for(const [reason,codes] of Object.entries(groups)) {
      for(const code of codes) {
        if (current.code===code || typeof current.message==='string' &&
            new RegExp('(?:^|\\s)net::'+code+'(?:$|\\s)').test(current.message)) {
          return {kind:'network',reason,code};
        }
      }
    }
  }
  return {kind:'network',reason:'unknown'};
}

export function createRequestSlots() {
  let active = 0;
  // Only two requests may use the transport at once. Waiting keeps its own abort signal.
  /** @type {Set<()=>void>} */
  const waiting = new Set();
  /** @param {AbortSignal} signal @returns {Promise<void>|undefined} */
  function acquire(signal) {
    signal.throwIfAborted();
    if (active < 2) { active++; return; }
    return new Promise((resolve, reject) => {
      const enter = () => { signal.removeEventListener('abort', cancel); resolve(); };
      const cancel = () => { waiting.delete(enter); reject(signal.reason); };
      waiting.add(enter);
      signal.addEventListener('abort', cancel, {once:true});
    });
  }
  function release() {
    const next = waiting.values().next().value;
    if (!next) { active--; return; }
    waiting.delete(next);
    next();
  }
  return {acquire,release,busy:()=>active>0};
}
