// @ts-check
import {RESUME_SECTION_LIMITS} from './public/resume-experience-source.mjs';
import {PROFILE_URL_LIMIT, profileUrlError, profileUrlFields} from './public/profile-fields.mjs';
import {COLORS, OPTIONAL_STYLE_CHOICES, presentation, SECTIONS, TEMPLATES} from './public/resume-layout.mjs';

/** @param {string} [code] @returns {never} */
export function invalidEditor(code) {
  throw Error(code ?? 'invalid_resume_editor');
}

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function record(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

const detailFields = new Set([
  'start', 'end', 'institution', 'role', 'major', 'degree', 'courses', 'expectedGraduation', 'location',
]);
const educationFields = new Set([...detailFields, 'id', 'title']);

/** @param {unknown} value @param {Set<string>} [fields] @returns {value is Record<string, string>} */
export function validDetails(value, fields = detailFields) {
  return record(value) && Object.entries(value).every(([key, text]) =>
    fields.has(key) && typeof text === 'string' && text.length <= 2000);
}

const basicFields = new Set([
  'name', 'phone', 'email', 'contact', 'location', 'gender', 'birthMonth', 'birthYear', 'birthDate',
  'weight', 'targetRole', 'website', 'github', 'portfolio', 'expectedCity', 'employmentType', 'availability',
  'photo', 'province', 'city', 'wechat', 'linkedin', 'hometown', 'languages', 'height', 'ethnicity',
  'politicalStatus', 'maritalStatus',
]);

/** @param {unknown} basics */
export function editorBasics(basics) {
  if (!record(basics) || Object.keys(basics).some(key => !basicFields.has(key) && key !== 'education')) invalidEditor();
  for (const key of basicFields) {
    const value = basics[key];
    const limit = key === 'photo' ? 300000 : Object.hasOwn(profileUrlFields, key) ? PROFILE_URL_LIMIT : 1000;
    if (value !== undefined && (typeof value !== 'string' || value.length > limit)) invalidEditor();
  }
  for (const key of /** @type {(keyof typeof profileUrlFields)[]} */ (Object.keys(profileUrlFields))) if (profileUrlError(key, /** @type {string | undefined} */ (basics[key]))) invalidEditor();
  if (basics.photo && (typeof basics.photo !== 'string' || !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(basics.photo))) invalidEditor();
  const education = basics.education;
  if (education !== undefined && (!Array.isArray(education) || education.length > RESUME_SECTION_LIMITS.education ||
      education.some(item => !validDetails(item, educationFields)))) invalidEditor();
  return structuredClone(basics);
}

/** @param {unknown} values */
export function manualEntries(values) {
  if (values !== undefined && (!Array.isArray(values) || values.length > 100)) invalidEditor();
  const seen = new Set();
  const result = [];
  for (const value of values ?? []) {
    if (!record(value) || typeof value.id !== 'string' || !/^[-_a-zA-Z0-9]{1,100}$/.test(value.id) || seen.has(value.id) ||
        typeof value.section !== 'string' || !SECTIONS.includes(value.section) || value.source !== 'user_authored' ||
        typeof value.title !== 'string' || value.title.length > 500 || typeof value.body !== 'string' ||
        value.body.length > 10000 || !validDetails(value.details)) invalidEditor();
    seen.add(value.id);
    result.push({id: value.id, section: value.section, source: 'user_authored', title: value.title,
      body: value.body, details: structuredClone(value.details)});
  }
  return result;
}

const lists = /** @type {const} */ (['sectionOrder', 'hiddenSections', 'hiddenExperienceIds', 'hiddenSkillIds', 'deletedSections', 'moduleOrder']);
const modules = ['basics', ...SECTIONS];
const templates = TEMPLATES.map(([id]) => id);
const colors = Object.keys(COLORS);

/**
 * Keep the saved document's order separate from the editor's completed order.
 * The compatibility reader fills defaults only after validating supplied values.
 * @param {Record<string, unknown>} input
 * @param {Set<string>} ids
 * @param {{id: string}[]} skills
 */
export function editorPresentation(input, ids, skills) {
  if (input.template && !templates.some(id => id === input.template) ||
      input.color && !colors.some(id => id === input.color)) invalidEditor();
  for (const [key, options] of Object.entries(OPTIONAL_STYLE_CHOICES)) {
    if (input[key] !== undefined && !options.some(([id]) => id === input[key])) invalidEditor();
  }
  for (const key of lists) {
    const values = input[key];
    if (values === undefined) continue;
    if (!Array.isArray(values) || values.length > 100 || new Set(values).size !== values.length ||
        values.some(value => typeof value !== 'string')) invalidEditor();
  }
  const checked = /** @type {Partial<Record<typeof lists[number], string[]>>} */ (input);
  if (checked.sectionOrder?.some(key => !SECTIONS.includes(key)) ||
      checked.hiddenSections?.some(key => !modules.includes(key)) ||
      checked.deletedSections?.some(key => !modules.includes(key)) ||
      checked.moduleOrder?.some(key => !modules.includes(key)) ||
      checked.hiddenExperienceIds?.some(id => !ids.has(id)) ||
      checked.hiddenSkillIds?.some(id => !skills.some(skill => skill.id === id))) invalidEditor();
  if (input.sectionTitles && (!record(input.sectionTitles) ||
      Object.entries(input.sectionTitles).some(([key, text]) => !modules.includes(key) || typeof text !== 'string' || text.length > 80))) invalidEditor();
  return presentation(input);
}
