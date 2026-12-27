// @ts-check
import {exportFolder,localDay} from './export-folders.mjs';
import {access,mkdir,open,rename,unlink,stat} from 'node:fs/promises';
import {constants} from 'node:fs';
import {basename,dirname,extname,isAbsolute,join,relative} from 'node:path';
import {randomUUID} from 'node:crypto';
import {encodeAssistantDocument} from '../app/assistant-document-output.mjs';

/** @param {string} title */
function filename(title){
 let stem=title.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').trim().slice(0,90).replace(/[. ]+$/g,'');
 if(/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(stem))stem='_'+stem;
 return stem||'求职文档';
}
/** @param {string} standard
 * @param {string | undefined} selected
 * @returns {import('../ui/src/document-file-contract.ts').ResolvedLocation}
 */
function location(standard, selected) {
  return {
    path: selected || standard,
    custom: !!selected,
    defaultPath: standard,
    sameAsDefault: !selected || relative(standard, selected) === ''
  };
}

/** @param {string} path */
async function checkDir(path) {
  try {
    if (!(await stat(path)).isDirectory()) throw Error();
    await access(path, constants.W_OK);
  } catch {
    throw Error('文件夹不可用，请到设置 → 生成文件更改默认目录。');
  }
}

/** @param {import('../ui/src/document-file-contract.ts').DocumentHost} host */
export function assistantDocumentFiles({store,key,documents,dialogs,parent,showInFolder}) {
  const standard = join(documents,'求职工作台','生成文件');
  async function preference() {
    return location(standard,(await store.readAgent(key)).documentDirectory);
  }

  /** @param {string | null} path */
  async function writePreference(path) {
    await store.editAgent(key, state => {
      if (path) state.documentDirectory = path;
      else delete state.documentDirectory;
      return state;
    });
    return preference();
  }

  /** @param {string} purpose */
  async function folder(purpose) {
    return exportFolder(await preference(),purpose,localDay(new Date()));
  }

  async function revealDirectory() {
    // Only the default root may be created. A custom path may be an offline drive.
    const {path,custom} = await preference();
    if (!custom) await mkdir(path,{recursive:true});
    if (!(await stat(path).catch(()=>null))?.isDirectory()) throw Error('文件夹不可用，请检查保存位置。');
    showInFolder(path);
    return {ok:true};
  }

  async function choose() {
    const result = await dialogs.showOpenDialog(parent(),{
      title:'选择生成文件保存位置',
      defaultPath:(await preference()).path,
      properties:['openDirectory','createDirectory']
    });
    if (result.canceled || result.filePaths?.length !== 1) return {canceled:true};
    const path = result.filePaths[0];
    await checkDir(path);
    return writePreference(path);
  }

  /** @param {import('../ui/src/document-file-contract.ts').DocumentReference} input */
  async function reveal(input) {
    if (!input || typeof input.documentId !== 'string' || !input.documentId ||
        typeof input.exportId !== 'string' || !input.exportId ||
        Object.keys(input).some(name => !['documentId','exportId'].includes(name))) throw Error('导出记录无效。');
    const state = await store.readAgent(key);
    const document = state.documents?.find(item => item.id === input.documentId);
    const record = document?.exports?.find(item => item.id === input.exportId);
    if (!record || typeof record.path !== 'string' || !isAbsolute(record.path) ||
        !['.html','.docx'].includes(extname(record.path).toLowerCase())) throw Error('找不到这份导出记录。');
    const file = await stat(record.path).catch(()=>null);
    if (!file?.isFile()) throw Error('无法定位这个文件。');
    showInFolder(record.path);
    return {ok:true};
  }

  /** @param {import('../ui/src/document-file-contract.ts').SaveDocument} input */
  async function save(input) {
  if(!input||Object.keys(input).some(k=>!['id','revision','format'].includes(k))||!['docx','html'].includes(input.format))throw Error('文件格式无效。');
  const state=await store.readAgent(key),d=state.documents?.find(d=>d.id===input.id);
  if(!d||input.revision!==d.revision)throw Error('草稿已改变，请重新打开后保存。');
  const bits=encodeAssistantDocument(d,input.format),dir=state.documentDirectory||standard;
  if(!state.documentDirectory)await mkdir(standard,{recursive:true});
  await checkDir(dir);const fmt=input.format;
  const result=await dialogs.showSaveDialog(parent(),{title:'保存生成文件',defaultPath:join(await folder('助理文档'),filename(d.title)+'.'+fmt),filters:[{name:fmt==='docx'?'Word 文档':'可折叠 HTML 文档',extensions:[fmt]}]});
  if(result.canceled||!result.filePath)return {canceled:true};
  const path=result.filePath;if(!isAbsolute(path)||extname(path).toLowerCase()!=='.'+fmt)throw Error('请使用所选格式的文件扩展名。');
  const tmp=join(dirname(path),'.career-'+randomUUID()+'.tmp');let handle;
  try{handle=await open(tmp,'wx',0o600);try{await handle.writeFile(bits);await handle.sync()}finally{await handle.close()}await rename(tmp,path)}
  catch{if(handle)await unlink(tmp).catch(()=>{});throw Error('写入失败，请选择可写的文件夹，或关闭已打开的同名文件后重试。')}
  const record={id:randomUUID(),revision:d.revision,path,name:basename(path),format:fmt,at:new Date().toISOString()};
  try{await store.editAgent(key,a=>{const doc=a.documents?.find(x=>x.id===d.id);if(!doc)throw Error();doc.exports.push(record);return a})}catch{throw Error('文件已写入，但导出记录未能保存。')}
  return {ok:true,record};
  }

  return {preference,folder,revealDirectory,reset:()=>writePreference(null),choose,reveal,save};
}
