import type {LookupAddress} from 'node:dns';
import type {RequestOptions} from 'node:http';

export interface Target extends LookupAddress {
  url: URL;
  addresses?: LookupAddress[];
}
export interface SourceHeaders {
  etag:string|null;
  lastModified:string|null;
  retryAfter?:string;
  githubQuotaExhausted?:boolean;
}
export interface ReadOptions {
  signal:AbortSignal;
  maxBytes:number;
  resource?:boolean;
  headers?:Record<string,string>;
  publicJson?:boolean;
  publicFeed?:boolean;
  method?:string;
  body?:string;
  poster?:boolean;
  pdfAttachment?:boolean;
}
export interface PageResult {
  status:number;
  headers?:SourceHeaders;
  location?:string;
  text?:string;
  type?:string;
  bytes?:Buffer;
}
export type PageReader = (target:Target,options:ReadOptions)=>Promise<PageResult>;
export type TargetResolver = (address:string)=>Promise<Target>;
export interface PageOptions {
  resolve?:typeof import('node:dns/promises').lookup;
  read?:PageReader;
  maxBytes?:number;
  timeoutMs?:number;
}
export type PinnedRequest = RequestOptions & {autoSelectFamily:boolean};
interface Region {
  addressLocality?:unknown;
  addressRegion?:unknown;
  addressCountry?:string|{name?:unknown};
}
export interface Place extends Region {
  name?:unknown;
  address?:string|Region;
}
export interface Posting {
  '@type'?:string|string[];
  '@graph'?:unknown;
  url?:string;
  identifier?:string|number|{value?:unknown};
  jobLocationType?:unknown;
  applicantLocationRequirements?:Place|string|(Place|string)[];
  baseSalary?:string|{currency?:unknown;value?:{value?:unknown;minValue?:unknown;maxValue?:unknown;unitText?:unknown}};
  title?:unknown;
  description?:unknown;
  hiringOrganization?:{name?:unknown};
  jobLocation?:Place|Place[];
  datePosted?:unknown;
  validThrough?:unknown;
  employmentType?:unknown;
}
export interface MediaRequest {
  signal?:AbortSignal;
  resolve?:TargetResolver;
  read?:PageReader;
  validator?:{url:string;etag?:string|null;lastModified?:string|null};
  beforeRead?:(url:URL)=>unknown;
  maxBytes?:number;
}
export interface MediaLocation {url:string;kind:'image'|'pdf'}
export type RecognizePoster=(base64:string, options?:{signal?:AbortSignal;pdf?:boolean})=>Promise<string>;
export type MediaOptions=Pick<MediaRequest,'resolve'|'read'> & {signal:AbortSignal;ocr:RecognizePoster};

export interface JobFields {
  title:string|null;
  company:string|null;
  location:string|null;
  description:string|null;
  applicantLocations:(string|null)[];
  workLocations?:(string|null)[];
  remote:boolean|null;
  employmentType:string|null;
  publishedAt:string|null;
  validThrough:string|null;
  externalId:string|null;
  salary:string|null;
  jobUrl:string|null;
}
export interface ParsedJob {parser:string;status:'structured'|'partial'|'insufficient';job:JobFields|null}
export interface JobParser {
  canHandle(url:URL):boolean;
  parse(raw:string,context:{url:string;contentType:string}):ParsedJob|null;
}
export interface PageCandidate {
  url:string|null;
  title:string;
  parsed?:ParsedJob;
  posting?:Posting;
  expectedId?:unknown;
  expectedCompany?:unknown;
  conflict?:boolean;
}
export interface ListingAdapter<T> {
  id:string;
  name:string;
  listingURL:string;
  readListing:(url:string,options:{signal:AbortSignal})=>Promise<string>;
  fetchDetail:(url:string)=>T;
}
export interface ListingQuery {page:number;keyword:string;location?:string;job_type?:string}
