// In-memory adapter contract only. Provider continuations are never a stored session.
export interface ModelDestination {
  model:{
    provider:string;
    modelId:string;
    baseUrl:string;
    connectionId?:string;
    accountStamp?:string;
    name?:string;
    matchingCapacity?:{contextTokens:number;outputTokens:number};
  };
  configurationSignature?:string;
  consentGeneration?:number|string|null;
}
export type Route=ReturnType<typeof import('../app/agent-memory.mjs').memoryRoute>;

interface Text {
  role?:string;
  content?:string;
  tool_calls?:unknown;
  tool_call_id?:string;
  type?:undefined;
}
interface FunctionItem {
  type:'function_call_output'|'function_call';
  call_id:string;
  output?:string;
  name?:string;
  arguments?:string;
  role?:never;
  content?:never;
  tool_calls?:never;
}
// Transcripts can contain opaque provider records which must be replayed intact.
export type Conversation=Text | FunctionItem;
interface Tool {name:string;description:string;parameters:unknown}
interface Continuation {
  signature:string;
  callIds:string[];
  messages:Conversation[];
}
export interface Turn {
  key:string;
  input:Conversation[];
  tools:Tool[];
  signal?:AbortSignal;
  onActivity?:()=>void;
  route?:Route;
  continuation?:Continuation;
}
export interface ToolCall {id:string;name:string;arguments:string}
export interface Reply {
  text:string;
  calls:ToolCall[];
  outputLimited?:boolean;
  usage:{input_tokens?:number;output_tokens?:number;total_tokens?:number}|null;
  continuation?:Continuation;
}
export interface Client {
  describe(key:string,feature:'assistant'):Promise<ModelDestination & {
    model:{id:string};configurationSignature:string;
  }>;
  request(key:string,request:{
    feature:'assistant';id:string;configurationSignature:string;
    messages:Conversation[];agentRoute?:Route;tools?:{type:string;function:Tool}[];
    signal?:AbortSignal;onActivity?:()=>void;
  }):Promise<{
    text:string;
    outputLimited?:boolean;
    usage:{inputTokens:number;outputTokens:number;totalTokens:number};
    toolCalls:{id:string;function:{name:string;arguments:string}}[];
    continuationItems?:Conversation[];
  }>;
}
export interface Provider {
  provider:string;model:string;endpoint:string;getApiKey():string;
}
export interface ProviderResponse {
  status:string;
  incomplete_details?:{reason?:string};
  usage?:NonNullable<Reply['usage']>;
  output:(
    | {type:'function_call';name:string;arguments:string;call_id:string}
    | {type:'message';content?:{type:string;text?:string}[]}
    | {type:'reasoning'}
  )[];
}
