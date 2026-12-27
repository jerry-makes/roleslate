// @ts-check
/** @import {DocumentFact, Experience} from './experience-document.mjs' */
/**
 * @typedef {DocumentFact & {
 *   origin:'user_provided'|'resume'|'needs_confirmation', sourceQuote:string,
 *   replacesId?:string|null
 * }} Fact
 * @typedef {{experiences:readonly Experience[], evidence:readonly Fact[]}} FactProfile
 * @typedef {{id:string, experienceId:string, title:string, text:string}} FactRow
 * @typedef {{original:FactRow, current:FactRow}} FactChange
 * @typedef {{index:number, value:string, unit:string, metric:string}} Amount
 * @typedef {{old:Amount, next:Amount, uncertain:boolean}} Correction
 * @typedef {{old:Fact, next:string, note:Fact}} Proposal
 * @typedef {{f:Fact, i:number, change:Correction}} Candidate
 * @typedef {{raw_text?:string, text?:string, id:string}} Citation
 * @typedef {(string|{id:string}) & {archivedText?:string}} Reference
 * @typedef {object} Projection
 * @property {Set<string>} hidden
 * @property {Map<string,string>} projected
 * @property {Map<string,FactChange>} updates
 * @property {Map<string,FactRow[]>} issues
 * @property {Map<string,FactChange>} derived
 */
// Current evidence is a read-only projection. Original facts, their IDs and
// stored report snapshots are never rewritten, including when inference is safe.
/** @param {unknown} s */
const compact=s=>String(s??'').normalize('NFKC').replace(/\s+/gu,'').toLowerCase();
/** @param {unknown} s */
const label=s=>compact(s).replace(/[\p{P}\p{S}]/gu,'');
const reviewSuffix=/(?:的)?(?:复核|核对|更正|纠正|修正|订正)(?:说明|备注|附注|附记|注释|记录|结果|笔记|补充)$/u;
/** @param {Experience|undefined} e */
const ownerKey=e=>[label(e?.title),e?.resumeDetails?.start??'',e?.resumeDetails?.end??''].join('|');
const numeric=/((?<![\d.])\d{1,10}(?:\.\d{1,4})?)\s*(条|份|位|人次|人|项|次|件|个|家|篇|期|例|笔|单|场|台|套|名|张|页|%|小时|天|个月|年)\s*([\p{Script=Han}]{2,25})/gu;
const metricStop=/并且?|以及|并将|同时|用于|随后|之后|并存|且|分别|的旧值|的记录|的数据为/u;
const earlier=/(?:原(?:先|来|稿|版|记录)?(?:来)?(?:为|是|写|记|填|有|值[:：]?)|草稿(?:里|中|上)?(?:曾)?(?:写|记|填)|曾(?:经)?(?:写|记|填)|(?:旧值|原值)[:：]?|由)(?:了|成|为|的是|录为)?\s*$/u;
const later=/(?:复核|核对|更正|纠正|修正|订正|重数|重新统计)(?:后|结果|发现|确认)?\s*(?:最终|实际|确认|后)?\s*(?:应|已)?(?:采用|确认|应为|计为|是|为|改为|共|得到|有|[:：])?\s*$/u;
const tentative=/可能|如果|假设|暂定|也许|待确认|尚未|不确定|是否|是不是|待核实|尚待|未确认|未复核|未核实|还没|不采用|不认可|不要改|仅供|拟|计划/u;
/** @param {Fact} f */
const factText=f=>f?.origin==='resume'?f.sourceQuote:f?.text;

/** @param {unknown} text @returns {Amount[]} */
function quantities(text){
 return [...String(text??'').matchAll(numeric)].map(m=>({
  index:m.index,value:m[1],unit:m[2],metric:compact(m[3].split(metricStop)[0])
 })).filter(x=>x.metric.length>=2);
}
/** @param {Amount} a @param {Amount} b */
const sameMetric=(a,b)=>a.unit===b.unit&&a.metric===b.metric;
/** @param {unknown} text @returns {Correction|null} */
function revision(text){
 if(typeof text!=='string'||text.length>550)return null;
 const values=quantities(text);
 if(values.length!==2)return null;
 const [old,next]=values;
 if(old.value===next.value||!sameMetric(old,next))return null;
 const previousLead=text.slice(Math.max(0,old.index-28),old.index);
 const correctionLead=text.slice(Math.max(old.index,next.index-26),next.index);
 if(earlier.test(previousLead)&&later.test(correctionLead))return {old,next,uncertain:tentative.test(text)};
 if(tentative.test(text)&&/(?:更正|复核|核对|纠正|修正|改为|核实)/u.test(text)&&earlier.test(previousLead))return {old,next,uncertain:true};
 return null;
}
/** @param {string} oldText @param {Correction} change */
function sourceProjection(oldText, change){
 const matches=quantities(oldText).filter(q=>q.value===change.old.value&&sameMetric(q,change.old));
 if(matches.length!==1)return null;
 const found=matches[0];
 // Only change the unique, explicitly identified field in this source, not any
 // matching number in other statements, facts, experiences, or historical text.
 return oldText.slice(0,found.index)+change.next.value+oldText.slice(found.index+found.value.length);
}

/** @param {FactProfile} profile @param {ReadonlySet<string>|null} [baseSources] @returns {Projection} */
export function currentFactCorrections(profile, baseSources){
 const owner=new Map(profile.experiences.map(e=>[e.id,e]));
 const facts=new Map(profile.evidence.map(f=>[f.id,f]));
 const active=profile.evidence.filter(f=>f.state==='active'&&(!baseSources||baseSources.has(f.id)));
 /** @type {Map<string,Fact[]>} */
 const children=new Map();
 /** @type {Projection['issues']} */
 const issues=new Map();
 /** @type {Projection['updates']} */
 const updates=new Map();
 /** @type {Projection['projected']} */
 const projected=new Map();
 /** @type {Set<string>} */
 const hidden=new Set();
 for(const f of profile.evidence)if(f.replacesId){
  let items=children.get(f.replacesId);if(!items)children.set(f.replacesId,items=[]);
  items.push(f);
 }
 /** @param {Fact} f @param {string} [text] @returns {FactRow} */
 const plainRow=(f,text=factText(f))=>({id:f.id,experienceId:f.experienceId,title:owner.get(f.experienceId)?.title??'',text});
 /** @param {Array<Fact|undefined>} members */
 const issue=(members)=>{
  const rows=[...new Map((/** @type {Fact[]} */(members.filter(Boolean))).map(f=>[f.id,plainRow(f)])).values()];
  for(const row of rows){
   const previous=issues.get(row.id)??[];
   issues.set(row.id,[...new Map([...previous,...rows].map(r=>[r.id,r])).values()]);
   hidden.add(row.id);
  }
 };
 /** @param {Fact} before @param {Fact} next @param {string} [text] */
 const accepted=(before,next,text=factText(next))=>{
  updates.set(before.id,{original:plainRow(before),current:plainRow(next,text)});
  hidden.add(before.id);
 };
 /** @param {Fact} head */
 const successor=(head)=>{
  let at=head;
  /** @type {Set<string>} */
  const seen=new Set();
  while(at&&at.state!=='active'&&!seen.has(at.id)){
   seen.add(at.id);
   const found=(children.get(at.id)??[]).filter(f=>f.experienceId===head.experienceId);
   if(found.length!==1)return null;
   at=found[0];
  }
  return at?.state==='active'&&(!baseSources||baseSources.has(at.id))?at:null;
 };
 for(const f of profile.evidence)if(f.state==='inactive'){
  const current=successor(f);
  if(!current)continue;
  const change=current.origin==='user_provided'?revision(factText(current)):null;
  if(change?.uncertain){issue([f,current]);continue;}
  const linkedFrom=facts.get(/** @type {string} */(current.replacesId))??f;
  let text=change?sourceProjection(factText(linkedFrom),change):null;
  if(change&&(!text||quantities(text).filter(q=>sameMetric(q,change.next)).length!==1))
   text=change.next.value+' '+change.next.unit+change.next.metric;
  if(text)projected.set(current.id,text);
  accepted(f,current,text??factText(current));
 }
 const notes=/** @type {Candidate[]} */(active.map((f,i)=>({f,i,change:f.origin==='user_provided'&&!f.replacesId?revision(factText(f)):null})).filter(n=>n.change));
 const noteIds=new Set(notes.map(n=>n.f.id));
 /** @type {Map<string, Proposal[]>} */
 const proposals=new Map();
 for(const {f,i,change} of notes){
  const reference=label(owner.get(f.experienceId)?.title??'').replace(reviewSuffix,'');
  const explicitNames=new Set([...factText(f).matchAll(/[「“《]([^」”》]{2,100})[」”》]/gu)].map(match=>label(match[1])));
  const candidates=[];
  for(let index=0;index<i;index++){
   const old=active[index];
   if(noteIds.has(old.id))continue;
   const originalTitle=label(owner.get(old.experienceId)?.title);
   // A title overlap alone never establishes replacement. Require this exact
   // owner (including a uniquely identifiable correction note scope) as well as
   // the same metric, unit, old value and a later explicit new value.
   const period=owner.get(f.experienceId)?.resumeDetails??{};
   const originalPeriod=owner.get(old.experienceId)?.resumeDetails??{};
   const samePeriod=['start','end'].every(k=>!period[k]||!originalPeriod[k]||period[k]===originalPeriod[k]);
   const scoped=old.experienceId===f.experienceId||samePeriod&&originalTitle.length>=4&&
    (explicitNames.size===1?explicitNames.has(originalTitle):!explicitNames.size&&originalTitle===reference);
   if(!scoped)continue;
   const next=sourceProjection(factText(old),change);
   if(next)candidates.push({old,next});
  }
  if(change.uncertain||candidates.length!==1){issue([f,...candidates.map(x=>x.old)]);continue;}
  const candidate=candidates[0];
  const peers=proposals.get(candidate.old.id)??[];
  peers.push({...candidate,note:f});proposals.set(candidate.old.id,peers);
 }
 for(const peers of proposals.values()){
  if(peers.length!==1||issues.has(peers[0].old.id)){
   issue([peers[0].old,...peers.map(x=>x.note)]);continue;
  }
  const {old,note,next}=peers[0];
  projected.set(note.id,next);
  accepted(old,note,next);
 }
 // A bare differently counted sentence from the same scope does not tell us
 // which value is right. Keep both for review, but do not feed them as current.
 /** @type {Map<string, {f:Fact, value:string}[]>} */
 const pairs=new Map();
 for(const f of active){
  if(hidden.has(f.id)||noteIds.has(f.id))continue;
  const text=projected.get(f.id)??factText(f);
  const amounts=quantities(text);
  if(amounts.length!==1||(text.match(/\d+(?:\.\d+)?/gu)??[]).length!==1)continue;
  const q=amounts[0],e=owner.get(f.experienceId);
  const group=ownerKey(e)+'|'+q.unit+'|'+compact(text.slice(0,q.index)+'#'+text.slice(q.index+q.value.length));
  const rows=pairs.get(group)??[];
  rows.push({f,value:q.value});pairs.set(group,rows);
 }
 for(const rows of pairs.values())if(new Set(rows.map(r=>r.value)).size>1)issue(rows.map(r=>r.f));
 for(const [id,row] of updates)if(issues.has(row.current.id)){
  issue([facts.get(id),.../** @type {FactRow[]} */(issues.get(row.current.id)).map(r=>facts.get(r.id))]);
  updates.delete(id);
 }
 const derived=new Map([...projected].filter(([id])=>!hidden.has(id)).map(([id,text])=>{
  const fact=/** @type {Fact} */(facts.get(id));return [id,{original:plainRow(fact),current:plainRow(fact,text)}];
 }));
 return {hidden,projected,updates,issues,derived};
}

/** @param {Projection} view @param {Iterable<Reference>} ids */
export function factChangesFor(view, ids){
 /** @type {Map<string,FactChange>} */
 const corrected=new Map();
 /** @type {Map<string,FactRow>} */
 const needsReview=new Map();
 for(const item of ids){
  const id=typeof item==='string'?item:item.id,derived=view.derived.get(id);
  const changedSource=derived&&typeof item.archivedText==='string'&&item.archivedText!==derived.current.text;
  const change=view.updates.get(id)??(changedSource?derived:null);
  if(change)corrected.set(id,change);
  for(const row of view.issues.get(id)??[])needsReview.set(row.id,row);
 }
 return corrected.size||needsReview.size?{corrected:[...corrected.values()],needsReview:[...needsReview.values()]}:null;
}

// Check only quantified statements backed by an identified corrected fact.
// An independently cited source that actually confirms the same metric/value
// is allowed; arbitrary occurrences of that number never trigger a rewrite.
/** @param {Projection} view @param {readonly Citation[]} sources @param {string} text */
export function retiredFactReferences(view,sources,text){
 if(!view.updates.size)return [];
 const claims=quantities(text);
 if(!claims.length)return [];
 const ids=new Set(sources.map(f=>f.id));
 const known=sources.flatMap(f=>quantities(f.raw_text??f.text));
 const unsupported=claims.filter(item=>!known.some(q=>q.value===item.value&&sameMetric(q,item)));
 if(!unsupported.length)return [];
 return [...view.updates.values()].filter(({original,current})=>ids.has(current.id)&&
  quantities(original.text).some(q=>unsupported.some(item=>item.value===q.value&&sameMetric(q,item))));
}
