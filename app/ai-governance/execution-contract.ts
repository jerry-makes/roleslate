import type { ProviderModel } from './billing-contract';

export interface Binding {
  [key: string]: string;
  sampleId: string;
  taskId: string;
  actionId: string;
  promptVersion: string;
  schemaVersion: string;
  candidateHash: string;
  jdHash: string;
  inputHash: string;
}

export interface DesktopRoot {
  root: string;
  instanceId: string;
}
export interface Permit {
  executionKind: string;
  liveApproved: boolean;
}
export interface Plan extends ProviderModel, Permit {
  id: string;
  batchId: string;
  trigger: string;
  capability: string;
  currency: string;
  mode: string;
  expiresAt: number;
  concurrency: number;
  maxRequests: number;
  accountingVersionHash: string;
  bindings: Binding[];
  budgets: Record<string, {limitNano: string; maxRequests: number}>;
  taskBindingMode?: string;
  phase?: string;
  localConsent?: {accepted: boolean; reference: string; instanceId: string};
  riskAcceptance?: {accepted: boolean; reference: string; requestHashes?: string[]};
}

export interface Intent {
  operationId: string;
  trigger: string;
  capability: string;
  binding: Binding;
}
export interface Principal {
  principalId: string;
  expiresAt: number;
}
export interface TaskIntent extends Principal, Omit<Intent, 'operationId'> {
  root: string;
  intentId: string;
}
export interface Grant extends Plan {
  root: string;
  principalId: string;
}

export type Later<T> = T | Promise<T>;
export interface AuthorityOptions {
  root: string;
  rootPolicy?: object;
  now?: () => number;
  verifyLocalAccess(proof: unknown): Later<{installationId: string; sessionId: string; expiresAt: number} | null | false>;
  verifyOperatorApproval(proof: unknown, digest: string, principalId: string): Later<boolean>;
}

export interface Payload {
  endpoint: string;
  serializedBody: string;
}
export interface Target extends DesktopRoot, Payload {
  executionKind: string;
  rootPolicy?: object;
}
export interface Dispatch extends Target {
  claim(): Permit;
  revalidate?: () => Later<boolean>;
}
export interface Dispatcher {
  consumeContext?(context: object, payload: Payload): Later<Permit>;
  getCredential?(): Later<string | undefined>;
}
export interface TransportOptions extends Dispatcher {
  executionKind: string;
  send?: typeof fetch;
}
export interface PostOptions {
  method: string;
  body: string;
  signal: AbortSignal;
}
