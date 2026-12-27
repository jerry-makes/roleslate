import type {ClaimJob, LibraryState, ResumeDoc} from './independent-resume-contract';
import type {SemanticResult} from './semantic-execution';

export interface OptimizationInput {
  id: string;
  jobKey: string;
  expectedRevision: number;
  mode?: string;
  bulletIds?: string[];
}
export interface CommittedAnalysis {
  analysisId:string;
  stale?:boolean;
  evidenceSnapshotId:string;
  requirements?:{requirement_id:string;requirement:string}[];
}

export type Target = ClaimJob & {
  title:string;
  company?:string;
  key:string;
  workspace?: {
    id:string;
    updated_at?:string;
    origin_opportunity_id?:string|null;
    confirmed_job_text?:string;
    job:{jdText?:string;session?:{committedAnalysis?:CommittedAnalysis}};
  }|null;
  application?:{revision?:number; applied_at?:string|null; submitted_resume_snapshot?:unknown}|null;
  opportunity?: {
    requirements?:unknown;
    description?:string;
    contentVersion?:unknown;
    contentHash?:string;
  }|null;
};

export type SourceDoc = Omit<ResumeDoc,"basics"> & {
  presentation:{hiddenSkillIds?:string[]};
  basics:{education?:{id?:string;institution?:string;title?:string;major?:string;degree?:string;
    start?:string;end?:string;courses?:string}[]};
  skills?:{id:string;name:string}[];
  certificates?:{name?:string;date?:string;issuer?:string;description?:string}[];
  summary?:string;
};

export type ProposalState = LibraryState & {
  resumeLibrary:NonNullable<LibraryState["resumeLibrary"]>;
};
type Rewrite = {bullet_id:string;text:string};
export interface WholeResponse {
  strengths:{text:string;source_ids:string[]}[];
  gaps:{text:string;requirement_quote:string}[];
  suggestions:Rewrite[];
}
export interface MaterialResponse {
  replacements:{remove_bullet_id:string;add_evidence_id:string;requirement_quote:string}[];
  rewrites:Rewrite[];
}
export interface Editable {
  bulletId:string;
  experienceId:string;
  title:string;
  text:string;
  entryType?:string;
}
export interface WholeRequest {
  job:{text:string};
  resume:{editable:Editable[];facts:{id:string;text:string}[]};
}
export interface MaterialRequest {
  job:{text:string};
  resume:{editable:(Editable & {replaceable:boolean})[]};
  candidates:{id:string}[];
}

// The supplied validator checks each stage's shape and grounding before consumption.
export type Execute = <T>(request:{
  stage:'F'; input:object; prompt:string; schema:object; validateResult:(value:T)=>string[];
}) => Promise<Extract<SemanticResult,{ok:false}> | {ok:true; value:T}>;
