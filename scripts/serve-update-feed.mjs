import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { lstat, realpath } from 'node:fs/promises';
import { resolve, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

export function createFeedServer({ directory, token }) {
  if (!/^[a-f0-9]{48}$/.test(token)) throw Error('invalid_feed_token');
  return createServer(async (req, res) => {
    const fail = status => { res.writeHead(status, { 'Cache-Control': 'no-store' }); res.end(); };
    try {
      const prefix = '/updates/' + token + '/';
      if (!req.url?.startsWith(prefix)) return fail(404);
      const file = req.url.slice(prefix.length);
      if (!/^(?:latest\.json|workbench-[\da-zA-Z.-]{1,64}-win-x64\.exe)$/.test(file)) return fail(404);
      if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405);
      const root = await realpath(directory);
      const path = join(root, file);
      const info = await lstat(path);
      if (!info.isFile() || info.isSymbolicLink() || dirname(await realpath(path)) !== root) return fail(404);
      res.writeHead(200, {
        'Content-Type': file === 'latest.json' ? 'application/json' : 'application/octet-stream',
        'Content-Length': info.size, 'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      });
      if (req.method === 'HEAD') return res.end();
      const stream = createReadStream(path);
      stream.on('error', () => res.destroy());
      res.on('close', () => stream.destroy());
      stream.pipe(res);
    } catch { if (!res.headersSent) fail(404); else res.destroy(); }
  });
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [directory, token] = process.argv.slice(2);
  const path = resolve(directory || '.');
  if (process.platform === 'win32' && !/^[d-z]:\\/i.test(path)) throw Error('use_non_c_drive');
  const server = createFeedServer({ directory: path, token });
  server.listen(47681, '127.0.0.1', () => console.log('Update feed ready on 127.0.0.1:47681'));
}
