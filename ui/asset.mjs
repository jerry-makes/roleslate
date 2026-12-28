// Development only. The installed application reads its compiled asset directly.
import {createHash} from 'node:crypto';
import {readFile, readdir} from 'node:fs/promises';

async function sourceKey() {
  const files = [
    '../app/wayfinding.mjs',
    '../app/public/appearance-page.mjs', '../app/mail-categories.mjs', '../app/mail-list-policy.mjs', '../app/mail-content-status.mjs', '../app/note-contract.mjs',
    '../app/automation-condition-limits.mjs', '../app/public/job-pool-capacity.mjs',
    '../app/public/workbench-paths.mjs',
    '../app/public/panel-motion.mjs', '../app/public/surface-motion.mjs',
    '../app/public/presentation-values.mjs',
    '../app/public/resume-preview-scale.mjs',
    '../app/public/search-highlight.mjs', '../app/public/automation-schedule.mjs',
    'asset.mjs', 'package.json',
    'package-lock.json', 'vite.config.mjs',
    ...(await readdir(new URL('src/', import.meta.url))).sort().map(name => 'src/' + name),
  ];
  const hash = createHash('sha256');
  const contents = await Promise.all(files.map(name => readFile(new URL(name, import.meta.url))));
  for (const [i, bytes] of contents.entries()) hash.update(files[i]).update('\0').update(bytes);
  return Buffer.from('/* appearance ' + hash.digest('hex') + ' */\n');
}

export async function appearanceBytes(file, rebuild = false) {
  const key = await sourceKey();
  if (!rebuild) {
    try {
      const bytes = await readFile(file);
      if (bytes.subarray(0, key.length).equals(key)) return bytes;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  // Direct Electron launch can bypass npm scripts. Never install dependencies,
  // write a cache or start a development server during a desktop session.
  const {build} = await import('vite');
  const {default: config} = await import('./vite.config.mjs');
  const result = await build({
    ...config, configFile:false, logLevel:'error', build:{...config.build, write:false},
  });
  const files = (Array.isArray(result) ? result : [result]).flatMap(bundle => bundle.output);
  if (files.length !== 1 || files[0].type !== 'chunk' || files[0].fileName !== 'appearance-page.mjs') {
    throw Error('Unexpected appearance chunk. Check the desktop asset allowlist.');
  }
  return Buffer.concat([key, Buffer.from(files[0].code)]);
}
