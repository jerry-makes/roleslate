import type {FactProfile, FactChange, FactRow} from './profile-fact-corrections.mjs';

export interface FactChanges {
  corrected: FactChange[];
  retained?: FactRow[];
  needsReview: FactRow[];
  outdated?: boolean;
}

export interface RoleProfile extends FactProfile {
  skills: readonly {id: string; name: string; supportLost?: boolean; evidenceId?: string|null}[];
}

export interface Evidence {
  id: string;
  raw_text: string;
  source: string;
  experience_id: string;
  experience_title: string;
}
interface Skill { id: string; name: string; evidence_id: string; source: string }
export interface RoleInput {
  context: string;
  requested_direction: string;
  evidence: Evidence[];
  skills: Skill[];
}
export interface Suggestion {
  name: string;
  overview: string;
  supporting_evidence_ids: string[];
  skill_ids: string[];
  typical_work: string[];
  why_explore: {basis: string; text: string; evidence_ids: string[]; skill_ids: string[]}[];
  explicit_gaps: {description: string; relation: string; evidence_id: string; source_quote: string}[];
  unknown_or_to_validate: string[];
  next_steps: string[];
}
export interface RoleOutput { directions: Suggestion[] }

// A bookmark preserves its id when replaced. After unbookmarking, the same
// snapshot can also back a later row on the all-directions page.
export interface SavedDirection extends Suggestion {
  id: string;
  source_direction_id?: string;
  displayed_result_id?: string;
  context: string;
  requestedDirection: string;
  origin: 'automatic' | 'manual';
  dependencies: Pick<RoleInput,'evidence'|'skills'>;
  profileSnapshot: string;
  stale: boolean;
  notes: string;
  created_at: string;
  updated_at: string;
}
export interface Exploration {
  id: string;
  context: string;
  requestedDirection: string;
  created_at: string;
  directions: SavedDirection[];
}
export interface RoleState {
  latest: Exploration|null;
  saved: SavedDirection[];
  unbookmarked?: SavedDirection[];
  excludedFromAll?: string[];
}
export interface RoleEdit { direction_id?: string; notes?: string; scope?: string }
