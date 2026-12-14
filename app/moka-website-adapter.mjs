import {identifyBrowserAts} from './browser-ats-adapter.mjs';
import {plainText, sourceDate} from './job-source.mjs';
import entryCatalog from './job-entry-catalog.json' with {type: 'json'};

const websiteOrigin = 'https://app.mokahr.com';
const apiOrigin = 'https://api.mokahr.com';
const standardPageSizes = [20];
const expandedPageSizes = [100, 20, 5];
const expandedPageBoards = new Set(['social-lkcoffee-45256', 'social-marriott-141002', 'social-watsonsstore-42192']);
const websitePageSizes = board => expandedPageBoards.has(board) ? expandedPageSizes : standardPageSizes;
const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const publisherStates = new Map([['open','active'],['closed','closed'],['pause','paused']]);
const requirementHeading = /(?:^|\n)\s*(?:任职要求|任职资格|岗位要求|职位要求|requirements|qualifications)\s*[:：\n]/i;
const genericTitle = /人才(?:储备)?库|简历池|简历投递池|通用投递/;
export const MOKA_WEBSITE_LIMITS = Object.freeze({pages: 12, details: 240, intervalMs: 1500, runMs: 40000});

function websiteEntry(url) {
  const entry = identifyBrowserAts(url);
  if (entry.adapterId !== 'moka_public') throw Error('discovery_source_unsupported');
  const [, segment, org, siteId] = new URL(entry.sourceUrl).pathname.split('/');
  return {...entry, org, siteId, mode: segment.startsWith('campus') ? 'campus' : 'social'};
}

export const MOKA_WEBSITE_SOURCES = Object.freeze(entryCatalog.moka.map(({name, url}) => {
  const entry = websiteEntry(url);
  return Object.freeze({id: `moka_public:${entry.board}`, sourceUrl: entry.sourceUrl, name, adapterId: 'moka_website_api',
    sourceType: 'api', category: '企业官方招聘', manualOnly: true, catalogManaged: true, limits: MOKA_WEBSITE_LIMITS});
}));

// The cross-origin exception applies only to the documented listing for this exact public site.
export function mokaWebsiteRequest(source, value, options = {}) {
  if (source.adapterId !== 'moka_website_api' || options.form !== undefined || options.json !== undefined) return false;
  const url = new URL(value), {org, mode, siteId, board} = websiteEntry(source.sourceUrl);
  if (url.href === `${apiOrigin}/robots.txt`) return true;
  if (url.origin !== apiOrigin || url.pathname !== `/api-platform/v1/jobs/${org}` || url.hash) return false;
  const query = url.searchParams, offset = query.get('offset'), limit = query.get('limit');
  const allowedPageSizes = websitePageSizes(board);
  const validLimit = allowedPageSizes.some(size => limit === String(size));
  return [...query.keys()].sort().join(',') === 'limit,mode,offset,siteId' && query.get('mode') === mode &&
    query.get('siteId') === siteId && validLimit && /^\d{1,6}$/.test(offset ?? '') &&
    Number(offset) % allowedPageSizes.at(-1) === 0;
}

async function verifyRobots(fetch, origin, path) {
  const target = origin + '/robots.txt';
  try {
    const response = await fetch(target);
    if (response.url !== target) throw Error('discovery_source_identity_mismatch');
    const lines = response.text.split(/\r?\n/).map(line => line.split('#')[0].trim());
    const denied=lines.some(line=>{
      const rule=/^disallow:\s*(\/\S*)$/i.exec(line)?.[1];
      if(!rule)return false;
      if(!/[*$]/.test(rule))return path.startsWith(rule);
      // Treat wildcard rules conservatively if the full precedence rules are needed.
      const literalPrefix=rule.split(/[*$]/,1)[0];
      return path.startsWith(literalPrefix);
    });
    if(denied)throw Error('source_policy_restricted');
    if(/<html|<!doctype/i.test(response.text)||lines.some(line=>/^crawl-delay:\s*\S/i.test(line)))throw Error('source_rules_unverified');
  } catch (error) {if (error.httpStatus !== 404) throw error;}
}

function publicRole(raw, entry, source) {
  const body = plainText(raw.description), title = plainText(raw.title);
  if (!title || title.length > 200 || genericTitle.test(title) || !body || body.length > 50000) return null;
  const place = (Array.isArray(raw.locations) ? raw.locations : []).map(row => [plainText(row?.province), plainText(row?.city)]
    .filter(Boolean).join('·')).filter(Boolean);
  const location = [...new Set(place)].join('、');
  if (location.length > 200) return null;
  const section = requirementHeading.exec(body);
  const description = section ? body.slice(0, section.index).trim() : body;
  const requirements = section ? body.slice(section.index + section[0].length).trim() : '';
  return {externalId: raw.id, sourceUrl: roleUrl(entry, raw.id), sourceName: source.name, company: source.name, title, location,
    employmentType: [entry.mode === 'campus' ? '校园招聘' : '社会招聘', plainText(raw.commitment).slice(0, 40)].filter(Boolean).join(' · '),
    publishedAt: sourceDate(raw.publishedAt), sourceUpdatedAt: sourceDate(raw.updatedAt),
    description, requirements, rawContent: body, detailState: description && requirements ? 'detail_complete' : 'detail_incomplete'};
}

function roleUrl(entry, id) {
  const url = new URL(entry.sourceUrl);
  url.hash = '#/job/' + id;
  return url.href;
}

export function createMokaWebsiteAdapter({limits = MOKA_WEBSITE_LIMITS} = {}) {
  return {adapterId: 'moka_website_api', sourceType: 'api', limits,
    canHandle(url) {try {websiteEntry(url);return true;} catch {return false;}},
    validateSource: websiteEntry, normalizeCandidate: row => row,
    async discover(source, {fetch, signal, cursor, onBatch} = {}) {
      const entry = websiteEntry(source.sourceUrl), endpoint = `/api-platform/v1/jobs/${entry.org}`;
      await verifyRobots(fetch, websiteOrigin, new URL(entry.sourceUrl).pathname);
      await verifyRobots(fetch, apiOrigin, endpoint);
      const allowedPageSizes = websitePageSizes(entry.board);
      let offset = cursor?.board === entry.board && Number.isInteger(cursor.offset) && cursor.offset >= 0 &&
        cursor.offset <= 999999 && cursor.offset % allowedPageSizes.at(-1) === 0 ? cursor.offset : 0;
      let pageSizeIndex = 0;
      const items = [], fingerprints = new Set();
      const stats = {pages: 0, listed: 0, roles: 0, detailComplete: 0, detailIncomplete: 0, failed: 0, closed: 0,
        paused: 0, publicScopePending: 0, hasMore: true, pagination: 'partial'};
      while (stats.pages < limits.pages && stats.hasMore) {
        signal?.throwIfAborted();
        const limit = allowedPageSizes[pageSizeIndex];
        const query = new URLSearchParams({mode: entry.mode, siteId: entry.siteId, limit: String(limit), offset: String(offset)});
        const target = `${apiOrigin}${endpoint}?${query}`;
        let response;
        try {response = await fetch(target);} catch (error) {
          if (pageSizeIndex + 1 === allowedPageSizes.length || error.message !== 'source_too_large') throw error;
          // Keep the same offset when a larger response exceeds the existing byte limit.
          pageSizeIndex++;
          continue;
        }
        if (response.url !== target) throw Error('discovery_source_identity_mismatch');
        let data;
        try {data = JSON.parse(response.text);} catch {throw Error('discovery_source_structure_changed');}
        if (data?.code !== 0 || !Array.isArray(data.jobs) || !Number.isSafeInteger(data.total) || data.total < 0 ||
            data.jobs.length > limit || data.jobs.some(raw => raw?.orgId !== entry.org || typeof raw.id !== 'string' || !uuid.test(raw.id))) throw Error('discovery_source_structure_changed');
        const fingerprint = data.jobs.map(raw => raw.id).join(',');
        if (data.jobs.length && fingerprints.has(fingerprint)) throw Error('discovery_repeated_page');
        if (data.jobs.length < Math.min(limit, Math.max(0, data.total - offset))) throw Error('discovery_empty_page');
        fingerprints.add(fingerprint);
        const batch = [], publisherStatuses = [];
        for (const raw of data.jobs) {
          if ([raw.isRecommendation,raw.confidential,raw.virtual].some(flag=>[true,1,'1'].includes(flag))) {stats.publicScopePending++;continue;}
          const status = publisherStates.get(raw.status);
          if (!status) continue;
          publisherStatuses.push({externalId: raw.id, sourceUrl: roleUrl(entry, raw.id), status});
          if (status !== 'active') {stats[status]++;continue;}
          const item = publicRole(raw, entry, source);
          if (!item) continue;
          stats[item.detailState === 'detail_complete' ? 'detailComplete' : 'detailIncomplete']++;
          batch.push(item);
        }
        items.push(...batch);
        stats.pages++;
        stats.sourceTotal = data.total;
        stats.listed += data.jobs.length;
        stats.roles = items.length;
        offset += limit;
        stats.hasMore = offset < data.total;
        stats.pagination = stats.hasMore ? 'partial' : 'complete';
        stats.nextCursor = stats.hasMore ? {board: entry.board, offset} : null;
        if (onBatch) await onBatch({items: batch, diagnostics: {...stats}, publisherStatuses});
      }
      return {items, diagnostics: stats};
    }};
}
