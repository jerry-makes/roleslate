import type {RoundInput} from './matching-service.ts';
import type {SelectionCriteria} from './matching-contract.ts';

export type Conditions = Omit<SelectionCriteria, 'educationLevel'|'experienceYears'>;
export type Preview = Awaited<ReturnType<ReturnType<typeof import('./bounded-matching.mjs').createBoundedMatching>['prepare']>>;
export type Active = ReturnType<typeof import('./pool-match-results.mjs').scopeSummary>;
export interface HistoryItem {
  id: string;
  name?: string;
  createdAt?: string;
  status?: string;
  nameOrigin?: string;
  ruleVersion?: string;
  reviewed: number;
  eligible: number;
  canContinue?: boolean;
  criteria?: Partial<SelectionCriteria>;
}

export interface MatchControls {
  key: string;
  getPreferences?(): {cities?:string[]; keywords?:string[]};
  onSelectScope(key:string|null): Promise<unknown> | void;
  onDeleteScope(key:string): Promise<unknown>;
  onRefreshScope(): Promise<unknown>;
}

type Describe = Parameters<typeof import('./public/ai-models-client.mjs').bindAIRequest>[0];
export type LegacyPage = {history:HistoryItem[]; total:number; nextOffset:number|null};
export interface MatchingApi {
  (path:'global-matching?settings=explicit'): Promise<{limit:number|string|null}>;
  (path:'global-matching?summaries=1'): Promise<{history:HistoryItem[]}>;
  (path:`global-matching?roundStatus=${string}`): Promise<{record:Pick<Active,'status'|'stage'|'reviewed'|'roundReviewed'>|null}>;
  (path:`job-search/history?offset=${string}`): Promise<LegacyPage>;
  (path:'global-matching', input:RoundInput & {action:'prepareRound'}, signal:AbortSignal): Promise<Preview>;
  (path:'global-matching', input:RoundInput & {action:'startRound'}): Promise<{record:Omit<Active,'key'|'canContinue'>}>;
  (path:'global-matching', input:{action:'delete'; id:string; confirmed:true; receiptOnly:true}): Promise<{deleted:string}>;
  (path:'global-matching', input:{action:'stop'; id:string}|{action:'rename'; id:string; name:string}|{action:'saveLimit'; limit:string}): Promise<unknown>;
  (path:string, input:Parameters<Describe>[1], signal:AbortSignal): ReturnType<Describe>;
}
