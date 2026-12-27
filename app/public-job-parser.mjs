// @ts-check
import {postings} from './posting-graph.mjs';
/** @import {Place, Posting, JobParser, ParsedJob} from '../ui/source-transport' */
import { plainText, sourceDate, sourceURL } from './job-source.mjs';

/** @param {unknown} value */
const string = value => typeof value === 'string' ? plainText(value) || null : null;
/** @param {string|Place|undefined|null} value @returns {string|null} */
const place = value => typeof value === 'string' ? string(value) : value?.address ? place(value.address) :
  [value?.addressLocality, value?.addressRegion, typeof value?.addressCountry === 'string' ? value.addressCountry : value?.addressCountry?.name].map(string).filter(Boolean).join(' · ') || string(value?.name);
/** @param {Posting['baseSalary']} value */
function salary(value) {
  if(typeof value==='string')return /面议/.test(value)?value.trim():null;
  if (!value || typeof value.currency !== 'string' || !value.value || typeof value.value !== 'object') return null;
  const amount = value.value;
  /** @param {unknown} entry */
  const number = entry => typeof entry === 'number' && Number.isFinite(entry) && entry >= 0;
  const range = number(amount.value) ? String(amount.value) : number(amount.minValue) && number(amount.maxValue) ? amount.minValue===amount.maxValue?String(amount.minValue):`${amount.minValue}–${amount.maxValue}` : null;
  return range ? `${value.currency} ${range}${typeof amount.unitText === 'string' ? ' / ' + amount.unitText : ''}` : null;
}
/** @param {string} raw @param {string} type @param {string} url @param {JobParser[]} [parsers] @returns {ParsedJob} */
export function parsePublicJob(raw, type, url, parsers = []) {
  sourceURL(url);
  /** @type {Posting[]} */
  let jobs = [];
  if (['application/json','application/ld+json'].includes(type)) {
    try { jobs = postings(JSON.parse(raw)); } catch { return { status: 'insufficient', parser: 'JSON-LD', job: null }; }
  } else for (const match of raw.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (/\btype\s*=\s*["']application\/ld\+json["']/i.test(match[1])) try { jobs.push(...postings(JSON.parse(match[2]))); } catch { /* no execution or repair */ }
  }
  if (jobs.length > 1) throw new Error('source_multiple_jobs');
  if (jobs.length === 1) {
    const row = jobs[0], identifier = row.identifier;
    let jobUrl = null; try { if (typeof row.url === 'string') jobUrl = sourceURL(new URL(row.url, url).href).href; } catch { /* unavailable, not guessed */ }
    const workLocations=Array.isArray(row.jobLocation)?row.jobLocation.map(place):row.jobLocation?[place(row.jobLocation)]:[];
    const job = { workLocations,title: string(row.title), company: string(row.hiringOrganization?.name),
      location: workLocations.filter(Boolean).join(' / ') || null,
      applicantLocations: [row.applicantLocationRequirements].flat().filter(Boolean).map(place).filter(Boolean),
      remote: row.jobLocationType === 'TELECOMMUTE' ? true : null,
      employmentType: [row.employmentType].flat().map(string).filter(Boolean).join(' / ') || null,
      description: string(row.description), publishedAt: sourceDate(row.datePosted), validThrough: sourceDate(row.validThrough),
      externalId: string(typeof identifier === 'object' ? identifier?.value : identifier), salary: salary(row.baseSalary), jobUrl };
    return { parser: 'JSON-LD', status: job.title && job.company && job.description ? 'structured' : job.description ? 'partial' : 'insufficient', job: job.description ? job : null };
  }
  if (/<input\b[^>]*type\s*=\s*["']?password|g-recaptcha|h-captcha|cf-chl-|challenge-platform/i.test(raw)) throw new Error('source_access_required');
  for (const parser of parsers) if (parser.canHandle(new URL(url))) { const parsed = parser.parse(raw, { url, contentType: type }); if (parsed) return parsed; }
  const container = raw.match(/<(?:main|article)\b[^>]*>([\s\S]*?)<\/(?:main|article)\s*>/i)?.[1];
  const title = string(raw.match(/<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i)?.[1]) ??
    string(raw.match(/<meta\b[^>]*property=["']og:title["'][^>]*content=["']([^"']*)/i)?.[1]) ??
    string(raw.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1]);
  const description = type === 'text/plain' ? raw.trim() : plainText(container ?? '');
  if (!description && /<script|loading|加载/i.test(raw)) throw new Error('source_render_required');
  if (!title || !description || !/岗位|职责|招聘|职位|任职|requirements|responsibilities|engineer|career|job/i.test(title + description)) return { status: 'insufficient', parser: 'HTML', job: null };
  return { status: 'partial', parser: 'HTML', job: { title, description, company: null, location: null,
    employmentType: null, publishedAt: null, validThrough: null, salary: null, externalId: null, jobUrl: null, applicantLocations: [], remote: null } };
}
