// @ts-check
/** @import {Dispatcher, TransportOptions, PostOptions} from "./execution-contract.ts" */
export const DEEPSEEK_ENDPOINT='https://api.deepseek.com/responses';
export const DEEPSEEK_MODEL='deepseek-flash';

// HTTP component only: it creates no authority, task, budget, credential store
// or retry loop. Existing semantic.mjs owns parsing, validation and settlement.
/** @param {Dispatcher & {networkStub?: typeof fetch}} [options] */
export function createOfficialDeepSeekTransport({consumeContext,getCredential,networkStub}={}) {
  return createTransport({executionKind:'MOCK',consumeContext,getCredential,send:networkStub});
}
export const createMockTransport=createOfficialDeepSeekTransport;

/** @param {Dispatcher & {fetchImpl?: typeof fetch}} [options] */
export function createLocalLiveTransport({consumeContext,getCredential,fetchImpl=fetch}={}) {
  return createTransport({executionKind:'LOCAL_LIVE',consumeContext,getCredential,send:fetchImpl});
}

/** @param {TransportOptions} options */
function createTransport({executionKind,consumeContext,getCredential,send}) {
  return /** @param {string} endpoint @param {PostOptions} options @param {object} context */ async(endpoint,options,context)=>{
    try {
      if(endpoint!==DEEPSEEK_ENDPOINT || options?.method!=='POST' ||
          !(options.signal instanceof AbortSignal) || typeof consumeContext!=='function' ||
          typeof getCredential!=='function')throw Error('invalid_contract');
      options.signal.throwIfAborted();
      const serializedBody=options.body,signal=options.signal;
      const body=JSON.parse(serializedBody);
      if(body.model!==DEEPSEEK_MODEL || body.stream!==false || body.reasoning?.effort!=='high' ||
          !Number.isSafeInteger(body.max_output_tokens) || body.max_output_tokens<1 || body.max_output_tokens>1400 ||
          typeof body.instructions!=='string' || typeof body.input!=='string' || body.text?.format?.type!=='json_schema')throw Error('invalid_contract');
      // Mock never defaults to fetch. Local mode alone never grants permission.
      if(typeof send!=='function')throw Error('native_transport_unapproved');
      const key=await getCredential();
      if(typeof key!=='string'||!key.trim()||/[\r\n]/.test(key))throw Error('credential_unavailable');
      signal.throwIfAborted();
      if(options.body!==serializedBody||options.signal!==signal||options.method!=='POST')throw Error('invalid_contract');
      const permit=await consumeContext(context,{endpoint,serializedBody});
      if(permit?.executionKind!==executionKind||permit.liveApproved!==(executionKind==='LOCAL_LIVE'))throw Error('approval_unavailable');
      signal.throwIfAborted();
      if(options.body!==serializedBody||options.signal!==signal||options.method!=='POST')throw Error('invalid_contract');
      const response=await send(endpoint,{method:'POST',body:serializedBody,signal,
        headers:{'content-type':'application/json',authorization:`Bearer ${key}`},
        redirect:'error',credentials:'omit',keepalive:false});
      if(!response || response.redirected===true || response.status>=300&&response.status<400 ||
          response.url && response.url!==endpoint)throw Error('redirect_denied');
      // Return even a late body to the existing UNKNOWN/late-usage path. Never
      // create a new business result or release a held reservation here.
      const text=response.text.bind(response);
      return {ok:response.ok,status:response.status,headers:response.headers,
        text:async()=>{try{return await text();}catch{throw Error('pilot_response_body_unavailable');}}};
    }catch{throw Error('pilot_transport_denied');} // Never propagate key/body/remote error text.
  };
}
