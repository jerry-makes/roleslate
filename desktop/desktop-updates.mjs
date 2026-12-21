import { createHash, createPublicKey, verify } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { atomicJson, readJson } from './settings.mjs';
import { mkdir, mkdtemp, rm, lstat } from 'node:fs/promises';
import { join, isAbsolute, resolve, basename } from 'node:path';
import { Transform } from 'node:stream';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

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
  if (!response.ok || !response.body) { await response.body?.cancel(); throw Error('feed_unavailable'); }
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
const githubFeed = 'https://github.com/jerry-makes/job-search-workbench/releases/latest/download/';
async function githubAsset(fetchImpl, asset, options) {
  let url = new URL(asset, githubFeed);
  for (let hop = 0; hop <= 3; hop++) {
    const response = await fetchImpl(url, { ...options, redirect: 'manual', credentials: 'omit', referrerPolicy: 'no-referrer' });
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
    const versionPath = '/jerry-makes/job-search-workbench/releases/download/';
    const [tag, name, ...extra] = next.pathname.slice(versionPath.length).split('/');
    const versioned = next.hostname === 'github.com' && next.pathname.startsWith(versionPath)
      && /^v[0-9]+[.][0-9]+[.][0-9]+$/.test(tag) && name === asset && !extra.length && !next.search;
    const cdn = next.hostname === 'release-assets.githubusercontent.com'
      && next.pathname.startsWith('/github-production-release-asset/1496705492/');
    if (!versioned && !cdn) throw Error('feed_unavailable');
    url = next;
  }
}

export function createDesktopUpdates({ config, currentVersion, enabled, fetchImpl = fetch }) {
  let transferController;
  let base, phase = 'idle', release, releaseNote, folder, filePath, received = 0;
  try {
    base = new URL(config.feed);
    if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash ||
        !base.pathname.endsWith('/') || !config.publicKey || !isAbsolute(config.cacheDirectory) ||
        /^[cC]:/.test(resolve(config.cacheDirectory))) base = undefined;
  } catch { base = undefined; }
  const available = !!(enabled && base);
  let githubUnavailable = false;
  const request = (asset, options) => base.href === githubFeed
    ? githubAsset(fetchImpl, asset, options)
    : fetchImpl(new URL(asset, base), { ...options, redirect: 'error' });
  // Only resolve a stored cache hint after verifying the manifest from the
  // active channel. Never trust a stored path, cached hash or old ready flag.
  const indexFile = () => join(config.cacheDirectory, 'verified-download-v1.json');
  async function reusableDownload() {
    const hint = await readJson(indexFile(), null);
    if (hint?.sha256 !== release.sha256 || typeof hint.folder !== 'string' ||
        !/^download-[A-Za-z0-9]{6}$/.test(hint.folder)) return;
    const dir = join(config.cacheDirectory, hint.folder);
    const path = join(dir, release.file);
    if (!(await lstat(dir)).isDirectory() || !(await lstat(path)).isFile()) return;
    if (await fileMatches(path, release)) return path;
  }
  const clearStaged = async () => {
    if (folder) await rm(folder, { recursive: true, force: true }).catch(() => {});
    folder = filePath = undefined;
  };
  const snapshot = () => ({ available, phase, received, version: release?.version, notes: release?.notes, size: release?.size, releaseNote,
    ...(githubUnavailable ? {message: '无法匿名访问 GitHub 更新。仓库可能尚未公开，或版本附件尚不可用。请稍后重试。'} : {}) });
  const canCheck = () => available && !['checking', 'downloading', 'installing'].includes(phase);
  async function check() {
    if (!canCheck()) return snapshot();
    githubUnavailable = false;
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
        filePath = await reusableDownload().catch(() => undefined);
        if (filePath) received = release.size;
        phase = filePath ? 'ready' : 'available';
      }
    } catch (error) {
      githubUnavailable = error.message === 'github_unavailable';
      phase = error.message === 'invalid_release' || error instanceof SyntaxError ? 'untrusted' : 'offline';
    }
    return snapshot();
  }
  async function download() {
    if (!available || phase !== 'available') return snapshot();
    phase = 'downloading'; received = 0;
    const hash = createHash('sha256');
    const controller = new AbortController();
    transferController = controller;
    let timer;
    const heartbeat = () => { clearTimeout(timer); timer = setTimeout(() => controller.abort(), 20_000); };
    try {
      await mkdir(config.cacheDirectory, { recursive: true });
      folder = await mkdtemp(join(config.cacheDirectory, 'download-'));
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
      githubUnavailable = error.message === 'github_unavailable';
      await clearStaged();
      if (controller.signal.reason === 'auto_download_off') {
        received = 0; phase = 'available';
      } else phase = error.message === 'invalid_release' ? 'untrusted' : 'download_failed';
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
