// @ts-check
import {geography} from './pool-facets.mjs';
import {OPPORTUNITY_STATUSES, RECRUITMENT_STATUSES} from './job-opportunities.mjs';

// Both projections use these readers. Their keys are the complete query vocabulary.
// Keep iteration order stable for snapshots and the HTTP response.
const invalid = () => { throw new Error('invalid_opportunity_query'); };

/** @param {URLSearchParams} params @param {string} key @param {string} [fallback] */
function single(params, key, fallback = '', limit = 200) {
  const values = params.getAll(key);
  if (values.length > 1 || (values[0]?.length ?? 0) > limit) invalid();
  return values[0]?.trim() || fallback;
}

/** @template {string} Value @param {Value} fallback @param {Value[]} options */
function oneOf(fallback, ...options) {
  const allowed = [fallback, ...options];
  /** @param {URLSearchParams} params @param {string} key */
  return function choice(params, key) {
    const value = single(params, key, fallback);
    const selected = allowed.find(candidate => candidate === value);
    return selected === undefined ? invalid() : selected;
  };
}

/** @param {number} fallback @param {number} max */
function integer(fallback, max) {
  /** @param {URLSearchParams} params @param {string} key */
  return function positive(params, key) {
    const value = single(params, key, String(fallback));
    if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) > max) invalid();
    return Number(value);
  };
}

/** @param {URLSearchParams} params @param {string} key */
function choices(params, key) {
  const values = params.getAll(key).map(value => value.trim()).filter(Boolean);
  if (values.length > 20 || values.some(value => value.length > 200)) invalid();
  return [...new Set(values)];
}

/** @param {URLSearchParams} params @param {string} key */
function statuses(params, key) {
  const status = single(params, key, 'active', 100).split(',');
  if (status.length === 1 && ['all','active'].includes(status[0])) return status;
  if (status.some(value => !OPPORTUNITY_STATUSES.includes(value))) invalid();
  return status;
}

const period = oneOf('any', 'today', '24h', '3', '7', '30', 'older', 'unknown');
const fields = {
  poolMetric: oneOf('all','company','deadline','recent'),
  salaryDisclosure: oneOf('all','disclosed','undisclosed'),
  deadlineWithin: oneOf('any','7'),
  q: single,
  employmentType: oneOf('all','fulltime','parttime','internship','contract','remote','hybrid','unknown'),
  province: single,
  sourceCategory: oneOf('','company','official','software','other'),
  education: oneOf('','any','school','college','bachelor','master','doctor','unknown'),
  experience: oneOf('','entry','1-3','3-5','5+','unknown'),
  tag: choices,
  hasPlan: oneOf('any','yes','no'),
  status: statuses,
  recruitmentStatus: oneOf('all','open',...RECRUITMENT_STATUSES),
  userState: oneOf('all','unfollowed','saved','my_jobs'),
  risk: oneOf('all','attention','signals','verify','clear','insufficient'),
  riskGroup: oneOf('all','non_high','high'),
  personalFit: oneOf('all','aligned','review','unknown'),
  location: choices,
  city: single,
  recruitmentType: oneOf('all','campus','internship','social','unknown'),
  newOnly: oneOf('any','yes'),
  company: choices,
  source: choices,
  publishedWithin: period,
  discoveredWithin: period,
  sort: oneOf('discoveredDesc','recommended','updatedDesc','discoveredAsc','publishedDesc','publishedAsc','titleAZ'),
  page: integer(1,Number.MAX_SAFE_INTEGER),
  pageSize: integer(20,100)
};
const readers = Object.entries(fields);

/** @typedef {{[K in keyof typeof fields]: ReturnType<typeof fields[K]>}} PoolQuery */
export function parseJobPoolQuery(params = new URLSearchParams()) {
  for (const key of params.keys()) if (!Object.hasOwn(fields, key)) invalid();
  const result = /** @type {PoolQuery} */ (Object.fromEntries(
    readers.map(([key, read]) => [key, read(params, key)])
  ));
  if (result.city) {
    const matches = geography(result.city).places;
    if (matches.length === 1) result.city = matches[0].city;
  }
  return result;
}

const day = 86400000;

/**
 * Calendar filters are UTC half-open intervals. The rolling window includes
 * both endpoints. Preserve the same distinctions in SQL and in memory.
 * @param {PoolQuery['publishedWithin']} period
 * @param {Date} now
 * @returns {{kind:'any'} | {kind:'unknown'} | {kind:'older', end:number} |
 *   {kind:'range', start:number, end:number, inclusive:boolean}}
 */
export function poolWindow(period, now) {
  if (period === 'any' || period === 'unknown') return {kind:period};
  if (period === '24h') return {kind:'range', start:+now-day, end:+now, inclusive:true};
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (period === 'older') return {kind:'older', end:start-29*day};
  const count = period === 'today' ? 1 : Number(period);
  return {kind:'range', start:start-(count-1)*day, end:start+day, inclusive:false};
}

/** @param {unknown} value */
export function timestamp(value) {
  if (typeof value !== 'string') return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

/** @param {unknown} value @param {ReturnType<typeof poolWindow>} window */
export function inPeriod(value, window) {
  if (window.kind === 'any') return true;
  const time = timestamp(value);
  if (window.kind === 'unknown') return time === null;
  if (time === null) return false;
  if (window.kind === 'older') return time < window.end;
  return time >= window.start && (window.inclusive ? time <= window.end : time < window.end);
}
