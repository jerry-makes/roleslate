// @ts-check
/** @typedef {import('./discovery-contract.ts').RegisteredSource} RegisteredSource */
import { randomUUID } from 'node:crypto';
import { sourceURL,sourceHash } from './job-source.mjs';
import { identifyBeisenSource } from './beisen-adapter.mjs';
import {identifyHotjobSource} from './hotjob-adapter.mjs';
import {identifyBeisenApiSource} from './beisen-api-adapter.mjs';
import {identifyBrowserAts} from './browser-ats-adapter.mjs';

/** @param {string} value */
export function identifyAutomaticSource(value){const url=sourceURL(value);
  if(url.hostname.endsWith('.zhiye.com'))return identifyBeisenApiSource(value);
  if(url.hostname.endsWith('.hotjob.cn'))return identifyHotjobSource(value);
  if(/(?:^|\.)mokahr\.com$/.test(url.hostname)||/\.jobs\.(?:feishu\.cn|f\.mioffice\.cn)$/.test(url.hostname)||url.hostname==='jobs.bytedance.com')return identifyBrowserAts(value);
  if(/(?:^|\.)offerbiu\.com$/.test(url.hostname))throw Error('discovery_directory_restricted');
  if(url.protocol==='https:'&&!url.hash&&/(?:\/(?:feed|rss|atom)(?:\/)?$|\.(?:rss|atom|xml)$)/i.test(url.pathname))return {adapterId:'public_feed',board:sourceHash(url.href).slice(0,40),sourceUrl:url.href};
  throw Error('discovery_source_unsupported');
}
/** @param {{sourceUrl:string}} source */
export const automaticSourceId=source=>{const info=identifyAutomaticSource(source.sourceUrl);return info.adapterId+':'+info.board;};

export const DISCOVERY_LIMITS = Object.freeze({ candidates: 100, details: 50,
  concurrency: 3, runMs: 90000, previewMs: 30 * 60000, previews: 100, sources: 500 });
/** @param {string} value */
export function detectDiscoverySource(value) {
  const url = sourceURL(value);
  if(url.hostname.endsWith('.hotjob.cn'))return identifyHotjobSource(value);
  if (url.hostname.endsWith('.zhiye.com')) return identifyBeisenSource(value);
  if (url.search || url.hash) throw new Error('invalid_discovery_source');
  const parts = url.pathname.split('/').filter(Boolean);
  let adapterId;
  if (['boards.greenhouse.io','job-boards.greenhouse.io'].includes(url.hostname) && parts.length === 1) adapterId = 'greenhouse';
  if (['jobs.lever.co','jobs.eu.lever.co'].includes(url.hostname) && parts.length === 1) adapterId = 'lever';
  if (!adapterId || !/^[A-Za-z0-9_-]{1,100}$/.test(parts[0])) throw new Error('discovery_source_unsupported');
  return { adapterId, board: parts[0], sourceUrl: `https://${url.hostname}/${parts[0]}` };
}
const fields = ['id','name','sourceUrl','adapterId','enabled','createdAt','updatedAt','lastRunAt','lastSuccessAt','lastResultSummary'];
const optional=['isNew','automatic','verification','foundFrom','jobCount','removedAt','migration'];
/** @param {RegisteredSource[]} rows */
export function validateDiscoverySources(rows) {
  if (!Array.isArray(rows) || new Set(rows.map(r => r?.id)).size !== rows.length) throw new Error('invalid_discovery_source');
  if(rows.filter(row=>row && !row.removedAt).length > DISCOVERY_LIMITS.sources) throw Error('discovery_source_capacity');
  for (const row of rows) {
    if (!row || fields.some(key=>!(key in row)) || Object.keys(row).some(key=>![...fields,...optional].includes(key)) ||
      !/^[a-f0-9-]{36}$/.test(row.id) || typeof row.name !== 'string' || !row.name.trim() || row.name.length > 200 ||
      typeof row.enabled !== 'boolean' || (row.automatic||['beisen_api','moka_public','feishu_public'].includes(row.adapterId)?identifyAutomaticSource(row.sourceUrl):detectDiscoverySource(row.sourceUrl)).adapterId !== row.adapterId ||
      (/** @type {const} */(['createdAt','updatedAt'])).some(f => !Number.isFinite(Date.parse(row[f]))) ||
      (/** @type {const} */(['lastRunAt','lastSuccessAt'])).some(f => row[f] !== null && !Number.isFinite(Date.parse(row[f])))) throw new Error('invalid_discovery_source');
    if(row.isNew!==undefined&&typeof row.isNew!=='boolean'||row.automatic!==undefined&&typeof row.automatic!=='boolean'||row.jobCount!==undefined&&(!Number.isSafeInteger(row.jobCount)||row.jobCount<0||row.jobCount>10000))throw Error('invalid_discovery_source');
    if(row.removedAt!==undefined&&row.removedAt!==null&&!Number.isFinite(Date.parse(row.removedAt)))throw Error('invalid_discovery_source');
    if(row.migration!==undefined){
      const m=row.migration;
      if(!m||row.adapterId!=='beisen_api'||typeof m.originalId!=='string'||!/^beisen_api:[a-z0-9-]+$/.test(m.originalId)||
        typeof m.employer!=='string'||!m.employer.trim()||m.employer.length>200||!['tenant','redirect'].includes(m.method)||
        (m.method==='tenant'&&!m.tenantId)||m.tenantId!==null&&!/^[A-Za-z0-9-]{1,80}$/.test(m.tenantId)||
        !Number.isFinite(Date.parse(m.at))||!Array.isArray(m.urls)||!m.urls.length||
        m.urls.some(u=>identifyAutomaticSource(u).adapterId!==row.adapterId)||automaticSourceId({sourceUrl:m.urls[0]})!==m.originalId)throw Error('invalid_discovery_source');
    }
    if(row.foundFrom!==undefined)sourceURL(row.foundFrom);
    if(row.verification!==undefined){const v=row.verification;
      if(!v||Object.keys(v).sort().join()!=='checkedAt,reason,sampleJobs,status'||!['pending','verified','failed'].includes(v.status)||
        v.checkedAt!==null&&!Number.isFinite(Date.parse(v.checkedAt))||v.reason!==null&&(typeof v.reason!=='string'||v.reason.length>200)||!Number.isInteger(v.sampleJobs)||v.sampleJobs<0||v.sampleJobs>5)throw Error('invalid_discovery_source');
    }
    if (row.lastResultSummary !== null && (Object.keys(row.lastResultSummary).sort().join() !== 'duplicate,failed,found,new' ||
      Object.values(row.lastResultSummary).some(n => !Number.isSafeInteger(n) || n < 0 || n > 10000))) throw new Error('invalid_discovery_source');
  }
  return rows;
}
/** @param {string} value @param {string} name */
export function newDiscoverySource(value, name, now = new Date().toISOString(), automatic=false) {
  const { adapterId, sourceUrl } = automatic?identifyAutomaticSource(value):detectDiscoverySource(value);
  return validateDiscoverySources([{ id: randomUUID(), name, sourceUrl, adapterId, enabled: true,
    createdAt: now, updatedAt: now, lastRunAt: null, lastSuccessAt: null, lastResultSummary: null,
    ...(automatic?{automatic:true,verification:{status:'pending',checkedAt:null,reason:null,sampleJobs:0}}:{}) }])[0];
}
