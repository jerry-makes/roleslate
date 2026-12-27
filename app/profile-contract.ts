import type {Details, DocumentEdit} from './experience-document.mjs';
import type {Fact as CorrectedFact} from './profile-fact-corrections.mjs';
import type {Skill, Certificate} from './profile-support.mjs';
import type {StructuredEntry} from '../ui/experience-contract';

export type Extracted = {
  schemaVersion?: undefined;
  experiences: {
    title:string;
    kind?:string;
    details?:Details;
    evidence: {text:string; source_quote:string; needs_confirmation?:boolean; question?:string}[];
  }[];
};

export type Fact = CorrectedFact & {
  derivedFromId?:string;
  sourceLine?:number|null;
  question?:string;
  educationStudyMode?:string;
  deferred?:boolean;
  disposition?:string;
  jobContext?:unknown;
};

export type Experience = Omit<StructuredEntry, 'resumeDetailReview'> & {
  resumeDetailReview?: {
    key:string; reason:string; value?:string; quote?:string; candidates?:unknown[];
  }[];
};

export type Profile = {
  schemaVersion:1;
  revision:number;
  resumeText:string;
  personalInformation?: Record<string,string>;
  legacySourceDeleted?:boolean;
  experiences:Experience[];
  evidence:Fact[];
  skills:(Skill & {
    archivedEvidenceId?:string|null;
    archivedSupportLost?:boolean;
    archivedDeclaration?:string;
    supportLost?:boolean;
  })[];
  certificates?:(Certificate & {name:string})[];
  sourceDocuments?:{
    id:string; text:string; name:string; archived?:boolean; deleted?:boolean; fromImport?:boolean;
  }[];
  experienceArchive?:{experience:Experience; evidence:Fact[]; archivedAt:string}[];
};

export type Point = {text:string;category:string;resumeReviewState:string};
export type ExperienceEdit = DocumentEdit & {points?:Point[]};
export type FactEdit = {
  experienceId?:string; newExperience?:DocumentEdit;
  text:string; replacesId?:string|null; jobContext?:unknown; resumeReviewState?:string;
};
export type SourceEdit = {sourceId?:string;legacy?:boolean};
