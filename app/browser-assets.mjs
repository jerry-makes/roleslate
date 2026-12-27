// @ts-check
import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {shellDocument} from './shell-document.mjs';

/**
 * @param {string} route
 * @param {string} file
 * @returns {Promise<Buffer>}
 */
async function readAsset(route, file) {
  const url = new URL(file, import.meta.url);
  if (route === '/appearance-page.mjs' && existsSync(new URL('../ui/asset.mjs', import.meta.url))) {
    const {appearanceBytes} = await import('../ui/asset.mjs');
    return appearanceBytes(url);
  }
  return readFile(url);
}

// Freeze a single asset set for the process, including the two initial tab variants.
/** @param {ReadonlyMap<string, readonly [string, string]>} assets */
export async function loadBrowserAssets(assets) {
  /** @type {Buffer|undefined} */
  let archiveDocument, desktopJobsDocument;
  const entries = await Promise.all([...assets].map(/** @returns {Promise<[string, Buffer]>} */ async ([route, [file, type]]) => {
    const bytes = await readAsset(route, file);
    if (route === '/my-jobs') {
      // The desktop follow-up editor already owns its profile context.
      const html = bytes.toString('utf8').replace('<script type="module" src="/profile-client.mjs"></script>', '');
      desktopJobsDocument = Buffer.from(shellDocument(html, route));
    }
    if (route === '/profile') {
      archiveDocument = Buffer.from(shellDocument(bytes.toString('utf8'), route, {archive:true}));
    }
    const content = type.startsWith('text/html') && route !== '/preparation/print'
      ? Buffer.from(shellDocument(bytes.toString('utf8'), route)) : bytes;
    return [route, content];
  }));
  return {archiveDocument, desktopJobsDocument, assetBytes:new Map(entries)};
}

// Legacy bookmark parameters use different empty-value rules on each page.
// Only copy the original fields in their original order. In particular, an
// empty application id suppresses the older application parameter.
/**
 * @param {string|undefined} method
 * @param {URL} url
 * @returns {string|null}
 */
export function legacyPageLocation(method, url) {
  if (method !== 'GET') return null;
  const source = url.searchParams;
  switch (url.pathname) {
    case '/applications': {
      const fields = new URLSearchParams();
      const id = source.get('id') ?? source.get('application');
      if (id) fields.set('application', id);
      for (const key of ['job','opportunity']) {
        const value = source.get(key);
        if (value) fields.set(key, value);
      }
      if (!fields.size) return '/my-jobs';
      fields.set('panel', 'records');
      return '/my-jobs?' + fields;
    }
    case '/jobs': {
      const fields = new URLSearchParams();
      for (const key of ['q', 'province', 'city', 'page', 'role']) {
        const value = source.get(key);
        if (value !== null) fields.set(key, value);
      }
      return fields.size ? '/opportunities?' + fields : '/opportunities';
    }
    case '/workspace': {
      const job = source.get('job');
      return job === null ? '/my-jobs' : '/my-jobs?' + new URLSearchParams({job, panel:'analysis'});
    }
    case '/job-search': return '/opportunities#match';
    case '/personal-profile': return '/profile?panel=personal';
    default: return null;
  }
}
