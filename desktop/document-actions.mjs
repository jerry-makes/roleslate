// @ts-check
import {join} from 'node:path';

/** @typedef {import('../ui/preload-contract.ts').PreloadAPI['generatedFiles']} FileBridge */
/** @typedef {Parameters<FileBridge['prepareDownload']>[0]} Selection */
/** @typedef {ReturnType<typeof import('./assistant-document-files.mjs').assistantDocumentFiles>} Files */

/**
 * Client-side profile bundles and resume HTML already exist as blobs. Suggest
 * a folder to the original Save As dialog without accepting a path or bytes
 * from the page. Each desktop session owns its own short-lived suggestions.
 * @param {{origin:string,session:Electron.Session,files:Files,current:()=>Electron.WebContents|undefined}} host
 * @returns {{
 *   'document-prepare-download': FileBridge['prepareDownload'],
 *   'document-directory': FileBridge['directory'],
 *   'document-directory-reveal': NonNullable<FileBridge['revealDirectory']>,
 *   'document-directory-reset': FileBridge['reset'],
 *   'document-directory-choose': FileBridge['choose'],
 *   'document-export': ()=>Promise<{ok:false,error:string}>,
 *   'document-reveal': FileBridge['reveal']
 * }}
 */
export function documentActions({origin,session,files,current}) {
  /** @type {Map<string,{folder:string,kind:Selection['kind']}>} */
  const pendingDownloads=new Map();

  /** @param {Selection} input */
  async function prepareDownload(input) {
    const kind=input?.kind,url=input?.url;
    if(!['profile','resume'].includes(kind)||typeof url!=='string'||Object.keys(input).length!==2||
       !url.startsWith('blob:'+origin+'/')||!/^[0-9a-f-]{36}$/i.test(url.slice(origin.length+6)))return {ok:false};
    const folder=await files.folder(kind==='profile'?'经历档案':'简历');
    pendingDownloads.set(url,{folder,kind});
    setTimeout(()=>pendingDownloads.delete(url),60000).unref();
    return {ok:true};
  }

  session.on('will-download',(_event,item,source)=>{
    const url=item.getURL(),intent=pendingDownloads.get(url);
    if(!intent||source!==current())return;
    pendingDownloads.delete(url);
    const name=item.getFilename().replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_');
    if(!name||name.length>150||/^(con|prn|aux|nul|com\d|lpt\d)\./i.test(name))return;
    if(intent.kind==='profile'?!/\.(jobprofile|json)$/i.test(name):!name.toLowerCase().endsWith('.html'))return;
    item.setSaveDialogOptions({defaultPath:join(intent.folder,name)});
  });

  return {
    'document-prepare-download':prepareDownload,
    'document-directory':files.preference,
    'document-directory-reveal':files.revealDirectory,
    'document-directory-reset':files.reset,
    'document-directory-choose':files.choose,
    'document-export':async()=>({ok:false,error:'助理只能在聊天里起草文字，不能导出文件。'}),
    'document-reveal':files.reveal,
  };
}
