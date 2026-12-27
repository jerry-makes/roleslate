import type {CareerState} from './career-contract';

// Current and historic identifiers share the same lookup. A workspace can later
// acquire a pool id, and archived links may only have a workspace id.
export interface ResumeJobChoice {
  key:string;
  title?:string;
  company?:string;
  location?:string;
  aliases?:string[];
  workspaceId?:string|null;
}

export interface LinkedResume {
  id:string;
  name:string;
  jobKeys:string[];
  pendingJobKey?:string;
  kind?:string;
  revision:number;
  savedAt?:string|null;
  draft?:{document:unknown}|null;
  document?:unknown;
}

export type ResumeJobState=CareerState & {
  resumeLibrary?:{items:LinkedResume[]}|null;
  career?:{
    resumes?:{id:string}[];
    resumeLinks?:{workspaceId:string;resumeId:string}[];
  }|null;
};
