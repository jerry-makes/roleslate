// @ts-check
import {beginRegionRead} from './read-state.mjs';
import {removeSurface} from './surface-motion.mjs';
import {closeIcon} from './ui-surfaces.mjs';
import {modelRequest} from './request-json.mjs';

/**
 * Keep the native outer shell available before the lazy editor bundle loads.
 * @param {Element|null} [opener]
 * @param {import('./ai-models-client.mjs').Selection} [options]
 */
export async function openAISettings(opener=document.activeElement,{currentModelId,onModelChoice}={}){
  if(location.pathname==='/api-config'){
    const active=/** @type {HTMLElement|null} */(document.querySelector('.ai-config-tabs [aria-selected=true]'));
    active?.focus();
    return;
  }
  const existing=/** @type {HTMLDialogElement|null} */(document.querySelector('#main-ai-settings-dialog[open]'));
  if(existing){existing.focus();return;}

  const d=document.createElement('dialog');
  d.id='main-ai-settings-dialog';
  d.className='v3-ai-settings-dialog';
  d.setAttribute('aria-label','AI 主配置');
  const head=document.createElement('header');
  head.className='ui-dialog-heading';
  const title=document.createElement('h2');
  title.textContent='AI 配置';
  head.append(title);
  const close=document.createElement('button');
  close.type='button';close.className='secondary';
  closeIcon(close,'关闭');
  head.append(close);d.append(head);
  const body=document.createElement('div');
  body.className='ui-dialog-body';
  d.append(body);document.body.append(d);
  let picked=false;
  close.onclick=()=>d.close();
  d.addEventListener('close',()=>{
    d.removeAttribute('id');
    removeSurface(d);
    if(!picked)document.dispatchEvent(new Event('ai-configuration-changed'));
    if(opener?.isConnected)/** @type {HTMLElement} */(opener).focus({preventScroll:true});
  },{once:true});
  d.showModal();

  const finishRead=beginRegionRead(body,{label:'正在读取配置'});
  try{
    const {renderAIModels}=await import('./ai-models-client.mjs');
    if(d.open)await renderAIModels(body,modelRequest,{
      currentModelId,
      onModelChoice:onModelChoice?id=>{onModelChoice(id);picked=true;d.close();}:null
    });
  }catch{
    if(d.open){body.textContent='配置暂时无法加载，请关闭后重试。';body.role='alert';}
  }finally{finishRead();}
}
