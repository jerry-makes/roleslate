// Classify the provider envelope before parsing JSON. Token totals alone
// cannot establish a length stop, and a parseable prefix is not a result.
export function extractionFailureCode(body,protocol='responses'){
  if(protocol==='chat_completions'){
    const choice=body?.choices?.[0];
    if(choice?.finish_reason==='length')return 'ai_extraction_limit';
    if(choice?.finish_reason==='content_filter')return 'ai_extraction_incomplete';
    const content=choice?.message?.content;
    if(!content?.trim?.()){
      const usage=body?.usage;
      if(choice?.message?.reasoning_content?.trim?.()||usage?.completion_tokens>0&&usage.completion_tokens===usage.completion_tokens_details?.reasoning_tokens)return 'ai_extraction_incomplete';
      if(choice?.finish_reason==='stop'&&choice.message&&!choice.message.refusal&&!choice.message.tool_calls?.length&&(content==null||typeof content==='string'))return 'ai_extraction_empty';
    }
    return null;
  }
  if(body?.status==='failed')return 'ai_provider_failed';
  if(body?.status==='incomplete'&&body.incomplete_details?.reason==='max_output_tokens')return 'ai_extraction_limit';
  if(body?.status&&body.status!=='completed')return 'ai_extraction_incomplete';
  const output=Array.isArray(body?.output)?body.output:[];
  const messages=output.filter(item=>item?.type==='message');
  if(messages.some(item=>item.status==='incomplete'))return 'ai_extraction_incomplete';
  const text=messages.some(item=>Array.isArray(item.content)&&item.content.some(part=>part?.type==='output_text'&&part.text?.trim?.()));
  const usage=body?.usage;
  if(!text&&(output.some(item=>item?.type==='reasoning')||
    usage?.output_tokens>0&&usage.output_tokens===usage.output_tokens_details?.reasoning_tokens))return 'ai_extraction_incomplete';
  if(!text&&body?.status==='completed'&&Array.isArray(body.output)&&output.every(item=>item?.type==='message'&&Array.isArray(item.content)&&!item.content.length))return 'ai_extraction_empty';
  if(!text&&body?.status==='completed'&&messages.some(item=>Array.isArray(item.content)&&item.content.some(part=>part?.type==='output_text'&&typeof part.text==='string')))return 'ai_extraction_empty';
  return null;
}

// Only the documented DeepSeek endpoints/models, never a look-alike proxy.
export function supportsDirectExtraction({provider,model,endpoint}){
  return provider==='deepseek'&&['deepseek-flash','deepseek-v4-pro'].includes(model)&&
    ['https://api.deepseek.com/responses','https://api.deepseek.com/v1/responses'].includes(endpoint);
}

// Conservative admission limit for recovery only, not a provider default.
// Reserve the repeated input and a margin for the compact-output instructions.
export function extractionRetryLimit(body,protocol,error,usage,outputLimit){
  const chat=protocol==='chat_completions',stop=body?.choices?.[0]?.finish_reason;
  const stopped=chat?stop==='stop':body.status==='completed';
  const output=Array.isArray(body.output)?body.output:[];
  const reasoningTokens=(body.usage?.output_tokens_details??body.usage?.completion_tokens_details)?.reasoning_tokens;
  const reasoningOnly=error==='ai_extraction_incomplete'&&(
    (usage.outputTokens>0&&usage.outputTokens===reasoningTokens)||
    (chat?body.choices?.[0]?.message?.reasoning_content?.trim?.():output.some(part=>part?.type==='reasoning')&&
      !output.some(part=>part?.type==='message'&&part.status==='incomplete')));
  if(error!=='ai_extraction_limit'&&!(stopped&&(error==='ai_extraction_empty'||reasoningOnly)))return;
  if(body.error||body.choices?.[0]?.message?.refusal||body.incomplete_details?.reason==='content_filter'||
    output.some(item=>item?.content?.some?.(part=>part?.type==='refusal')))return;
  const {inputTokens,outputTokens,totalTokens}=usage;
  if(!(inputTokens>0)||outputTokens===null||totalTokens!==inputTokens+outputTokens)return;
  const available=Math.min(4096,8192-totalTokens-inputTokens-256,(outputLimit??8192)-outputTokens);
  return available>=512?available:undefined;
}
