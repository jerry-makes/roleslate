// @ts-check
/** @typedef {import('./discovery-contract.ts').Discovery} Discovery */
/** @typedef {import('./discovery-contract.ts').SourceJob} SourceJob */
/** @typedef {import('./discovery-contract.ts').SourceRef} SourceRef */
/** @typedef {import('./discovery-contract.ts').Opportunity} Opportunity */
/** @typedef {import('./discovery-contract.ts').Direction} Direction */
import { randomUUID } from "node:crypto";
import { canonicalURL, sourceURL, sourceHash, sourceDate, plainText } from "./job-source.mjs";

/** @returns {Discovery} */
export const emptyDiscovery = () => ({ latest: null, saved: [] });
/** @param {unknown} value */
const text = (value, max = 500) => typeof value === "string" ? plainText(value).slice(0, max) : null;
/** @param {SourceJob} item @param {{sourceName?:string, sourceType?:string, stamp?:string, direction?:Direction|null, sessionId?:string}} context */
export function opportunityFromSource(item, context) {
  const url = canonicalURL(item.source_url), stamp = context.stamp ?? new Date().toISOString();
  const name = context.sourceName || new URL(url).hostname;
  return { id: `op-${sourceHash(name + ":" + (item.source_external_id || url)).slice(0, 32)}`,
    source_type: context.sourceType ?? "search", source_name: name, source_url: sourceURL(item.source_url).href,
    source_external_id: text(item.source_external_id), canonical_url: url,
    title: text(item.title, 200), company: text(item.company, 200), location: text(item.location, 200),
    employment_type: text(item.employment_type, 100), published_at: sourceDate(item.published_at),
    published_at_source: sourceDate(item.published_at) ? text(item.published_at_source) || name : null,
    discovered_at: stamp, source_snippet: text(item.source_snippet, 600), raw_job_text: null,
    job_text_status: "not_loaded", content_hash: null, saved: false,
    role_direction_id: context.direction?.id ?? null, role_direction_name: context.direction?.name ?? null,
    search_session_id: context.sessionId ?? null, converted_workspace_id: null, created_at: stamp, updated_at: stamp };
}
/** @template {Opportunity} T
 * @param {T[]} items
 * @returns {(T & {source_refs:SourceRef[]})[]} */
export function dedupeOpportunities(items) {
  /** @typedef {T & {source_refs:SourceRef[]}} Match */
  /** @type {Map<string,Match>} */
  const ids = new Map();
  /** @type {Map<string,Match>} */
  const urls = new Map();
  /** @type {Map<string,Match>} */
  const names = new Map();
  /** @type {Match[]} */
  const results = [];
  for (const item of items) {
    const external = item.source_external_id ? `${item.source_name}:${item.source_external_id}` : null;
    const fallback = !external && item.title && item.company && item.location ? JSON.stringify([item.title, item.company, item.location]) : null;
    let primary = external && ids.get(external) || urls.get(item.canonical_url) || fallback && names.get(fallback);
    const refs = item.source_refs ?? [{ id: item.source_id, name: item.source_name, url: item.source_url, external_id: item.source_external_id }];
    if (primary) primary.source_refs = [...new Map([...primary.source_refs, ...refs].map((ref) => [ref.name + ':' + ref.url, ref])).values()];
    else { primary = { ...item, source_refs: refs }; results.push(primary); }
    if (external) ids.set(external, primary); urls.set(item.canonical_url, primary); if (fallback) names.set(fallback, primary);
  }
  return results;
}
/** @template {Discovery} T @param {T} state */
export function validateDiscovery(state) {
  if (!state || !Array.isArray(state.saved) || state.latest && !Array.isArray(state.latest.results)) throw new Error("invalid_discovery");
  for (const items of [state.saved, state.latest?.results ?? []]) {
    if (items.length > 500 || new Set(items.map((item) => item.id)).size !== items.length) throw new Error("invalid_discovery");
    for (const item of items) {
      if (!/^op-[a-f0-9]{32}$/.test(item.id) || canonicalURL(item.source_url) !== item.canonical_url ||
          typeof item.source_name !== "string" || typeof item.discovered_at !== "string" ||
          !["not_loaded", "preview", "unavailable", "confirmed"].includes(item.job_text_status)) throw new Error("invalid_discovery");
    }
  }
  return state;
}
/** @param {import('./discovery-contract.ts').SearchOptions} [options] */
export function createJobSearchSource({ name, searchJobs, filters = [], timeoutMs = 10000 } = {}) {
  return { name: name || null, configured: typeof searchJobs === "function", filters,
    /** @param {{query:string,location?:string}} input @param {Direction|null} [direction] */
    async search(input, direction = null) {
      if (typeof searchJobs !== "function") throw new Error("search_source_not_configured");
      if (typeof input.query !== "string" || !input.query.trim() || input.query.length > 200 ||
          input.location != null && (typeof input.location !== "string" || input.location.length > 120)) throw new Error("invalid_search");
      const query = input.query.trim(), location = input.location?.trim() ?? "";
      const id = randomUUID(), stamp = new Date().toISOString();
      // Only query/location and supported filters cross this adapter; no Profile, Evidence or role reasoning.
      const signal = AbortSignal.timeout(timeoutMs);
      /** @type {SourceJob[]} */
      const rows = await new Promise((resolve, reject) => {
        const abort = () => reject(new Error("search_source_timeout"));
        signal.addEventListener("abort", abort, { once: true });
        Promise.resolve().then(() => searchJobs({ query, location, filters: {}, limit: 20 }, { signal }))
          .then(resolve, () => reject(new Error("search_source_failed"))).finally(() => signal.removeEventListener("abort", abort));
      });
      if (!Array.isArray(rows)) throw new Error("search_source_failed");
      const results = dedupeOpportunities(rows.slice(0, 20).map((item) => opportunityFromSource(item,
        { sourceName: name, direction, sessionId: id, stamp })));
      return { id, query, location, source: name, searched_at: stamp, role_direction_id: direction?.id ?? null, results };
    } };
}
