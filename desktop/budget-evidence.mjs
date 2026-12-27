// @ts-check
/** @import {BudgetInput, ReviewOptions, EvidenceRecord, EvidenceRequest} from "../ui/budget-contract.ts" */
import {readFile,lstat} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {inputDigest} from '../app/ai-governance/context.mjs';
import {createBudgetConfiguration} from './budget-config.mjs';

/** @param {unknown} a @param {unknown} b */
const same=(a,b)=>inputDigest(a)===inputDigest(b);
/** @param {unknown} value @param {string[]} allowed */
const keys=(value,allowed)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(k=>allowed.includes(k));
/** @param {string} url */
const official=url=>{
  try{const u=new URL(url);return u.protocol==='https:'&&u.hostname==='api-docs.deepseek.com'&&!u.port&&!u.username&&!u.password&&!u.search&&!u.hash;}catch{return false;}
};
/** @param {string} directory @param {string} name */
async function readDocument(directory,name){
  const path=join(directory,name),stat=await lstat(path);
  if(stat.isSymbolicLink()||!stat.isFile()||stat.size>200000)throw Error('budget_evidence_file_denied');
  const text=await readFile(path,'utf8');
  if(Buffer.byteLength(text)>200000)throw Error('budget_evidence_file_denied');
  return {value:JSON.parse(text),hash:createHash('sha256').update(text).digest('hex')};
}

// Main owns the review callback. JSON flags, env vars and renderer fields confer no trust.
// Native review is an offline human attestation, not cryptographic proof of publication.
/** @param {ReviewOptions} [options] */
export function createBudgetEvidenceLoader({confirmNative,now=Date.now}={}){
  /** @type {string | null} */
  let approvedHash=null,busy=false;
  /** @param {string} directory @param {EvidenceRequest["metadata"]} metadata */
  const inspect=async(directory,metadata)=>{
    const root=await lstat(directory);if(root.isSymbolicLink()||!root.isDirectory())throw Error('budget_evidence_directory_denied');
    const config=/** @type {BudgetInput} */ ((await readDocument(directory,'ai-budget-config.json')).value);
    const pack=/** @type {{formatVersion:number, binding:unknown, records:EvidenceRecord[]}} */ ((await readDocument(directory,'ai-budget-evidence.json')).value);
    const binding={provider:config.provider,model:config.model,endpoint:config.endpoint,modelRevision:config.price?.modelRevision,
      pricingVersion:config.price?.id,meterVersion:config.meter?.version};
    if(!keys(pack,['formatVersion','binding','records'])||pack.formatVersion!==1||!same(pack.binding,binding)||
      binding.provider!==metadata?.provider||binding.model!==metadata?.model||binding.endpoint!==metadata?.endpoint||
      !Array.isArray(pack.records)||pack.records.length!==3)throw Error('budget_evidence_binding_denied');
    const evidence=[];
    for(const kind of ['price','rule','meter']){
      const records=pack.records.filter(record=>record.kind===kind),record=records[0];
      if(records.length!==1||!keys(record,['kind','file','sourceUrl','contentHash'])||record.file!==`ai-budget-${kind}-evidence.json`||
        !official(record.sourceUrl)||! /^[a-f0-9]{64}$/.test(record.contentHash??''))throw Error('budget_evidence_record_denied');
      const document=await readDocument(directory,record.file),snapshot=document.value;
      if(document.hash!==record.contentHash||!keys(snapshot,['binding','data'])||!same(snapshot.binding,binding))throw Error('budget_evidence_content_denied');
      const {price,rule,meter}=config;
      if(kind==='price'){
        const expected={currency:price.currency,unit:price.unit,rates:price.rates,peakPolicy:price.peakPolicy,extraChargesKnown:price.extraChargesKnown,
          validFrom:price.validFrom,validUntil:price.validUntil,verificationMaxAgeMs:price.verificationMaxAgeMs};
        if(price.evidence?.method!=='po_official_snapshot'||price.evidence.contentHash!==document.hash||price.evidence.url!==record.sourceUrl||!same(snapshot.data,expected))throw Error('budget_price_evidence_denied');
      }else if(kind==='rule'){
        const expected={protocol:rule.protocol,endpoint:rule.endpoint,outputUsageIncludesReasoning:rule.outputUsageIncludesReasoning,
          outputCapIncludesReasoning:rule.outputCapIncludesReasoning,inputBoundEvidence:rule.inputBoundEvidence??null};
        if(rule.evidenceType!=='official'||rule.evidenceReference!==document.hash||!same(snapshot.data,expected))throw Error('budget_rule_evidence_denied');
      }else{
        const data=snapshot.data;
        if(meter.evidenceReference!==document.hash||!keys(data,['kind','version','requests','methodDescription','unmeasuredOverhead'])||
          data.kind!==meter.kind||data.version!==meter.version||!same(data.requests,meter.requests)||
          typeof data.methodDescription!=='string'||!data.methodDescription.trim()||data.methodDescription.length>4000||
          typeof data.unmeasuredOverhead!=='string'||!data.unmeasuredOverhead.trim()||data.unmeasuredOverhead.length>4000)throw Error('budget_meter_evidence_denied');
      }
      evidence.push({kind,sourceUrl:record.sourceUrl,contentHash:document.hash,data:snapshot.data});
    }
    // All existing catalog checks remain; trust is returned only after native review.
    const bundle=createBudgetConfiguration(config,{metadata,trustedEvidence:evidence.map(e=>e.contentHash),now});
    return {bundle,review:{binding,evidence,verification:config.price.evidence,budget:config.budget},hash:inputDigest([config,pack,evidence])};
  };
  return Object.freeze({
    /** @param {EvidenceRequest} [options] */
    async load({directory,metadata,allowReview=false}={}){
    if(busy)throw Error('budget_evidence_busy');busy=true;
    try{
      const checked=await inspect(/** @type {string} */ (directory),metadata);
      if(approvedHash!==checked.hash){
        if(!allowReview||typeof confirmNative!=='function')throw Error('budget_evidence_review_required');
        const result=await confirmNative(structuredClone(checked.review));
        if(result?.response!==1)throw Error('budget_evidence_not_approved');
        const after=await inspect(/** @type {string} */ (directory),metadata);
        if(after.hash!==checked.hash)throw Error('budget_evidence_changed');
        approvedHash=checked.hash;
      }
      return Object.freeze({...checked.bundle,configurationHash:checked.hash});
    }catch(error){if(/** @type {NodeJS.ErrnoException} */ (error).code==='ENOENT')throw Error('budget_evidence_required');throw Error(/^budget_/.test(/** @type {Error} */ (error).message)?/** @type {Error} */ (error).message:'budget_evidence_invalid');}
    finally{busy=false;}
  }});
}
