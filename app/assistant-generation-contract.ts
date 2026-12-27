import type { StoredDocument, StoredSession, HistoryBoundary, DocumentSection } from '../ui/src/agent-store-contract';
import type { Route } from '../ui/agent-transport-contract';

export type DocumentStore = import('./assistant-document-store.mjs').ArchiveStore &
  import('./assistant-document-job.mjs').JobStore;
export type GenerationInput = {
  instruction: string;
  sessionId: string;
  kind?: StoredDocument['kind'];
  context?: StoredSession['context'];
  documentId?: string;
  sectionId?: string;
  revision?: number;
  historyTicket?: {revision: string; choice?: string};
  materialsToken?: string;
  configurationSignature?: string;
};
export interface Submission extends GenerationInput {
  confirmed: boolean;
  requestId: string;
}
export type ModelSection = DocumentSection | {type?:'qa'; heading:string; answer:string};
export interface Reply {
  text: string;
  outputLimited?: boolean;
  finishReason?: string;
}
export type Messages = {role:string; content:string}[];
export interface DocumentOptions {
  store: DocumentStore;
  requirePreview?: boolean;
  routeFor?(key: string): Promise<Route | undefined>;
  isChatting?(key: string): boolean;
  request(key: string, messages: Messages, signature?: string, signal?: AbortSignal, route?: Route): Promise<Reply>;
}
export interface FactSet {
  profileRevision: number;
  experiences: {id:string; title:string; kind:string; evidence:{id:string; text:string}[]}[];
  pages: {experiences: {nextOffset:number | null}};
}
export interface ProfileReader {
  read(key:string,input:{section:string; offset?:number; limit?:number; profileRevision?:number},context:unknown): Promise<FactSet>;
}
export type StoredGeneration = {token:string; promise:Promise<StoredDocument>};
export type ScopeMemory = HistoryBoundary | {from: number};
