import type {Assessment, Requirement, Decision, EvidenceLink, UserEvidence} from './analysis-contract';
import type {SavedReport} from '../ui/src/SavedReport';
import type {Report} from '../ui/src/ReportRows';

export type Evidence = Omit<UserEvidence,'follow_up_id'> & {follow_up_id?: string};
export interface Support extends Assessment {
  candidate_evidence: EvidenceLink[];
}
type Question = {id:string; question:string; requirement_ids:string[]};
interface Analysis {
  analysisId?:string;
  stageBContractVersion?:string;
  archiveFacts?:unknown[];
  resumeText?:string;
  jdText:string;
  stale?:boolean;
  materialKind?:string;
  decision:Decision;
  requirements:Requirement[];
  candidateAnalysis:{assessments:Support[]};
  systemFollowUps?:Question[];
  answeredFollowUpIds?:string[];
  durationChoices?:Record<string,string>;
  aiRiskReview?:{status:string; summary:string; findings?:{reason:string}[]};
}
export interface Session {
  committedAnalysis:Analysis;
  userEvidence:Evidence[];
  historicalContinuation?:boolean;
  pendingEvidence?:Evidence[];
  error?:unknown;
}
export type Sources = {raw_text:string}[];
export type Reference = {id:string; revision:number};
export type Origin = {anchorId:string; workspaceId:string; sources:Sources};
export type Checkpoint = Omit<Origin,'sources'> & {version:2;sourceFingerprint:string;payload:unknown};
export type Continued = {
  version:1; fingerprint:string; reference:Reference|null; payload:unknown;
};
export type Round = {userEvidence:Evidence[]} & Pick<Analysis,'candidateAnalysis'|'decision'|'durationChoices'|'answeredFollowUpIds'>;
export type Pending = {replaces_id?:string;answer_choice?:string};
export interface HistoryContext {
  jd_text:string;
  previous_decision:Decision;
  prior_assessments:Support[];
  requirements:Pick<Requirement,'requirement_id'|'requirement'|'jd_source_quote'>[];
  follow_ups:(Question & {answered:boolean})[];
  duration_choices:Record<string,string>;
  submitted_answers:{
    id:string; follow_up_id?:string; requirement_ids:string[]; raw_text:string; choice?:string;
  }[];
  replacing_answer_id?:string;
  withdrawn_answer_id?:string;
}

export type Result = SavedReport['result'];
export type Model = {
  presentationHeader:string; eligibilityText:string; coreFitText:string; presentationStatus:string;
  actions:{text:string}[];
  details:{title:string;statusText:string;reason?:string;presentationExplanation?:string;explanation?:string|null}[];
  followUps:{question:string}[];
  handledFollowUps:{question:string}[];
  suggestions:{suggestion:string}[];
};
export type Kind = 'existing'|'analysis'|'update';
export interface HistoryRow extends Omit<Report,'at'> {
  kind:Kind;
  company:string;
  at:string|null;
  alternateWorkspaceReportId?:string;
  removedFromHistory?:boolean;
  continuation?:Continued | Checkpoint;
  jdText:string;
  result:Result;
}
// Stored jobs passed to the report renderer also retain the complete decision round.
export type Job = {session:Session & import('./analysis-contract').AnalysisSession};
export type Workspace = {
  id:string; title:string; company?:string;
  origin_opportunity_id?:string|null;
  job?:Job|null;
  task?:{status:string;result?:{analysisId?:string};finished_at?:string|null};
};
export type Opportunity = {id:string; converted_workspace_id?:string|null};
export interface Archive {
  analysisHistory?:HistoryRow[];
  workspaces:Workspace[];
  job?:Job|null;
  discovery?:{saved?:Opportunity[]; latest?:{results?:Opportunity[]}|null};
}
