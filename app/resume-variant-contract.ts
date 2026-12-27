import type {EditorProfile, EditableVariant} from './resume-editor-contract';
import type {SemanticResult} from './semantic-execution';

export interface GenerationOptions {
  goal?: string;
  mode?: string;
  allowedEvidenceIds?: string[] | null;
  requiredExperienceIds?: string[] | null;
}
export type Requirement = {
  requirement_id: string;
  requirement: string;
  classification: string;
  importance: unknown;
};
export interface VariantSelection {
  experience_selections: {
    experience_id:string;
    bullet_groups:{evidence_ids:string[]}[];
  }[];
  skill_ids:string[];
}
export type Source = {
  id:string;
  title:string;
  kind:string;
  evidence:{id:string;text:string;source:string;category?:string}[];
};
type Experience = EditableVariant['experiences'][number];
export type Variant = EditableVariant & {
  removedBullets?: {experienceId:string; index:number; bullet:Experience['bullets'][number]}[];
};
export interface Edit {
  experienceId?:string;
  bulletId?:string;
  direction?:string;
  evidenceId?:string;
  text?:string;
  name?:string;
  contact?:string;
  targetRole?:string;
  ids?:string[];
}
export type Profile = EditorProfile & {resumeText?:string};
export type Generate = (profile: Profile, requirements: Requirement[], options?: GenerationOptions) =>
  Promise<Extract<SemanticResult,{ok:false}> | {
    ok:true;
    value: VariantSelection;
    input: ReturnType<typeof import('./resume-variant.mjs').generationInput>;
    expressions: import('./resume-expression.mjs').Expression[];
  }>;
