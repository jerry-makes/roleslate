// @ts-check
import {postings} from './posting-graph.mjs';
/** @import {Target, Place, ReadOptions, PageOptions, PageResult, PinnedRequest, SourceHeaders} from '../ui/source-transport' */
// Source acquisition, not AI analysis. No cookies, auth headers, browser execution or scraping loops.
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { createHash } from "node:crypto";

/** @param {unknown} value */
export function sourceURL(value) {
  let url;
  try { url = new URL(/** @type {string|URL} */(value)); } catch { throw new Error("invalid_source_url"); }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
      url.port && !["80", "443"].includes(url.port)) throw new Error("invalid_source_url");
  return url;
}
/** @param {string|URL} value */
export function canonicalURL(value) {
  const url = sourceURL(value);
  if(!(url.hostname==='app.mokahr.com'&&/^\/(?:campus|social)-recruitment\/[\w-]+\/\d+\/?$/.test(url.pathname)&&/^#\/job\/[\w-]+$/.test(url.hash)))url.hash = "";
  for (const key of [...url.searchParams.keys()])
    if (/^utm_/i.test(key) || ["gclid", "fbclid", "msclkid"].includes(key.toLowerCase())) url.searchParams.delete(key);
  return url.href;
}
/** @param {string} address */
export function isPublicAddress(address) {
  if (isIP(address) === 4) {
    const [a, b, c] = address.split(".").map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
      a === 169 && b === 254 || a === 172 && b >= 16 && b <= 31 ||
      a === 192 && (b === 168 || b === 0 || b === 88 && c === 99) ||
      a === 100 && b >= 64 && b <= 127 || a === 198 && (b === 18 || b === 19 || b === 51 && c === 100) ||
      a === 203 && b === 0 && c === 113);
  }
  // Conservative global-unicast-only IPv6 boundary. Mapped/tunnel/private/documentation IPs are refused.
  const [first, second] = address.split(":").map((part) => parseInt(part || "0", 16));
  return isIP(address) === 6 && first >= 0x2000 && first <= 0x3fff && first !== 0x2002 &&
    !(first === 0x2001 && (second <= 0x1ff || second === 0xdb8));
}
/** @param {string|URL} value @param {typeof lookup} [resolve] @returns {Promise<Target>} */
export async function resolveSourceTarget(value, resolve = lookup) {
  const url = sourceURL(value), host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!isIP(host) && (!host.includes('.') || /\.(localhost|local|internal|lan|home|corp)$/.test(host)) || host === 'localhost') throw new Error("source_address_blocked");
  const addresses = isIP(host) ? [{ address: host, family: isIP(host) }] :
    await resolve(host, { all: true, verbatim: true });
  if (!addresses.length || addresses.some((item) => !isPublicAddress(item.address))) throw new Error("source_address_blocked");
  return { url, address: addresses[0].address, family: addresses[0].family, addresses: addresses.slice(0,8).map(({address,family})=>({address,family})) };
}
/** @param {string|Buffer} text */
export const sourceHash = (text) => createHash("sha256").update(text).digest("hex");
/** @type {Record<string,string>} */
const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
/** @param {unknown} html */
export function plainText(html) {
  return String(html ?? "").replace(/<(script|style|nav|header|footer|title)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, "")
    .replace(/<!--[^]*?(?:-->|$)/g, "").replace(/<(?:br\b[^>]*|\/(?:p|div|li|h[1-6]|section|article))>/gi, "\n")
    .replace(/<[^>]*>/g, "").replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (full, code) => {
      if (!code.startsWith("#")) return entities[code.toLowerCase()] ?? full;
      const number = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return number > 0 && number <= 0x10ffff && !(number >= 0xd800 && number <= 0xdfff) ? String.fromCodePoint(number) : "";
    }).replace(/[\t ]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
/** @param {unknown} value */
export const sourceDate = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value.slice(0,10)+"T00:00:00Z").toJSON()?.slice(0,10) === value.slice(0,10) ? value : null;
/** @param {unknown} value */
const textField = (value, limit = 200) => typeof value === "string" ? plainText(value).slice(0, limit) : null;
/** @param {string} raw @param {string} contentType @param {string} url */
export function parseJobSource(raw, contentType, url, { includeDeadline = false } = {}) {
  sourceURL(url);
  const jobs = [];
  if (contentType !== "text/plain") {
    for (const match of raw.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
      if (!/\btype\s*=\s*(?:["']application\/ld\+json["']|application\/ld\+json\b)/i.test(match[1])) continue;
      try { jobs.push(...postings(JSON.parse(match[2]))); } catch { /* malformed JSON-LD is not executed */ }
    }
  }
  // Ambiguous multi-position pages require manual selection/paste, never blend several JobPosting objects.
  const job = jobs.length === 1 ? jobs[0] : null;
  if (jobs.length > 1) throw new Error("source_multiple_jobs");
  if (!job && contentType !== "text/plain" && (/<input\b[^>]*\btype\s*=\s*["']?password\b/i.test(raw) ||
      /<(?:iframe|div)\b[^>]*(?:g-recaptcha|h-captcha|captcha-container)/i.test(raw) || /(?:cf-chl-|challenge-platform)/i.test(raw))) throw new Error("source_access_required");
  const rawJobText = job ? plainText(job.description) : contentType === "text/plain" ? raw.trim() : plainText(raw);
  if (!job && rawJobText.length < 200 && /(?:请先登录|登录后查看|access denied|verify you are human)/i.test(rawJobText)) throw new Error("source_access_required");
  if (!rawJobText || /^(?:loading[.\u2026]*|正在加载[.\u2026]*|加载中[.\u2026]*)$/i.test(rawJobText)) throw new Error("source_empty");
  const location = job?.jobLocation;
  const places = [location].flat().filter(Boolean).map((item) => {
    const address = /** @type {Place} */(item).address;
    return typeof address === "string" ? textField(address) : address && typeof address === "object" ?
      [address.addressLocality, address.addressRegion, typeof address.addressCountry === "string" ? address.addressCountry : address.addressCountry?.name]
        .map((item) => textField(item)).filter(Boolean).join(" · ") : textField(/** @type {Place} */(item).name);
  }).filter(Boolean);
  const title = job ? textField(job.title) : textField(raw.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]);
  return { title, company: textField(job?.hiringOrganization?.name), location: places.length ? places.join(" / ") : null,
    employment_type: Array.isArray(job?.employmentType) ? job.employmentType.map((item) => textField(item)).filter(Boolean).join(" / ") : textField(job?.employmentType),
    published_at: sourceDate(job?.datePosted), published_at_source: sourceDate(job?.datePosted) ? "JobPosting.datePosted" : null,
    ...(includeDeadline ? { valid_through: sourceDate(job?.validThrough) } : {}),
    raw_job_text: rawJobText, raw_source: raw, source_url: url, canonical_url: canonicalURL(url),
    content_hash: sourceHash(rawJobText), job_text_status: "preview", extraction: job ? "JobPosting" : "plain_text" };
}
/** @param {Target} target @param {ReadOptions} options @returns {Promise<PageResult>} */
export function readPublicPage(target, { signal, maxBytes, resource = false, headers = {}, publicJson = false, publicFeed = false, method = 'GET', body, poster = false, pdfAttachment = false }) {
  if(!['GET','POST'].includes(method)||method==='POST'&&(typeof body!=='string'||Buffer.byteLength(body)>2048))return Promise.reject(Error('invalid_source_request'));
  return new Promise((resolve, reject) => {
    const request = (target.url.protocol === "https:" ? httpsRequest : httpRequest)(target.url, /** @type {PinnedRequest} */({
      method,
      signal, agent: false, headers: { accept: pdfAttachment ? "application/pdf" : poster ? "image/png, image/jpeg" : "text/html, application/xhtml+xml, text/plain" + (publicJson ? ', application/json, application/ld+json' : '') + (publicFeed ? ', application/rss+xml, application/atom+xml' : ''), "accept-encoding": "identity", 'user-agent': 'CareerWorkbench/0.4 (PublicJobReader)', ...headers },
      // Pin validated DNS resolution for this connection; a second DNS lookup cannot rebind to an internal address.
      autoSelectFamily: true,
      lookup: (_host, options, callback) => options.all ? callback(null, target.addresses??[{ address: target.address, family: target.family }]) :
        callback(null, target.address, target.family),
    }), (response) => {
      const status = /** @type {number} */(response.statusCode);
      /** @type {SourceHeaders} */
      const safeHeaders = { etag: response.headers.etag ?? null, lastModified: response.headers['last-modified'] ?? null,
        ...(typeof response.headers['retry-after']==='string'?{retryAfter:response.headers['retry-after']}: {}) };
      if(target.url.hostname==='api.github.com'&&[403,429].includes(status)&&(response.headers['x-ratelimit-remaining']==='0'||safeHeaders.retryAfter)){
        const reset=String(response.headers['x-ratelimit-reset']??'');
        safeHeaders.githubQuotaExhausted=true;
        if(!safeHeaders.retryAfter&&/^\d{10}$/.test(reset))safeHeaders.retryAfter=new Date(Number(reset)*1000).toUTCString();
      }
      /** @param {Error&{httpStatus?:number}} error */
      const fail = error => { error.httpStatus = status; reject(error); };
      if (status >= 300 && status < 400 || status !== 200) {
        response.destroy(); resolve({ status, location: response.headers.location, headers: safeHeaders }); return;
      }
      const type = (response.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
      if (!(pdfAttachment ? ["application/pdf"] : poster ? ["image/png","image/jpeg"] : ["text/html", "application/xhtml+xml", "text/plain", ...(publicJson ? ['application/json', 'application/ld+json','text/json'] : []), ...(publicFeed ? ['application/rss+xml','application/atom+xml','text/xml','application/xml'] : []), ...(resource ? ["text/css", "application/javascript", "text/javascript", "application/json"] : [])]).includes(type) ||
          response.headers["content-encoding"] && response.headers["content-encoding"] !== "identity") {
        response.destroy(); fail(new Error("source_content_type")); return;
      }
      if (Number(response.headers["content-length"]) > maxBytes) { response.destroy(); fail(new Error("source_too_large")); return; }
      /** @type {Buffer[]} */
      const chunks = []; let size = 0;
      response.on("data", (chunk) => { size += chunk.length;
        if (size > maxBytes) response.destroy(new Error("source_too_large")); else chunks.push(chunk); });
      response.on("error", fail);
      response.on("end", () => resolve({ status, type, ...((poster||pdfAttachment) ? {bytes:Buffer.concat(chunks)} : {text:Buffer.concat(chunks).toString("utf8")}), headers: safeHeaders }));
    });
    request.on("error", reject); request.end(body);
  });
}
/** @param {PageOptions & {render?:((url:string)=>unknown)|null}} [options] */
export function createJobSourceFetcher({ resolve = lookup, read = readPublicPage, render = null, timeoutMs = 10000, maxBytes = 512000 } = {}) {
  /** @param {string} value */
  return async (value) => {
    const signal = AbortSignal.timeout(timeoutMs);
    /** @template T @param {PromiseLike<T>} promise @returns {Promise<T>} */
    const bounded = (promise) => new Promise((done, fail) => {
      const abort = () => fail(new Error("source_timeout")); signal.addEventListener("abort", abort, { once: true });
      Promise.resolve(promise).then(done, fail).finally(() => signal.removeEventListener("abort", abort));
      if (signal.aborted) abort();
    });
    let url = sourceURL(value);
    for (let redirects = 0; redirects <= 3; redirects++) {
      const target = await bounded(resolveSourceTarget(url.href, resolve));
      const result = /** @type {PageResult & {type:string,text:string}} */(await bounded(read(target, { signal, maxBytes })));
      if (result.status >= 300 && result.status < 400 && result.location) {
        url = sourceURL(new URL(result.location, url).href); continue;
      }
      if (result.status !== 200) throw new Error([404, 410].includes(result.status) ? "source_unavailable" : "source_fetch_failed");
      if (!["text/html", "text/plain", "application/xhtml+xml"].includes(result.type)) throw new Error("source_content_type");
      if (Buffer.byteLength(result.text) > maxBytes) throw new Error("source_too_large");
      try { return parseJobSource(result.text, result.type, url.href); }
      catch (error) {
        if (/** @type {Error} */(error).message !== "source_empty" || !render) throw error;
        return render(url.href);
      }
    }
    throw new Error("source_redirect_limit");
  };
}
