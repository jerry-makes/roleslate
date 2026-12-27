// What the two board APIs return before the existing runtime validators accept a posting.
export interface Board {id:string;sourceUrl:string}
export interface Reader {
  limit:number;
  fetch(url:string):Promise<{type:string;text:string}>;
}
export interface Greenhouse {
  id?:string|number;
  title?:string;
  company_name?:string;
  location?:{name?:string};
  first_published?:string;
  absolute_url?:string;
  content?:string;
}
export interface Lever {
  id?:string;
  text?:string;
  hostedUrl?:string;
  categories?: {location?:string;commitment?:string};
  descriptionPlain?:string;
  description?:string;
  lists?:{text?:string;content?:string}[];
  additionalPlain?:string;
  additional?:string;
}
export interface Candidate {
  externalId:string;
  sourceUrl:string;
  title:string|null;
  company:string|null;
  location:string|null;
  employmentType:string|null;
  salary:string|null;
  publishedAt:string|null;
  description:string;
}
export type Counts = Record<string,number>;
interface ResultRow {url:string;status:string}
interface Request {
  query?:string;
  recentDays?:number;
  configurationSignature?:string;
  continuationId?:string;
}
export interface Verification {
  candidates?:number;
  checked?:number;
  passed?:number;
  knownDuplicates?:number;
  byOutcome?:Counts;
  skipped?:Counts;
  jobWrites?:Counts;
}
export type Verified = Required<Verification>;
interface Result {
  interrupted?:string|null;
  counts?:Counts;
  results:ResultRow[];
  failures:unknown[];
  announcementCount?:number;
  verification?:Verified;
}
interface SearchFrame extends Verification {
  phase:string;
  failure?:unknown;
  row?:ResultRow;
}
export interface Background {
  now?():number;
  search(key:string,input:Request,signal:AbortSignal,progress:(frame:SearchFrame)=>void,
    resume:{processedUrls:Set<string>;resultCount:number;jobWriteCount:number}):Promise<Result>;
}
export interface SearchJob {
  id:string;
  status:'running'|'stopping'|'completed'|'failed'|'cancelled'|'partial';
  startedAt:string;
  finishedAt?:string;
  checked:number;
  found:number;
  added:number;
  failed:number;
  verifying?:boolean;
  progress?:Verification;
  failures:unknown[];
  rows:Map<string,ResultRow>;
  query:string;
  recentDays:number;
  input:Request;
  result?:Result;
  error?:string;
  controller:AbortController;
  previous?:Result;
  continuedFrom?:string;
  processedUrls:Set<string>;
  work?:Promise<void>;
}
