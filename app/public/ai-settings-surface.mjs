import {beginRegionRead} from './read-state.mjs';
import {removeSurface} from './surface-motion.mjs';
import {closeIcon} from './ui-surfaces.mjs';
import {requestJson} from './request-json.mjs';
export async function openAISettings(opener=document.activeElement,{currentModelId,onModelChoice}={}){
 if(location.pathname==='/api-config'){document.querySelector('.ai-config-tabs [aria-selected=true]')?.focus();return;}
 const existing=document.querySelector('#main-ai-settings-dialog[open]');if(existing){existing.focus();return;}
 const d=document.createElement('dialog');d.id='main-ai-settings-dialog';d.className='v3-ai-settings-dialog';d.setAttribute('aria-label','AI 主配置');const head=document.createElement('header');head.className='ui-dialog-heading';const title=document.createElement('h2');title.textContent='AI 配置';head.append(title);const close=document.createElement('button');close.type='button';close.className='secondary';closeIcon(close,'关闭');head.append(close);d.append(head);const body=document.createElement('div');body.className='ui-dialog-body';d.append(body);document.body.append(d);let picked=false;close.onclick=()=>d.close();d.addEventListener('close',()=>{d.removeAttribute('id');removeSurface(d);if(!picked)document.dispatchEvent(new Event('ai-configuration-changed'));opener?.isConnected&&opener.focus({preventScroll:true});},{once:true});d.showModal();
 const finishRead=beginRegionRead(body,{label:'正在读取配置'});
 try{const {renderAIModels}=await import('./ai-models-client.mjs');if(d.open)await renderAIModels(body,(path,input,options={})=>requestJson(path,{...options,method:input===undefined?'GET':'POST',headers:{'x-profile-key':localStorage.getItem('career-profile-local-key')??'',...(input===undefined?{}:{'content-type':'application/json'})},...(input===undefined?{}:{body:JSON.stringify(input)})}),{currentModelId,onModelChoice:onModelChoice?id=>{onModelChoice(id);picked=true;d.close();}:null});}
 catch{if(d.open){body.textContent='配置暂时无法加载，请关闭后重试。';body.role='alert';}}
 finally{finishRead();}
}
