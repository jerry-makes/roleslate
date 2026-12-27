// @ts-check
/**
 * @typedef {import('../ui/source-search.ts').Board} Board
 * @typedef {import('../ui/source-search.ts').Reader} Reader
 * @typedef {import('../ui/source-search.ts').Candidate} Candidate
 * @typedef {import('../ui/source-search.ts').Greenhouse} Greenhouse
 * @typedef {import('../ui/source-search.ts').Lever} Lever
 */
import { detectDiscoverySource } from './discovery-source.mjs';
import { plainText, sourceDate, sourceURL, canonicalURL } from './job-source.mjs';

/** @param {unknown} value */
const string = value => typeof value === 'string' && value.trim() ? value.trim() : null;
/** @param {{type:string;text:string}} result */
const json = result => {
  if (!['application/json','application/ld+json'].includes(result.type)) throw new Error('source_content_type');
  try { return JSON.parse(result.text); } catch { throw new Error('discovery_response_invalid'); }
};
/** @param {Candidate} row @param {Board} source @param {string} adapterId */
function candidate(row, source, adapterId) {
  const url = sourceURL(row.sourceUrl).href;
  return { ...row, sourceId: source.id, adapterId, sourceUrl: url, canonicalUrl: canonicalURL(url),
    parserStatus: row.title && row.company && row.description ? 'structured' : 'partial' };
}
export function createDiscoveryAdapters() {
  return [
    { adapterId: 'greenhouse',
      /** @param {string} value */
      canHandle(value) { try { return detectDiscoverySource(value).adapterId === 'greenhouse'; } catch { return false; } },
      validateSource: detectDiscoverySource,
      /** @param {Board} source @param {Reader} context */
      async discover(source, context) {
        const { board } = detectDiscoverySource(source.sourceUrl);
        const result = /** @type {{jobs:Greenhouse[]}} */(json(await context.fetch(`https://boards-api.greenhouse.io/v1/boards/${board}/jobs?content=true`)));
        if (!Array.isArray(result.jobs)) throw new Error('discovery_response_invalid');
        return result.jobs.slice(0, context.limit).map(row => ({ row, source }));
      },
      /** @param {{row:Greenhouse,source:Board}} item */
      normalizeCandidate({ row, source }) {
        if (row.id == null || !row.absolute_url) throw new Error('discovery_response_invalid');
        return candidate({ title: string(row.title), company: string(row.company_name),
          location: string(row.location?.name), employmentType: null, salary: null,
          publishedAt: sourceDate(row.first_published), externalId: String(row.id),
          sourceUrl: row.absolute_url, description: plainText(plainText(row.content)) }, source, 'greenhouse');
      } },
    { adapterId: 'lever',
      /** @param {string} value */
      canHandle(value) { try { return detectDiscoverySource(value).adapterId === 'lever'; } catch { return false; } },
      validateSource: detectDiscoverySource,
      /** @param {Board} source @param {Reader} context */
      async discover(source, context) {
        const { board, sourceUrl } = detectDiscoverySource(source.sourceUrl);
        const host = new URL(sourceUrl).hostname === 'jobs.eu.lever.co' ? 'api.eu.lever.co' : 'api.lever.co';
        const rows = [];
        for (let skip = 0; rows.length < context.limit; skip += 50) {
          const size = Math.min(50, context.limit - rows.length);
          const page = /** @type {Lever[]} */(json(await context.fetch(`https://${host}/v0/postings/${board}?mode=json&skip=${skip}&limit=${size}`)));
          if (!Array.isArray(page) || page.length > size) throw new Error('discovery_response_invalid');
          rows.push(...page.map(row => ({ row, source })));
          if (page.length < size) break;
        }
        return rows;
      },
      /** @param {{row:Lever,source:Board}} item */
      normalizeCandidate({ row, source }) {
        if (!row.id || !row.hostedUrl) throw new Error('discovery_response_invalid');
        return candidate({ title: string(row.text), company: null, location: string(row.categories?.location),
          employmentType: string(row.categories?.commitment), salary: null, publishedAt: null,
          externalId: String(row.id), sourceUrl: row.hostedUrl,
          description: [row.descriptionPlain ?? plainText(row.description),
            ...(Array.isArray(row.lists) ? row.lists.map(item => [item.text, plainText(item.content)].filter(Boolean).join('\n')) : []),
            row.additionalPlain ?? plainText(row.additional)].filter(Boolean).join('\n\n') }, source, 'lever');
      } },
  ];
}
