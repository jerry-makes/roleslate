// @ts-check
/**
 * @typedef {import('./independent-resume-contract').Entry} Entry
 * @typedef {import('../ui/src/resume-library-contract').StoredOptimization} Plan
 * @typedef {import('./independent-resume-contract').MaterialProfile &
 *   {personalInformation?:Record<string,string>}} Profile
 * @typedef {Pick<Plan['suggestions'][number],'entryType'|'experienceId'|'title'|'text'|
 *   'bulletId'|'correctedText'|'currentEvidenceIds'>} Row
 * @typedef {{item:Entry;jobText:string;facts:{rows:Row[]};job:{key:string;title:string;
 *   workspace?:{id:string;origin_opportunity_id?:string|null}|null}}} Selection
 */
import {randomUUID} from 'node:crypto';
import {availableResumeFacts} from './resume-variant.mjs';
import {resumeHasDraft} from './public/resume-document-state.mjs';
import {projectJobResumeMaterials} from './public/resume-optimization-choices.mjs';

const skipTerms=new Set(['负责','内容','相关','要求','能力','工作','经验','进行','拥有','项目','岗位','熟悉','持续']);
/** @param {unknown} text */
const identifiers=text=>String(text??'').normalize('NFKC').toLowerCase();
/** @param {string} text */
function terms(text){
  const raw=identifiers(text),parts=new Set(raw.match(/[a-z][a-z0-9+#.-]{1,30}/g)??[]);
  for(const run of raw.match(/\p{Script=Han}+/gu)??[]){
    for(let i=0;i+1<run.length;i++){const pair=run.slice(i,i+2);if(!skipTerms.has(pair))parts.add(pair);}
  }
  return parts;
}
const personal=/(?:身份证|银行卡|微信号|邮箱地址|联系电话|家庭住址|密码|密钥|病史|疾病|政治面貌|婚育)\s*[:：]?|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|https?:\/\/[^\s]+|(?:\+?86[\s-]*)?1[3-9](?:[\s-]*\d){9}|\d{17}[\dX]|\d{3,4}-\d{7,8}/iu;
/** @param {string} text @param {Profile} profile */
function privateText(text,profile){
  if(personal.test(text))return true;
  const normalized=identifiers(text);
  return ['phone','email','identityNumber','contact','wechat'].some(k=>{
    const value=identifiers(profile.personalInformation?.[k]??'').trim();
    return value.length>=5&&normalized.includes(value);
  });
}
/** @type {Record<string,string>} */
const kinds={work:'work',internship:'work',project:'project',campus:'campus',organization:'campus',other:'other',competition:'other'};
/** @param {{profile:Profile}} state @param {Selection} context */
export function jobMaterialSelection(state,context){
  const {item,job}=context,p=state.profile,w=job.workspace;
  const exact=new Set([job.key,w?.id&&'w:'+w.id,w?.origin_opportunity_id&&'o:'+w.origin_opportunity_id].filter(Boolean));
  const exclusive=item.kind==='custom'&&item.jobKeys.length===1&&exact.has(item.jobKeys[0]);
  const document=item.document,hiddenSections=new Set([...(document.presentation?.hiddenSections??[]),...(document.presentation?.deletedSections??[])]),hiddenExperiences=new Set(document.presentation?.hiddenExperienceIds??[]);
  const jobText=context.jobText.split(/\r?\n/u).map(s=>s.trim()).filter(s=>s&&!privateText(s,p)).join('\n').slice(0,6500);
  const query=terms(jobText),title=privateText(job.title,p)?'目标岗位':job.title.slice(0,200);
  const facts=context.facts.rows;
  const present=facts.filter(x=>kinds[/** @type {string} */ (document.experiences.find(e=>e.experienceId===x.experienceId)?.kind)]&&x.entryType==='experience'&&!privateText(x.title+'\n'+(x.correctedText??x.text),p)&&(x.correctedText??x.text).length<=1500);
  const editable=facts.filter(x=>!privateText(x.title+'\n'+(x.correctedText??x.text),p)&&(x.correctedText??x.text).length<=1500);
  const used=new Set([...document.experiences.flatMap(e=>e.bullets.flatMap(b=>b.evidenceIds??[])),...facts.flatMap(x=>x.currentEvidenceIds??[])]);
  const knownText=new Set([...facts.flatMap(x=>[x.text,x.correctedText]),...document.experiences.flatMap(e=>e.bullets.map(b=>b.text))].filter(Boolean).map(identifiers));
  const owners=new Map(p.experiences.map(e=>[e.id,e])),lead=new Set();
  const candidates=availableResumeFacts(p).flatMap(e=>{
    if(!kinds[e.kind]||hiddenExperiences.has(e.id)||hiddenSections.has(kinds[e.kind])||privateText(e.title,p))return [];
    const owner=owners.get(e.id);
    if(!owner||owner.archivedAt||owner.archived===true)return [];
    const details=Object.fromEntries(Object.entries(owner.resumeDetails??{}).filter(([k,v])=>['role','start','end','institution'].includes(k)&&!privateText(v,p)));
    return e.evidence.filter(f=>f.text.length<=900&&!used.has(f.id)&&!knownText.has(identifiers(f.text.trim()))&&!privateText(f.text,p)).map(f=>{
      const selected=[...terms(e.title+' '+f.text)].filter(t=>query.has(t));
      return {id:f.id,experienceId:e.id,title:e.title,kind:e.kind,text:f.text,details,score:selected.reduce((n,t)=>n+(/[a-z]/.test(t)?3:1),0)};
    }).filter(c=>c.score>=2);
  }).sort((a,b)=>b.score-a.score||a.text.length-b.text.length||a.id.localeCompare(b.id)).filter(c=>{
    const text=identifiers(c.text.trim());
    if(lead.has(text))return false;
    lead.add(text);return true;
  }).slice(0,6);
  let length=0;
  const send=editable.filter(row=>{length+=(row.correctedText??row.text).length;return length<=8500;});
  return {exclusive,hasDraft:resumeHasDraft(item),job:{title,text:jobText},editable:send,replacable:new Set(present.filter(b=>send.includes(b)).map(b=>b.bulletId)),candidates};
}

/** @param {{materials:ReturnType<typeof jobMaterialSelection>;item:Entry}} context @param {Plan} proposal @param {string[]|undefined} replacementIds @param {string[]|undefined} rewriteIds */
export function applyJobMaterialChoices(context,proposal,replacementIds,rewriteIds){
  const available=new Map(context.materials.candidates.map(c=>[c.id,c]));
  /** @template {string} K @template {Record<K,string>} Row @param {Row[]} rows @param {string[]|undefined} ids @param {K} key */
  const chosen=(rows,ids,key)=>{
    const map=/** @type {Map<string,Row>} */ (new Map(rows.map(row=>[row[key],row])));
    if(!Array.isArray(ids)||new Set(ids).size!==ids.length||ids.some(id=>!map.has(id)))throw Error('resume_optimization_selection_required');
    return ids.map(id=>/** @type {Row} */ (map.get(id)));
  };
  const replacements=chosen(proposal.replacements??[],replacementIds,'id');
  const rewrites=chosen(proposal.suggestions??[],rewriteIds,'bulletId');
  if(!replacements.length&&!rewrites.length)throw Error('resume_optimization_selection_required');
  const removed=new Set(replacements.map(row=>row.before.bulletId));
  if(rewrites.some(row=>removed.has(row.bulletId)))throw Error('resume_optimization_selection_required');
  for(const choice of replacements){
    const row=available.get(choice.addition.id);
    if(!row||JSON.stringify(row)!==JSON.stringify(choice.addition)||!context.materials.replacable.has(choice.before.bulletId))throw Error('resume_optimization_stale');
  }
  return projectJobResumeMaterials(context.item.document,{replacements,rewrites,corrections:proposal.corrections??[],additionIds:replacements.map(()=>randomUUID())});
}
