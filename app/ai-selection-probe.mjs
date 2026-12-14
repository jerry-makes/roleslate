import {createHash} from 'node:crypto';
import {allowedModelChoice,modelSupport,workbenchModel} from './public/ai-model-options.mjs';

export function containsCredential(modelId,secret){
 return modelId===secret||secret.length>=8&&modelId.includes(secret);
}

// An unsaved model can only use a pre-existing connection in this profile.
// Neither endpoint, credentials, protocol, nor the probe payload come from the renderer.
export function createSelectionProbe({settings,catalog,available,enabled,localSimulation,signature,run,vault}){
 const pending=new Set();
 return async function selectionProbe(key,input,signal){
  if(localSimulation||!enabled)throw Error('ai_test_only_local');
  if(!available())throw Error('ai_encryption_unavailable');
  const {action,selection,confirmed,configurationSignature}=input;
  if(!selection||!['describeSelection','testSelection'].includes(action)||
    Object.keys(selection).some(k=>!['connectionId','legacyModelId','version','modelId','reasoningEffort','revision'].includes(k)))throw Error('ai_invalid_settings');
  const {connectionId,legacyModelId,version,modelId,reasoningEffort,revision}=selection;
  const legacy=legacyModelId!==undefined;
  if(legacy===(connectionId!==undefined)||typeof modelId!=='string'||!modelId||modelId!==modelId.trim()||
    modelId.length>200||/[\r\n]/.test(modelId))throw Error('ai_invalid_settings');
  const target=legacy?legacyModelId:connectionId;
  if(typeof target!=='string'||!target||!Number.isSafeInteger(version)||!Number.isSafeInteger(revision))throw Error('ai_invalid_settings');
  const identity=JSON.stringify([legacy,target,version,modelId,reasoningEffort]);
  const id='selection:'+createHash('sha256').update(identity).digest('hex');
  const resolve=async()=>{
   if(signal?.aborted)throw Error('ai_cancelled');
   const s=await settings(key);
   const c=legacy?s.models.find(m=>!m.connectionId&&m.id===target):s.connections?.find(c=>c.id===target);
   if(!c||s.revision!==revision||c.version!==version)throw Error('ai_configuration_changed');
   const directory=legacy?null:await catalog.read(key,c.id,version);
   const existing=legacy?(c.modelId===modelId?c:null):s.models.find(m=>m.connectionId===target&&m.modelId===modelId);
   if(!workbenchModel(modelId,directory,existing))throw Error('ai_model_incompatible');
   if(!existing&&!allowedModelChoice(c,modelId,directory))throw Error('ai_model_wrong_connection');
   const m={id,version,modelId,reasoningEffort,baseUrl:c.baseUrl,provider:c.provider,protocol:c.protocol,
    secretRef:c.secretRef,consentGeneration:s.consentGeneration??null,
    ...(legacy?{legacyModelId:target}:{connectionId:target,connectionVersion:version})};
   if(!modelSupport(m).efforts.includes(reasoningEffort))throw Error('ai_effort_unsupported');
   return m;
  };
  const m=await resolve();
  const secret=await vault.read(key,m.secretRef).catch(()=>null);
  if(!secret)throw Error('ai_key_required');
  if(containsCredential(modelId,secret))throw Error('ai_invalid_settings');
  // Revoking consent changes the generation even when the settings revision stays the same.
  const stamp=createHash('sha256').update(JSON.stringify([signature(m),m.consentGeneration])).digest('hex');
  const resolveConfirmed=async()=>{
   const current=await resolve();
   if(current.consentGeneration!==m.consentGeneration||signature(current)!==signature(m))throw Error('ai_configuration_changed');
   return current;
  };
  const describe={model:{...selection,provider:m.provider,baseUrl:m.baseUrl,protocol:m.protocol},configurationSignature:stamp};
  if(action==='describeSelection')return describe;
  if(confirmed!==true)throw Error('ai_authorization_required');
  if(stamp!==configurationSignature)throw Error('ai_configuration_changed');
  const lock=JSON.stringify([key,id]);
  if(pending.has(lock))throw Error('ai_busy');
  pending.add(lock);
  try{
   const record=await run(key,m,signal,resolveConfirmed);
   await resolveConfirmed();
   return {...describe,record};
  }finally{pending.delete(lock);}
 };
}
