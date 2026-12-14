import { parseJobSource, sourceURL } from "./job-source.mjs";

// A public listing supplied explicitly by the operator, not a private recruitment API.
export function createPublicJobPostingAdapter({ id, name, listingURL, readListing, fetchDetail }) {
  sourceURL(listingURL);
  return { id, name, capabilities: { search: true, detail: true, location: true, job_type: true },
    minimumIntervalMs: 2000, timeoutMs: 10000,
    normalize: (row) => row, fetchDetail: (job) => fetchDetail(job.source_url),
    async search(query, { signal }) {
      const raw = await readListing(listingURL, { signal });
      const jobs = [];
      const collect = (value) => {
        if (Array.isArray(value)) { value.forEach(collect); return; }
        if (!value || typeof value !== "object") return;
        if ([value["@type"]].flat().includes("JobPosting")) jobs.push(value);
        else collect(value["@graph"]);
      };
      for (const match of raw.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi)) {
        try { collect(JSON.parse(match[1])); } catch {}
      }
      const rows = jobs.filter((job) => typeof job.url === "string").map((job) => {
        const url = sourceURL(new URL(job.url, listingURL).href).href;
        const parsed = parseJobSource(`<script type="application/ld+json">${JSON.stringify(job)}</script>`, "text/html", url);
        return { ...parsed, source_external_id: typeof job.identifier?.value === "string" ? job.identifier.value : null,
          source_snippet: parsed.raw_job_text.slice(0, 200) };
      }).filter((row) => `${row.title ?? ""} ${row.raw_job_text}`.toLowerCase().includes(query.keyword.toLowerCase()) &&
        (!query.location || row.location?.includes(query.location)) && (!query.job_type || row.employment_type === query.job_type));
      const start = (query.page - 1) * 20;
      return { results: rows.slice(start, start + 20), next_page: rows.length > start + 20 ? query.page + 1 : null };
    } };
}
