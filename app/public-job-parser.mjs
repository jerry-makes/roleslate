import { plainText, sourceDate, sourceURL } from './job-source.mjs';

const string = value => typeof value === 'string' ? plainText(value) || null : null;
function postings(value) {
  if (Array.isArray(value)) return value.flatMap(postings);
  if (!value || typeof value !== 'object') return [];
  return [value['@type']].flat().includes('JobPosting') ? [value] : postings(value['@graph']);
}
const place = value => typeof value === 'string' ? string(value) : value?.address ? place(value.address) :
  [value?.addressLocality, value?.addressRegion, typeof value?.addressCountry === 'string' ? value.addressCountry : value?.addressCountry?.name].map(string).filter(Boolean).join(' · ') || string(value?.name);
function salary(value) {
  if(typeof value==='string'&&/面议/.test(value))return value.trim();
  if (!value || typeof value.currency !== 'string' || !value.value || typeof value.value !== 'object') return null;
  const amount = value.value;
  const number = entry => typeof entry === 'number' && Number.isFinite(entry) && entry >= 0;
  const range = number(amount.value) ? String(amount.value) : number(amount.minValue) && number(amount.maxValue) ? amount.minValue===amount.maxValue?String(amount.minValue):`${amount.minValue}–${amount.maxValue}` : null;
  return range ? `${value.currency} ${range}${typeof amount.unitText === 'string' ? ' / ' + amount.unitText : ''}` : null;
}
export function parsePublicJob(raw, type, url, parsers = []) {
  sourceURL(url);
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
