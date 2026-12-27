import type {PaperBasics, PaperOptions} from '../ui/src/resume-paper-contract';
import type {MaterialProfile, ResumeDoc} from './independent-resume-contract';

interface Credential {
  id:string;
  name:string;
}
export type EditorProfile = MaterialProfile & {
  personalInformation?:PaperBasics & {name?:string; email?:string; phone?:string};
  certificates?:Credential[];
};

export type EditableVariant = Omit<ResumeDoc,'presentation'|'basics'|'manualEntries'> & {
  schemaVersion:number;
  editorVersion?:number;
  workspaceId?:string|null;
  profileSnapshotId?:string|null;
  jobJdText?:string|null;
  analysisId?:string|null;
  scope?:string;
  previewOnly?:boolean;
  needsCheck?:boolean;
  language:string;
  summary?:string;
  skills:Credential[];
  certificates:Credential[];
  presentation:PaperOptions;
  basics?:PaperBasics;
  manualEntries?:ResumeDoc['manualEntries'];
};

export interface EditorWorkspace {
  id:string|null;
  variant?:Partial<EditableVariant>|null;
  scope?:string;
  title?:string;
  confirmed_job_text?:string|null;
  job?:{session?:{committedAnalysis?:{analysisId:string;stale?:boolean}}};
}

export interface LegacyArchive {
  variantSnapshot?:Partial<EditableVariant>;
  content:{
    experiences:{title:string;kind:string;bullets:{text:string}[]}[];
    skills:{name:string}[];
  };
}
