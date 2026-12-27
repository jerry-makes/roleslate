import {mkdir, writeFile, rename} from 'node:fs/promises';
import {appearanceBytes} from './asset.mjs';

const directory = new URL('../app/public/build/', import.meta.url);
const target = new URL('appearance-page.mjs', directory);
const bytes = await appearanceBytes(target, true);
await mkdir(directory, {recursive:true});
const temporary = new URL('appearance-page.' + process.pid + '.tmp', directory);
await writeFile(temporary, bytes, {flag:'wx'});
await rename(temporary, target);
console.log('Built appearance-page.mjs (' + bytes.length + ' bytes)');
