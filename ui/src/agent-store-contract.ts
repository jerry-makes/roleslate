import type {Session,Order} from '../../app/public/agent-scenes.mjs';
import type {HistoricalFile} from './document-file-contract';

export type DocumentSection = {id:string; heading:string} & (
  | {type:'qa'; answer:string; body?:string}
  | {type:'text'; body:string; answer?:string}
  | {type:'table'; rows:string[][]}
);

export interface StoredDocument {
  id: string;
  sessionId: string;
  title: string;
  revision: number;
  kind: 'summary' | 'qa';
  updatedAt?: string;
  origin?: string;
  requestId?: string;
  lastEditRequest?: string;
  preferredFormat?: 'html' | 'docx';
  sections: DocumentSection[];
  exports: HistoricalFile[];
}

interface Operation {
  id: string;
  tool: string;
  status: 'pending' | 'cancelled' | 'executing' | 'completed' | 'failed';
  args: object;
  binding: string;
  expiresAt: number;
}

export interface Excerpt {
  n:number;
  role:string;
  excerpt:string;
  weight:number;
}

export interface HistorySummary {
  v:number;
  from:number;
  end:number;
  digest:string;
  lastId:string;
  rows:Excerpt[];
  check:string;
}

export interface HistoryBoundary {
  v:number;
  from:number;
  anchor?:string;
  destination?:string;
  summary?:HistorySummary|null;
  previousSummary?:HistorySummary|null;
}

export type StoredSession = Omit<Session,'messages'|'context'|'lastSubmittedAt'> & {
  memory?: HistoryBoundary;
  titleSource?: 'default' | 'auto' | 'manual';
  context?: NonNullable<Session['context']> & {timeZone:string};
  lastSubmittedAt?: string;
  updatedAt?: string;
  messages: (Session['messages'][number] & {
    id:string;
    role:'user'|'assistant'|'event';
    text:string;
    at?:string;
    tool?:string;
    operationId?:string;
    guide?:import('../../app/public/agent-navigation.mjs').Guide;
    links?:{href:string; label:string}[];
    scheduleRequest?:boolean;
    readPrefix?:string;
    scheduleReceipt?:boolean;
    jobSearch?:{total:number;uniqueId?:string|null};
    documentId?:string;
    documentTitle?:string;
    weekHeading?:boolean;
  })[];
  operations: Operation[];
};

export interface StoredAgent {
  sessions: StoredSession[];
  documents?: StoredDocument[];
  documentDirectory?: string;
  historyOrder?: Order;
}
