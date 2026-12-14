import { listPackage, statFile } from '@electron/asar';
import { readdir, stat, mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
const stage = process.argv[2] ?? 'before';
if (!['before','after'].includes(stage)) throw new Error('Use before or after');
const root = resolve('.local/desktop-dist/win-unpacked'), archive = join(root,'resources/app.asar');
const archived = listPackage(archive).flatMap(name => { try { const item = statFile(archive,name.slice(1)); return typeof item.size === 'number' ? [{path:name.replaceAll('\\','/').slice(1),bytes:item.size}] : []; } catch { return []; } });
async function walk(directory, prefix='') { const result=[]; for(const item of await readdir(directory,{withFileTypes:true})) { const path=join(directory,item.name), name=prefix+item.name; if(item.isDirectory())result.push(...await walk(path,name+'/')); else result.push({path:name,bytes:(await stat(path)).size}); } return result; }
const physical=await walk(root); const groups={};
for(const item of archived){const group=item.path.startsWith('node_modules/')?item.path.split('/').slice(0,item.path.split('/')[1].startsWith('@')?3:2).join('/'):item.path.split('/')[0];groups[group]=(groups[group]??0)+item.bytes;}
const sum = (items, expression) => items.filter(item=>expression.test(item.path)).reduce((total,item)=>total+item.bytes,0);
const version=JSON.parse(await (await import('node:fs/promises')).readFile('package.json','utf8')).version;
const directory=resolve('.scratch/ai-job-assistant-mvp/phase-3b-1-acceptance');await mkdir(directory,{recursive:true});
const report={stage,version,installerBytes:(await stat(`.local/desktop-dist/求职工作台 Setup ${stage==='before'?'0.3.1':version}.exe`)).size,unpackedBytes:physical.reduce((n,item)=>n+item.bytes,0),asarBytes:(await stat(archive)).size,productionDependencies:groups,
  breakdown:{electronRuntime:sum(physical,/^(?!resources\/)/),resources:sum(physical,/^resources\//),locales:sum(physical,/^locales\//),nativeModules:sum(physical,/\.node$/),sourceMaps:sum(archived,/\.map$/),tests:sum(archived,/\.test\.|\/tests\//),fixtures:sum(archived,/fixtures/),docs:sum(archived,/^docs\//),scratch:sum(archived,/^\.scratch\//),screenshots:sum(archived,/screenshots/),nestedOutput:sum(archived,/desktop-dist/),repoMetadata:sum(archived,/^\.git\//)},
  largestPhysical:[...physical].sort((a,b)=>b.bytes-a.bytes).slice(0,20),largestArchived:[...archived].sort((a,b)=>b.bytes-a.bytes).slice(0,20),paths:archived.map(item=>item.path)};
await writeFile(join(directory,`packaging-${stage}.json`),JSON.stringify(report,null,2));console.log(JSON.stringify({...report,paths:undefined},null,2));
