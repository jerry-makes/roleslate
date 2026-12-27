// @ts-check
import {numericFactPattern} from './resume-fact-reconciliation.mjs';
import {documentFactOrder} from './public/profile-content.mjs';
import {educationFieldPoint,experiencePeriod,standaloneExperienceDate} from './public/resume-experience-source.mjs';

/** @typedef {Record<string,string>} Details */
/**
 * @typedef {object} DocumentEdit
 * @property {string} [experienceId]
 * @property {string} title
 * @property {string} [kind]
 * @property {Details} [details]
 * @property {string} [content]
 * @property {string[]} [clearedFields]
 * @property {boolean} [confirmPending]
 */
/**
 * @typedef {object} DocumentVersion
 * @property {string} at
 * @property {string | null} [action]
 * @property {string} title
 * @property {string} [kind]
 * @property {Details} [details]
 * @property {string[]} [evidenceIds]
 */
/**
 * @typedef {object} DocumentFact
 * @property {string} id
 * @property {string} experienceId
 * @property {string} text
 * @property {string} state
 * @property {string} [category]
 * @property {string} [resumeReviewState]
 * @property {string} [organizationSourceId]
 * @property {string} [organizationQuote]
 */
/**
 * @typedef {object} Experience
 * @property {string} id
 * @property {string} title
 * @property {string} kind
 * @property {Details} [resumeDetails]
 * @property {Record<string,{cleared?:boolean}>} [resumeDetailSources]
 * @property {string[]} [documentEvidenceIds]
 * @property {DocumentVersion[]} [documentHistory]
 * @property {{at:string,text:string}[]} [documentSources]
 */
/** @typedef {import('./profile-contract').Profile} Profile */
/**
 * @typedef {object} Edits
 * @property {(profile:Profile)=>Profile} validateProfile
 * @property {(profile:Profile,input:DocumentEdit)=>Profile} editExperience
 * @property {(profile:Profile,input:DocumentEdit)=>Profile} addExperience
 * @property {(profile:Profile,input:{experienceId:string,text:string,replacesId:string|null,resumeReviewState:'eligible'})=>Profile} addUserFact
 */

/** Only unambiguous numeric corrections retain the replaced fact's category.
 * @param {DocumentFact[]} old @param {string[]} lines
 */
function corrections(old,lines) {
  /** @type {Map<string,DocumentFact[]>} */
  const replacements=new Map();
  for (const fact of old) {
    if (lines.includes(fact.text.trim())) continue;
    const pattern=numericFactPattern(fact.text);
    if (!pattern) continue;
    const group=replacements.get(pattern);
    if (group) group.push(fact);
    else replacements.set(pattern,[fact]);
  }
  /** @type {Map<string,number>} */
  const counts=new Map();
  for (const line of lines) {
    const pattern=numericFactPattern(line);
    if (pattern) counts.set(pattern,(counts.get(pattern)??0)+1);
  }
  /** @param {string} text @param {Set<string>} used */
  function match(text,used) {
    const key=numericFactPattern(text);
    if (!key||counts.get(key)!==1) return null;
    const prior=replacements.get(key);
    return prior?.length===1&&!used.has(prior[0].id)?prior[0]:null;
  }
  return match;
}

/** @param {string} original @param {string | undefined} kind @param {Details} meta */
function bodyText(original,kind,meta) {
  const period=experiencePeriod(original);
  const academic=kind==='education'?educationFieldPoint(original,meta):null;
  if (academic==='') return null;
  if (period&&period.start===meta.start&&(period.expectedEnd
    ? (!meta.end||meta.expectedGraduation===period.end) : period.end===meta.end)) {
    if (!period.rest) return null;
    if (period.label) return period.rest;
  }
  return academic===null?original:academic;
}

/**
 * A document edit is one revision over stable evidence, including when several
 * rows are individually confirmed. Never mutate the input on a partial failure.
 * @param {Profile} profile @param {DocumentEdit} input @param {string} now @param {Edits} edits
 */
export function saveDocument(profile,input,now,edits) {
  const {experienceId,title,kind,details={},content='',clearedFields=[],confirmPending=false}=input;
  const {validateProfile,addExperience,editExperience,addUserFact}=edits;
  validateProfile(profile);
  if (typeof content!=='string'||content.length>100000) throw Error('invalid_user_fact');
  const before=profile.experiences.find(e=>e.id===experienceId);
  if (experienceId&&!before) throw Error('unknown_experience');
  const old=profile.evidence.filter(f=>f.experienceId===experienceId&&f.state!=='inactive')
    .sort(documentFactOrder(before?.documentEvidenceIds));
  const lines=content.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  const correction=corrections(old,lines);
  if (lines.length>200||lines.some(s=>s.length>10000)) throw Error('invalid_user_fact');
  let next=experienceId
    ? editExperience(structuredClone(profile),{experienceId,title,kind,details,clearedFields})
    : addExperience(structuredClone(profile),{title,kind,details});
  // addExperience appends one record, and editExperience preserves its ID.
  const target=experienceId??next.experiences[next.experiences.length-1].id;
  const currentRecord=()=>/** @type {Experience} */ (next.experiences.find(e=>e.id===target));
  /** @type {Set<string>} */
  const used=new Set();
  const order=[];
  for (const original of lines) {
    const same=old.find(f=>!used.has(f.id)&&f.text.trim()===original);
    if (same) {
      used.add(same.id);
      if (confirmPending===true&&same.state==='pending') {
        next=addUserFact(next,{experienceId:target,text:original,replacesId:same.id,resumeReviewState:'eligible'});
        const fact=next.evidence[next.evidence.length-1];
        order.push(fact.id);
        fact.category=same.category??'unclassified';
        if (same.organizationQuote) fact.organizationQuote=same.organizationQuote;
        if (same.organizationSourceId) fact.organizationSourceId=same.organizationSourceId;
      } else {
        if (confirmPending===true&&same.resumeReviewState==='needs_review') {
          next.evidence=next.evidence.map(f=>f.id===same.id?{...f,resumeReviewState:'eligible'}:f);
        }
        order.push(same.id);
      }
      continue;
    }
    if (standaloneExperienceDate(original)) continue;
    const text=bodyText(original,kind,currentRecord().resumeDetails??{});
    if (text===null) continue;
    const corrected=correction(text,used);
    if (corrected) used.add(corrected.id);
    next=addUserFact(next,{experienceId:target,text,replacesId:corrected?.id??null,resumeReviewState:'eligible'});
    const fact=next.evidence[next.evidence.length-1];
    fact.category=corrected?.category??'unclassified';
    order.push(fact.id);
  }
  next.evidence=next.evidence.map(f=>old.some(o=>o.id===f.id)&&!used.has(f.id)?{...f,state:'inactive'}:f);
  const current=currentRecord();
  if (before&&before.title===current.title&&before.kind===current.kind
      &&JSON.stringify(before.resumeDetails??{})===JSON.stringify(current.resumeDetails??{})
      &&clearedFields.every(key=>before.resumeDetailSources?.[key]?.cleared)
      &&JSON.stringify(profile.evidence)===JSON.stringify(next.evidence)
      &&old.map(f=>f.text.trim()).join('\n')===lines.join('\n')) return profile;

  current.documentEvidenceIds=order;
  current.documentHistory=[...(before?.documentHistory??[]),{
    at:now,action:before?'edited':'created',title:before?.title??title,kind:before?.kind??kind,
    details:structuredClone(before?.resumeDetails??details),
    evidenceIds:before?old.map(f=>f.id):next.evidence.filter(f=>f.experienceId===target&&f.state!=='inactive').map(f=>f.id)
  }];
  current.documentSources=[...(before?.documentSources??[]),{at:now,text:content}];
  return validateProfile({...next,revision:profile.revision+1});
}
