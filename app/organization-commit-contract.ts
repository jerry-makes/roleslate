import type {Job, ArchivedSource, StoredReports} from './analysis-feedback-contract';
import type {DraftMode, CheckpointState} from './profile-checkpoint-contract';
import type {Profile, Experience, Fact} from './profile-contract';
import type {Details} from './experience-document.mjs';
import type {Fact as SourceFact} from './organization-contract';
import type {Owner, Entry} from './extraction-contract';

export type HistoryJob = Job;
export type Origin = ArchivedSource & {
  kind: 'job-analysis';
  analysisId:string;
  requirementIds:string[];
};
export type Draft = {
  id:string;
  mode:DraftMode;
  previous?:string;
  observedLatest?:string;
  remainder?:string;
};
export type ImportStep = {
  experienceId:string;
  category?:string;
  certificate?:Details;
  details?:Details;
  edits?:Details;
  factCategories?:Details;
  factIds:string[];
  unconfirmedFactIds?:string[];
  mergeWithCandidateId?:string;
  createSeparate?:boolean;
  kind?:string;
  title?:string;
  targetExperienceId?:string;
};
export type Request = {
  id:string;
  action:'confirm'|'undo'|'discardDraft';
  confirmed:boolean;
  expectedRevision:number;
  observedLatest?:string;
  items?:ImportStep[];
};
type Sources = NonNullable<Experience['resumeDetailSources']>;
type Support = {id:string; organizationSourceId?:string};
export type RecordEntry = Experience & {
  organizationOrigin?: {proposalId:string;candidateId:string;start:number;end:number};
};
export type Changes = {
  experiences:RecordEntry[];
  facts:Fact[];
  skills:Support[];
  certificates:Support[];
  metadataUpdates:{
    experienceId:string;
    before:Details;
    beforeSources:Sources;
    after:Details;
    afterSources:Sources;
  }[];
};
export type DraftProfile = Omit<Profile,'evidence'|'experiences'> & {
  evidence:(SourceFact & Fact)[];
  experiences:Entry[];
  organizationBaseEnd?:number;
  organizationItems?: Owner[];
  organizationAnswers?: {owner?:string}[];
};
export type Stored = {
  id:string;
  status:string;
  sourceText:string;
  candidate:DraftProfile;
  baseRevision:number;
  createdAt:string;
  appliedAt?:string;
  undoneAt?:string;
  analysisOrigin?:Origin;
  created?:Changes;
  importRemainder?:string;
  importParent?:string;
  draftId?:string;
  draftMode?:DraftMode;
};
export type State = Omit<CheckpointState,'organization'> & Omit<StoredReports,'profile'> & {
  organization:Stored[];
};

// Every stored proposal belongs to a populated group after organizationDraftGroups.
export type Group = {id:string;latest:Stored;proposals:Stored[];closed:boolean};
export type Groups = {groups:Map<string,Group>;byProposal:Map<string,string>};
export type Attachments = ['skills'|'certificates', Support[]][];
export type AddedSkill = Profile['skills'][number] & Support;
export type AddedCertificate = NonNullable<Profile['certificates']>[number] & Support;
export type LinkedSources = Record<string,NonNullable<Sources[string]> & {organizationSourceId?:string}>;
