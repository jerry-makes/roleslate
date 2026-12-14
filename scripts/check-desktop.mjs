import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
const files = readdirSync('desktop').filter(name => /\.(mjs|cjs)$/.test(name));
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', join('desktop', file)], { stdio: 'inherit', windowsHide: true });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
console.log(`Desktop syntax: ${files.length}/${files.length} PASS`);
