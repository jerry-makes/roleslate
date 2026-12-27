import type {DocumentFact, Experience, Details} from './experience-document.mjs';
import type {Candidate, ProviderFact} from './organization-import-coverage.mjs';

export type Span = {start: number; end: number};
export type Section = Span & {id: string; text: string};
export type Scope = Section & {anchor: string; headed: boolean};
export type Binding = Span & {owner: string; field: string; question: string};
export type Answer = Pick<Binding, 'owner' | 'question'> & {key: string; original: string; answer: string};
export type Question = {item_index: number; question: string; field: string; reason: string; source_quote?: string};
export type Fact = DocumentFact & {
  organizationSpan?: Span;
  organizationNeedsConfirmation?: boolean;
  organizationOriginalText?: string;
  sourceQuote?: string;
  field?: string;
  question?: string;
};
export type Previous = {
  experiences: Experience[];
  evidence: Fact[];
  organizationBaseEnd?: number;
  organizationItems?: {experienceId: string; category: string; sourceId?: string}[];
  organizationQuestions?: Question[];
  organizationAnswers?: Binding[];
};
export type AnalysisOrigin = {evidenceId?: string; historyId?: string; workspaceId?: string};
export type Pending = {
  status: string;
  sourceText: string;
  candidate: Previous;
  draftMode?: string;
  analysisOrigin?: AnalysisOrigin;
};
export type Context = {
  baseEnd?: number;
  importCuts?: number[];
  prior?: Previous;
  bindings?: Binding[];
  materialRerun?: boolean;
};

export type Item = Candidate & {
  facts: ProviderFact[];
  details?: Details;
  date_evidence?: Details;
  field_evidence?: Details;
  unprovided_fields?: string[];
  certificate?: Details;
};
export type Reply = {items: Item[]; questions?: Question[]};
export type Located = ProviderFact & {span: Span; answer?: number; field?: string};
export type Row = {
  item: Item;
  index: number;
  scope: Scope;
  old: Experience | null;
  facts: Located[];
  questions: Question[];
};
export type Grounded = Row & {safe: Located[]};
export type Suggestion = {
  value: string;
  quote: string;
  span?: Span;
  sourceType: 'ai_quote';
  evidenceId: null;
  status?: 'suggested';
  needsReview: boolean;
};
export type Material = {source: string; answers: Binding[]};
