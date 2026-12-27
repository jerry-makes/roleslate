import type {Capture} from './opportunity-record.ts';

export interface SelectionCriteria {
  scope: 'all' | 'saved' | 'followed';
  cities: string[];
  preferredCities: string[];
  preferredRoles: string[];
  employmentTypes: string[];
  excludeCompanies: string[];
  requiredKeywords: string[];
  excludeKeywords: string[];
  minimumSalary: number | null;
  experienceYears: number | null;
  educationLevel: number | null;
  excludeExpired: boolean;
}

export interface EvidenceProfile {
  facts: {id: string; text: string}[];
  skills: string[];
  targetRole?: string | null;
}

export type EvidenceJob = Partial<Pick<Capture,
  'title' | 'description' | 'requirements' | 'education' | 'experience' | 'location' | 'normalizedContent'
>> & {type?: string};
export type Screen = EvidenceJob & {requirementsTruncated?: boolean; employmentType?: string};

// Only this projection crosses the ranking worker boundary. Evidence and source
// text stay in the per-request index.
export interface Feature {
  key: string;
  skill: boolean;
  roles: [position: number, exact: boolean][];
  target: boolean;
  support: boolean;
  weight: number;
}

export interface LocalIndex {
  lexicon: Feature[];
  postings: Map<string, Set<string>>;
  skillNames: Map<string, Set<string>>;
  contextFor(job: EvidenceJob, positive: Set<string>): Set<string>;
}

export interface Scorer {
  hits(value: string | null | undefined): number[];
  evaluate(job: EvidenceJob): {priority: number; lane: number; keys: Iterable<number>};
}

export interface ScopeEntry {id: string; unknown?: boolean}
interface RankBlock {packed: string; hash: string}
export interface Membership {
  count: number;
  unknown: number;
  fingerprint: string;
  packed: string;
  legacyIds?: [index: number, id: string][];
  keywordRanks?: RankBlock;
  rankHints?: RankBlock;
}

export type DecodedMembership = Buffer & {legacyIds?: Map<number, string>};
