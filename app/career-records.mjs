// @ts-check
// Persisted records are checked before use. Keep the validation independent
// of session, UI and projection state, including the digest of submitted text.
import {createHash} from 'node:crypto';
import {NOTE_TEXT_LIMIT} from './note-contract.mjs';
import {fail,text,stamp,due,noteAppearance} from './career-fields.mjs';
import {validateMatchHistory} from './job-match-history.mjs';

/** @param {string} value */
export const digest=value=>createHash('sha256').update(value).digest('hex');
export const SCHEDULE_TYPES=['todo','resume','followup','assessment','interview','other'];

/**
 * @template T
 * @overload
 * @param {T} value
 * @returns {T}
 */
/** @param {import('./career-storage').CareerRecords} value */
export function validateCareer(value){
  if(!value||Object.keys(value).some(key=>!['todos','notes','resumes','resumeLinks','calendarOverrides','generalResume','matchHistory','hiddenWorkspaceIds','stageTimeLinks','writeReceipts'].includes(key)))fail();
  if(value.writeReceipts!==undefined&&(!Array.isArray(value.writeReceipts)||value.writeReceipts.length>64||value.writeReceipts.some(r=>typeof r.id!=='string'||!/^[0-9a-f-]{36}$/i.test(r.id)||typeof r.hash!=='string'||!/^[0-9a-f]{64}$/.test(r.hash))))fail();
  if(value.stageTimeLinks!==undefined){if(!Array.isArray(value.stageTimeLinks)||value.stageTimeLinks.length>2000||new Set(value.stageTimeLinks.map(l=>l.jobKey+'|'+l.stageId)).size!==value.stageTimeLinks.length)fail();for(const l of value.stageTimeLinks){text(l.jobKey,110,true);text(l.stageId,100,true);text(l.todoId,100,true);if(l.lastReceivedAt!==undefined&&!stamp(l.lastReceivedAt))fail();}}
  if(value.hiddenWorkspaceIds!==undefined&&(!Array.isArray(value.hiddenWorkspaceIds)||value.hiddenWorkspaceIds.length>2000||new Set(value.hiddenWorkspaceIds).size!==value.hiddenWorkspaceIds.length||value.hiddenWorkspaceIds.some(id=>typeof id!=='string'||!id||id.length>100)))fail();
  if(value.matchHistory!==undefined)validateMatchHistory(value.matchHistory);
  if(value.generalResume){const g=value.generalResume;if(typeof g!=='object'||Array.isArray(g)||Object.keys(g).some(k=>!['variant','resumeEditorDraft','updatedAt'].includes(k)))fail();for(const v of /** @type {import('./resume-editor-contract').EditableVariant[]} */ ([g.variant,g.resumeEditorDraft?.document].filter(Boolean)))if(v.scope!=='general'||v.workspaceId!==null||v.schemaVersion!==1||!Array.isArray(v.experiences))fail();}
  for(const kind of /** @type {const} */ (['todos','notes','resumes','resumeLinks']))if(!Array.isArray(value[kind])||value[kind].length>2000)fail();
  for(const kind of /** @type {const} */ (['todos','notes','resumes'])){
    if(new Set(value[kind].map(row=>row.id)).size!==value[kind].length)fail();
    for(const record of value[kind]){
      text(record.id,100,true);if(!Number.isSafeInteger(record.revision)||record.revision<1||!stamp(record.createdAt)||!stamp(record.updatedAt))fail();
      if(record.jobOpportunityId!==null)text(record.jobOpportunityId,100,true);if(record.workspaceId!==null)text(record.workspaceId,100,true);text(record.jobTitle,500);
      if(kind==='notes'){
        const row=/** @type {import('./career-storage').Note} */ (record);
        text(row.text,NOTE_TEXT_LIMIT,true);if(row.appearance!==undefined){const a=noteAppearance(row.appearance);if(a.scope==='job'&&!row.jobOpportunityId&&!row.workspaceId)fail();}}
      if(kind==='todos'){
        const row=/** @type {import('./career-storage').Task} */ (record);
        text(row.title,200,true);text(row.note,row.sourceNoteId?NOTE_TEXT_LIMIT:2000);due(row.dueAt);if(typeof row.completed!=='boolean'||row.type!==undefined&&!SCHEDULE_TYPES.includes(row.type))fail();for(const k of /** @type {const} */ (['sourceNoteId','sourceResumeId','stageId']))if(row[k]!==undefined)text(row[k],100,true);if(row.stageTimeOnly!==undefined&&typeof row.stageTimeOnly!=='boolean'||row.timePurpose!==undefined&&!['start','deadline'].includes(row.timePurpose))fail();if(row.timeHistory!==undefined&&(!Array.isArray(row.timeHistory)||row.timeHistory.length>2000||row.timeHistory.some(h=>!stamp(h.changedAt)||h.from!==null&&!stamp(h.from)||h.to!==null&&!stamp(h.to))))fail();}
      if(kind==='resumes'){
        const row=/** @type {import('./career-storage').Archive} */ (record);

        text(row.name,200,true);if(!row.content||!['zh','en'].includes(row.content.language)||!row.content.basics||!Array.isArray(row.content.experiences)||!Array.isArray(row.content.skills)||digest(JSON.stringify(row.content))!==row.contentHash)fail();
        if(!row.sourceVariantId||!Number.isSafeInteger(row.sourceVariantRevision))fail();
        if(row.scope==='general'){if(row.workspaceId!==null||row.jobOpportunityId!==null||row.jdHash!==null||row.jobText!==null)fail();}
        else{if(!row.jdHash)fail();if(row.jobText!==undefined&&(text(row.jobText,100000,true)!==/** @type {string} */ (row.jobText).trim()||digest(/** @type {string} */ (row.jobText))!==row.jdHash))fail();}
      }
    }
  }
  if(new Set(value.resumeLinks.map(row=>row.workspaceId)).size!==value.resumeLinks.length)fail();
  for(const row of value.resumeLinks)if(!value.resumes.some(resume=>resume.id===row.resumeId)||typeof row.workspaceId!=='string'||!row.jdHash)fail();
  if(value.calendarOverrides!==undefined){
    if(!Array.isArray(value.calendarOverrides)||value.calendarOverrides.length>2000||new Set(value.calendarOverrides.map(r=>r.id)).size!==value.calendarOverrides.length)fail();
    for(const row of value.calendarOverrides){text(row.id,300,true);text(row.sourceVersion,100,true);text(row.title,200,true);text(row.note,2000);due(row.dueAt);if(typeof row.completed!=='boolean'||typeof row.hidden!=='boolean'||!SCHEDULE_TYPES.includes(row.type))fail();}
  }
  const noteTodos=value.todos.filter(row=>row.sourceNoteId);if(new Set(noteTodos.map(row=>row.sourceNoteId)).size!==noteTodos.length)fail();
  return value;
}
