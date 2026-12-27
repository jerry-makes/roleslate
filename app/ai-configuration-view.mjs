// @ts-check
import {catalogFingerprint} from './ai-model-directory.mjs';
import {SEARCH_MODEL_ID,allowedModelChoice} from './public/ai-model-options.mjs';

/**
 * @typedef {import('../ui/src/configuration-contract').Configuration} Configuration
 * @typedef {import('../ui/src/configuration-contract').ConfigurationData} Settings
 * @typedef {import('../ui/src/configuration-contract').PublicModel} Model
 * @typedef {import('../ui/src/configuration-contract').PublicAccount} Account
 * @typedef {import('./ai-catalog-state.mjs').CachedDirectory & {id:string}} Directory
 * @typedef {ReturnType<typeof import('./ai-model-directory.mjs').createModelDirectory>} Catalog
 */

/** @template {Model|Account} Owner @param {Owner & {billingRef?:string}} owner */
function publicOwner(owner){
  if(!owner.billingRef)return owner;
  const {billingRef,...visible}=owner;
  return visible;
}

/**
 * Only the local availability check touches storage. Do not enumerate remote
 * accounts on opening the workspace, even for a connection without any models.
 * @param {{
 *   settings:(key:string)=>Promise<Settings>,
 *   catalogRows:(key:string,s:Settings)=>Promise<Directory[]>|Directory[],
 *   effectiveAIModel:(s:Settings,m:Model)=>Model,
 *   usable:(s:Settings,m:Model,rows:Directory[])=>boolean,
 *   read:(key:string,secretRef:string)=>Promise<unknown>,
 *   available:()=>boolean,local:(model:Model)=>boolean,
 *   sourceSearchAvailable:(m:Model)=>boolean,
 *   supportsSourceSearch:(owner:Account & {modelId:string})=>boolean,
 *   catalog:Pick<Catalog,'summary'>,legacyStatus?:()=>boolean,
 *   simulated:boolean,features:Configuration['features']
 * }} service
 */
export function createConfigurationView(service){
  const {legacyStatus}=service;
  /** @param {string} key @returns {Promise<Configuration>} */
  return async function view(key){
    const s=await service.settings(key),rows=await service.catalogRows(key,s);
    s.models=await Promise.all(s.models.map(async raw=>{
      const m=publicOwner({...service.effectiveAIModel(s,raw)});
      if(!service.usable(s,raw,rows))m.workbenchUsable=false;
      let present=false;
      try{present=service.available()&&!!await service.read(key,m.secretRef);}catch{}
      if(service.local(m))m.localSimulation=true;
      m.sourceSearchAvailable=present&&m.workbenchUsable!==false&&m.strengthConfigured!==false&&service.sourceSearchAvailable(m);
      return present?m:{...m,connection:{...m.connection,status:'unavailable',error:'ai_key_required'}};
    }));

    if(s.connections)s.connections=await Promise.all(s.connections.map(async owner=>{
      const c=publicOwner(owner),saved=s.models.find(m=>m.connectionId===c.id);
      let present=saved&&saved.connection?.status!=='unavailable';
      if(!saved)try{present=service.available()&&!!await service.read(key,c.secretRef);}catch{}
      const directory=rows.find(d=>d.id===owner.id&&d.fingerprint===catalogFingerprint(owner));
      c.directory=service.catalog.summary(owner,directory);
      c.canAddSearchModel=service.supportsSourceSearch({...c,modelId:SEARCH_MODEL_ID})&&allowedModelChoice(c,SEARCH_MODEL_ID,directory);
      return present?c:{...c,keyUnavailable:true};
    }));

    const unusable=s.models.find(m=>m.id===s.defaultId)?.workbenchUsable===false;
    return {...s,defaultId:unusable?null:s.defaultId,encryptionAvailable:service.available(),
      legacyConfigured:!!legacyStatus?.(),...(service.simulated?{localModelOnly:true}:{}),features:service.features};
  };
}
