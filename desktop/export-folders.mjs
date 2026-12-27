// @ts-check
import {lstat,mkdir,realpath} from 'node:fs/promises';
import {join,isAbsolute,dirname} from 'node:path';
const uses=new Set(['导出日志','助理文档','排查资料','导出诊断','经历档案','简历']);
/** @param {Date} date */
export const localDay=date=>[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
/**
 * @typedef {{path:string, custom:boolean}} ExportRoot
 * @param {ExportRoot} location
 * @param {string} purpose
 * @param {string} [day]
 */
export async function exportFolder({path,custom},purpose,day){
 if(!uses.has(purpose)||!isAbsolute(path)||(day!==undefined&&!/^\d{4}-\d{2}-\d{2}$/.test(day)))throw Error('invalid_export_directory');
 if(!custom)await mkdir(path,{recursive:true});
 let parent=await realpath(path);
 for(const segment of [purpose,day].filter(Boolean)){
  const target=join(parent,/** @type {string} */(segment));
  try{await mkdir(target)}catch(e){if(/** @type {NodeJS.ErrnoException} */(e).code!=='EEXIST')throw e}
  const info=await lstat(target);
  if(!info.isDirectory()||info.isSymbolicLink()||dirname(await realpath(target))!==parent)throw Error('invalid_export_directory');
  parent=target;
 }
 return parent;
}
