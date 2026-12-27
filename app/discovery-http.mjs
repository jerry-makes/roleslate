// @ts-check
/** @import {Opportunity} from './discovery-contract.ts' */
import { randomUUID } from "node:crypto";
import { opportunityFromSource, dedupeOpportunities } from "./job-discovery.mjs";

// Discovery is deliberately separate from semantic actions and their task runner.
/** @param {import('./discovery-contract.ts').DiscoveryRequest} ports */
export async function discoveryRequest({ request, key, store, source, fetchSource, readJson, rateAllowed }) {
  const path = request.url;
  if (request.method === "GET" && path === "/api/profile/discovery") return {
    discovery: await store.readDiscovery(key), source: { name: source.name, configured: source.configured, filters: source.filters, sources: source.sources ?? [] } };
  if (request.method !== "POST") throw new Error("invalid_discovery_operation");
  const input = await readJson(request);
  const direction = async () => {
    if (!input.role_direction_id) return null;
    const roles = await store.readRoles(key);
    const item = [...roles.saved, ...(roles.latest?.directions ?? [])].find((row) => row.id === input.role_direction_id);
    if (!item) throw new Error("role_direction_unavailable");
    return { id: item.id, name: item.name };
  };
  if (["/api/profile/discovery/search", "/api/profile/discovery/url", "/api/profile/discovery/preview"].includes(path) && !rateAllowed())
    throw new Error("beta_rate_limit");
  if (path === "/api/profile/discovery/search") {
    const latest = await source.search(input, await direction());
    if ((input.page ?? 0) > 1) {
      const previous = (await store.readDiscovery(key)).latest;
      if (!previous || previous.query !== latest.query || previous.location !== latest.location || previous.source_filter !== latest.source_filter)
        throw new Error("invalid_search");
      latest.results = dedupeOpportunities([...previous.results, ...latest.results]).slice(0, 100);
    }
    return { discovery: await store.commitSearch(key, latest) };
  }
  if (path === "/api/profile/discovery/url") {
    const header = { id: randomUUID(), query: "", location: "", source: "manual", searched_at: new Date().toISOString() };
    const opportunity = opportunityFromSource({ source_url: /** @type {string} */ (input.url) }, { sourceType: "manual", direction: await direction(), sessionId: header.id });
    // Establish a recoverable source record even when the page cannot be read.
    const previous = await store.readDiscovery(key);
    const results = [opportunity, ...(previous.latest?.results ?? []).filter((row) => row.canonical_url !== opportunity.canonical_url)].slice(0, 20);
    const state = await store.commitSearch(key, { ...header, results });
    const item = state.latest.results.find((row) => row.canonical_url === opportunity.canonical_url);
    // A successful commit includes the just-inserted canonical URL.
    return preview(/** @type {Opportunity} */ (item));
  }
  const state = await store.readDiscovery(key);
  const item = [...state.saved, ...(state.latest?.results ?? [])].find((row) => row.id === input.id);
  if (path === "/api/profile/discovery/convert") {
    if (input.confirmed !== true || typeof input.jd_text !== "string" || !input.jd_text.trim()) throw new Error("jd_confirmation_required");
    return { workspace: input.id ? await store.convertOpportunity(key, input.id, input.jd_text, { title: input.title, company: input.company }) :
      await store.createWorkspace(key, { jdText: input.jd_text, title: input.title, company: input.company }) };
  }
  if (!item) throw new Error("opportunity_not_found");
  if (path === "/api/profile/discovery/preview") return preview(item);
  if (path === "/api/profile/discovery/save") return store.editOpportunity(key, item.id, "save");
  if (path === "/api/profile/discovery/delete") return store.editOpportunity(key, item.id, "delete");
  throw new Error("invalid_discovery_operation");
  /** @param {Opportunity} opportunity */
  async function preview(opportunity) {
    if (opportunity.raw_job_text) return { discovery: await store.readDiscovery(key), opportunity };
    let parsed;
    try { parsed = await fetchSource(opportunity.source_url); }
    catch { return { ...await store.editOpportunity(key, opportunity.id, "unavailable"), fallback: "paste_jd" }; }
    return store.editOpportunity(key, opportunity.id, "preview", parsed);
  }
}
