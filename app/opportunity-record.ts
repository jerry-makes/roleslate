import type { DuplicateJob } from './job-pool-identity.mjs';

// The persisted pool row differs from the external search response (Discovery).
// Old rows may predate capture metadata and content history.
export interface Capture {
  title: string;
  company: string;
  location: string;
  salary: string | null;
  education?: string | null;
  experience?: string | null;
  employmentType: string;
  description: string;
  requirements: string;
  rawContent: string;
  normalizedContent: string;
  source: string;
  sourceName?: string;
  sourceType: string;
  sourceUrl: string | null;
  externalId: string | null;
}

interface Snapshot { content: Capture; contentHash: string }
interface Origin {
  parser: string;
  resultStatus: string;
  publishedAt: string | null;
  validThrough: string | null;
  applicantLocations: string[];
  remote: true | null;
  jobUrl: string | null;
  fetchedAt: string;
  contentHash: string;
}

interface Observation {
  jobId: string;
  sourceId: string;
  lastSeenAt: string;
  textObservedAt: string | null;
}

export interface StoredOpportunity extends Capture {
  id: string;
  canonicalUrl: string | null;
  discoveredAt: string;
  updatedAt: string;
  status: string;
  metadata: { workspaceId?: string };
  publishedAt?: string | null;
  fetchedAt?: string | null;
  lastVerifiedAt?: string | null;
  recruitmentStatus?: string;
  contentVersion?: number;
  contentHash?: string;
  contentHistory?: (Snapshot & {version: number; recordedAt: string})[];
  sourceDetails?: Origin;
  pendingSourceUpdate?: (Snapshot & {seenAt: string}) | null;
  publisherAvailability?: {status: string; checkedAt: string};
  recruitmentVerification?: unknown;
  jobRadarObservation?: Observation;
  sourceUpdatedAt?: string;
  discoverySourceHash?: string;
  detailState?: string;
  noticeRowKey?: string;
}

// Adapters can supply aliases and freely shaped text. The existing validators
// still check these inputs before a normalized record can be stored.
export type RawOpening = Partial<Pick<StoredOpportunity,
  'noticeRowKey' | 'publishedAt' | 'fetchedAt' | 'lastVerifiedAt' | 'sourceUpdatedAt' |
  'jobRadarObservation' | 'detailState' | 'recruitmentStatus'>> &
  Partial<Record<keyof Capture | 'url' | 'source_external_id' | 'employer' |
    '职位名称' | '公司' | '岗位描述' | '岗位要求' | '地点' | '岗位类型',unknown>>;

// Read models can omit write-only fields or carry a partial source projection.
export type JobViewInput = Partial<Omit<StoredOpportunity,
  'sourceDetails' | 'publisherAvailability' | 'pendingSourceUpdate'>> & {
  sourceDetails?: Partial<Pick<Origin, 'publishedAt' | 'fetchedAt'>>;
};
export type Candidate<T> = T | null | undefined | false | '';

export interface MatchKey extends DuplicateJob {
  externalId?: string | null;
  canonicalUrl?: string | null;
  noticeRowKey?: string;
}

export interface JobAdapter {
  sourceId: string;
  sourceType: string;
  discover(): Promise<RawOpening[]>;
  normalize(raw: RawOpening): StoredOpportunity;
  validate(job: StoredOpportunity): StoredOpportunity;
}
