// Only the local decoder calls used by app/mail-body.mjs. No network client.
declare module 'mailparser' {
  interface ParsedMessage {
    date?: Date;
    messageId?: string;
    subject?: string;
    from?: {text:string};
    text?: string;
    html?: string | false;
    headers: {get(name:'content-type'): {value?:string} | undefined};
    attachments: {contentType:string}[];
  }
  export function simpleParser(source: Buffer | string, options: {
    skipHtmlToText: boolean;
    skipTextToHtml: boolean;
    skipImageLinks: boolean;
    maxHtmlLengthToParse: number;
  }): Promise<ParsedMessage>;
}

declare module 'html-to-text' {
  export function convert(html:string, options:{
    wordwrap:false;
    limits:{maxInputLength:number;maxChildNodes:number;maxDepth:number};
    selectors:{selector:string;format?:string;options?:{ignoreHref:boolean}}[];
  }):string;

  interface Child {type:string; data?:string}
  interface Writer {addInline(value:string): void}
  type FormatLink = (
    node:{attribs:{href?:string}; children:Child[]},
    walk:(children:Child[],writer:Writer)=>void, writer:Writer
  ) => void;
  export function htmlToText(html:string, options:{
    wordwrap:false;
    formatters:{safeLink:FormatLink};
    limits:{maxInputLength:number; maxDepth:number};
    selectors:{selector:string; format?:string; options?:{uppercase:boolean}}[];
  }): string;
}
