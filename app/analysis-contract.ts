export type DurationChoice = 'yes' | 'no' | 'unknown';
export type GateStatus = 'met' | 'not_met' | 'uncertain';
export type CoreStatus = 'strong_support' | 'partial_support' | 'confirmed_gap' | 'uncertain';

export interface Requirement {
  requirement: string;
  jd_source_quote: string;
  classification_reason?: string;
  requirement_id: string;
  classification: 'core' | 'bonus' | 'gate';
  importance?: 'high' | 'medium' | 'low' | 'not_applicable';
  gate_type?: string;
  metric?: string;
  threshold_months?: number;
}
// Schema-validated model rows include all fields, even those not applicable to a gate.
export interface ExtractedRequirement extends Required<Requirement> {
  importance_reason: string;
  importance_signals: string[];
}
export interface Extraction {
  requirements: ExtractedRequirement[];
}
export interface Assessment {
  requirement_id: string;
  status: CoreStatus | GateStatus;
}

export interface Question {
  requirement_ids: string[];
  rank: number;
  question: string;
}

export interface Prioritized extends Question {
  kind: 'minimum_duration' | 'ordinary';
  choices?: DurationChoice[];
  priority: number;
}

type Related = {requirement_id: string};
export interface EvidenceLink {
  source: string;
  source_id: string;
  source_quote: string;
  relation_to_requirement: string;
}
export interface CandidateAssessment extends Assessment {
  candidate_evidence: EvidenceLink[];
  reason: string;
}
export interface PresentationSuggestion extends Related {
  candidate_source_id?: string;
  candidate_source_quote: string;
  reason: string;
  suggestion: string;
}
export interface CandidateAnalysis {
  assessments: CandidateAssessment[];
  follow_up_candidates: Question[];
  explanation_candidates: (Related & {text: string})[];
  resume_presentation_suggestion_candidates: PresentationSuggestion[];
}

export interface Decision {
  eligibility: 'failed' | 'uncertain' | 'passed';
  gateStatuses: {requirement_id: string; status: GateStatus}[];
  decisionCoreTier: 'high' | 'medium' | 'none';
  selectedTierCounts: {n: number; g: number; u: number; p: number};
  coreFitProfile: Record<string, number>;
  weakCoreFit: boolean;
  decisionChangingUnresolved: boolean;
  decisionSufficiency: 'insufficient' | 'sufficient';
  applicationAdvice: string;
}

export interface UserEvidence {
  id: string;
  source: string;
  raw_text: string;
  related_requirement_ids: string[];
  state: string;
  evidence_purpose?: string;
  replaces_id?: string | null;
  follow_up_id?: string | null;
  answer_choice?: string;
  duration_choice?: DurationChoice;
}

export interface EvidenceInput {
  targetRequirementIds: string[];
  rawText?: string;
  choice?: DurationChoice | null;
  replacesId?: string | null;
  evidencePurpose?: string;
  followUpId?: string | null;
}

export interface FollowUpState {
  durationChoices?: Record<string, DurationChoice>;
  systemFollowUps?: (Prioritized & {id: string})[];
  answeredFollowUpIds?: string[];
}

// The requirement pass can survive a resume edit. Only the second pass
// supplies assessments and a decision for the current text.
export interface AnalysisPass extends FollowUpState {
  jdText: string;
  requirements: Requirement[];
  resumeText?: string;
  candidateAnalysis?: CandidateAnalysis;
  decision?: Decision;
  stageBContractVersion?: string;
  archiveFacts?: ArchiveFact[];
}

export interface AnalysisSession {
  historicalContinuation?: boolean;
  jdText: string;
  resumeText: string;
  pdfDraftText: string;
  pdfAwaitingConfirmation: boolean;
  userEvidence: UserEvidence[];
  pendingEvidence: UserEvidence[];
  committedAnalysis: AnalysisPass | null;
  error: string | null;
  phase: 'input' | 'requirements' | 'analyzed' | 'submitting' | 'prepared';
}

export interface EvidenceRequest {
  requirements: Requirement[];
  resumeText: string;
  userEvidence: UserEvidence[];
  targetRequirementId?: string;
  priorAssessment?: CandidateAssessment;
  newEvidence?: UserEvidence;
}

// Source IDs are assigned locally after the model quotes have been checked.
export type CandidateOutput = Omit<CandidateAnalysis, 'assessments'> & {
  assessments: (Assessment & {
    reason: string;
    candidate_evidence: Omit<EvidenceLink, 'source_id'>[];
  })[];
};

export interface CandidateRequest extends Omit<EvidenceRequest, 'userEvidence'> {
  userEvidence?: UserEvidence[];
  historyContext?: {withdrawn_answer_id?: string | null};
}

export type StageResult<T> = Promise<{ok: true; value: T; error?: never} | {ok: false; error: string}>;

export interface EvidencePorts {
  getCurrentSession?(): AnalysisSession;
  analyzeCandidate?(request: EvidenceRequest): StageResult<CandidateAnalysis>;
}

export interface AnalysisPorts extends EvidencePorts {
  analyzeJD?(text: string): StageResult<{requirements: Requirement[]}>;
  allowArchive?: boolean;
}

export interface ArchiveFact {
  id: string;
  title: string;
  hash?: string;
  quote?: string;
  fromProfileResume?: boolean;
}
export type ActiveSource = Pick<UserEvidence, 'id' | 'source' | 'raw_text'>;
export type JobProfile = import('./profile-fact-corrections.mjs').FactProfile & {resumeText: string};
export interface ArchiveRequest {
  requirements: Requirement[];
  evidenceSources: ActiveSource[];
  allowNoMatches?: boolean;
  targetRequirementId?: string | null;
  historyContext?: CandidateRequest['historyContext'] | null;
}

export type ArchiveAnalyzer = (request: ArchiveRequest) => StageResult<CandidateAnalysis>;
export interface ManagedAnalysis extends AnalysisPass {
  analysisId: string;
  candidateAnalysis: CandidateAnalysis;
  decision: Decision;
  stageBContractVersion: 'v2';
  evidenceSnapshotId: string;
  stale: boolean;
  durationChoices: NonNullable<FollowUpState['durationChoices']>;
  systemFollowUps: NonNullable<FollowUpState['systemFollowUps']>;
  answeredFollowUpIds: string[];
}
export interface ManagedSession extends AnalysisSession {
  committedAnalysis: ManagedAnalysis;
}
