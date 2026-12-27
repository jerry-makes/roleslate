// @ts-check
import {MODEL_CATALOG,allowedModelChoice,workbenchModel,pickerSuggestions} from './ai-model-options.mjs';

/**
 * @typedef {import('../../ui/src/ConnectionDirectory.tsx').Pool} Pool
 * @typedef {import('../../ui/src/ConnectionDirectory.tsx').Account} Account
 * @typedef {{provider:string;modelId:string;name?:string|null}} Label
 */

/** @param {string|null|undefined} a @param {string|null|undefined} b */
export const sameName=(a,b)=>!!a&&!!b&&a.toLowerCase().replace(/[\s._-]+/g,'')===b.toLowerCase().replace(/[\s._-]+/g,'');
/** @type {Record<string,{id:string;name:string}[]>} */
const catalog=MODEL_CATALOG;
/** @param {Label} m */
const presetModel=m=>catalog[m.provider]?.find(p=>p.id===m.modelId);
/** @param {Label} m */
export const modelTitle=m=>{const preset=presetModel(m);return preset&&(!m.name||sameName(m.name,preset.name)||sameName(m.name,m.modelId))?preset.name:m.name||m.modelId;};
/** @param {Label} m */
export const modelLabel=m=>{const title=modelTitle(m);return !presetModel(m)&&m.modelId&&title!==m.modelId?title+'（'+m.modelId+'）':title;};

// The active route, the highlighted provider and the account under management
// are different things. A model ID alone does not identify an account.
/** @param {Pool} options */
export function modelPool({data,all,owns,onModelChoice,unavailable,providerName,uniqueName,providerGuides}){
  /** @param {Account} owner @returns {Map<string,string>} */
  function directoryItems(owner){
   const items=new Map(),directory=owner.directory;
   for(const m of data.models.filter(m=>owns(owner,m)&&m.workbenchUsable!==false&&workbenchModel(m.modelId,directory,m))){
    if(!onModelChoice||m.strengthConfigured!==false)items.set(m.modelId,modelLabel(m));
   }
   if(!onModelChoice&&!data.localModelOnly&&!owner.localSimulation){
    for(const m of pickerSuggestions(owner,directory)){
     if(!items.has(m.id)&&allowedModelChoice(owner,m.id,directory))items.set(m.id,modelTitle({...owner,name:null,modelId:m.id}));
    }
   }
   return items;
  }
  /**
   * @param {HTMLSelectElement} model
   * @param {Account} c
   * @param {string|undefined} preferred
   * @param {string} placeholder
   */
  function populate(model,c,preferred,placeholder){
    const groups=new Map(),empty=new Option(placeholder,'');
    empty.hidden=true;
    for(const owner of all){
     let group=groups.get(owner.provider);
     if(!group){
      group=document.createElement('optgroup');group.label=providerName(owner);
      groups.set(owner.provider,group);
     }
     const items=directoryItems(owner);
     const allowCustom=!onModelChoice&&!data.localModelOnly&&!owner.localSimulation&&
       (!providerGuides[owner.provider]||owner.provider==='custom'||!items.size&&(owner.directory?.updatedAt||owner.directory?.error==='unsupported'));
     if(allowCustom)items.set(':manual','手动填写模型 ID');
     const missing=unavailable(owner);
     if(!items.size||missing)items.set('',missing?'密钥不可用，请编辑连接':'没有可用模型');
     const peers=all.filter(o=>o.provider===owner.provider);
     for(const [id,label]of items){
      if(missing&&id&&!(owner===c&&id===preferred))continue;
      const option=new Option(label,JSON.stringify([owner.id,id]));
      option.disabled=!id||!!missing;option.dataset.owner=owner.id;option.dataset.model=id;
      option.dataset.account=uniqueName(owner);
      if(peers.length>1)option.dataset.subgroup=uniqueName(owner)+' · '+(owner.protocol==='responses'?'Responses':'Chat Completions');
      const row=data.models.find(m=>owns(owner,m)&&m.modelId===id);
      if(row)option.dataset.triggerLabel=modelTitle(row);
      group.append(option);
     }
    }
    model.replaceChildren(empty,...groups.values());
    const wanted=JSON.stringify([c.id,preferred]);
    model.value=preferred&&[...model.options].some(o=>o.value===wanted)?wanted:'';
    const selected=model.selectedOptions[0];
    const label=/** @type {HTMLLabelElement} */ (model.closest('label'));
    label.title=[selected?.dataset.account,selected?.textContent].filter(Boolean).join(' · ');
    return selected?.dataset.model===':manual';
  }
  return {directoryItems,populate};
}
