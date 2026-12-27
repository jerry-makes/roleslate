// @ts-check
import {workbenchModel} from './public/ai-model-options.mjs';

/**
 * @typedef {import('../ui/src/catalog-contract.ts').CatalogModel} CatalogModel
 * @typedef {import('../ui/src/catalog-contract.ts').ProviderFields} ProviderFields
 */

/** @param {CatalogModel[]} [models] */
export function directoryChoices(models=[]){
  const visible=[],excludedIds=[];
  for(const model of models){
    if(model.text??workbenchModel(model.id))visible.push(model);
    else excludedIds.push(model.id);
  }
  return {models:visible,...(excludedIds.length?{excludedIds}:{})};
}

/** @type {ReadonlySet<unknown>} */
const otherTasks=new Set([
  'text-to-image','image-to-image','text-to-video','image-to-video','feature-extraction',
  'text-embeddings','embedding','rerank','text-to-speech','automatic-speech-recognition','moderation'
]);
/** @type {ReadonlySet<unknown>} */
const textTasks=new Set(['text-generation','image-text-to-text','audio-text-to-text','text2text-generation']);

/**
 * @param {ProviderFields} raw
 * @param {string} id
 * @param {unknown[]|null} declared
 * @param {boolean} bailian
 * @returns {boolean|undefined}
 */
function textGeneration(raw,id,declared,bailian){
  if(declared&&!declared.includes('generateContent'))return false;
  const task=raw.pipeline_tag??raw.task??raw.type;
  if(otherTasks.has(task))return false;
  const endpoints=raw.supported_endpoints;
  if(Array.isArray(endpoints)&&endpoints.length&&endpoints.every(e=>typeof e==='string'&&/^\/?(?:v1\/)?(?:images\/(?:generations|edits|variations)|videos|embeddings|rerank|moderations|audio\/(?:speech|translations|transcriptions))$/.test(e)))return false;
  // An ASR transcript is text, but its endpoint cannot answer a workbench prompt.
  if(/^(?:openai\/)?(?:whisper-\d+|gpt-4o(?:-mini)?-transcribe)(?:-|$)/i.test(id))return false;
  const outputs=raw.output_modalities??raw.outputModalities??raw.supportedOutputModalities??raw.architecture?.output_modalities;
  if(Array.isArray(outputs)&&outputs.length&&outputs.every(x=>typeof x==='string'))return outputs.some(x=>x.toLowerCase()==='text');
  if(bailian&&Array.isArray(raw.capabilities)&&raw.capabilities.length)return raw.capabilities.includes('TG');
  if(textTasks.has(task))return true;
}

// The caller checks the identifier before this mapping and narrows the returned
// capacities and methods before a catalog row can enter storage.
/**
 * @param {ProviderFields} raw
 * @param {string} id
 * @param {string} provider
 * @param {boolean} gemini
 * @param {boolean} bailian
 */
export function advertisedModel(raw,id,provider,gemini,bailian){
  const declared=gemini&&Array.isArray(raw.supportedGenerationMethods)?raw.supportedGenerationMethods:null;
  return {
    id,methods:declared,
    contextTokens:raw.context_length??raw.context_window??raw.inputTokenLimit,
    outputTokens:raw.max_output_tokens??raw.outputTokenLimit,
    text:textGeneration(raw,id,declared,bailian),
    imageInput:provider==='deepseek'&&Array.isArray(raw.input_modalities)&&raw.input_modalities.includes('image')||
      provider==='kimi'&&raw.supports_image_in===true
  };
}

// Keep a saved deployment's explicit exclusion until a new response declares
// text support. Refresh already owns the fresh rows and updates them in place.
/**
 * @param {CatalogModel[]} fresh
 * @param {CatalogModel[]} previous
 * @param {ReadonlySet<string>} configured
 */
export function retainExclusions(fresh,previous,configured){
  const byId=new Map(fresh.map(model=>[model.id,model]));
  for(const model of previous){
    if(model.text!==false||!configured.has(model.id))continue;
    const next=byId.get(model.id);
    if(next){if(next.text===undefined)next.text=false;}
    else byId.set(model.id,{id:model.id,text:false});
  }
  return [...byId.values()];
}
