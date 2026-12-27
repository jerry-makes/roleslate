export interface AnnouncementCard {
  kind:string;
  title?:string;
  url?:string;
  cover?:string;
  posterToken?:string;
}
export interface SharedArticle {url:string;title:string}
export interface SavedPoster {
  url:string;
  evidence?:string;
  roles:string[];
  credit?:string;
  license?:string;
}
export type PosterRequest = {image:string} | {posterToken:string};
export interface NoticeActions {
  host:HTMLElement;
  api:{
    (path:'/announcements',verb:'POST',body:SharedArticle):Promise<{announcementCount:number}>;
    (path:'/poster-text',verb:'POST',body:PosterRequest,init:{signal:AbortSignal}):Promise<{text:string;error?:string}>;
  };
  manual(text:string,title:string):void;
  table(text:string,format:'html'|'tsv'):void;
  onSaved?(count:number):void;
}
