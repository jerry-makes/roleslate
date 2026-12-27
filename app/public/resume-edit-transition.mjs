// @ts-check
/**
 * @typedef {import('../../ui/src/archive-transition').LocalDraft} LocalDraft
 * @typedef {LocalDraft & {doc:import('../independent-resume-contract').ResumeDoc}} Changed
 * @typedef {NonNullable<import('../independent-resume-contract').Entry['draft']>} Restored
 */
import {requestJson} from './request-json.mjs';
import {confirmAction} from './ui-surfaces.mjs';
import {resumeSignature} from './resume-document-state.mjs';
/** @type {import('../../ui/src/archive-transition').ArchiveApi} */
const api=/** @param {string} path @param {import('../../ui/src/archive-transition').Options} [options] */ (path,options={})=>requestJson(path,/** @type {import('./request-json.mjs').RequestOptions} */ ({...options,headers:{'x-profile-key':localStorage.getItem('career-profile-local-key')??'',...(options.body?{'content-type':'application/json'}:{})},...(options.body?{body:JSON.stringify(options.body)}:{})}));

/** @param {string} jobKey */
export const readJobResumeEntry=(jobKey,{includeAvailable=false}={})=>api('/api/profile/resumes?'+new URLSearchParams({forJob:jobKey,...(includeAvailable?{available:'1'}:{})}));
/** @param {import('../../ui/src/archive-transition').BindChoice} item @param {string} jobKey */
export const bindExistingResume=(item,jobKey)=>api('/api/profile/resumes',{method:'POST',body:{operation:'bind',id:item.id,expectedRevision:item.revision,jobKeys:[...new Set([...item.jobKeys,jobKey])]}});
/** @param {string} jobKey */
export const jobResumePanelHref=jobKey=>'/my-jobs?'+new URLSearchParams({[jobKey.startsWith('o:')?'opportunity':'job']:jobKey.slice(2),panel:'resume'});
/** @param {import('../../ui/src/resume-job-contract').ResumeJobChoice} job @param {string} key */
export const resumeJobMatches=(job,key)=>job.key===key||job.aliases?.includes(key);
/** @param {string} jobKey */
export const jobResumeDetailHref=jobKey=>'/resumes?'+new URLSearchParams({jobKey,openLinked:'1'});
// The panel and its direct entry designate the same current saved resume.
/** @template {{savedAt?:string|null,kind?:string}} T @param {readonly T[]} items @returns {T|undefined} */
export const preferredJobResume=items=>items.find(item=>item.savedAt&&item.kind==='custom')??items.find(item=>item.savedAt);

/** @param {import('../independent-resume-contract').Entry} item @param {string|null} key @param {Pick<Storage,'getItem'>} [storage] */
export function pendingResume(item,key,storage=localStorage){
 const cacheKey='career-resume-independent:'+key+':'+item.id;
 /** @type {LocalDraft|undefined} */
 let local;try{const raw=storage.getItem(cacheKey);if(raw)local=JSON.parse(raw);}catch{throw Error('本地简历草稿暂时无法读取，请先在简历制作中处理。');}
 const localDirty=!!local?.doc&&resumeSignature(local.doc)!==(local.baseline??resumeSignature(item.document))&&resumeSignature(local.doc)!==resumeSignature(item.document),serverDirty=!!item.draft&&resumeSignature(item.draft.document)!==resumeSignature(item.document);
 if(!localDirty&&!serverDirty)return null;
 // A dirty side always has a document. If localDirty is false here,
 // serverDirty was true and the stored draft is the source.

 if(localDirty&&(/** @type {Changed} */(local).baseRevision!==item.revision||/** @type {Changed} */(local).sharedDirty||/** @type {Changed} */(local).initialDraft||(/** @type {Changed} */(local).guidance??[]).length))throw Object.assign(Error('这份简历含待核对资料或冲突草稿，请先在简历制作中保存。'),{resumeId:item.id});
 if(localDirty&&serverDirty&&resumeSignature(/** @type {Changed} */(local).doc)!==resumeSignature(/** @type {Restored} */(item.draft).document)&&/** @type {Changed} */(local).expectedDraftRevision!==(item.draft?.revision??0))throw Object.assign(Error('本地与恢复草稿不同，请先在简历制作中核对并保存。'),{resumeId:item.id});
 return{document:structuredClone(localDirty?/** @type {Changed} */(local).doc:/** @type {Restored} */(item.draft).document),cacheKey,cache:storage.getItem(cacheKey)};
}

/** @param {string} archiveId @param {HTMLElement} [parent] */
export async function editableArchive(archiveId,parent){
 const key=localStorage.getItem('career-profile-local-key');let data=await api('/api/profile/resumes');
 if(!data.library){await api('/api/profile/resumes',{method:'POST',body:{operation:'initialize'}});data=await api('/api/profile/resumes');}
 const current=sessionStorage.getItem('resume-current-id'),target=/** @type {import('../independent-resume-contract').Library} */ (data.library).items.find(r=>r.archiveSourceId===archiveId),ids=[...new Set([current??/** @type {import('../independent-resume-contract').Library} */ (data.library).items[0]?.id,target?.id].filter(Boolean))];
 for(const id of ids){
  data=await api('/api/profile/resumes');const item=/** @type {import('../independent-resume-contract').Library} */ (data.library).items.find(r=>r.id===id);if(!item)continue;const pending=pendingResume(item,key);if(!pending)continue;
  if(!await confirmAction('“'+item.name+'”有未保存修改。保存后再打开所选简历版本。',{copyId:"P065",copyValues:{context:[['当前简历',item.name]]},title:'先保存当前简历',confirmLabel:'保存后继续',cancelLabel:'取消',danger:false,parent}))return null;
  const result=await api('/api/profile/resumes',{method:'POST',body:{operation:'save',id:item.id,expectedRevision:item.revision,expectedDraftRevision:item.draft?.revision??0,confirmed:true,document:pending.document}});
  if(localStorage.getItem(pending.cacheKey)!==pending.cache)throw Object.assign(Error('简历又有新的修改，尚未切换，请重新保存。'),{resumeId:item.id});
  if(pending.cache)localStorage.removeItem(pending.cacheKey);
  if(result.item?.draft)throw Error('简历尚未保存，未切换。');
 }
 const result=await api('/api/profile/resumes',{method:'POST',body:{operation:'from_archive',archiveId}});return result.item.id;
}
