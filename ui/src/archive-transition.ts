import type {Entry as Resume, Library, ResumeDoc} from '../../app/independent-resume-contract';
import type {SaveRequest} from './SaveResume';
import type {RestoreRequest} from './resume-restore';
import type {readResumeJobEntry} from '../../app/resume-job-index.mjs';
import type {mountLinkedResume} from './LinkedResume';

export type Entry = ReturnType<typeof readResumeJobEntry>;
export type BindChoice = Pick<NonNullable<Entry['available']>[number],'id'|'revision'|'jobKeys'>;
type Bind = {operation:'bind';id:string;expectedRevision:number;jobKeys:string[]};
type Edit = Bind | Extract<RestoreRequest,{operation:'from_archive'}> | SaveRequest<ResumeDoc>;
type Post<T> = {method:'POST';body:T};
type Initialize = {operation:'initialize'};
export type Options = Partial<Post<Edit|Initialize>>;

export interface ArchiveApi {
  (path:'/api/profile/resumes'):Promise<{library:Library|null}>;
  (path:string):Promise<Entry>;
  (path:'/api/profile/resumes',options:Post<Initialize>):Promise<{library:Library;item:null}>;
  (path:'/api/profile/resumes',options:Post<Edit>):Promise<{library:Library;item:Resume}>;
}

export interface LocalDraft {
  doc?:ResumeDoc;
  baseline?:string;
  baseRevision?:number;
  expectedDraftRevision?:number;
  sharedDirty?:boolean;
  initialDraft?:boolean;
  guidance?:unknown[];
}
export type PreviewOptions = {
  mount:typeof mountLinkedResume;
  canEdit?:Parameters<typeof mountLinkedResume>[1]['canEdit'];
};
export type PrintHost = Window & {desktopAPI?:{
  generatedFiles?:ReturnType<Parameters<typeof mountLinkedResume>[1]['files']>;
}};
