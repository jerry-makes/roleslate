import {readFile,writeFile,stat,mkdir,rename,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {topics,seenSection,restoreSeenSections} from '../app/public/product-tour-sections.mjs';

export async function createTutorialPreferences(directory,{persist=true}={}) {
  // Acceptance uses the in-memory browser profile for this run. Old preferences
  // remain untouched and do not suppress the first-visit guides on next launch.
  if(!persist)return {initial:[],mark:id=>({ok:typeof id==='string'&&Object.hasOwn(topics,id)})};
  const path=join(directory,'section-tutorials-v1.json');
  const seen=new Set();
  try {
    const items=(await stat(path)).size<=4096 ? JSON.parse(await readFile(path,'utf8')) : [];
    restoreSeenSections(items,seen);
  } catch {}
  let writes=Promise.resolve();
  return {
    initial:[...seen],
    mark(id) {
      if(typeof id!=='string'||!Object.hasOwn(topics,id))return {ok:false};
      const section=seenSection(id);
      const write=writes.then(async()=>{
        if(seen.has(section))return {ok:true};
        await mkdir(directory,{recursive:true});
        const tmp=join(directory,'section-tutorials-'+randomUUID()+'.tmp');
        try{
          await writeFile(tmp,JSON.stringify([...seen,section]),{flag:'wx',mode:0o600});
          await rename(tmp,path);
        } catch(error){await unlink(tmp).catch(()=>{});throw error;}
        seen.add(section);
        return {ok:true};
      });
      writes=write.catch(()=>{});
      return write;
    }
  };
}
