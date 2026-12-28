import assert from 'node:assert/strict';
import test from 'node:test';
import {generateKeyPairSync, sign, createHash} from 'node:crypto';
import {mkdir, mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {createDesktopUpdates} from './desktop-updates.mjs';

const root = 'https://github.com/jerry-makes/roleslate/releases/';
const cdn = 'https://release-assets.githubusercontent.com/github-production-release-asset/1496705492/';
const feed = root + 'latest/download/';

async function exercise(t, status = 200, intercept) {
  const directory = /^c:/i.test(tmpdir()) ? fileURLToPath(new URL('../.scratch/', import.meta.url)) : tmpdir();
  await mkdir(directory, {recursive:true});
  const dir = await mkdtemp(join(directory, 'roleslate-feed-'));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const keys = generateKeyPairSync('ed25519');
  const bytes = Buffer.from('offline update fixture');
  const file = 'workbench-1.0.1-win-x64.exe';
  const payload = Buffer.from(JSON.stringify({
    app:'local.career.workbench', platform:'win-x64', version:'1.0.1', file,
    sha256:createHash('sha256').update(bytes).digest('hex'), size:bytes.length, notes:''
  }));
  const manifest = JSON.stringify({
    payload:payload.toString('base64'), signature:sign(null, payload, keys.privateKey).toString('base64')
  });
  const calls = [];
  const client = createDesktopUpdates({
    config:{feed, cacheDirectory:dir, publicKey:keys.publicKey.export({type:'spki',format:'pem'})},
    currentVersion:'1.0.0', enabled:true,
    async fetchImpl(url, options) {
      const name = url.pathname.split('/').pop();
      calls.push([url.href, options.credentials, options.redirect, options.referrerPolicy]);
      const response = intercept?.(url, options, calls.length);
      if (response) return response;
      if (status !== 200) return new Response(null, {status});
      if (url.href === feed + name) return Response.redirect(root + 'download/v1.0.1/' + name);
      if (url.href === root + 'download/v1.0.1/' + name) return Response.redirect(cdn + name);
      if (url.href === cdn + name) return new Response(name === file ? bytes : manifest);
      throw Error('unexpected fixture URL');
    }
  });
  assert.equal(client.snapshot().available, true);
  return {bytes, client, calls, file};
}

test('desktop checks and stages both release assets through the approved channel without logging in', async t => {
  const {bytes, client, calls, file} = await exercise(t);
  assert.equal((await client.check()).phase, 'available');
  assert.equal(calls.length, 3);
  assert.equal((await client.download()).phase, 'ready');
  assert.deepEqual(await readFile(await client.installer()), bytes);
  assert.deepEqual(calls, ['latest.json', file].flatMap(name =>
    [feed, root + 'download/v1.0.1/', cdn].map(prefix => [prefix + name, 'omit', 'manual', 'no-referrer'])
  ));
});

test('an unavailable feed never reports an up-to-date installation', async t => {
  for (const status of [401,403,404]) {
    const {client,calls} = await exercise(t,status);
    const state = await client.check();
    assert.equal(state.phase, 'offline');
    assert.match(state.message, /GitHub/);
    assert.equal(await client.installer(), undefined);
    assert.equal(calls.length, 1);
  }
});

test('no configured channel keeps the update service unavailable', async () => {
  const client = createDesktopUpdates({config:null, enabled:true, currentVersion:'1.0.0'});
  assert.equal((await client.check()).available, false);
  assert.equal((await client.download()).phase, 'idle');
});

function networkError(code) {
  return new TypeError('fetch failed', {cause: Object.assign(new Error('socket'), {code})});
}

test('same-site manifest redirect can reuse the previous connection before opening another', async t => {
  let busy = false;
  const {client, calls} = await exercise(t, 200, (url, options, number) => {
    if (number === 1) {
      busy = true;
      setImmediate(() => { busy = false; });
    } else if (number === 2) assert.equal(busy, false);
  });
  assert.equal((await client.check()).phase, 'available');
  assert.equal(calls.length, 3);
});

test('one transient failure retries only the interrupted metadata hop under the same deadline', async t => {
  for (const [hop, code] of [[1, 'UND_ERR_CONNECT_TIMEOUT'], [2, 'ECONNRESET'], [3, 'UND_ERR_SOCKET']]) {
    const deadlines = new Set();
    const {client, calls} = await exercise(t, 200, (url, options, number) => {
      deadlines.add(options.signal);
      if (number === hop) throw networkError(code);
    });
    const state = await client.check();
    assert.equal(state.phase, 'available');
    assert.equal(state.message, undefined);
    assert.equal(calls.length, 4);
    assert.deepEqual(calls[hop], calls[hop-1]);
    assert.deepEqual(calls[hop].slice(1), ['omit','manual','no-referrer']);
    assert.equal(deadlines.size, 1);
    assert.ok([...deadlines][0] instanceof AbortSignal);
  }
});

test('one retry across all hops, then a useful error that clears on manual retry', async t => {
  const {client, calls} = await exercise(t, 200, (url, options, number) => {
    if (number === 2 || number === 4) throw networkError('ECONNRESET');
  });
  const first = await client.check();
  assert.equal(first.phase, 'offline');
  assert.match(first.message, /连接中断/);
  assert.equal(calls.length, 4);
  assert.equal(await client.installer(), undefined);
  const next = await client.check();
  assert.equal(next.phase, 'available');
  assert.equal(next.message, undefined);
  assert.equal(calls.length, 7);
});

test('report timeout, resolution and service errors without retrying HTTP, TLS or invalid redirects', async t => {
  for (const [fault, message, count] of [
    [networkError('UND_ERR_CONNECT_TIMEOUT'), /超时/, 2],
    [new DOMException('deadline', 'TimeoutError'), /超时/, 1],
    [networkError('ENOTFOUND'), /解析/, 1],
    [new Response(null,{status:502}), /502/, 1],
    [new Response(null,{status:429}), /稍后/, 1],
    [networkError('CERT_HAS_EXPIRED'), null, 1],
    [Response.redirect('https://github.com/another/project/releases/download/v1.0.1/latest.json'), null, 1],
    [new DOMException('cancelled','AbortError'), null, 1],
  ]) {
    const {client, calls} = await exercise(t, 200, () => {
      if (fault instanceof Response) return fault;
      throw fault;
    });
    const state = await client.check();
    assert.equal(state.phase, 'offline');
    if (message) assert.match(state.message, message);
    assert.equal(calls.length, count);
  }
});

test('manifest recovery cannot retry a bad signature or a broken installer transfer', async t => {
  const invalid = await exercise(t, 200, () => Response.json({payload:'invalid', signature:''}));
  assert.equal((await invalid.client.check()).phase, 'untrusted');
  assert.equal(invalid.calls.length, 1);
  const {client, calls} = await exercise(t, 200, url => {
    if (url.pathname.endsWith('.exe')) throw networkError('ECONNRESET');
  });
  assert.equal((await client.check()).phase, 'available');
  assert.equal((await client.download()).phase, 'download_failed');
  assert.equal(calls.length, 4);
  assert.equal(await client.installer(), undefined);
});
