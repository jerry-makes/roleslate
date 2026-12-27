// @ts-check
import {notificationProfileKey as profileKey,notificationProfile as activeProfile,readTabSnapshot} from './notification-badge-state.mjs';

const storageKey='career-ai-chip-v1';
const selector='[data-ai-status],[data-ai-home]';
const owners=/** @type {WeakMap<HTMLElement,string>} */(new WeakMap());
const installed=new WeakSet();

/** @param {string} owner */
function remembered(owner){
  const value=readTabSnapshot(storageKey,owner);
  return typeof value?.configured==='boolean'?value.configured:null;
}
/** @param {HTMLElement} button @param {boolean|null} configured @param {string} [title] */
function paint(button,configured,title){
  const value=button.querySelector('.ai-chip-label');
  if(!value)return;
  const label=configured===null?'AI 配置':configured?'AI 已配置':'AI 未配置';
  if(value.textContent!==label)value.textContent=label;
  if(configured===null)button.removeAttribute('aria-description');
  else if(button.getAttribute('aria-description')!==label)button.setAttribute('aria-description',label);
  button.title=title??label;
}

// A render-blocking shell module restores only state known for this tab and profile.
// The model name, connection settings and key never enter the snapshot.
/** @param {HTMLElement|null} [button] */
export function restoreAIStatusChip(button=document.querySelector(selector)){
  if(!button)return;
  const owner=activeProfile();
  owners.set(button,owner);
  paint(button,remembered(owner));
}

/**
 * @param {{configured?:unknown}|null} configuration
 * @param {{models?:{id?:unknown;name?:unknown;connection?:{status?:unknown}}[];defaultId?:unknown}|null} state
 */
export function resolvedAIStatus(configuration,state){
  if(typeof configuration?.configured!=='boolean'||!Array.isArray(state?.models)||
    (state.defaultId!==null&&typeof state.defaultId!=='string')||state.models.some(model=>typeof model?.id!=='string'))return null;
  const model=state.models.find(m=>m?.id===state.defaultId);
  const configured=model?model.connection?.status!=='unavailable':!state.models.length&&configuration.configured;
  const title=typeof model?.name==='string'&&model.name
    ?configured?'当前模型：'+model.name:model.name+'的密钥不可用'
    :undefined;
  return {configured,title};
}

/**
 * @param {HTMLElement|null} [button]
 * @param {{owner:string|null;result:Promise<Parameters<typeof resolvedAIStatus>[1]>}|null} [openingModels]
 */
export function installAIStatusChip(button=document.querySelector(selector),openingModels=null){
  if(!button||installed.has(button))return;
  installed.add(button);
  let generation=0;
  const refresh=async()=>{
    const token=++generation,owner=activeProfile();
    if(owners.get(button)!==owner)restoreAIStatusChip(button);
    if(!owner)return;
    /** @param {string} url */
    const read=async url=>{
      const response=await fetch(url,{headers:{'x-profile-key':owner}});
      return response.ok?response.json():null;
    };
    try{
      const pending=openingModels;openingModels=null;
      const [configuration,models]=await Promise.all([read('/api/app-configuration'),
        pending?.owner===owner?pending.result:read('/api/profile/ai-models')]);
      if(token!==generation||owner!==activeProfile()||!button.isConnected)return;
      const status=resolvedAIStatus(configuration,models);
      if(!status)return; // Loading, failed and malformed are not "not configured".
      paint(button,status.configured,status.title);
      try{sessionStorage.setItem(storageKey,JSON.stringify({owner,configured:status.configured}));}catch{}
    }catch{/* Keep a confirmed state when a read cannot establish a newer one. */}
  };
  document.addEventListener('ai-configuration-changed',refresh);
  addEventListener('focus',refresh);
  addEventListener('pageshow',event=>{if(event.persisted)void refresh();});
  addEventListener('storage',event=>{if(event.key===profileKey||event.key===null)void refresh();});
  void refresh();
}
