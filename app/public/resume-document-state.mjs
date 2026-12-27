// @ts-check
import {hasResumeContent, presentation, completeModuleOrder, SECTION_LABELS} from './resume-layout.mjs';

/** @typedef {{moduleOrder?: string[], sectionOrder: string[], sectionTitles?: Record<string, string>, deletedSections?: string[]}} Layout */
/** @typedef {{id?: string}} Ref */
/** @typedef {{phone?: string, email?: string, contact?: string, education?: Ref[]}} Basics */
/** @typedef {{presentation?: Partial<Layout>, basics?: Basics, manualEntries?: import('../../ui/src/resume-paper-contract').PaperEntry[], skills?: Ref[], certificates?: Ref[]}} Editable */
/** @typedef {{pendingJobKey?: string, kind?: string, sourceResumeId?: string, legacySource?: string, savedAt?: string | null, document?: import('../../ui/src/resume-paper-contract').PaperDocument}} Entry */
/** @typedef {{draft?: {document?: unknown} | null, document?: unknown}} DraftProjection */

// A job copy is based on the last saved document, never on another job copy or a draft.
/** @param {Entry | null | undefined} item */
export const isResumeMother = item => !!item && !item.pendingJobKey && item.kind !== 'custom' &&
  !item.sourceResumeId && (!item.legacySource || item.legacySource === 'general');
/** @param {Entry | null | undefined} item */
export const isSavedResumeMother = item => isResumeMother(item) && !!item?.savedAt && hasResumeContent(item.document);
/** @param {DraftProjection | null | undefined} item */
export const resumeHasDraft = item => !!item?.draft && resumeSignature(item.draft.document) !== resumeSignature(item.document);

// Apply only to an editable presentation or a clone. Missing optional fields in
// stored documents must not be populated just because the library was opened.
/** @param {Layout} layout */
export function ensureEditorSections(layout) {
  const order = layout.moduleOrder ?? ['basics', ...layout.sectionOrder];
  layout.moduleOrder = completeModuleOrder(order);
  layout.sectionTitles ??= {};
  layout.deletedSections ??= [];
  return layout.sectionTitles;
}

const bookkeeping = new Set(['id', 'revision', 'status', 'updatedAt', 'createdAt', 'generatedAt', 'profileRevision']);

// Empty optional inputs and absent fields represent the same editable value.
/** @param {unknown} value @returns {unknown} */
function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (!value || typeof value !== 'object') return value;
  const row = /** @type {Record<string, unknown>} */ (value);
  return Object.fromEntries(Object.keys(row).sort()
    .filter(key => row[key] !== '' && !bookkeeping.has(key))
    .map(key => [key, stable(row[key])]));
}

/** @param {unknown} document */
export function resumeSignature(document) {
  // Frontend summaries expose opaque documents already validated by the library.
  const d = /** @type {Editable} */ (structuredClone(document));
  const normalized = presentation(d.presentation);
  d.presentation = normalized;
  const titles = ensureEditorSections(normalized);
  const labels = /** @type {Record<string, string>} */ (SECTION_LABELS);
  for (const [key, title] of Object.entries(titles)) {
    if (title === (key === 'basics' ? '基本信息' : labels[key])) delete titles[key];
  }
  d.basics ??= {};
  d.basics.education ??= [];
  d.manualEntries ??= [];
  if (d.basics.phone || d.basics.email) d.basics.contact = [d.basics.phone, d.basics.email].filter(Boolean).join(' · ');
  const referenceIds = [d.skills, d.certificates, d.basics.education].map(rows => (rows ?? []).map(row => row.id ?? null));
  return JSON.stringify([stable(d), referenceIds]);
}

// A job title or the default photo alone is not a résumé.
/** @param {Editable | null | undefined} document */
export const hasJobResumeContent = document => !!document &&
  hasResumeContent({...document, targetRole: '', basics: {...document.basics, targetRole: '', photo: ''}});
