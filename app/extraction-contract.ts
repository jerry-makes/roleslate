import type {Experience as SavedEntry, Profile as StoredProfile} from './profile-contract';
import type {StructuralSchema} from './semantic-structure';
import type {Binding, Context, Fact, Grounded, Item, Question, Span} from './organization-contract';

export type Entry = SavedEntry & {
  organizationFieldsOnly?: boolean;
  resumeDetailSources?:Record<string,{span?: Span; answerId?: string}>;
};
type Evidence = StoredProfile['evidence'][number] & Fact & {organizationSpan: Span; organizationQuote: string};
export type Owner = {
  experienceId: string;
  category: string;
  certificate?: Record<string, string>;
  sourceId?: string;
  sourceStart: number;
  sourceEnd: number;
};
export type Candidate = Omit<StoredProfile, 'experiences' | 'evidence'> & {
  experiences: Entry[];
  evidence: Evidence[];
  organizationBaseEnd: number;
  organizationAnswers: Binding[];
  organizationItems: Owner[];
  organizationQuestions: Question[];
};

export type Extraction = Omit<Context,'prior'> & {
  prior?: Candidate;
  now?: Date;
  reviewMaterialFields?: boolean;
  fieldAnswers?: Binding[];
  importCoverage?: boolean;
  reportAnswer?: {question?: string; originalAnswer:string; evidenceId:string};
  isCurrent?(): boolean;
};
export type OwnerMap = Map<string,{row:Grounded;rows:Grounded[];answers:Binding[]}>;
export type Month = {
  value: string;
  quote: string;
  span: Span;
  evidenceId: null;
  sourceType: 'ai_quote';
  needsReview: false;
};
export type Mapping = {
  details: Record<string,string>;
  additions: Record<string,import('../ui/experience-contract').Proposal>;
  conflicts: {key: string}[];
};
export type Months = Record<string,Map<string,import('../ui/experience-contract').Proposal>>;

export type ObjectSchema = {type:string;additionalProperties:boolean;required:string[];properties:Record<string,StructuralSchema>};
type ItemSchema = ObjectSchema & {properties:{
  details:ObjectSchema;
  facts:{type:string;items:ObjectSchema};
}};
export type ExtractionSchema = ObjectSchema & {properties:{
  items:{type:string;items:ItemSchema};
  questions:{type:string;items:ObjectSchema & {properties:{field:{type:string;enum:string[]}}}};
}};
export type Claim = {candidate_id:string;answer_id:string;field:string;status:string;value:string;quote:string};
// This structure guides field access only. Providers still pass through validateShape.
export type Output = {
  items: (Item & {unprovided_fields?: string[]})[];
  questions?: Question[];
  answer_fields?: Claim[];
};
export type Result = import('./semantic-execution').SemanticResult | {ok:true; value:Output; attempts?:undefined};
export type Key = 'details'|'certificate'|'field_evidence'|'date_evidence';

export type ExtractionResult =
  | {ok: true; value: Candidate; attempts?: number}
  | {ok: true; empty: true; attempts?: number}
  | {ok: false; error: string; failure?: {stage: string}; attempts?: number; governanceStop?: boolean};

export type AnswerBinding = Binding & {id:string; original:string};
export type FieldValue = {
  owner:string;
  field:string;
  conflict?:false;
  value:string;
  quote:string;
  span:Span;
  answerId:string;
};
export type FieldDecision = FieldValue | {
  owner:string;
  field:string;
  conflict:true;
  value?:never;
  quote?:never;
  answerId?:never;
};
export type MaterialEntry = Entry & Required<Pick<Entry, 'resumeDetails' | 'resumeDetailSources'>>;
export type MaterialOwner = {row:Grounded; rows:Grounded[]; answers:Binding[]; e:MaterialEntry};
export type MaterialField = {field:string;status:string;value?:string;quote?:string};
export type MetadataFact = {fact_id:string;fields:string[]};
export type Review = {reviews:{
  candidate_id:string;
  source_id:string;
  fields:MaterialField[];
  metadata_facts:MetadataFact[];
}[]};
