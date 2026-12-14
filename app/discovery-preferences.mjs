// Explicit wishes, not Candidate Evidence or an AI eligibility decision.
import { JOB_POOL_CAPACITY } from './public/job-pool-capacity.mjs';
export const emptyDiscoveryPreferences = () => ({ directions: [], cities: [], recruitmentType: '', enabled: false });
export const MAX_NEW_JOBS_PER_SYNC = JOB_POOL_CAPACITY;
export function validateDiscoveryPreferences(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(key => !['directions','cities','recruitmentType','enabled','maxNewJobs'].includes(key))) throw Error('invalid_discovery_preferences');
  const terms = value => {
    if (!Array.isArray(value) || value.length > 10 || value.some(term => typeof term !== 'string' || !term.trim() || term.length > 40)) throw Error('invalid_discovery_preferences');
    return [...new Set(value.map(term => term.trim()))];
  };
  if (!['','campus','internship','social'].includes(input.recruitmentType) || typeof input.enabled !== 'boolean') throw Error('invalid_discovery_preferences');
  const value = { directions: terms(input.directions), cities: terms(input.cities), recruitmentType: input.recruitmentType, enabled: input.enabled };
  if(input.maxNewJobs!=null){
    if(!Number.isSafeInteger(input.maxNewJobs)||input.maxNewJobs<1||input.maxNewJobs>MAX_NEW_JOBS_PER_SYNC)throw Error('invalid_discovery_preferences');
    value.maxNewJobs=input.maxNewJobs;
  }
  return value;
}
export function discoveryRecommendation(job, preferences = emptyDiscoveryPreferences()) {
  const has = (text, terms) => terms.some(term => String(text ?? '').toLocaleLowerCase().includes(term.toLocaleLowerCase()));
  const reasons = []; let score = 0;
  if (has(job.title, preferences.directions)) { score += 4; reasons.push('求职方向相符'); }
  else if(has(job.description,preferences.directions)){score+=1;reasons.push('岗位描述含求职方向');}
  if (has(job.location, preferences.cities)) { score += 2; reasons.push('目标城市相符'); }
  const type = {campus:'校招',internship:'实习',social:'社招'}[preferences.recruitmentType];
  if (type && (job.employmentType ?? '').includes(type)) { score++; reasons.push('招聘类型相符'); }
  if (job.recruitmentStatus === 'expired' || job.recruitmentStatus === 'closed') score -= 20;
  return { score, reasons };
}
