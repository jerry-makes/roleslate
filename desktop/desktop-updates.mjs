import { createHash, createPublicKey, verify } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { atomicJson, readJson } from './settings.mjs';
import { mkdir, mkdtemp, rm, lstat } from 'node:fs/promises';
import { join, isAbsolute, resolve, basename } from 'node:path';
import { Transform } from 'node:stream';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setImmediate as nextTurn } from 'node:timers/promises';

const limit = 512 * 1024 * 1024;
const maxManifest = 32 * 1024;
const versionPattern = /^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})(?:-([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;
const installerName = version => 'workbench-' + version + '-win-x64.exe';

function parseVersion(value) {
  const parts = typeof value === 'string' && value.length <= 64 && versionPattern.exec(value);
  if (!parts) throw Error('invalid_release');
  const pre = parts[4]?.split('.');
  if (pre?.some(part => /^0\d+$/.test(part))) throw Error('invalid_release');
  return { core: parts.slice(1, 4).map(Number), pre };
}
export function compareVersions(a, b) {
  a = parseVersion(a); b = parseVersion(b);
  for (let i = 0; i < 3; i++) if (a.core[i] !== b.core[i]) return Math.sign(a.core[i] - b.core[i]);
  if (!a.pre || !b.pre) return Number(!a.pre) - Number(!b.pre);
  for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i++) {
    const x = a.pre[i], y = b.pre[i];
    if (x === y) continue;
    if (x === undefined || y === undefined) return x === undefined ? -1 : 1;
    const xn = /^\d+$/.test(x), yn = /^\d+$/.test(y);
    if (xn && yn && x.length !== y.length) return Math.sign(x.length - y.length);
    if (xn !== yn) return xn ? -1 : 1;
    return x < y ? -1 : 1;
  }
  return 0;
}

function isReleaseDate(date){
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;
  const time=new Date(date+'T00:00:00.000Z');
  return Number.isFinite(time.getTime())&&time.toISOString().startsWith(date);
}
export function validateRelease(data) {
  if (!data || data.app !== 'local.career.workbench' || data.platform !== 'win-x64') throw Error('invalid_release');
  parseVersion(data.version);
  if (data.file !== installerName(data.version) || !/^[a-f0-9]{64}$/.test(data.sha256) ||
      !Number.isSafeInteger(data.size) || data.size < 1 || data.size > limit ||
      typeof data.notes !== 'string' || data.notes.length > 1800 ||
      data.publishedAt !== undefined && !isReleaseDate(data.publishedAt)) throw Error('invalid_release');
  return data;
}
async function document(response) {
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw Object.assign(Error('feed_unavailable'), {status: response.status});
  }
  const chunks = []; let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > maxManifest) throw Error('invalid_release');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export function verifiedManifest(envelope, publicKey) {
  const key = createPublicKey(publicKey);
  if (key.asymmetricKeyType !== 'ed25519' || typeof envelope.payload !== 'string' ||
      typeof envelope.signature !== 'string' || envelope.signature.length !== 88) throw Error('invalid_release');
  const payload = Buffer.from(envelope.payload, 'base64');
  if (!verify(null, payload, key, Buffer.from(envelope.signature, 'base64'))) throw Error('invalid_release');
  return validateRelease(JSON.parse(payload.toString('utf8')));
}

async function fileMatches(filePath, release) {
  const digest = createHash('sha256');
  let size = 0;
  for await (const chunk of createReadStream(filePath)) {
    size += chunk.length;
    if (size > release.size) return false;
    digest.update(chunk);
  }
  return size === release.size && digest.digest('hex') === release.sha256;
}

// GitHub redirects anonymous release assets through a versioned URL to its CDN.
// Other feeds keep their original, non-redirecting fetch policy.
const githubFeed = 'https://github.com/jerry-makes/roleslate/releases/latest/download/';
const githubUnavailable = '无法匿名访问 GitHub 更新。仓库可能尚未公开，或版本附件尚不可用。请稍后重试。';
/** @param {unknown} error */
function networkCode(error) {
  const failure = /** @type {{cause?: {code?: string}, code?: string}} */ (error);
  return failure?.cause?.code ?? failure?.code;
}
/** @param {unknown} error */
function githubCheckMessage(error) {
  const failure = /** @type {Error & {status?:number}} */ (error);
  if (failure.message === 'github_unavailable') return githubUnavailable;
  if (failure.status === 429) return '更新请求过于频繁，请稍后重试。';
  if (failure.status && failure.status >= 500) return '更新服务返回错误（' + failure.status + '），请稍后重试。';
  const code = networkCode(error);
  if (failure.name === 'TimeoutError' || code === 'UND_ERR_CONNECT_TIMEOUT' || code === 'ETIMEDOUT')
    return '检查更新超时，请检查网络后重试。';
  if (code === 'ECONNRESET' || code === 'UND_ERR_SOCKET') return '获取更新清单时连接中断，请重试。';
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return '无法解析更新地址，请检查网络后重试。';
}

async function githubAsset(fetchImpl, asset, options) {
  let url = new URL(asset, githubFeed);
  const metadata = asset === 'latest.json';
  let retried = false;
  const send = () => fetchImpl(url, { ...options, redirect: 'manual', credentials: 'omit', referrerPolicy: 'no-referrer' });
  for (let hop = 0; hop <= 3; hop++) {
    let response;
    try {
      response = await send();
    } catch (error) {
      // Only a pre-response transport failure of the manifest GET can be retried.
      // Keep the validated URL and the original deadline across all hops.
      const code = networkCode(error);
      if (!metadata || retried || options.signal?.aborted ||
          (code !== 'ECONNRESET' && code !== 'UND_ERR_SOCKET' && code !== 'UND_ERR_CONNECT_TIMEOUT')) throw error;
      retried = true;
      response = await send();
    }
    if ([401, 403, 404].includes(response.status)) {
      await response.body?.cancel();
      throw Error('github_unavailable');
    }
    if (![301, 302, 303, 307, 308].includes(response.status)) return response;
    await response.body?.cancel();
    const location = response.headers.get('location');
    if (!location || hop === 3) throw Error('feed_unavailable');
    const next = new URL(location, url);
    if (next.protocol !== 'https:' || next.username || next.password || next.port || next.hash)
      throw Error('feed_unavailable');
    const versionPath = '/jerry-makes/roleslate/releases/download/';
    const [tag, name, ...extra] = next.pathname.slice(versionPath.length).split('/');
    const versioned = next.hostname === 'github.com' && next.pathname.startsWith(versionPath)
      && /^v[0-9]+[.][0-9]+[.][0-9]+$/.test(tag) && name === asset && !extra.length && !next.search;
    const cdn = next.hostname === 'release-assets.githubusercontent.com'
      && next.pathname.startsWith('/github-production-release-asset/1496705492/');
    if (!versioned && !cdn) throw Error('feed_unavailable');
    // Undici releases the previous socket after the redirect callbacks finish.
    // Give it a chance to reuse GitHub's connection for the versioned manifest.
    if (metadata && versioned && next.origin === url.origin) await nextTurn();
    url = next;
  }
}

export function createDesktopUpdates({ config, currentVersion, enabled, fetchImpl = fetch, fallbackRoot }) {
  let transferController;
  let base, phase = 'idle', release, releaseNote, folder, filePath, received = 0;
  try {
    base = new URL(config.feed);
    if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash ||
        !base.pathname.endsWith('/') || !config.publicKey || !isAbsolute(config.cacheDirectory) ||
        /^[cC]:/.test(resolve(config.cacheDirectory))) base = undefined;
  } catch { base = undefined; }
  const available = !!(enabled && base);
  /** @type {string|undefined} */ let message;
  const request = (asset, options) => base.href === githubFeed
    ? githubAsset(fetchImpl, asset, options)
    : fetchImpl(new URL(asset, base), { ...options, redirect: 'error' });
  // Only resolve a stored cache hint after verifying the manifest from the
  // active channel. Never trust a stored path, cached hash or old ready flag.
  // Only the main process supplies this application-private fallback. Nothing
  // in the feed or on-disk hint is allowed to select a cache directory.
  const fallback = fallbackRoot && isAbsolute(fallbackRoot) && !/^[\\/]{2}/.test(fallbackRoot)
    ? join(fallbackRoot, 'updates', 'verified') : undefined;
  let cache = config?.cacheDirectory;
  const indexFile = () => join(cache, 'verified-download-v1.json');
  /** @param {string} root */
  async function stage(root) {
    await mkdir(root, {recursive:true});
    if (!(await lstat(root)).isDirectory()) throw Error('cache_unavailable');
    const tmp = await mkdtemp(join(root, 'download-'));
    cache = root;
    return tmp;
  }
  // This helper runs exclusively from check() after a validated newer
  // release was assigned. Other checks cannot start during the read.
  async function reusableDownload() {
    const hint = await readJson(indexFile(), null);
    if (hint?.sha256 !== release.sha256 || typeof hint.folder !== 'string' ||
        !/^download-[A-Za-z0-9]{6}$/.test(hint.folder)) return;
    if (!(await lstat(cache)).isDirectory()) return;
    const dir = join(cache, hint.folder);
    const path = join(dir, release.file);
    if (!(await lstat(dir)).isDirectory() || !(await lstat(path)).isFile()) return;
    if (await fileMatches(path, release)) return path;
  }
  const clearStaged = async () => {
    if (folder) await rm(folder, { recursive: true, force: true }).catch(() => {});
    folder = filePath = undefined;
  };
  const snapshot = () => ({ available, phase, received, version: release?.version, notes: release?.notes, size: release?.size, releaseNote,
    ...(message ? {message} : {}) });
  const canCheck = () => available && !['checking', 'downloading', 'installing'].includes(phase);
  async function check() {
    if (!canCheck()) return snapshot();
    message = undefined;
    phase = 'checking'; release = releaseNote = undefined; received = 0;
    await clearStaged();
    try {
      const metadata = await document(await request('latest.json', {
        cache: 'no-store', signal: AbortSignal.timeout(12_000),
      }));
      release = verifiedManifest(metadata, config.publicKey);
      releaseNote = {version:release.version,notes:release.notes,publishedAt:release.publishedAt};
      if (compareVersions(release.version, currentVersion) <= 0) {
        phase = 'current'; release = undefined;
      } else {
        cache = config.cacheDirectory;
        filePath = await reusableDownload().catch(() => undefined);
        if (!filePath && fallback && fallback !== cache) {
          cache = fallback;
          filePath = await reusableDownload().catch(() => undefined);
          if (!filePath) cache = config.cacheDirectory;
        }
        if (filePath) received = release.size;
        phase = filePath ? 'ready' : 'available';
      }
    } catch (error) {
      phase = error.message === 'invalid_release' || error instanceof SyntaxError ? 'untrusted' : 'offline';
      if (phase === 'offline' && base?.href === githubFeed) message = githubCheckMessage(error);
    }
    return snapshot();
  }
  async function download() {
    if (!available || !release || (phase !== 'available' && phase !== 'download_failed')) return snapshot();
    message = undefined;
    phase = 'downloading'; received = 0;
    const hash = createHash('sha256');
    const controller = new AbortController();
    transferController = controller;
    let timer;
    const heartbeat = () => { clearTimeout(timer); timer = setTimeout(() => controller.abort(), 20_000); };
    try {
      try { folder = await stage(cache); }
      catch (error) {
        controller.signal.throwIfAborted();
        if (!fallback || fallback === cache) throw error;
        folder = await stage(fallback);
      }
      filePath = join(folder, release.file);
      controller.signal.throwIfAborted();
      heartbeat();
      const response = await request(release.file, { signal: controller.signal });
      if (!response.ok || !response.body) { await response.body?.cancel(); throw Error('feed_unavailable'); }
      const count = new Transform({ transform(chunk, encoding, done) {
        received += chunk.length;
        if (received > release.size) return done(Error('invalid_release'));
        heartbeat(); hash.update(chunk); done(null, chunk);
      } });
      await pipeline(Readable.fromWeb(response.body), count, createWriteStream(filePath, { flags: 'wx' }), { signal: controller.signal });
      if (received !== release.size || hash.digest('hex') !== release.sha256) throw Error('invalid_release');
      controller.signal.throwIfAborted();
      // Only this transfer's private staging directory may be removed on failure.
      const hint = { folder: basename(folder), sha256: release.sha256 };
      folder = undefined;
      await atomicJson(indexFile(), hint).catch(() => {});
      phase = 'ready';
    } catch (error) {
      const staged = !!folder;
      message = error.message === 'github_unavailable' ? githubUnavailable : undefined;
      await clearStaged();
      if (controller.signal.reason === 'auto_download_off') {
        received = 0; phase = 'available';
      } else {
        phase = error.message === 'invalid_release' ? 'untrusted' : 'download_failed';
        if (phase === 'download_failed') {
          received = 0;
          const code = error.code ?? '';
          if (!staged || ['EACCES','EPERM','EROFS','ENOENT','ENOTDIR','EBUSY'].includes(code))
            message = '无法写入更新缓存，请检查可用空间和写入权限后重试。';
          if (code === 'ENOSPC' || code === 'EDQUOT') message = '更新缓存的可用空间不足，请释放空间后重试。';
          message ??= controller.signal.aborted ? '下载长时间没有进度，请检查网络后重试。'
            : '下载中断，请检查网络连接。重试将重新下载并校验。';
        }
      }
    } finally { clearTimeout(timer); transferController = undefined; }
    return snapshot();
  }
  async function installer() {
    if (!available || phase !== 'ready' || !filePath) return undefined;
    phase = 'installing';
    if (!await fileMatches(filePath, release).catch(() => false)) {
      await clearStaged(); phase = 'untrusted'; return undefined;
    }
    return filePath;
  }
  return { snapshot, check, download, installer, cancelDownload: () => transferController?.abort('auto_download_off'), cancelInstall: () => { if (phase === 'installing') phase = 'ready'; } };
}

export const automaticNsisArguments = Object.freeze(['/S','--updated','--force-run']);

// An explicit update click authorizes this download and this restart only.
export function createUpdateHandoff({updates,isBusy,requestQuit,onCancel=()=>{},schedule=fn=>setTimeout(fn,50)}){
  let running=false,pending,message;
  const snapshot=()=>({...updates.snapshot(),...(message?{message}:{})});
  const cancel=(reason='已暂停安装。完成手上的操作后可继续安装。')=>{
    if(!pending)return;
    pending=undefined;updates.cancelInstall();message=reason;onCancel();
  };
  async function apply(){
    if(running||pending)return snapshot();
    running=true;message=undefined;
    try{
      if(updates.snapshot().phase==='available')await updates.download();
      if(updates.snapshot().phase!=='ready')return snapshot();
      if(isBusy()){message='更新已下载，当前操作完成后可继续安装。';return snapshot()}
      const file=await updates.installer();
      if(!file)return snapshot();
      pending=file;
      schedule(()=>{
        if(!pending)return;
        if(isBusy())cancel('更新已下载，当前操作完成后可继续安装。');
        else requestQuit();
      });
      return snapshot();
    }finally{running=false}
  }
  return {snapshot,apply,cancel,pending:()=>!!pending,take(){const file=pending;pending=undefined;return file}};
}
