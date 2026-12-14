import { plainText, sourceDate, sourceHash, sourceURL } from './job-source.mjs';

// Legacy public HTML only. Modern API/rendered portals are deliberately unsupported.
export const BEISEN_LIMITS = Object.freeze({ companies: 1, pages: 5, candidates: 100,
  details: 20, concurrency: 1, runMs: 90000, hostIntervalMs: 1000 });
export function identifyBeisenSource(value) {
  const url = sourceURL(value);
  if (url.protocol !== 'https:' || !/^[a-z0-9-]+\.zhiye\.com$/i.test(url.hostname) ||
      !/^\/campus\/?$/i.test(url.pathname) || url.search || url.hash) throw new Error('discovery_source_unsupported');
  return { adapterId: 'beisen_html', board: url.hostname.split('.')[0], sourceUrl: `${url.origin}/campus/` };
}
const attr = (attributes, name) => plainText(attributes.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'i'))?.[1] ?? '');
const visibleMarkup = raw => String(raw).replace(/<!--[^]*?(?:-->|$)|<(script|style|nav)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, '');
function detailId(value, origin) {
  try { const url = sourceURL(new URL(value, origin).href);
    return url.origin === new URL(origin).origin && !url.search && !url.hash ? url.pathname.match(/^\/zpdetail\/(\d+)\/?$/i)?.[1] ?? null : null;
  } catch { return null; }
}
function fields(raw) {
  const result = {};
  for (const row of raw.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...row[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map(cell => plainText(cell[1]));
    if (cells.length === 2) result[cells[0].replace(/[:：]$/, '')] = cells[1] || null;
  }
  return result;
}
export function parseBeisenListing(raw, pageUrl) {
  raw = visibleMarkup(raw);
  const page = sourceURL(pageUrl), headers = [];
  for (const match of raw.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi)) headers.push(plainText(match[1]));
  const rows = []; let invalid = 0;
  for (const row of raw.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(cell => cell[1]);
    for (const anchor of row[1].matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
      const href = attr(anchor[1], 'href'); if (!/\/zpdetail\//i.test(href)) continue;
      const externalId = detailId(href, page.origin), title = plainText(anchor[2]);
      if (!externalId || !title) { invalid++; continue; }
      const field = label => { const index = headers.indexOf(label); return index >= 0 ? plainText(cells[index] ?? '') || null : null; };
      rows.push({ externalId, title, company: field('公司'), location: field('工作地点'),
        employmentType: field('招聘类型') ?? field('职位类型'), publishedAt: sourceDate(field('发布时间')),
        sourceUrl: new URL(href, page).href, salary: null, description: null, parserStatus: 'partial', detailState: 'detail_unavailable' });
    }
  }
  const nextPages = [];
  for (const anchor of raw.matchAll(/<a\b([^>]*)>/gi)) {
    const href = attr(anchor[1], 'href'); if (!/PageIndex=/i.test(href)) continue;
    try { const next = sourceURL(new URL(href, page).href), index = next.searchParams.get('PageIndex');
      if (next.origin !== page.origin || next.pathname !== page.pathname || [...next.searchParams.keys()].some(key => key !== 'PageIndex') || !/^[1-9]\d{0,5}$/.test(index ?? '')) throw new Error();
      nextPages.push({ index: Number(index), url: next.href });
    } catch { invalid++; }
  }
  const current = Number(page.searchParams.get('PageIndex') ?? 1);
  const next = nextPages.filter(row => row.index > current).sort((a,b) => a.index-b.index)[0];
  const empty = /暂无(?:招聘)?职位|暂无岗位/.test(plainText(raw));
  return { rows, next: next?.url ?? null, valid: !!rows.length || empty, invalid,
    fingerprint: sourceHash(JSON.stringify(rows.map(row => [row.externalId, row.title]))), sourceTotal: null };
}
export function filterBeisenCandidate(row, criteria = {}) {
  const state = (selected, value) => !selected?.length ? 'any' : !value ? 'unknown' : selected.some(term => value.includes(term)) ? 'match' : 'excluded';
  const checks = { keyword: state(criteria.keywords, row.title), location: state(criteria.locations, row.location), type: state(criteria.employmentTypes, row.employmentType) };
  return { ...checks, accepted: !Object.values(checks).includes('excluded') };
}
// ponytail: a strict, local tag index, not browser HTML recovery. Unknown nesting
// fails closed; extend only against another observed Template6 structure.
function detailTags(raw) {
  const nodes = [], stack = [], voids = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
  for (const token of raw.matchAll(/<(?:[^>"']|"[^"]*"|'[^']*')*>/g)) {
    const close = token[0].match(/^<\/([\w:-]+)\s*>$/), open = token[0].match(/^<([a-z][\w:-]*)\b([\s\S]*?)>$/i);
    if (close) {
      const index = stack.map(node => node.tag).lastIndexOf(close[1].toLowerCase());
      if (index < 0 || index !== stack.length - 1) stack.forEach(node => { node.valid = false; });
      if (index >= 0) { const node = stack[index]; node.close = token.index; node.end = token.index + token[0].length; stack.length = index; }
    } else if (open) {
      if (stack.length >= 256) { stack.forEach(node => { node.valid = false; }); break; }
      const node = { tag: open[1].toLowerCase(), attrs: open[2], start: token.index,
        content: token.index + token[0].length, end: null, close: null, valid: true,
        parent: stack.at(-1), children: [] };
      node.parent?.children.push(node); nodes.push(node);
      if (voids.has(node.tag) || /\/\s*>$/.test(token[0])) { node.close = node.content; node.end = node.content; }
      else stack.push(node);
    }
  }
  stack.forEach(node => { node.valid = false; });
  return nodes;
}
const nodeClasses = node => plainText(node.attrs.match(/(?:^|\s)class\s*=\s*(["'])([\s\S]*?)\1/i)?.[2] ?? '');
const hasClass = (node, value) => nodeClasses(node).split(/\s+/).includes(value);
function inDetail(node, root) {
  for (let parent = node; parent && parent !== root; parent = parent.parent)
    if (['aside','nav','header','footer'].includes(parent.tag) ||
        /(?:^|\s)(?:recommend\w*|related\w*|sidebar\w*)(?:\s|$)/i.test(nodeClasses(parent))) return false;
  return node.start > root.start && node.end !== null && node.end <= root.end;
}
const sectionLabel = value => value.replace(/[:：]$/, '').trim();
const sectionKind = label => ['岗位职责','工作职责'].includes(label) ? 'duties' : ['任职要求','任职资格'].includes(label) ? 'requirements' : null;
function template6(raw, nodes) {
  const bodies = nodes.filter(node => node.tag === 'div' && hasClass(node, 'positiondetail-template6'));
  if (!bodies.length) return null;
  const fail = (reason, title = '', state = 'detail_incomplete') => ({ title, state, reason });
  const body = bodies[0];
  for (let parent = body.parent; parent; parent = parent.parent)
    if (['aside','nav','header','footer'].includes(parent.tag) ||
        /(?:^|\s)(?:recommend\w*|related\w*|sidebar\w*)(?:\s|$)/i.test(nodeClasses(parent)))
      return fail('detail_structure_ambiguous', '', 'detail_unavailable');
  if (bodies.length !== 1 || !body.valid || body.end === null ||
      nodes.some(node => node.start > body.start && node.start < body.end && (!node.valid || node.end === null)))
    return fail('detail_structure_ambiguous', '', 'detail_unavailable');
  const find = (root, value) => nodes.filter(node => node.tag === 'div' && hasClass(node, value) && inDetail(node, root));
  const titleBoxes = find(body, 'boxSupertitle');
  if (!titleBoxes.length) return fail('title_missing', '', 'detail_unavailable');
  if (titleBoxes.length !== 1) return fail('detail_structure_ambiguous', '', 'detail_unavailable');
  const spans = titleBoxes[0].children.filter(node => node.tag === 'span' && !hasClass(node, 'applyStatus'));
  if (!spans.length) return fail('title_missing', '', 'detail_unavailable');
  if (spans.length !== 1) return fail('detail_structure_ambiguous', '', 'detail_unavailable');
  const text = node => plainText(raw.slice(node.content, node.close));
  // Status may be nested inside the title span, but is never part of identity.
  const span = spans[0], statusNodes = nodes.filter(node => hasClass(node, 'applyStatus') && inDetail(node, span));
  if (nodes.some(node => node.start > span.start && node.end <= span.end &&
      !statusNodes.some(status => node === status || inDetail(node, status)) &&
      (!inDetail(node, span) || !['span','b','strong','em','i','u','br'].includes(node.tag))))
    return fail('detail_structure_ambiguous', '', 'detail_unavailable');
  let titleMarkup = raw.slice(span.content, span.close);
  for (const node of statusNodes.filter(node => !statusNodes.some(parent => parent !== node && inDetail(node, parent))).sort((a,b) => b.start - a.start))
    titleMarkup = titleMarkup.slice(0, node.start - span.content) + titleMarkup.slice(node.end - span.content);
  const title = plainText(titleMarkup);
  if (!title) return fail('title_missing', '', 'detail_unavailable');
  const containers = find(body, 'xiangqingcontain');
  if (containers.length !== 1) return fail('detail_structure_ambiguous', title);
  const areas = find(containers[0], 'xiangqingtext');
  if (areas.length !== 1) return fail('detail_structure_ambiguous', title);
  const area = areas[0], sections = {}, inline = new Set(['br','span','b','strong','em','i','u']);
  const separator = node => node.tag === 'br' && /^\s*\/?\s*$/.test(node.attrs) && node.valid && node.close === node.content;
  // Only explicit sibling p.title markers delimit the following p bodies.
  if (area.children.some(node => node.tag !== 'p' && !separator(node)) ||
      nodes.some(node => node.start > area.start && node.end <= area.end &&
        (!inDetail(node, area) || (node.tag === 'p' ? node.parent !== area : !inline.has(node.tag)))))
    return fail('detail_structure_ambiguous', title);
  let current = null, cursor = area.content;
  for (const paragraph of area.children) {
    if (plainText(raw.slice(cursor, paragraph.start))) return fail('detail_structure_ambiguous', title);
    cursor = paragraph.end;
    if (separator(paragraph)) {
      const next = area.children.slice(area.children.indexOf(paragraph) + 1).find(node => !separator(node));
      if (current !== 'duties' || !sections.duties.length || !next || !hasClass(next, 'title') ||
          sectionKind(sectionLabel(text(next))) !== 'requirements')
        return fail('detail_structure_ambiguous', title);
      continue;
    }
    const value = text(paragraph), label = sectionLabel(value);
    if (hasClass(paragraph, 'title')) {
      current = sectionKind(label);
      if (!current || sections[current]) return fail('detail_structure_ambiguous', title);
      sections[current] = [];
    } else {
      if (!current && value) return fail('detail_structure_ambiguous', title);
      if (['岗位职责','工作职责','任职要求','任职资格'].includes(label)) return fail('missing_sections', title);
      if (current && value) sections[current].push(value);
    }
  }
  if (plainText(raw.slice(cursor, area.close))) return fail('detail_structure_ambiguous', title);
  const duties = sections.duties?.join('\n'), requirements = sections.requirements?.join('\n');
  if (!duties || !requirements) return fail('missing_sections', title);
  if (/加载中|正在加载|loading|请先登录|登录后查看|页面不存在|访问错误|access denied|verify you are human/i.test(plainText(raw.slice(body.content, body.close))))
    return fail('source_access_required', title);
  return { title, duties, requirements, state: 'detail_complete', reason: null, raw: raw.slice(body.content, body.close) };
}
export function parseBeisenDetail(raw, responseUrl, candidate) {
  raw = visibleMarkup(raw);
  const scoped = raw.includes('positiondetail-template6') ? template6(raw, detailTags(raw)) : null;
  if (scoped) {
    const failure = (reason, state = 'detail_unavailable') => ({ ...candidate, description: null, parserStatus: 'partial', detailState: state, failureReason: reason });
    if (detailId(responseUrl, candidate.sourceUrl) !== candidate.externalId) return failure('identity_mismatch');
    if (scoped.title && scoped.title !== candidate.title) return failure('identity_mismatch');
    if (scoped.reason) return failure(scoped.reason, scoped.state);
    const info = fields(scoped.raw), company = info['公司'] ?? candidate.company;
    if (info['公司'] && candidate.company && info['公司'] !== candidate.company) return failure('company_mismatch');
    return { ...candidate, company, location: info['工作地点'] ?? candidate.location,
      employmentType: info['招聘类型'] ?? info['招聘类别'] ?? candidate.employmentType,
      publishedAt: sourceDate(info['发布时间']) ?? candidate.publishedAt,
      description: `岗位职责\n${scoped.duties}\n任职要求\n${scoped.requirements}`,
      parserStatus: company ? 'structured' : 'partial', detailState: 'detail_complete', failureReason: null };
  }
  const title = plainText(raw.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? '');
  if (detailId(responseUrl, candidate.sourceUrl) === candidate.externalId && !title)
    return { ...candidate, description: null, parserStatus: 'partial', detailState: 'detail_unavailable', failureReason: 'title_missing' };
  if (detailId(responseUrl, candidate.sourceUrl) !== candidate.externalId || title !== candidate.title)
    return { ...candidate, detailState: 'detail_unavailable', failureReason: 'identity_mismatch' };
  const info = fields(raw), sections = {};
  for (const match of raw.matchAll(/<h[23]\b[^>]*>([\s\S]*?)<\/h[23]>([\s\S]*?)(?=<h[23]\b|<\/main>|$)/gi)) sections[plainText(match[1]).replace(/[:：]$/, '')] = plainText(match[2]);
  const duties = sections['岗位职责'] ?? sections['工作职责'], requirements = sections['任职要求'] ?? sections['任职资格'];
  // Completeness requires both explicitly labelled sections, never a character-count oracle.
  const complete = !!duties && !!requirements && !/加载中|正在加载|loading|请先登录/i.test(duties + requirements);
  const company = info['公司'] ?? candidate.company;
  if (info['公司'] && candidate.company && info['公司'] !== candidate.company)
    return { ...candidate, detailState: 'detail_unavailable', failureReason: 'company_mismatch' };
  return { ...candidate, company, location: info['工作地点'] ?? candidate.location,
    employmentType: info['招聘类型'] ?? info['招聘类别'] ?? candidate.employmentType,
    publishedAt: sourceDate(info['发布时间']) ?? candidate.publishedAt,
    description: complete ? `岗位职责\n${duties}\n任职要求\n${requirements}` : null,
    parserStatus: complete && company ? 'structured' : 'partial',
    detailState: complete ? 'detail_complete' : 'detail_incomplete', failureReason: complete ? null : 'missing_sections' };
}
export function createBeisenAdapter({ limits = BEISEN_LIMITS, captureMode = 'synthetic_fixture' } = {}) {
  if (!['synthetic_fixture','transient_live_preview'].includes(captureMode)) throw new Error('invalid_discovery_source');
  return { adapterId: 'beisen_html', fixtureOnly: true, limits, sourceType: 'html', parser: 'HTML',
    canHandle: value => { try { identifyBeisenSource(value); return true; } catch { return false; } },
    validateSource: identifyBeisenSource, normalizeCandidate: row => ({ ...row, adapterId: 'beisen_html', canonicalUrl: row.sourceUrl }),
    async discover(source, { fetch, criteria = {}, limit = limits.candidates }) {
      identifyBeisenSource(source.sourceUrl);
      const items = [], seenJobs = new Set(), seenPages = new Set();
      let url = source.sourceUrl, pages = 0, observed = 0, excluded = 0, duplicate = 0, details = 0,
        pagination = 'complete', termination = 'last_page';
      while (url) {
        if (pages >= limits.pages) { pagination = 'partial'; termination = 'page_budget'; break; }
        let parsed;
        try {
          const response = await fetch(url); pages++;
          if (new URL(response.url).origin !== new URL(source.sourceUrl).origin || new URL(response.url).pathname !== new URL(source.sourceUrl).pathname) throw new Error('identity_mismatch');
          parsed = parseBeisenListing(response.text, response.url);
          if (!parsed.valid || parsed.invalid) throw new Error('listing_structure_changed');
        } catch (error) { pagination = pages > 1 || items.length ? 'partial' : 'failed'; termination = error.message; break; }
        if (seenPages.has(parsed.fingerprint)) { pagination = 'partial'; termination = 'repeated_page'; break; }
        seenPages.add(parsed.fingerprint);
        for (const row of parsed.rows) {
          if (observed >= Math.min(limit, limits.candidates)) { pagination = 'partial'; termination = 'candidate_budget'; break; }
          observed++;
          if (seenJobs.has(row.externalId)) { duplicate++; continue; } seenJobs.add(row.externalId);
          const filter = filterBeisenCandidate(row, criteria);
          if (!filter.accepted) { excluded++; continue; }
          let item = { ...row, filter, ...(captureMode === 'synthetic_fixture' ? { fixtureProvenance: 'synthetic' } : {}) };
          if (details < limits.details) {
            details++;
            try { const response = await fetch(row.sourceUrl); item = { ...item, ...parseBeisenDetail(response.text, response.url, row) }; }
            catch (error) {
              item.failureReason = error.message;
              if (/rate_limited|budget|timeout|access_required/.test(error.message)) { pagination = 'partial'; termination = error.message; }
            }
          } else { item.failureReason = 'detail_budget'; pagination = 'partial'; termination = 'detail_budget'; }
          items.push(item);
          if (/rate_limited|run_timeout|access_required/.test(termination)) break;
        }
        if (/rate_limited|run_timeout|candidate_budget|access_required/.test(termination)) break;
        url = parsed.next;
      }
      return { items, diagnostics: { pagination, termination, pages, observedCount: observed, sourceTotal: null,
        titleExcluded: excluded, listingDuplicates: duplicate, detailRequests: details,
        detailComplete: items.filter(row => row.detailState === 'detail_complete').length,
        detailIncomplete: items.filter(row => row.detailState === 'detail_incomplete').length,
        detailUnavailable: items.filter(row => row.detailState === 'detail_unavailable').length, captureMode,
        robotsDecision: captureMode === 'synthetic_fixture' ? 'not_assessed_offline' : 'source_authorization_pending', concurrency: 1 } };
    } };
}
