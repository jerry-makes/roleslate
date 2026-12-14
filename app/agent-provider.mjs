// Reuses Desktop's MAIN provider resolver and encrypted credential store.
// Transport metadata allows the caller to retry without replaying tools or changing providers.
export function createAgentProvider({getProvider,fetchImpl=fetch}={}){
  return async({input,tools,signal,onActivity})=>{
    if(!getProvider)throw Error('agent_not_configured');
    const provider=await getProvider('A');
    if(provider.provider!=='deepseek'||!['deepseek-flash','deepseek-v4-pro'].includes(provider.model)||provider.endpoint!=='https://api.deepseek.com/responses')throw Error('agent_tools_unsupported');
    const key=provider.getApiKey();if(!key)throw Error('agent_not_configured');
    let response;
    try{response=await fetchImpl(provider.endpoint,{method:'POST',redirect:'error',headers:{'content-type':'application/json',authorization:'Bearer '+key},
      body:JSON.stringify({model:provider.model,input,tools,tool_choice:'auto',parallel_tool_calls:false,reasoning:{effort:'none'},store:false}),signal});}
    catch(error){throw networkFailure(error,signal);}
    onActivity?.();
    if(!response.ok){
      const status=response.status,retryAfter=response.headers.get('retry-after');
      await response.body?.cancel().catch(()=>{});
      throw Object.assign(Error(status===400?'agent_tools_rejected':'agent_provider_http'),{httpStatus:status,retryable:[408,429,500,502,503,504].includes(status),retryAfterMs:retryDelay(retryAfter)});
    }
    let raw='';const reader=response.body?.getReader(),decoder=new TextDecoder();if(!reader)throw Error('agent_invalid_response');
    try{for(;;){const {done,value}=await reader.read();if(done)break;if(value.byteLength)onActivity?.();raw+=decoder.decode(value,{stream:true});if(raw.length>1000000)throw Error('agent_response_limit');}raw+=decoder.decode();}
    catch(error){if(error.message==='agent_response_limit')throw error;throw networkFailure(error,signal);}
    finally{await reader.cancel().catch(()=>{});}
    let body;try{body=JSON.parse(raw);}catch{throw Error('agent_invalid_response');}
    const outputLimited=!!tools?.length&&body.status==='incomplete'&&body.incomplete_details?.reason==='max_output_tokens';
    if(body.status!=='completed'&&!outputLimited||!Array.isArray(body.output))throw Error('agent_incomplete_response');
    const calls=body.output.filter(x=>x.type==='function_call').map(x=>({id:x.call_id,name:x.name,arguments:x.arguments}));
    const text=body.output.filter(x=>x.type==='message').flatMap(x=>x.content??[]).filter(x=>x.type==='output_text').map(x=>x.text).join('\n');
    return {text,calls:outputLimited?[]:calls,outputLimited,usage:body.usage?{input_tokens:body.usage.input_tokens,output_tokens:body.usage.output_tokens,total_tokens:body.usage.total_tokens}:null};
  };
}
function retryDelay(value){
 if(value===null)return 0;
 const seconds=Number(value);if(Number.isFinite(seconds)&&seconds>=0)return seconds*1000;
 const date=Date.parse(value);return Number.isFinite(date)?Math.max(0,date-Date.now()):0;
}
function networkFailure(error,signal){
 signal?.throwIfAborted();
 const code=error?.cause?.code??error?.code;
 const transient=['ECONNRESET','EAI_AGAIN','ETIMEDOUT','ENETUNREACH','ECONNREFUSED','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT','UND_ERR_SOCKET'].includes(code)||!code&&error instanceof TypeError&&error.message==='fetch failed';
 return Object.assign(Error('agent_provider_network'),{retryable:transient});
}
