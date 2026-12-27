import type {UserEvidence, EvidenceLink} from './analysis-contract';
import type {EducationProfile} from './public/profile-fields.mjs';

// A committed record uses snake_case. The managed report exposes only a
// presentation projection. Both formats pass the same archive eligibility test.
export interface PresentedAnswer {
  id:string;
  rawText:string;
  answerChoice?:string;
  durationChoice?:string;
  evidencePurpose?:string;
}
export type Answer = Partial<UserEvidence> & Partial<PresentedAnswer>;
export type Job = {
  session?:{committedAnalysis?:{analysisId?:string}|null;userEvidence?:UserEvidence[]};
  fingerprint?:string;
};
export interface AnswerSource {
  workspaceId:string|null;
  evidenceId:string;
  historyId?:string;
  historyScope?:string;
  report?:object;
}
export interface ArchivedSource extends AnswerSource {
  historyFingerprint?:string;
  originalAnswer:string;
}
export interface StoredReports {
  profile:EducationProfile;
  job?:Job|null;
  workspaces?:{id:string;job?:Job|null}[];
}

export type Proof = Pick<EvidenceLink,'source'|'source_id'|'source_quote'> & {archiveTitle?:string};
export interface Question {
  id:string;
  question?:string;
  kind?:string;
  supplementQuestion?:string;
  requirement_ids?:string[];
  answerState?:string;
  previousChoice?:string;
  previousRawText?:string;
  previousAnswer?:string;
}
export interface Detail extends Question {
  title:string;
  jdQuote:string;
  status:string;
  statusText?:string;
  classification:string;
  gateType?:string;
  evidence?:Proof[];
  reason?:string;
  presentationExplanation?:string;
}
export interface FormHost extends HTMLFormElement {
  saveChanges():Promise<boolean|undefined>;
  pendingSubmission?:string;
}
type Pending = {proactive:boolean;relatedRequirementIds:string[];rawText:string};
export type Education = {experienceId:string;choice:string};
export type Action = '/api/profile/skip'|'/api/profile/proactive'|'/api/profile/answer';
export type Submission = {
  requirement_id?:string;
  follow_up_id?:string;
  retry_pending?:boolean;
  choice?:string;
  evidence_purpose?:'negative'|'factual';
  raw_text?:string;
};
export type FeedbackError = Error & {body?:{workspace?:{pendingEvidence?:unknown[]}}};
export interface Feedback {
  model:{
    details?:Detail[]; reasons?:Detail[];
    pendingEvidence?:Pending[];
    handledFollowUps?:Question[]; followUps?:Question[];
    appliedEvidence?:PresentedAnswer[];
    lifecycleMessage?:string;
  };
  profile:EducationProfile;
  stale:boolean;
  submit(path:Action,input:Submission,education:Education|null):Promise<unknown>;
  isCurrent():boolean;
  fromHistory?():boolean;
  fixedSources?:boolean;
  analysisContext?:Omit<AnswerSource,'evidenceId'>|null;
  questionsHost?:HTMLElement|null;
  feedbackHost?:HTMLElement|null;
}
