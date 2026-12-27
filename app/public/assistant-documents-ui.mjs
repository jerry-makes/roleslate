// @ts-check
import {createDocumentReader} from './appearance-page.mjs';
import {overflowTitle} from './text-overflow-title.mjs';
import {showResultToast} from './ui-surfaces.mjs';
import {revealPanelContent} from './panel-motion.mjs';
import {beginPanelRead} from './read-state.mjs';
/**
 * @typedef {import('../../ui/src/DocumentReader.tsx').ReaderHost} Reader
 * @typedef {Pick<Reader,'panel'|'global'|'api'|'getSession'|'selectSource'> & {form:HTMLElement,config:HTMLElement}} DocumentControls
 * @typedef {{reveal:(input:import('../../ui/src/document-file-contract').DocumentReference)=>Promise<{ok:boolean,error?:string}>}} FileActions
 * @typedef {{desktopAPI?:{generatedFiles?:Partial<FileActions>}}} Desktop
 */
const desktop=/** @type {Desktop} */ (window);
/** @param {unknown} e */
const explain=e=>showResultToast(/** @type {Error} */ (e).message,{error:true,persistent:true});
/** @param {string} documentId @param {string} exportId */
async function revealExport(documentId,exportId){
 try{const result=await /** @type {FileActions} */ (desktop.desktopAPI?.generatedFiles).reveal({documentId,exportId});if(!result?.ok)throw Error(result?.error||'无法定位这个文件。')}
 catch(error){explain(error)}
}
/** @param {DocumentControls} controls */
export function assistantDocumentUI({panel,form,config,api,getSession,selectSource,global}){
 if(!document.querySelector('link[href="/assistant-documents.css"]')){const link=document.createElement('link');document.head.append(link);link.rel='stylesheet';link.href='/assistant-documents.css'}
 const tools=document.createElement('div');tools.className='document-actions';form.before(tools);
 tools.prepend(config);
 const {attach,update}=createDocumentReader({
  panel,global,api,getSession,selectSource,explain,beginPanelRead,revealPanelContent,title:overflowTitle,
  get reveal(){return desktop.desktopAPI?.generatedFiles?.reveal?revealExport:undefined}
 });
 return {attach,update};
}
