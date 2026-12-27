// Views read by the original runtime validators. The wire format is not trusted.
// The supported fields depend on the request stage; the checks still own all decisions.
export interface StructuralSchema {
  type?: string;
  required?: readonly string[];
  additionalProperties?: boolean;
  properties?: Record<string, StructuralSchema>;
  items?: StructuralSchema;
  minItems?: number;
  minLength?: number;
  enum?: readonly unknown[];
}

type Requirement = {requirement_id: string; classification?: string; gate_type?: string; jd_source_quote?: string};
type CandidateSource = {source: string; raw_text: string};
type Editable = {bulletId: string; experienceId: string; text: string; title: string; entryType: string; replaceable: boolean};
export interface InputFields {
  kind?: string;
  job_title?: unknown;
  company?: unknown;
  jd_text?: unknown;
  job?: {text: string; title: string; requirements?: unknown[]};
  resume?: {editable?: Editable[]; facts?: unknown[]};
  candidates?: Array<{id: string; text: string; title: string}>;
  experience?: {evidence?: unknown[]};
  goal?: string;
  mode?: string;
  evidence?: unknown[];
  context?: unknown;
  requested_direction?: unknown;
  skills?: unknown[];
  experiences?: unknown[];
  requirements?: Requirement[];
  resume_text?: string;
  user_evidence?: CandidateSource[];
  evidence_sources?: Array<CandidateSource & {id: string}>;
  previous_analysis?: {jd_text?: string; previous_decision?: unknown; prior_assessments?: unknown[]; follow_ups?: unknown[]; submitted_answers?: unknown[]};
  target_requirement_id?: unknown;
}

type Support = {source_id?: string; source: string; source_quote: string; relation_to_requirement: string};
type Suggestion = {requirement_ids?: string[]; requirement_id: string; candidate_source_quote?: string; candidate_source_id?: string};
export interface ResponseFields {
  requirements?: Requirement[];
  experiences?: Array<{evidence?: Array<{source_quote: string; needs_confirmation: boolean; text: string}>}>;
  assessments?: Array<{requirement_id: string; status: string; candidate_evidence?: Support[]}>;
  follow_up_candidates?: Suggestion[];
  explanation_candidates?: Suggestion[];
  resume_presentation_suggestion_candidates?: Suggestion[];
}
