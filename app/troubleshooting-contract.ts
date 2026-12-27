import type {pageLabels, featureLabels, causeLabels, severityLabels, frequencyLabels,
  TROUBLESHOOTING_FORMAT} from './public/troubleshooting-data.mjs';

export type Page = keyof typeof pageLabels;
export type Cause = keyof typeof causeLabels;
export type Guidance = {title: string; steps: string[]};
export type Rule = [Record<string, Guidance>, string];

export interface DiagnosticEvidence {
  code?: string;
  httpStatus?: number;
  network?: string;
  at?: string | null;
  retryAt?: string | null;
  windowStart?: string | null;
  windowEnd?: string | null;
  recorded?: number;
}

export interface SourceObservation {
  removed?: boolean;
  removedAt?: string | null;
  connection?: {status?: string};
  connectionRestored?: boolean;
  needsLogin?: boolean;
  policyUrl?: string;
  failureCode?: string;
  waitingForRetry?: boolean;
  deferredReason?: string;
  verification?: {reason?: string; checkedAt?: string};
  lastSyncAt?: string;
  lastRunAt?: string;
  nextRetryAt?: string;
}

export interface LocalRecord {
  time: string;
  route: string;
  category: string;
  source?: string;
  code?: string;
  httpStatus?: number;
  line?: number;
  column?: number;
}

interface LogRow {
  time: string | null;
  page: string;
  category: string;
  code?: string;
  httpStatus?: number;
}
export type Environment = {version?: string | null; platform?: string};

type Narrative = Partial<Record<'position' | 'actual' | 'expected' | 'steps', string>>;

export interface ReportInput extends Narrative {
  kind?: string;
  page?: string;
  feature?: string;
  createdAt?: string;
  occurredAt?: string | null;
  evidence?: DiagnosticEvidence;
  diagnosticLog?: LogRow[];
  omitEvidence?: boolean;
  environment?: Environment;
  severity?: string;
  frequency?: string;
}

export interface Report extends Narrative {
  format: typeof TROUBLESHOOTING_FORMAT;
  kind: 'agent' | 'report';
  feature: keyof typeof featureLabels;
  page: Page;
  createdAt: string;
  occurredAt?: string | null;
  assessment?: {kind: Cause; summary: string};
  diagnosticLog?: (LogRow & {page: Page})[];
  omitEvidence?: true;
  evidence?: DiagnosticEvidence;
  environment?: {version: string | null; platform: 'win32' | 'darwin' | 'linux' | 'web'};
  severity?: keyof typeof severityLabels;
  frequency?: keyof typeof frequencyLabels;
}

interface ImageDetails {
  type: string;
  size: number;
}
export interface ChosenImage extends Partial<ImageDetails> {
  type: string;
  arrayBuffer?(): Promise<ArrayBuffer>;
  data?: Uint8Array | ArrayBuffer;
}
export interface SupportIssue {
  summary?: string;
  steps?: string;
}

type Fields = Record<string, unknown>;
export interface SupportInput {
  format?: string;
  desktop?: (Fields & {main?: Fields; lightweight?: Fields}) | null;
  ui?: {theme?: string; colorMode: string; accent: string; fontSize: string; reduceMotion?: boolean} | null;
  errors?: unknown[];
  createdAt?: string;
  issue?: SupportIssue | null;
  screenshots?: ImageDetails[];
  delivery?: string;
}
