import {hasResumeContent,presentation,SECTIONS,SECTION_LABELS} from './resume-layout.mjs';
// A job copy is based on the last saved document, never on another job copy or a draft.
export const isResumeMother=item=>!!item&&!item.pendingJobKey&&item.kind!=='custom'&&!item.sourceResumeId&&(!item.legacySource||item.legacySource==='general');
export const isSavedResumeMother=item=>isResumeMother(item)&&!!item.savedAt&&hasResumeContent(item.document);
export const resumeHasDraft=item=>!!item?.draft&&resumeSignature(item.draft.document)!==resumeSignature(item.document);
// Compare editable facts and layout, excluding server bookkeeping and generated IDs.
export function resumeSignature(document){
 const d=structuredClone(document);d.presentation=presentation(d.presentation);
 d.presentation.moduleOrder=[...new Set([...(d.presentation.moduleOrder??['basics',...d.presentation.sectionOrder]),'basics',...SECTIONS])];
 d.presentation.sectionTitles??={};d.presentation.deletedSections??=[];
 for(const [key,title]of Object.entries(d.presentation.sectionTitles))if(title===(key==='basics'?'基本信息':SECTION_LABELS[key]))delete d.presentation.sectionTitles[key];
 d.basics??={};d.basics.education??=[];d.manualEntries??=[];
 if(d.basics.phone||d.basics.email)d.basics.contact=[d.basics.phone,d.basics.email].filter(Boolean).join(' · ');
 // Empty optional inputs and absent fields represent the same editable value.
 const stable=value=>Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().filter(k=>value[k]!==''&&!['id','revision','status','updatedAt','createdAt','generatedAt','profileRevision'].includes(k)).map(k=>[k,stable(value[k])])):value;
 const referenceIds=[d.skills,d.certificates,d.basics.education].map(rows=>(rows??[]).map(row=>row.id??null));
 return JSON.stringify([stable(d),referenceIds]);
}

// A job title or the default photo alone is not a résumé.
export const hasJobResumeContent=document=>!!document&&hasResumeContent({...document,targetRole:'',basics:{...document.basics,targetRole:'',photo:''}});
