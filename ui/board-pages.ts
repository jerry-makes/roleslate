// Data crossing the list/detail boundary of the three bounded board readers.
// A checkpoint belongs to a source and is published only after its batch succeeds.
export interface Board {id:string; sourceUrl:string}
export interface Page {url:string; text:string}
export interface Job {externalId:string; sourceUrl:string; title:string; company:string}
export interface Notice {id:string; title:string; sourceUrl:string; publishedAt:string|null; content:string; extractedRoles:number}
export interface Cursor {source:string; page:number; offset:number}
export interface Status {externalId:string;sourceUrl:string;status:string}
export interface Diagnostics {
  pages:number;
  listed:number;
  details:number;
  roles:number;
  failed:number;
  announcements:number;
  hasMore:boolean;
  pagination:'partial'|'complete';
  nextCursor:Cursor|null;
  sourceTotal?:number;
  failureStage?:'listing'|'detail';
  failureReason?:string;
  accessLimited?:boolean;
}
interface Delivery<J extends Job> {
  items:J[];
  announcements:Notice[];
  publisherStatuses:Status[];
  diagnostics:Diagnostics;
}
interface Controls<J extends Job> {
  cursor?:Cursor|null;
  signal?:AbortSignal;
  now?:()=>number;
  committedDetails?:Set<string>;
  onBatch?(batch:Delivery<J>):Promise<void>|void;
}
export interface Collection<R extends {id:string},J extends Job> extends Controls<J> {
  source:Board;
  limits:{pages:number;details:number};
  pageSize:number;
  fetchPage(page:number):Promise<{rows:R[];complete?:boolean;total?:number}>;
  hydrate(row:R):Promise<{job?:J;announcement?:Notice;verifiedDetail?:Page}>;
}
export interface Reader<J extends Job> extends Controls<J> {
  probe?:boolean;
  fetch(url:string,options?:{form:Record<string,string>}):Promise<Page>;
}
export interface NcssInput {
  jobId:string; jobName:string; recName:string; recruitType:string;
  areaCodeName?:string; degreeName?:string; major?:string; publishDate:number; updateDate:number;
  lowMonthPay?:number; highMonthPay?:number;
}
export interface Sc91Input {
  acb210?:number|string; aca111?:number|string; acb213?:string; aab004?:string; aae044?:string;
}
