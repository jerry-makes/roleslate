import fs from 'node:fs/promises';import path from 'node:path';
// Chromium extensions/browser/disable_reason.h: developer mode is off.
const DISABLED_DEVELOPER_EXTENSION=1<<24;
// Read only the app-owned connector's enable/disable metadata. Never change
// browser security settings, clear disable reasons, or inspect account stores.
export async function readBossExtensionStatus({profileDirectory,extensionDirectory,extensionId}={}){
 if(!/^[a-p]{32}$/.test(extensionId??''))throw Error('invalid_browser_bridge');
 for(const file of ['Secure Preferences','Preferences'])try{
  const value=JSON.parse(await fs.readFile(path.join(profileDirectory,'Default',file),'utf8')),extension=value.extensions?.settings?.[extensionId];
  if(!extension||typeof extension.path!=='string'||path.resolve(extension.path)!==path.resolve(extensionDirectory))continue;
  const raw=extension.disable_reasons,reasons=Array.isArray(raw)?raw:raw===undefined?[]:[raw],mask=reasons.filter(n=>Number.isSafeInteger(n)&&n>=0&&n<=0x7fffffff).reduce((a,n)=>a|n,0);
  if(mask&DISABLED_DEVELOPER_EXTENSION)return 'source_browser_developer_mode_required';
  if(mask||extension.state===0)return 'source_browser_extension_disabled';
 }catch{/* Missing, locked or mid-write preferences do not imply a disabled extension. */}
 return null;
}
