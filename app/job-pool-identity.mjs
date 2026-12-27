// @ts-check
import {namedPoolCompany} from './pool-update-statistics.mjs';
import {recognizedRecruitment} from './job-personal-screening.mjs';

/**
 * Group names preserve case and word boundaries. An unnamed row is a group
 * of its own, but does not contribute to the named-company total.
 * @typedef {{company?: string | null, id:string, location?:string, employmentType?:string}} CompanyJob
 * @typedef {{company?: string | null, title?:string, location?:string}} DuplicateFields
 * @typedef {DuplicateFields & {id:string, source:string, sourceName?:string, publishedAt?:string|null}} DuplicateJob
 * @typedef {{id:string, sourceName:string, publishedAt:string|null}} DuplicateHint
 */

/** @param {string} name @param {string} id */
const groupKey = (name, id) => name || 'unknown:' + id;

/** @param {string | null | undefined} company @param {string} id */
export function companyKey(company, id) {
  return groupKey(namedPoolCompany({company}), id);
}

/** @param {{employmentType?:string}} item */
export function recruitmentKind(item) {
  return recognizedRecruitment(item.employmentType ?? '') ?? 'unknown';
}

/** @template {CompanyJob} Job
 * @typedef {{key:string, name:string, jobs:Job[], locations:string[], types:ReturnType<typeof recruitmentKind>[]}} CompanyGroup
 */

/** @template {CompanyJob} Job @param {Job[]} items */
export function groupCompanyJobs(items) {
  /** @type {Map<string, CompanyGroup<Job>>} */
  const groups = new Map();
  for (const item of items) {
    const name = namedPoolCompany(item), key = groupKey(name, item.id);
    let group = groups.get(key);
    if (!group) {
      group = {key, name:name || '\u516c\u53f8\u672a\u8bf4\u660e', jobs:[], locations:[], types:[]};
      groups.set(key, group);
    }
    group.jobs.push(item);
    if (item.location && !group.locations.includes(item.location)) group.locations.push(item.location);
    const type = recruitmentKind(item);
    if (!group.types.includes(type)) group.types.push(type);
  }
  return [...groups.values()];
}

/** @template {CompanyJob} Job @param {CompanyGroup<Job>} group */
export const summarizeCompanyGroup = group => ({
  ...group, jobIds:group.jobs.map(job => job.id), count:group.jobs.length, jobs:undefined
});

// Hints never coalesce records. The stored index tolerates missing fields,
// whereas a lookup of a complete record expects all three strings.
/** @param {string[]} parts */
export function duplicateLookupKey(parts) {
  return parts.map(value => value.normalize('NFKC').replace(/\s+/g,'').toLowerCase()).join('\0');
}

/** @param {DuplicateFields} item */
export function duplicateIndexKey(item) {
  return duplicateLookupKey([item.company, item.title, item.location].map(value => String(value ?? '')));
}

/** @param {DuplicateJob[]} rows @param {DuplicateJob[]} [items] */
export function suspectedJobDuplicates(rows, items = rows) {
  /** @type {Map<string, DuplicateJob[]>} */
  const groups = new Map();
  for (const row of rows) {
    if (!row.company || !row.title || !row.location) continue;
    const key = duplicateIndexKey(row), group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key,[row]);
  }
  /** @type {[string, DuplicateHint[]][]} */
  const hints = [];
  for (const item of items) {
    const matches = (groups.get(duplicateIndexKey(item)) ?? [])
      .filter(row => row.id !== item.id && row.source !== item.source)
      .map(row => ({id:row.id, sourceName:row.sourceName ?? row.source, publishedAt:row.publishedAt ?? null}));
    if (matches.length) hints.push([item.id, matches]);
  }
  return Object.fromEntries(hints);
}
