import type {BodyStatus} from '../../app/mail-suggestions.mjs';

export interface ReadableLetter {
  body: string;
  redirectLinks?: string[];
}

type EmptyState = 'encrypted' | 'images' | 'attachments' | 'unsupported';
type BodyState = EmptyState | 'ready' | 'empty' | 'parse_failed' | 'too_large';
export type Format = 'text' | 'html';

export interface MailContent extends BodyStatus {
  body: string;
  bodyState: BodyState;
  bodyFormat: Format;
  truncated: boolean;
  bodyTextVersion: 2;
}

export interface BodyNode {
  type?: string;
  disposition?: string;
  dispositionParameters?: {filename?:string};
  parameters?: {name?:string};
  part?: string;
  childNodes?: BodyNode[];
}
export interface InlinePart extends BodyNode {
  type: 'text/plain' | 'text/html';
  group: number;
  part: string;
}

export interface PartReader {
  download(uid:string,part:string,options:{uid:true; maxBytes:number; chunkSize:number}): Promise<{
    content?: AsyncIterable<Uint8Array> & {destroy():void};
  } | undefined>;
}
export type ReadOperation = <T>(kind:'body'|'parsing', work:()=>Promise<T>) => Promise<T>;
export interface PartSelection {
  parts: InlinePart[];
  emptyState: EmptyState;
}
export interface Alternative extends MailContent {
  original: string;
  preferHtml: boolean;
}
