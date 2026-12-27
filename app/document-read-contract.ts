import type {PDFPageProxy} from 'pdfjs-dist';
import type {DocumentInitParameters, TextItem, TextMarkedContent} from 'pdfjs-dist/types/src/display/api';

export type DocumentInput = ArrayBuffer | Uint8Array;
export type PageItem = TextItem | (TextMarkedContent & {str?:undefined});
export type PdfRuntime = Pick<typeof import('pdfjs-dist'),'OPS'> & {
  getDocument(options:DocumentInitParameters & {isEvalSupported:false;enableXfa:false}):import('pdfjs-dist').PDFDocumentLoadingTask;
};
export type ReadPage = (page:PDFPageProxy, context:{number:number;signal?:AbortSignal})=>Promise<string>;
export interface ReadPdfOptions {
  preserveLines?:boolean;
  cleanResume?:boolean;
  maxPages?:number;
  pdfOptions?:DocumentInitParameters;
  ocrPage?:ReadPage | false;
  onUnreadablePages?(pages:number[]):void;
  onOcrPages?(pages:number[]):void;
  signal?:AbortSignal;
}

export interface Span {str:string; x:number; y:number; right:number; size:number}
export interface Part {flags:number;method:number;crc:number;packed:number;unpacked:number;local:number}
export interface Offset {frame:string|null;value:number}
export interface Anchor {x:Offset|null;y:Offset|null;lines:string[]}
export type Chunk = string | Anchor;
export type ParagraphAnchors = Map<Element,{part:Anchor;index:number}[]>;
export interface Visit {
  node:Node;
  exit:boolean;
  paragraph?:Element|null;
  previous?:Chunk[];
}
