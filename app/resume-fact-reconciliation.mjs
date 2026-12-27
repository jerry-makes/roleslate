// @ts-check
/**
 * @typedef {import('./independent-resume-contract').ClaimSources} Sources
 * @typedef {import('./independent-resume-contract').ClaimJob} Job
 * @typedef {import('./independent-resume-contract').ResumeEvidence} Fact
 * @typedef {import('./independent-resume-contract').ResumeDoc} Doc
 * @typedef {Sources['profile']['experiences'][number]} Owner
 * @typedef {ReturnType<typeof import('./public/resume-optimization-choices.mjs').resumeOptimizationChoices>} Choices
 */
const numbers=/[0-9]+(?:[.,][0-9]+)*/g;
/** @param {unknown} text */
const normalized=text=>String(text??'').normalize('NFKC').replace(/\s+/g,'').replace(/[。！？；，,;]+$/u,'');
/** @param {string} text @returns {string[]} */
const quantities=text=>normalized(text).match(numbers)??[];
/** @param {string} text */
export function numericFactPattern(text){
 const value=normalized(text);
 return /\d/.test(value)&&/\p{L}/u.test(value)?value.replace(numbers,'#'):null;
}
const correctionText=/(?:更正|纠正|修正|曾写|草稿|原先|原为|实际|复核后|最终|改为|应采用|应为)/u;

/** @param {string} note @param {string} earlier */
function explicitCorrection(note,earlier){
 const before=normalized(earlier),after=normalized(note);
 if(before===after||!before||!after)return false;
 const values=quantities(before),other=quantities(after);
 if(!values.length||!other.some(n=>!values.includes(n)))return false;
 if(numericFactPattern(before)===numericFactPattern(after))return true;
 if(!correctionText.test(after))return false;
 const described=[...before.matchAll(/([0-9]+(?:[.,][0-9]+)*)([\p{Script=Han}]{1,10})/gu)];
 return described.some(([,value,detail])=>other.includes(value)&&after.includes(value+detail[0])&&
  (detail.length<2||after.includes(detail.slice(0,3))));
}
/** @param {string} text @param {Fact} fact */
function matchesFact(text,fact){
 const value=normalized(text),source=normalized(fact.text);
 return value===source||value.includes(source);
}
/** @param {string} text @param {Fact} before @param {Fact} after */
function correctedText(text,before,after){
 const previous=before.text.trim(),replacement=after.text.trim();
 const start=text.indexOf(previous);
 if(start>=0&&start===text.lastIndexOf(previous))return text.slice(0,start)+replacement+text.slice(start+previous.length);
 if(normalized(text)===normalized(previous))return replacement;
 // A paraphrase without a uniquely located claim cannot be edited automatically.
 return null;
}
/** @param {string} text @param {string} before @param {string} confirmed */
export function reintroducesRetiredQuantity(text,before,confirmed){
 const older=quantities(before),current=quantities(confirmed),next=quantities(text);
 /** @param {string[]} values @param {string} value */
 const count=(values,value)=>values.filter(n=>n===value).length;
 return older.some(value=>count(older,value)>count(current,value)&&count(next,value)>count(current,value));
}

/** @param {Sources} state @param {Doc} document @param {Choices} choices @param {Job} job */
export function reconcileResumeClaims(state,document,choices,job){
 const profile=state.profile,byId=new Map(profile.evidence.map(fact=>[fact.id,fact])),byOwner=/** @type {Map<string|undefined,Fact[]>} */ (new Map()),
  replacements=/** @type {Map<string,Fact[]>} */ (new Map());
 for(const fact of byId.values()){
  if(!byOwner.has(fact.experienceId))byOwner.set(fact.experienceId,[]);
  /** @type {Fact[]} */ (byOwner.get(fact.experienceId)).push(fact);
  if(fact.replacesId){
   if(!replacements.has(fact.replacesId))replacements.set(fact.replacesId,[]);
   /** @type {Fact[]} */ (replacements.get(fact.replacesId)).push(fact);
  }
 }
 /** @param {Fact} before */
 const activeReplacement=before=>{
  let current=before;
  const visited=new Set();
  while(current.state==='inactive'&&!visited.has(current.id)){
   visited.add(current.id);
   const successors=(replacements.get(current.id)??[]).filter(f=>f.experienceId===before.experienceId);
   if(successors.length!==1)return null;
   current=successors[0];
  }
  return current.state==='active'&&current.resumeReviewState!=='excluded'&&current.resumeReviewState!=='needs_review'?current:null;
 };
 /** @type {{label?:string; text:string}[]} */
 const draftNotes=[];
 for(const draft of state.organization??[]){
  if(draft.status!=='pending'||draft.draftId&&(state.retiredOrganizationDrafts??[]).includes(draft.draftId))continue;
  const labels=new Map(draft.candidate.experiences.map(e=>[e.id,e.title]));
  for(const f of draft.candidate.evidence)draftNotes.push({label:labels.get(f.experienceId),text:f.organizationQuote||f.sourceQuote||f.text});
  for(const label of labels.values())draftNotes.push({label,text:draft.sourceText});
 }
 const session=job.workspace?.job?.session;
 const jobNotes=[...(session?.pendingEvidence??[]),...(session?.userEvidence??[])].map(row=>row.raw_text).filter(Boolean);
 /** @param {unknown} value */
 const labelKey=value=>normalized(value).replace(/[\p{P}\p{S}]/gu,'');
 /** @param {{label?:string}} note @param {Owner|null} owner */
 const scopeMatches=(note,owner)=>{
  const label=labelKey(note?.label),name=labelKey(owner?.title);
  return !!label&&!!name&&(label===name||name.length>=4&&label.includes(name));
 };
 const entries=new Map((document.experiences??[]).flatMap(e=>e.bullets.map(b=>[b.id,b])));
 /** @type {Set<string>} */
 const conflicts=new Set();
 const rows=choices.map(choice=>{
  const ids=choice.entryType==='experience'?entries.get(choice.bulletId)?.evidenceIds??[]:[];
  const owned=profile.experiences.find(e=>e.id===choice.experienceId);
  const homonyms=owned?[]:profile.experiences.filter(e=>labelKey(e.title)===labelKey(choice.title));
  const owner=owned??(homonyms.length===1?homonyms[0]:null);
  const records=byOwner.get(owner?.id)??[];
  const exact=records.filter(f=>matchesFact(choice.text,f));
  const citations=owned?ids.map(id=>byId.get(id)).filter(/** @returns {f is Fact} */ f=>f?.experienceId===owned.id):[];
  const considered=citations.length?citations:exact;
  let text=choice.text;
  /** @type {Map<string,string>} */
  const redirect=new Map();
  for(const before of considered){
   if(before.state!=='inactive')continue;
   const latest=activeReplacement(before);
   if(!latest){
    if(citations.length||matchesFact(text,before))conflicts.add(choice.bulletId);
    continue;
   }
   if(matchesFact(text,latest)&&!matchesFact(text,before)){
    redirect.set(before.id,latest.id);
    continue;
   }
   const replacement=correctedText(text,before,latest);
   if(replacement===null){conflicts.add(choice.bulletId);continue;}
   text=replacement;
   redirect.set(before.id,latest.id);
  }
  if(!owner&&homonyms.some(e=>(byOwner.get(e.id)??[]).some(f=>f.state==='inactive'&&matchesFact(choice.text,f))))conflicts.add(choice.bulletId);
  const observable=(byOwner.get(owner?.id)??[]).filter(f=>f.state==='active'&&matchesFact(text,f));
  for(const current of observable){
   const scoped=profile.evidence.filter(f=>f.id!==current.id&&f.state==='active'&&(f.experienceId===/** @type {Owner} */ (owner).id||
     scopeMatches({label:profile.experiences.find(e=>e.id===f.experienceId)?.title},owner)));
   const uncertain=draftNotes.some(note=>scopeMatches(note,owner)&&explicitCorrection(note.text,current.text))||
     scoped.some(f=>explicitCorrection(f.organizationQuote||f.text,current.text))||
     jobNotes.some(note=>note.includes(/** @type {Owner} */ (owner).title)&&explicitCorrection(note,current.text));
   if(uncertain)conflicts.add(choice.bulletId);
  }
  return {...choice,...(text===choice.text?{}:{correctedText:text}),...(redirect.size&&ids.length?{currentEvidenceIds:[...new Set(ids.map(id=>redirect.get(id)??id))]}:{})};
 });
 return {rows,conflicts:[...conflicts]};
}
