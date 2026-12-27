import type {StoredResume, StoredResumeLibrary, StoredOptimization} from '../ui/src/resume-library-contract';
import type {CareerState} from '../ui/src/career-contract';
import type {SaveRequest} from '../ui/src/SaveResume';
import type {RestoreRequest} from '../ui/src/resume-restore';

export interface ResumeDoc {
  id: string;
  revision: number;
  targetRole: string;
  status: string;
  presentation: {template: string; sectionOrder: string[]; hiddenExperienceIds?:string[];
    hiddenSections?:string[]; deletedSections?:string[]};
  basics: {photo?: string; education?: {id?:string}[]};
  manualEntries: {id: string; body: string; title: string; section: string}[];
  experiences: {
    experienceId: string;
    title: string;
    kind: string;
    resumeDetails?: MaterialDetail;
    bullets: {id: string; text: string; edited: boolean; evidenceIds: string[]}[];
  }[];
}

export type Entry = StoredResume<ResumeDoc>;
export type Version = NonNullable<Entry['versions']>[number];
export type Library = StoredResumeLibrary<ResumeDoc>;
export type Revision = Pick<SaveRequest<ResumeDoc>, 'expectedRevision' | 'expectedDraftRevision'>;

interface HistoricalEditor {
  resumeEditorDraft?: {document: ResumeDoc} | null;
  variant?: ResumeDoc | null;
}
export interface ResumeEvidence {
  id:string;
  experienceId:string;
  text:string;
  state:string;
  replacesId?:string|null;
  resumeReviewState?:string;
  organizationQuote?:string;
}

export interface ClaimSources {
  profile: {
    evidence:ResumeEvidence[];
    experiences:{id:string;title:string}[];
  };
  organization?: {
    status:string;
    draftId?:string;
    sourceText:string;
    candidate: {
      experiences:{id:string;title:string}[];
      evidence:{experienceId:string;organizationQuote?:string;sourceQuote?:string;text:string}[];
    };
  }[];
  retiredOrganizationDrafts?:string[];
}

export interface ClaimJob {
  workspace?: {
    id?:string;
    job?:{session?: {
      pendingEvidence?:{raw_text:string}[];
      userEvidence?:{raw_text:string}[];
    }};
  }|null;
}

export type LibraryState = CareerState & ClaimSources & {
  resumeLibrary?: Library;
  profile: MaterialProfile & {personalInformation?: {photo?:string}};
  workspaces: (CareerState['workspaces'][number] & HistoricalEditor)[];
  career?: {
    resumes: {id: string; name: string; workspaceId?: string | null}[];
    generalResume?: HistoricalEditor;
    resumeLinks?: {workspaceId:string;resumeId:string}[];
  };
};

export type MaterialType = keyof SelectedMaterials;
export type Selection = Record<MaterialType,string[]> & {profileRevision:number};
export type MaterialDetail = Partial<Record<'start'|'end'|'institution'|'role'|'major'|'degree'|'expectedGraduation'|'courses'|'location',string>>;
export interface MaterialProfile {
  evidence:(ResumeEvidence & {origin:string;category?:string})[];
  revision:number;
  experiences:{id:string;title:string;kind:string;archivedAt?:string;archived?:boolean;documentEvidenceIds?:string[];resumeDetails?:MaterialDetail}[];
  skills:{id:string;name:string;evidenceId?:string|null;supportLost?:boolean}[];
}
export type AvailableExperience = Omit<SelectedMaterials['experiences'][number],'details'>;
export interface MaterialRow {
  id:string;
  title:string;
  details?:MaterialDetail;
  kind?:string;
  evidence?:AvailableExperience['evidence'];
}

export interface SelectedMaterials {
  education: {id:string; title:string; details: object}[];
  experiences: {
    id:string; title:string; kind:string; details: object; evidence: {id:string; text:string}[];
  }[];
  skills: {id:string;title:string}[];
}

export interface Correction {
  bulletId: string;
  text: string;
  correctedText?: string;
  currentEvidenceIds?: string[];
}

// Optional fields describe old payloads too. Runtime validation still rejects
// missing confirmations, revision mismatches and stale proposals.
interface Edit extends Partial<Revision> {
  id?: string;
  name?: string;
  jobKey?: string;
  document?: ResumeDoc;
  confirmed?: boolean;
  startMode?: 'blank' | 'reference';
  sourceResumeId?: string;
  expectedSourceRevision?: number;
  template?: string;
  legacyReferenceIds?: string[];
  jobStart?: 'copy' | 'experience' | 'blank';
  experienceSelection?: Selection;
  additionalForJob?: boolean;
  alsoSaveGeneral?: boolean;
  copyBindings?: boolean;
  jobKeys?: string[];
  targetDirection?: string;
  proposalId?: string;
  edits?: StoredOptimization['edits'];
  acceptedIds?: string[];
  replacementIds?: string[];
  rewriteIds?: string[];
}

export type Mutation = Edit & (RestoreRequest | {
  operation:'apply_job_materials';
  replacementIds:string[];
  rewriteIds:string[];
} | {
  operation:'customize';
  acceptedIds:string[];
} | {
  operation: 'initialize' | 'reject_job_materials' | 'describe' |
             'create' | 'save_as' | 'duplicate' | 'delete' | 'delete_draft' |
             'draft' | 'discard' | 'save' | 'rename' | 'bind';
});
