// @ts-check
import { readFile } from 'node:fs/promises';
import { legacyPageLocation } from './browser-assets.mjs';
import { arrowPalette, pointerSeed } from './public/pointer-palette.mjs';

/** @typedef {ReadonlyMap<string,readonly [string,string]>} BrowserAssets */
/** @typedef {Awaited<ReturnType<typeof import('./browser-assets.mjs').loadBrowserAssets>>} LoadedPages */
/**
 * @typedef {object} BrowserOptions
 * @property {boolean} cacheSessionAssets
 * @property {string|null} [desktopProfileKey]
 * @property {boolean} acceptanceEdition
 * @property {boolean} roadmapTutorial
 * @property {{pointerMode?:string,sidebarMode?:string}|false} roadmapPractice
 * @property {()=>string|null|undefined} [pointerAccent]
 * @property {()=>string|null|undefined} [pointerMode]
 */

/** @type {BrowserAssets} */
const notificationClips = new Map(['cycle','basketball','rope','wave'].map(kind => {
  const filename = 'notification-clip-'+kind+'.mjs';
  return ['/'+filename,['public/'+filename,'text/javascript; charset=utf-8']];
}));

// A fast second press can land in the new document before its blocking
// modules run. Ship the three validated arrows before the first head script;
// keep all other gestures and live theme updates in the normal stylesheet.
/** @param {string|null|undefined} accent @param {string|null|undefined} mode */
function initialPointerStyle(accent,mode) {
  const seed=pointerSeed(typeof accent==='string' && accent.startsWith('#')?'custom':accent,accent,mode);
  const palette=arrowPalette(seed);
  const vars=/** @type {const} */ (['--wb-arrow','--wb-point','--wb-press']).map(k=>k+':'+palette[k]).join(';');
  return '<style>@media screen and (pointer:fine) and (hover:hover) and (forced-colors:none) and (prefers-contrast:no-preference){'
    +'html{'+vars+'}html:active-view-transition,html:has(>head:only-child){cursor:var(--wb-point)}'
    // Before the shell sheet loads, a second release may hit the in-document
    // sidebar logo, which still occupies the future tab's coordinates.
    +':where(#app-sidebar,#workspace-topbar,.local-nav){cursor:var(--wb-arrow)}'
    +':where(#app-sidebar,.local-nav) a[href]{cursor:var(--wb-point)}'
    +':where(#app-sidebar,.local-nav) a[href]:active{cursor:var(--wb-press)}}</style>';
}

// Resource fallback only. API handling and the desktop request guard run in the server.
/**
 * @param {BrowserAssets} assets
 * @param {LoadedPages} pages
 * @param {BrowserOptions} options
 */
export function createBrowserResponse(assets, pages, options) {
  const {assetBytes,archiveDocument,desktopJobsDocument}=pages;
  const {desktopProfileKey,acceptanceEdition,roadmapTutorial,pointerAccent,pointerMode,cacheSessionAssets}=options;
  const roadmapPractice = options.roadmapPractice || undefined;
  /** @param {import('node:http').IncomingMessage} request @param {import('node:http').ServerResponse} response */
  return async function serveResource(request,response) {
    const assetURL = new URL(/** @type {string} */ (request.url), "http://localhost");
    const assetPath = assetURL.pathname;
    const legacyLocation = legacyPageLocation(request.method, assetURL);
    if (legacyLocation !== null) {
      response.writeHead(303, {location:legacyLocation});
      response.end();
      return;
    }
    // PDF.js fetches only bundled CMaps, base fonts and rendering modules.
    const pdfResource=request.method==='GET'?/^\/pdfjs\/(cmaps|standard_fonts|wasm)\/([A-Za-z0-9_-]+\.(?:bcmap|pfb|ttf|wasm|js))$/u.exec(assetPath):null;
    if(pdfResource&&(/** @type {Record<string,string[]>} */ ({cmaps:['.bcmap'],standard_fonts:['.pfb','.ttf'],wasm:['.wasm']}))[pdfResource[1]].some(extension=>pdfResource[2].endsWith(extension))||pdfResource?.[1]==='wasm'&&['openjpeg_nowasm_fallback.js','jbig2_nowasm_fallback.js'].includes(pdfResource[2])){
      try{
        const bytes=await readFile(new URL('../node_modules/pdfjs-dist/'+pdfResource[1]+'/'+pdfResource[2],import.meta.url));
        response.writeHead(200,{'content-type':pdfResource[2].endsWith('.wasm')?'application/wasm':pdfResource[2].endsWith('.js')?'text/javascript; charset=utf-8':'application/octet-stream','cache-control':'private, max-age=3600','x-content-type-options':'nosniff'});
        response.end(bytes);
      }catch{
        response.writeHead(404,{'content-type':'text/plain; charset=utf-8','x-content-type-options':'nosniff'});
        response.end('Not found');
      }
      return;
    }
    const clipAsset = notificationClips.get(assetPath);
    const asset = request.method === "GET" ? assets.get(assetPath) ?? clipAsset : null;
    if (!asset) {
      response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      response.end("Not found");
      return;
    }
    try {
      const baseContents = clipAsset ? await readFile(new URL(clipAsset[0], import.meta.url)) :
        assetPath==='/my-jobs'&&desktopProfileKey?desktopJobsDocument:
        assetPath==='/profile'&&assetURL.searchParams.get('view')==='archive'?archiveDocument:assetBytes.get(assetPath);
      /** @type {Buffer | string | undefined} */
      let contents = baseContents;
      if(asset[1].startsWith('text/html;')&&(acceptanceEdition||roadmapTutorial)){
        contents=/** @type {Buffer} */ (baseContents).toString('utf8');
        if(acceptanceEdition)contents=contents.replace(/<html(?=[\s>])/i,'<html data-acceptance-edition');
        if(roadmapTutorial)contents=contents
          .replace(/<html(?=[\s>])/i,'<html data-acceptance-roadmap'+(roadmapPractice?' data-roadmap-practice':'')
            +(roadmapPractice?.pointerMode==='system'?' data-pointer-mode="system"':'')
            +(roadmapPractice?.sidebarMode==='areas'?' data-roadmap-areas':''))
          .replace(/<head>/i,'<head><link rel="stylesheet" href="/roadmap-tour.css"><script src="/roadmap-entry.js"></script>');
        if(pointerAccent&&contents.includes('src="/session-navigation.mjs"')){
          contents=contents.replace('<head>',()=>'<head>'+initialPointerStyle(pointerAccent(),pointerMode?.()));
        }
      }
      // This map holds shipped files frozen at startup. Desktop uses a process-local memory partition.
      const cached = cacheSessionAssets && (asset[1].startsWith('text/javascript;') || asset[1].startsWith('text/css;'));
      response.writeHead(200, { "content-type": asset[1], "cache-control": cached ? "private, max-age=3600" : "no-store", "x-content-type-options": "nosniff" });
      response.end(contents);
    } catch {
      response.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      response.end("Unable to load page");
    }
  };
}
