// @ts-check
import {careerPanelSymbol} from './time-route-view.mjs';
import {showJobPanelRead} from './job-panel-read.mjs';
import {showReadPlaceholder} from './read-state.mjs';
import {emptyState} from './ui-surfaces.mjs';

/**
 * @typedef {import('../../ui/src/JobMailList').LinkedMailResult} LinkedMailResult
 * @typedef {{load:(mailId?:string)=>Promise<{mail:LinkedMailResult}>,isCurrent:()=>boolean}} PanelSource
 * @type {WeakMap<HTMLElement,()=>void>}
 */
const mountedLists=new WeakMap();

/** @param {HTMLElement|null} panel */
export function releaseJobMailPanel(panel){
  if(!panel)return;
  mountedLists.get(panel)?.();
  mountedLists.delete(panel);
}

/** @param {HTMLElement} panel @param {PanelSource} source */
export async function renderJobMailPanel(panel,{load,isCurrent}){
  releaseJobMailPanel(panel);
  panel.classList.add('journey-resource-panel','managed-mail-panel');panel.replaceChildren();
  const loading=document.createElement('p');
  loading.className='status';panel.append(loading);loading.role='status';
  const ready=showJobPanelRead(loading,'正在读取关联邮件…');
  try{
    const [{mail},{mountJobMailPanel}]=await Promise.all([load(),import('./appearance-page.mjs')]);
    if(!isCurrent())return;
    if(!Array.isArray(mail?.messages))throw Error('linked_mail_list_unavailable');
    ready();panel.replaceChildren();
    mountedLists.set(panel,mountJobMailPanel(panel,{
      mail,reader:{load,isCurrent,placeholder:showReadPlaceholder},
      icon:()=>careerPanelSymbol('/mailbox'),
      empty:description=>{
        const box=emptyState(null,{title:'尚无已关联邮件',description,icon:'mail',heading:'h3'});
        box.classList.add('journey-resource-empty');
        return box;
      }
    }));
  }catch{
    if(!isCurrent())return;
    ready();loading.textContent='关联邮件暂时无法读取。';loading.role='alert';
    const retry=document.createElement('button');
    retry.textContent='重新读取';retry.className='secondary';panel.append(retry);
    retry.type='button';retry.onclick=()=>void renderJobMailPanel(panel,{load,isCurrent});
  }
}
