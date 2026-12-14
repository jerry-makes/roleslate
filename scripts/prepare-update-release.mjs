import { createReadStream } from 'node:fs';
import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { copyFile, lstat, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join, resolve } from 'node:path';
import packageMetadata from '../package.json' with {type:'json'};
import { compareVersions, validateRelease, verifiedManifest } from '../desktop/desktop-updates.mjs';
import { publishedReleaseNotes } from '../app/public/release-notes.mjs';

const [directory, source, version, notes = ''] = process.argv.slice(2);
const path = resolve(directory || '.');
if (process.platform === 'win32' && !/^[d-z]:\\/i.test(path)) throw Error('use_non_c_drive');
const privateKey = createPrivateKey(process.env.WORKBENCH_UPDATE_SIGNING_KEY || '');
delete process.env.WORKBENCH_UPDATE_SIGNING_KEY;
if (privateKey.asymmetricKeyType !== 'ed25519') throw Error('invalid_signing_key');
if (!source || !version) throw Error('usage: node scripts/prepare-update-release.mjs <D-drive-release-directory> <NSIS-setup.exe> <version> [notes]');
const info = await lstat(source);
if (!info.isFile() || !source.toLowerCase().endsWith('.exe')) throw Error('invalid_installer');
const hash = createHash('sha256');
for await (const chunk of createReadStream(source)) hash.update(chunk);
const recorded = publishedReleaseNotes.find(item => item.version === version);
if (recorded && notes && notes !== recorded.notes) throw Error('release_notes_conflict');
const release = validateRelease({
  app: 'local.career.workbench', platform: 'win-x64', version,
  file: 'workbench-' + version + '-win-x64.exe', size: info.size, sha256: hash.digest('hex'),
  notes: recorded?.notes ?? notes,
  publishedAt: recorded?.publishedAt ?? new Date().toISOString().slice(0,10),
});
if (release.version !== packageMetadata.version || !/^0\.4\.[1-9]\d*$/.test(release.version)) throw Error('release_version_must_match_package');
const previous = await readFile(join(path,'latest.json'),'utf8').catch(error => { if(error.code !== 'ENOENT') throw error; return null; });
const oldVersion = previous ? verifiedManifest(JSON.parse(previous), createPublicKey(privateKey).export({type:'spki',format:'pem'})).version : '0.4.0';
if (!/^0\.4\.\d+$/.test(oldVersion) || compareVersions(release.version, oldVersion) <= 0 || Number(release.version.split('.')[2]) !== Number(oldVersion.split('.')[2]) + 1) throw Error('release_version_must_increase_by_one');
const original = Buffer.from(JSON.stringify(release));
await mkdir(path, { recursive: true });
await copyFile(source, join(path, release.file), constants.COPYFILE_EXCL);
const temp = join(path, '.manifest-' + process.pid + '.tmp');
try {
  await writeFile(temp, JSON.stringify({ payload: original.toString('base64'), signature: sign(null, original, privateKey).toString('base64') }), { flag: 'wx' });
  await rename(temp, join(path, 'latest.json'));
} finally { await unlink(temp).catch(() => {}); }
console.log('Prepared signed update ' + version);
