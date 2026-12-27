import type {Entry} from '../../app/independent-resume-contract';
import type {StoredOptimization} from './resume-library-contract';

export interface TargetContext {
  jobText: string;
  ready: boolean;
  fingerprint: string;
  factConflict: boolean;
  exclusive: boolean;
  editingDraft: boolean;
  editableCount: number;
}
export type MaterialsPlan = StoredOptimization & {mode:'job_materials';replacements:NonNullable<StoredOptimization['replacements']>};
export type Proposal = MaterialsPlan | (StoredOptimization & {mode:'whole'});
interface SavePlan {
  id: string;
  expectedRevision: number;
  proposalId: string;
}
type Change = SavePlan & (
  | {operation:'reject_job_materials';jobKey:string}
  | {operation:'apply_job_materials';jobKey:string;replacementIds:string[];rewriteIds:string[]}
  | {operation:'customize';name:string;acceptedIds:string[];edits:{bulletId:string;text:string}[]}
);
export interface OptimizationPage {
  data: {
    library: {items:Entry[]; optimizations?:Proposal[]};
    jobs:{key:string;aliases?:string[];title?:string;company?:string}[];
  };
  item:Entry;
  jobKey?:string;
  jobScope?:boolean;
  onSource(id:string):void;
  onTarget(key:string):void;
  onBack(previous:{resumeId:string;jobKey:string;scoped:boolean}):Promise<boolean|void>;
  onSaved(item:Entry,options:{inPlace:boolean}):Promise<void>;
  api: import('../../app/public/ai-models-client.mjs').Describe & {
    (path:'/api/profile/ai-models',query:{action:'describe';feature:'resume'},options:{signal:AbortSignal}):Promise<import('../../app/public/ai-models-client.mjs').Description>;
    (path:'/api/profile/resumes/optimize',query:{id:string;expectedRevision:number;jobKey:string;mode:Proposal['mode']},options:{signal:AbortSignal;optimizationSignature:unknown}):Promise<Proposal>;
    (path:'/api/profile/resumes',query:Change):Promise<{item:Entry}>;
    (path:string,query:undefined,options:{signal:AbortSignal}):Promise<TargetContext>;
  };
}
