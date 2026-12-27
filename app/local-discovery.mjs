// @ts-check
/** @typedef {import('./discovery-contract.ts').Opportunity} Opportunity */
/** @typedef {import('./discovery-contract.ts').LocalAdapter} LocalAdapter */
/** @typedef {import('./discovery-contract.ts').SearchPage} SearchPage */
/** @typedef {import('./discovery-contract.ts').Direction} Direction */
import { randomUUID } from "node:crypto";
import { opportunityFromSource, dedupeOpportunities } from "./job-discovery.mjs";

/** @param {string|null} [value] */
export const normalizeRegion = (value = "") => String(value).trim().replace(/^浙江[·省\s]*/, "").replace(/市$/, "");
/** @template {Opportunity} T @param {T[]} rows @param {import('./discovery-contract.ts').LocalFilters} [criteria] */
export function filterOpportunities(rows, { location = "", source = "", job_type = "" } = {}) {
  return rows.filter((row) => (!location || normalizeRegion(row.location) === normalizeRegion(location)) &&
    (!source || row.source_id === source || row.source_name === source || row.source_refs?.some(ref => ref.id === source || ref.name === source)) && (!job_type || row.employment_type === job_type));
}
/** @param {{adapters?:LocalAdapter[], now?:()=>number, cacheMs?:number}} [options] */
export function createLocalDiscovery({ adapters = [], now = Date.now, cacheMs = 60000 } = {}) {
  /** @typedef {{expires:number, value:SearchPage}} Entry */
  /** @type {Map<string,Entry>} */
  const cache = new Map();
  /** @type {Set<string>} */
  const running = new Set();
  /** @type {Map<string,number>} */
  const starts = new Map();
  return { name: "本地岗位来源", configured: adapters.some((item) => item.capabilities.search), filters: ["location", "source"],
    sources: adapters.map(({ id, name, capabilities }) => ({ id, name, capabilities })),
    /** @param {import('./discovery-contract.ts').LocalQuery} input @param {Direction|null} [direction] */
    async search(input, direction = null) {
      if (!adapters.some(item => item.capabilities.search)) throw new Error('search_source_not_configured');
      const keyword = input.query ?? input.keyword;
      if (typeof keyword !== "string" || !keyword.trim() || keyword.length > 200 || typeof (input.location ?? "") !== "string" || (input.location?.length ?? 0) > 120)
        throw new Error("invalid_search");
      const page = input.page ?? 1;
      if (!Number.isInteger(page) || page < 1 || page > 20) throw new Error("invalid_search");
      if (typeof (input.job_type ?? "") !== "string" || (input.job_type?.length ?? 0) > 80 || typeof (input.source ?? "") !== "string" ||
          input.source && !adapters.some((item) => item.id === input.source)) throw new Error("invalid_search");
      const query = { keyword: keyword.trim(), location: input.location || "", job_type: input.job_type || "", page };
      const id = randomUUID(), stamp = new Date(now()).toISOString(), statuses = [], results = [];
      const selected = adapters.filter((adapter) => !input.source || adapter.id === input.source);
      for (const adapter of selected) {
        if (!adapter.capabilities.search) { statuses.push({ id: adapter.id, name: adapter.name, status: "unsupported", count: 0 }); continue; }
        const cacheKey = JSON.stringify([adapter.id, query]);
        let output = (/** @type {number} */(cache.get(cacheKey)?.expires)) > now() && !input.refresh ? (/** @type {Entry} */(cache.get(cacheKey))).value : null;
        let cached = !!output;
        if (!output) {
          if (running.has(adapter.id) || now() - (starts.get(adapter.id) ?? -Infinity) < (adapter.minimumIntervalMs ?? 2000)) {
            statuses.push({ id: adapter.id, name: adapter.name, status: "temporary_failure", count: 0 }); continue;
          }
          starts.set(adapter.id, now()); running.add(adapter.id);
          let timer;
          try {
            const timeout = adapter.timeoutMs ?? 10000, signal = AbortSignal.timeout(timeout);
            const action = Promise.resolve().then(() => adapter.search({ ...query,
              location: adapter.capabilities.location ? query.location : "", job_type: adapter.capabilities.job_type ? query.job_type : "" }, { signal }));
            action.then(() => running.delete(adapter.id), () => running.delete(adapter.id));
            output = await Promise.race([action, /** @type {Promise<never>} */(new Promise((_, fail) => { timer = setTimeout(() => fail(new Error("source_timeout")), timeout); }))]);
            if (!output || !Array.isArray(output.results)) throw new Error("invalid_source_result");
            cache.set(cacheKey, { expires: now() + cacheMs, value: output });
            if (cache.size > 30) cache.delete(/** @type {string} */(cache.keys().next().value));
          } catch (error) { statuses.push({ id: adapter.id, name: adapter.name,
            status: ["source_access_required", "SOURCE_REQUIRES_MANUAL_IMPORT"].includes((/** @type {Error} */(error)).message) ? "manual_required" : "temporary_failure", count: 0 }); continue; }
          finally { clearTimeout(timer); }
        }
        try {
          const rows = output.results.slice(0, 20).map((row) => {
            const normalized = adapter.normalize(row);
            return { ...opportunityFromSource(normalized, { sourceName: adapter.name, sourceType: "local", sessionId: id, stamp, direction }),
              source_id: adapter.id, source_location_raw: normalized.location ?? null, location: normalized.location ? normalizeRegion(normalized.location) : null };
          });
          results.push(...rows); statuses.push({ id: adapter.id, name: adapter.name, status: "success", count: rows.length, cached, has_more: !!output.next_page });
        } catch { statuses.push({ id: adapter.id, name: adapter.name, status: "temporary_failure", count: 0 }); }
      }
      if (statuses.length && statuses.every((row) => row.status === "temporary_failure")) throw new Error("search_source_failed");
      return { id, query: query.keyword, location: query.location, job_type: query.job_type, source_filter: input.source || "", page,
        source: "local", searched_at: stamp, role_direction_id: direction?.id ?? null, source_statuses: statuses,
        has_more: statuses.some((row) => row.has_more), results: dedupeOpportunities(results).slice(0, 100) };
    } };
}
