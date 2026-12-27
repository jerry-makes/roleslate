import type {DocumentFact,Experience} from '../app/experience-document.mjs';
import type {experienceDetailLabels} from '../app/public/experience-structure.mjs';

export type DetailKey = keyof typeof experienceDetailLabels;
export type Evidence = Pick<DocumentFact,'text'> & Partial<Omit<DocumentFact,'text'>> & {
  sourceQuote?: string;
  organizationNeedsConfirmation?: boolean;
  question?: string;
};
export type SourceProfile = {evidence?: readonly Evidence[]};
export type Review = {key:string; value?:string; quote?:string; reason:string};
export type Origin = {
  text:string;
  evidenceId?:string|null;
  sourceType:'fact'|'title'|'ai_quote';
  needsReview:boolean;
  verifyProposal?:boolean;
};
export type Proposal = Pick<Origin,'sourceType'|'evidenceId'|'needsReview'> & {
  value:string;
  quote:string;
};
export type DetailSource = {
  value?:string;
  quote?:string;
  evidenceId?:string|null;
  sourceType?:Origin['sourceType']|'manual';
  status?:string;
  needsReview?:boolean;
  cleared?:boolean;
};
export type StructuredEntry = Omit<Experience,'resumeDetailSources'> & {
  origin?:string;
  resumeDetailSources?:Record<string,DetailSource>;
  resumeDetailReview?:Review[];
};
export type Project = Pick<Experience,'kind'|'title'|'resumeDetails'> & {facts?:readonly string[]};
export type ProjectMatch =
  | {status:'none'|'ambiguous'|'uncertain'}
  | {status:'unique'|'conflict'|'uncertain';id:string;fields:string[]};
export type Report = {
  experiences: readonly Pick<Experience,'id'|'kind'|'resumeDetails'|'resumeDetailSources'>[];
  organizationItems?: readonly {experienceId?:string; category:string}[];
  organizationQuestions?: readonly {item_index:number; field?:string; question?:string}[];
  organizationAnswers?: readonly {owner:string; field?:string; question?:string}[];
};
export type ReferenceSource = {
  title:string;
  resumeDetails?:Experience['resumeDetails'];
  evidence?:{id:string;text:string}[];
  consumedHeaders?:{id:string;text:string}[];
};
