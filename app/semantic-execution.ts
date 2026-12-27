// Structural request only. Stage-specific validation still belongs to each caller.
export interface SemanticRequest {
  stage: string;
  input: unknown;
  prompt: string;
  schema: object;
  validateResult?(value: unknown): string[];
  prepareResult?(value: unknown, schema: object): unknown;
  allowNoMatches?: boolean;
  primaryExtraction?: boolean;
  maxAttempts?: number;
  maxOutputTokens?: number;
  onUsage?(counts: {input_tokens: number; output_tokens: number; total_tokens: number}): void;
  providerSnapshot?: unknown;
  requestTimeoutMs?: number;
}

// A valid request has one or two attempts. Every final attempt returns or throws.
export type SemanticResult =
  | {ok:true;attempts:number;value:unknown}
  | {ok:false;attempts:number;error:string;governanceStop?:boolean;
      failure?:{stage:string;timeout?:boolean;httpStatus?:number}};

export interface SemanticProvider {
  endpoint: string;
  model: string;
  provider: string;
  reasoning?: string;
  maxOutputTokens?: number;
  getApiKey(): string | undefined;
}

export type WireRequest = Pick<SemanticRequest,'stage'|'input'|'prompt'|'schema'|'maxOutputTokens'> & {
  provider: Omit<SemanticProvider,'getApiKey'>;
  validationErrors?: string[];
};
export type ResponseBody = {
  status?: string;
  output?: Array<{type:string; content?: Array<{type:string; text?:string}>}>;
};
export type Usage = {inputTokens:number; outputTokens:number; totalTokens:number};
export type Recovery = {error:string; limit?:number; signature?:string};
export interface ModelError extends Error {
  extractionUsage?: Usage;
  extractionRetry?: Omit<Recovery,'error'>;
}

type Generate = (query: {
  stage:string;
  messages: Array<{role:'system'|'user'; content:string}>;
  format: {type:'json_schema'; json_schema:{name:string; strict:true; schema:object}};
  signal: AbortSignal;
  onActivity(): void;
  maxOutputTokens?:number;
  extractionSignature?:string;
}) => Promise<{text:string; usage:Usage}>;

// The executor only observes dispatch state. The governance service owns the hold.
export type Ticket = {sent?:boolean};
type Transport = (url:string, init:RequestInit, ticket?:Ticket) => Promise<Pick<Response,'ok'|'status'|'text'>>;
interface Governance {
  assertAction(info:{stage:string}): void;
  prepare(plan:{stage:string; input:unknown; provider:SemanticProvider; endpoint:string; serializedBody:string; attempt:number}): Promise<Ticket>;
  dispatch(ticket:Ticket): void;
  transport:Transport;
  late(ticket:Ticket | undefined, text:string): void;
  finish(ticket:Ticket | undefined, result:{responseModel:unknown; usage:unknown; success:boolean; failureReason?:string}): {permit:boolean};
  fail(ticket:Ticket | undefined): void;
}

export interface ExecutionOptions {
  fetchImpl?: Transport;
  provider?: SemanticProvider;
  getApiKey?: SemanticProvider['getApiKey'];
  getProvider?(stage:string): Promise<SemanticProvider> | SemanticProvider;
  log?(entry:{requestId:string; stage:string; [field:string]:unknown}): void;
  timeoutMs?:number;
  governanceHooks?:Governance;
  requestModel?: Generate;
  getSignal?():AbortSignal|undefined;
}

export type Execute = (request: SemanticRequest) => Promise<SemanticResult>;
