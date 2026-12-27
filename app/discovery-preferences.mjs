// @ts-check
// Explicit wishes, not candidate evidence or an AI eligibility decision.
import {JOB_POOL_CAPACITY} from './public/job-pool-capacity.mjs';

/**
 * @typedef {''|'campus'|'internship'|'social'} RecruitmentPreference
 * @typedef {{directions:string[], cities:string[], recruitmentType:RecruitmentPreference}} Wishes
 * @typedef {Wishes & {enabled:boolean, maxNewJobs?:number}} DiscoveryPreferences
 * @typedef {{title:string, description?:string, location?:string, employmentType?:string,
 *   recruitmentStatus?:string}} RecommendationJob
 */

/** @returns {DiscoveryPreferences} */
export const emptyDiscoveryPreferences = () => ({directions:[], cities:[], recruitmentType:'', enabled:false});
export const MAX_NEW_JOBS_PER_SYNC = JOB_POOL_CAPACITY;
const preferenceKeys = ['directions','cities','recruitmentType','enabled','maxNewJobs'];
const invalid = () => { throw Error('invalid_discovery_preferences'); };

/** @param {unknown} value @returns {string[]} */
function terms(value) {
  if (!Array.isArray(value) || value.length > 10 ||
      value.some(term => typeof term !== 'string' || !term.trim() || term.length > 40)) {
    return invalid();
  }
  return [...new Set(value.map(term => term.trim()))];
}

/** @param {unknown} input @returns {DiscoveryPreferences} */
export function validateDiscoveryPreferences(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(key => !preferenceKeys.includes(key))) return invalid();
  const {recruitmentType, enabled, directions, cities, maxNewJobs} =
    /** @type {Record<string, unknown>} */ (input);
  if (!(recruitmentType === '' || recruitmentType === 'campus' ||
        recruitmentType === 'internship' || recruitmentType === 'social') ||
      typeof enabled !== 'boolean') return invalid();
  /** @type {DiscoveryPreferences} */
  const value = {directions:terms(directions), cities:terms(cities), recruitmentType, enabled};
  if (maxNewJobs != null) {
    if (typeof maxNewJobs !== 'number' || !Number.isSafeInteger(maxNewJobs) ||
        maxNewJobs < 1 || maxNewJobs > MAX_NEW_JOBS_PER_SYNC) return invalid();
    value.maxNewJobs = maxNewJobs;
  }
  return value;
}

/** @param {RecommendationJob} job @param {Wishes} [preferences] */
export function discoveryRecommendation(job, preferences = emptyDiscoveryPreferences()) {
  /** @param {string | undefined} text @param {string[]} terms */
  const has = (text, terms) => terms.some(term => String(text ?? '').toLocaleLowerCase().includes(term.toLocaleLowerCase()));
  const reasons = []; let score = 0;
  if (has(job.title, preferences.directions)) { score += 4; reasons.push('求职方向相符'); }
  else if(has(job.description,preferences.directions)){score+=1;reasons.push('岗位描述含求职方向');}
  if (has(job.location, preferences.cities)) { score += 2; reasons.push('目标城市相符'); }
  const type = {'':'',campus:'校招',internship:'实习',social:'社招'}[preferences.recruitmentType];
  if (type && (job.employmentType ?? '').includes(type)) { score++; reasons.push('招聘类型相符'); }
  if (job.recruitmentStatus === 'expired' || job.recruitmentStatus === 'closed') score -= 20;
  return { score, reasons };
}
