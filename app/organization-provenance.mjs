// @ts-check
/**
 * @typedef {import('./organization-contract').Span} Span
 * @typedef {import('./organization-contract').Section} Section
 * @typedef {import('./organization-contract').Scope} Scope
 * @typedef {import('./organization-contract').Binding} Binding
 * @typedef {import('./organization-contract').Answer} Answer
 * @typedef {import('./organization-contract').Question} Question
 * @typedef {import('./organization-contract').Fact & {organizationSpan:Span,organizationQuote:string}} Fact
 * @typedef {import('./organization-contract').Previous} Previous
 * @typedef {import('./organization-contract').AnalysisOrigin} AnalysisOrigin
 * @typedef {import('./organization-contract').Pending} Pending
 * @typedef {import('./organization-contract').Context} Context
 * @typedef {import('./organization-contract').Item} Item
 * @typedef {import('./organization-contract').Reply} Reply
 * @typedef {import('./organization-contract').Located} Located
 * @typedef {import('./organization-contract').Row} Row
 * @typedef {import('./organization-contract').Grounded} Grounded
 * @typedef {import('./organization-contract').Suggestion} Suggestion
 * @typedef {import('./organization-contract').Material} Material
 * @typedef {import('./experience-document.mjs').Details} Details
 * @typedef {import('./organization-import-coverage.mjs').ProviderFact} ProviderFact
 */
import {educationFieldPoint,experiencePeriod,standaloneExperienceDate} from './public/resume-experience-source.mjs';

import {reportArchiveFieldQuestions} from './public/experience-fields.mjs';

// Work only against the material of this proposal. Positions refer to the unmodified UTF-16 input.
/** @param {string} text @param {number[]} [cuts] */
export function sourceSections(text,cuts=[]) {
 const starts=[0,...cuts],paragraphs=[0,...Array.from(text.matchAll(/\r?\n[ \t]*\r?\n[ \t]*/g),m=>m.index+m[0].length)];
 /** @param {string} part */
 const hasHeading=part=>/^[^\n。！？；;：:]{1,100}\r?\n\S/.test(part.trimStart());
 const headed=hasHeading(text.slice(0,paragraphs[1]));
 for(let i=1;i<paragraphs.length;i++){
  const start=paragraphs[i];
  if(start<text.length&&(!headed||hasHeading(text.slice(start,paragraphs[i+1]))))starts.push(start);
 }
 // Explicitly titled entries may follow directly, without a separating blank line.
 const titles=[...text.matchAll(/^(?:#{1,4}\s+[^\r\n]{1,100}|[^\r\n。！？；;：:]{1,18}[「《【][^\r\n」》】]{1,70}[」》】])\s*?(?=\r?$)/gm)];
 if(titles.length>1)for(const title of titles)starts.push(title.index);
 const sorted=[...new Set(starts)].sort((a,b)=>a-b);
 return sorted.map((start,i)=>({id:'s'+(i+1),start,end:sorted[i+1]??text.length,text:text.slice(start,sorted[i+1]??text.length)}));
}

/** @param {string} text @param {string|undefined} quote @param {number} start @param {number} end */
export function uniqueSpan(text,quote,start,end) {
 if(!quote)return null;
 const at=text.indexOf(quote,start);
 if(at<0||at+quote.length>end)return null;
 const next=text.indexOf(quote,at+1);
 return next>=0&&next+quote.length<=end?null:{start:at,end:at+quote.length};
}

/** @param {Pending} proposal @param {Answer[]} answers @param {string} source @param {AnalysisOrigin} [origin] */
export function continuationContext(proposal,answers,source,origin) {
 if(!proposal||proposal.status!=='pending'||!Array.isArray(answers)||(!answers.length&&!proposal.candidate?.organizationAnswers?.length)||
    (proposal.analysisOrigin?.evidenceId??null)!==(origin?.evidenceId??null)||
    (proposal.analysisOrigin?.historyId??null)!==(origin?.historyId??null)||
    (proposal.analysisOrigin?.workspaceId??null)!==(origin?.workspaceId??null))throw Error('organization_invalid');
 const prior=proposal.candidate, bindings=[...(prior.organizationAnswers??[])], seen=new Set();
 const required=origin?.evidenceId||proposal.draftMode==='description'?reportArchiveFieldQuestions(prior):[];
 let material=proposal.sourceText;
 for(const a of answers){
  const owner=prior.experiences.find(e=>e.id===a.owner), index=/** @type {readonly (typeof owner)[]} */ (prior.experiences).indexOf(owner);
  const original=typeof a.key==='string'?prior.organizationQuestions?.[Number(a.key.slice(2))]:null;
  const question=/^q:\d+$/.test(a.key)&&original?.item_index===index&&original.question===a.original?original:
   prior.evidence.find(f=>a.key==='f:'+f.id&&f.experienceId===a.owner&&f.organizationNeedsConfirmation&&f.question===a.original)??
   required.find(q=>q.key===a.key&&q.experienceId===a.owner&&q.question===a.original);
  if(!owner||!question||!a.original||typeof a.answer!=='string'||!a.answer.trim()||seen.has(a.key))throw Error('organization_invalid');
  const label=prior.experiences.filter(e=>e.title===owner.title).length===1?owner.title:'第'+(index+1)+'段经历';
  if(a.question!==a.original&&a.question!==label+'：'+a.original)throw Error('organization_invalid');
  seen.add(a.key);
  material+='\n\n补充问题：'+a.question+'\n用户回答：';
  const start=material.length;
  material+=a.answer;
  bindings.push({owner:a.owner,field:question.field??'content',question:a.original,start,end:material.length});
 }
 if(source!==material)throw Error('organization_invalid');
 return {prior,baseEnd:prior.organizationBaseEnd??proposal.sourceText.length,bindings};
}

// Inline accounts can introduce separate named settings without using headings or blank lines.
/** @param {Section} section */
function narrativeIntervals(section){
 /** @type {{at:number,subject:string}[]} */
 const starts=[];
 const introductions=/(?:^|(?<=[。！？；;\n]))[ \t]*(?:(?:我|本人)(?:曾经?)?)?在(?!该|此|这[个段次]|同一|本次)([^，,。！？；;\r\n]{2,72}?(?:实习|工作|项目|活动|比赛|竞赛|实践|志愿服务|任职|就读))(?:期间|时|中|里)[，,]/gu;
 for(const m of section.text.matchAll(introductions))starts.push({at:section.start+m.index,subject:m[1]});
 if(starts.length<2||new Set(starts.map(m=>m.subject)).size!==starts.length)return [];
 return starts.map((m,i)=>({...section,start:i?m.at:section.start,end:starts[i+1]?.at??section.end}));
}
/** @param {string} source @param {Item[]} items @param {Section[]} sections */
function scopesFor(source,items,sections) {
 const intervals=new Map(sections.map(s=>[s.id,narrativeIntervals(s)]));
 const scopes=items.map(item=>{
  const title=item.title?.trim();
  const headed=sections.filter(s=>title&&s.text.trimStart().split(/\r?\n/,1)[0].includes(title));
  const cited=sections.filter(s=>item.facts?.some(f=>f.source_quote&&s.text.includes(f.source_quote)));
  const selected=item.source_id?sections.find(s=>s.id===item.source_id):
   headed.length===1?headed[0]:cited.length===1?cited[0]:null;
  if(!selected||headed.length&&!headed.includes(selected)||item.source_id&&!item.source_anchor?.trim())return null;
  if(item.source_anchor&&!uniqueSpan(source,item.source_anchor,selected.start,selected.end))return null;
  const spans=/** @type {Section[]} */ (intervals.get(selected.id));
  if(spans.length){
   const quotes=[item.source_anchor,...(item.facts??[]).filter(f=>{
    const span=uniqueSpan(source,f.source_quote,selected.start,selected.end);
    return !span||supportsParticipation(source,span,f,item);
   }).map(f=>f.source_quote)].filter(Boolean);
   const owners=spans.filter(s=>quotes.some(quote=>uniqueSpan(source,quote,s.start,s.end)));
   if(owners.length!==1)return null;
   const own=owners[0];
   if(quotes.some(q=>uniqueSpan(source,q,selected.start,selected.end)&&!uniqueSpan(source,q,own.start,own.end)))return null;
   const text=source.slice(own.start,own.end);
   return {...own,text,anchor:item.source_anchor||'',headed:!!title&&text.includes(title)};
  }
  return {...selected,anchor:item.source_anchor||'',headed:headed.includes(selected)};
 });
 // Evidence and titles are compared in source order, independently of model ordering.
 for(const section of sections){
  const owners=scopes.map((s,i)=>s?.id===section.id&&['experience','education'].includes(items[i].category)?i:-1).filter(i=>i>=0);
  if(owners.length<2||/** @type {Section[]} */ (intervals.get(section.id)).length)continue;
  // Ground co-located events by their own verbatim passages, even when their
  // display titles are paraphrases. Shared wording alone never establishes a boundary.
  /** @type {Map<string|undefined,number>} */
  const anchors=new Map();
  for(const i of owners){const q=items[i].source_anchor;anchors.set(q,(anchors.get(q)??0)+1);}
  const regions=owners.map(i=>{
   const item=items[i],scope=/** @type {Scope} */ (scopes[i]);
   /** @type {Set<string|undefined>} */
   const quotes=new Set((item.facts??[]).filter(f=>!f.needs_confirmation).map(f=>f.source_quote));
   if(anchors.get(item.source_anchor)===1)quotes.add(item.source_anchor);
   let region=null;
   for(const quote of quotes){
    const span=uniqueSpan(source,quote,scope.start,scope.end);
    if(span)region=region?{i,start:Math.min(region.start,span.start),end:Math.max(region.end,span.end)}:{i,...span};
   }
   return region;
  });
  if(regions.every(Boolean)){
   const complete=/** @type {(Span & {i:number})[]} */ (regions);
   complete.sort((a,b)=>a.start-b.start);
   if(complete.every((r,j)=>!j||complete[j-1].end<=r.start)){
    for(const r of complete)scopes[r.i]={.../** @type {Scope} */ (scopes[r.i]),start:r.start,end:r.end,text:source.slice(r.start,r.end)};
    continue;
   }
  }
  const marks=/** @type {{i:number,span:Span}[]} */ (owners.map(i=>({i,span:uniqueSpan(source,items[i].title,section.start,section.end)})).filter(m=>m.span)).sort((a,b)=>a.span.start-b.span.start);
  for(const m of marks){
   const next=marks.find(n=>n.span.start>m.span.start);
   if(marks.some(n=>n.span.start!==m.span.start)){
    /** @type {Scope} */ (scopes[m.i]).start=m.span.start;/** @type {Scope} */ (scopes[m.i]).end=next?.span.start??section.end;
   }
  }
 }
 return scopes;
}
/** @param {Span} a @param {Span} b */
const overlaps=(a,b)=>a.start<b.end&&b.start<a.end;
/** @param {Previous|undefined} prior @param {Scope} scope @param {Item} item @param {Located[]} facts */
function previousOwner(prior,scope,item,facts) {
 if(!prior)return null;
 const metas=prior.organizationItems??[];
 const inScope=prior.experiences.filter(e=>{
  const meta=metas.find(m=>m.experienceId===e.id);
  return meta?.category===item.category&&(!meta.sourceId||meta.sourceId===scope.id);
 });
 const hits=inScope.filter(e=>prior.evidence.some(f=>f.experienceId===e.id&&facts.some(g=>
  f.organizationSpan?overlaps(g.span,f.organizationSpan):g.source_quote===f.organizationQuote)));
 if(hits.length===1)return hits[0];
 const exact=inScope.filter(e=>{
  const m=metas.find(m=>m.experienceId===e.id);
  return e.title===item.title&&e.kind===item.kind&&m?.sourceId===scope.id;
 });
 return exact.length===1&&!hits.length?exact[0]:null;
}

/** @param {string} previous @param {string} next */
function updatedArtifactHandoff(previous,next) {
 const artifact=next.match(/^(?:把|将)(?:修订|修正|校正|校订|复核|核对|确认|最终|上述|这份|这批|更新|整理|汇总|编制|制作|去重)(?:后的|过的|的)?([^，。；;\n]{1,16}?)(?:交给|移交给|提交给|交付给|发给)/)?.[1];
 return artifact&&/(?:复核|核对|校对|清点|盘点|修订|修正|校正|整理|汇总|编制|制作|更新)/.test(previous)&&
    (artifact.length>1&&previous.includes(artifact)||
     /^(?:编号|序号|索引|清单|表)$/.test(artifact)&&/(?:记录|清册|卡片|清单|登记表|资料|卡|表|单)[了。]?$/.test(previous)||
      artifact==='清单'&&/(?:清点|盘点).*(?:物品|物料|库存|件数)/.test(previous)||
      /^(?:名单|名册)$/.test(artifact)&&/^(?:把|将)去重/.test(next)&&
      /(?:报名|签到|出席|参会|参赛|参与者|访客)(?:人员)?(?:记录|数据|名单|名册|登记表)[。]?$/.test(previous))&&
    !/(?:另|其他|无关|顺便|同时)/.test(next)&&
    !/(?:同事|对方|队友|客户)(?:负责|完成|复核|校对)/.test(previous);
}

/** @param {Located[]} facts @param {string} source */
function chainFacts(facts,source) {
 const sorted=[...facts].sort((a,b)=>a.span.start-b.span.start||b.span.end-a.span.end),joined=/** @type {Located[]} */ ([]);
 /** @param {string} s */
 const clausesOf=s=>s.normalize('NFKC').split(/[,，。；;！!]/).map(c=>c.replace(/\s+/g,'')).filter(Boolean);
 /** @param {string[]} whole @param {string[]} part */
 const covers=(whole,part)=>part.length>0 && part.every(clause=>whole.includes(clause));
 // Remove repeated clauses only when both facts cite overlapping evidence from this event.
 // A covered shorter claim adds nothing; a different action or number remains.
 /** @type {Located[]} */
 const grounded=[];
 for(const fact of sorted){
  const clauses=clausesOf(fact.text);
  const peers=grounded.filter(other=>other.answer===fact.answer&&overlaps(other.span,fact.span)&&
   !other.needs_confirmation&&!fact.needs_confirmation);
  if(peers.some(other=>covers(clausesOf(other.text),clauses)))continue;
  for(const other of peers)if(covers(clauses,clausesOf(other.text))&&fact.span.start<=other.span.start&&fact.span.end>=other.span.end)
   grounded.splice(grounded.indexOf(other),1);
  grounded.push(fact);
 }
 for(const f of grounded){
  const last=joined.at(-1);
  const sameSpan=last&&last.span.start===f.span.start&&last.span.end===f.span.end;
  if(sameSpan&&!last.needs_confirmation&&!f.needs_confirmation&&last.answer===f.answer&&
     [last.fact_category,f.fact_category].every(c=>['action','result'].includes(c))&&
     !/[；;\n]|另(?:一|外)|其他(?:活动|项目|任务)/.test(f.source_quote)&&
     f.source_quote.split(/[，,。]/).filter(Boolean).some((part,i,parts)=>parts.length===2&&i===1&&
      (/^(?:据此|以此|从而)/.test(part)||updatedArtifactHandoff(parts[0],part)))){
   last.text=f.source_quote;continue;
  }
  if(last&&!last.needs_confirmation&&!f.needs_confirmation&&last.span.end<=f.span.start&&
    last.answer===f.answer&&['action','result'].includes(last.fact_category)&&['action','result'].includes(f.fact_category)){
   const gap=source.slice(last.span.end,f.span.start);
   // Only join a directly expressed hand-off or explicit dependent result.
   const dependency=/^(?:[,，]\s*|[。；;]\s*(?=随后|之后|据此|以此|完成后|核对后|测试通过后|验证后))$/.test(gap);
   const result=/^(?:(?:随后|之后|据此|以此|完成后|核对后|测试通过后|验证后)[，,]?\s*|(?:将|把).{1,48}(?:交给|提交|交付|移交|发给|汇总成|整理为)|形成|从而)/.test(f.source_quote);
   // A text edit or summary may contain information absent from a short quote.
   /** @param {Located} g */
   const literal=g=>g.source_quote.includes(g.text.replace(/[。.!！]+$/,'').trim());
   const otherEvent=/另(?:一|外|行)|其他(?:活动|项目|事项|任务)|与此同时/.test(f.source_quote);
   const refersBack=/^(?:据此|以此|从而|形成|测试通过后|验证后)/.test(f.source_quote);
   // Carry an immediately preceding production/revision into the hand-off of its output.
   // Keep unrelated objects or a change of actor/task as separate facts.
   const revisionHandoff=updatedArtifactHandoff(last.source_quote,f.source_quote);
   if(dependency&&result&&(refersBack||revisionHandoff)&&!otherEvent){
    const quote=source.slice(last.span.start,f.span.end);
    // Keep both independently grounded descriptions if they paraphrase the source.
    last.text=literal(last)&&literal(f)?quote:last.text.replace(/[。.!！]?$/,'。')+f.text;
    last.span={start:last.span.start,end:f.span.end};last.source_quote=quote;continue;
   }
  }
  joined.push({...f});
 }
 return joined;
}

// A clipped quote can omit a preceding denial. Mixed statements must still contain
// affirmative source support for the claimed action or skill.
const deniedAction=/^(?:(?:本人|我|个人|此前|之前|也|但|并|还|目前|暂时|实际|当时)\s*)*(?:没有|没|未曾|尚未|从未|并未|未)(?:曾经?|独立|直接|实际|亲自|单独)*(?:做过?|撰写|编写|写过?|进行|负责|承担|组织|设计|开发|参与|使用|掌握|接触|主持)/u;
/** @param {string} material @param {Span} span @param {ProviderFact} fact @param {Item} item */
function supportsParticipation(material,span,fact,item){
 const prefix=material.slice(Math.max(0,span.start-120),span.start).split(/[，,。！？；;\n]/).at(-1);
 const clauses=(prefix+material.slice(span.start,span.end)).split(/[，,。！？；;\n]/).map(s=>s.trim()).filter(Boolean);
 const affirmative=clauses.filter(s=>!deniedAction.test(s));
 if(affirmative.length===clauses.length)return true;
 const claims=item.category==='skill'?[item.title,fact.text]:[fact.text];
 return claims.every(s=>affirmative.some(c=>c.includes(s.trim().replace(/[。.!！]+$/,''))));
}
/** @param {string} source @param {Reply} value @param {Context} [ctx] */
export function groundedItems(source,value,ctx={}) {
 const base=source.slice(0,ctx.baseEnd??source.length),sections=sourceSections(base,ctx.importCuts);
 const scopes=scopesFor(base,value.items,sections);
 /** @type {Row[]} */
 const rows=[];
 const sourceClauses=base.split(/[，,。！？；;\n]/).map(s=>s.trim());
 for(const [i,item] of value.items.entries()){
  if(item.category==='skill'){
   const mentions=sourceClauses.filter(clause=>clause.includes(item.title.trim()));
   if(mentions.length&&mentions.every(clause=>deniedAction.test(clause)))continue;
  }
  const scope=scopes[i];if(!scope)continue;
  const rawFacts=item.facts.flatMap(f=>{
   const span=uniqueSpan(base,f.source_quote,scope.start,scope.end);
   return span&&supportsParticipation(base,span,f,item)?[{...f,span}]:[];
  });
  const old=previousOwner(ctx.prior,scope,item,rawFacts);
  if(ctx.prior&&!old&&!ctx.materialRerun)continue;
  const owned=ctx.bindings?.filter(b=>b.owner===old?.id)??[];
  const facts=item.facts.flatMap(f=>{
   const local=rawFacts.find(g=>g.source_quote===f.source_quote&&g.text===f.text);
   const matches=owned.map(b=>({b,span:uniqueSpan(source,f.source_quote,b.start,b.end)})).filter(r=>r.span);
   if(matches.length===1&&!local){
    const {b,span}=/** @type {{b:Binding,span:Span}} */ (matches[0]),answer=source.slice(b.start,b.end);
    if((b.field==='content'||item.category==='skill')&&!supportsParticipation(source,span,f,item))return [];
    if(b.field!=='content'&&/不确定|不清楚|记不清|不记得|并非|不是|没有|未担任|另(?:一个|一项|一次)|大概|可能/.test(answer)&&
      (!f.needs_confirmation||f.source_quote!==answer))return [];
    return [{...f,span,answer:b.start,field:boundField(b)}];
   }
   return local?[{...f,span:local.span}]:[];
  });
  if(!facts.length)continue;
  const questions=(value.questions??[]).filter(q=>q.item_index===i&&(!q.source_quote||
   uniqueSpan(base,q.source_quote,scope.start,scope.end)||owned.some(b=>uniqueSpan(source,q.source_quote,b.start,b.end))));
  rows.push({item,index:i,scope,old,facts,questions});
 }
 // With an explicit title/heading and overlapping literal evidence in the same event,
 // a redundant alias can contribute additional evidence. Never merge across sections.
 /** @type {(Row & {safe?:Located[]})[]} */
 const winners=[];
 for(const row of [...rows].sort((a,b)=>Number(b.scope.headed)-Number(a.scope.headed)||a.index-b.index)){
  const peer=winners.find(p=>p.scope.id===row.scope.id&&p.scope.start===row.scope.start&&p.scope.end===row.scope.end&&p.item.category===row.item.category&&p.item.kind===row.item.kind&&
    (!p.old||!row.old||p.old.id===row.old.id)&&
    (p.scope.headed&&(p.item.title===row.item.title||!row.scope.headed)||
     p.facts.length===1&&row.facts.length===1&&p.facts[0].source_quote.trim()===p.scope.text.trim()&&!/[。！？；;\n].+\S/.test(p.scope.text.trim()))&&
    row.facts.some(f=>['action','result','skill'].includes(f.fact_category)&&p.facts.some(g=>g.span.start===f.span.start&&g.span.end===f.span.end))&&
    (row.facts.every(f=>p.facts.some(g=>g.span.start<=f.span.start&&g.span.end>=f.span.end))||
     (p.scope.anchor&&p.scope.anchor===row.scope.anchor&&p.scope.text.trimStart().split(/\r?\n/,1)[0]===p.scope.anchor&&
      row.facts.every(f=>p.facts.some(g=>row.facts.some(shared=>shared.span.start===g.span.start&&shared.span.end===g.span.end)&&
       !/[。！？；;\r\n]/.test(source.slice(Math.min(f.span.end,g.span.end),Math.max(f.span.start,g.span.start)))))))&&
    Object.entries(row.item.details??{}).every(([k,v])=>!v||!p.item.details?.[k]||v===p.item.details[k]));
  if(peer){
   peer.questions.push(...row.questions.filter(q=>!peer.questions.some(g=>g.question===q.question)));
   // Different facts can legitimately cite the same passage. Preserve distinct content.
   for(const f of row.facts){
    const same=peer.facts.find(g=>g.span.start===f.span.start&&g.span.end===f.span.end);
    if(same&&!f.needs_confirmation&&!same.needs_confirmation){
     if(same.text!==f.text&&!same.text.includes(f.text))same.text=same.source_quote;
    }else if(!peer.facts.some(g=>g.text===f.text&&g.source_quote===f.source_quote))peer.facts.push(f);
   }
   const details={...row.item.details,...Object.fromEntries(Object.entries(peer.item.details??{}).filter(([,v])=>v))};
   if(peer.item.date_evidence && row.item.date_evidence){
    for(const key of Object.keys(peer.item.date_evidence)){
     if(!/** @type {Details} */ (peer.item.date_evidence)[key] && row.item.details?.[key]===details[key])
      peer.item={...peer.item,date_evidence:{...peer.item.date_evidence,[key]:row.item.date_evidence[key]}};
    }
   }
   peer.item={...peer.item,details};
  }else winners.push(row);
 }
 for(const r of winners){
  // Without distinguishable source intervals, do not give one occurrence to two owners.
  const rivals=winners.filter(other=>other!==r&&other.item.category===r.item.category&&other.scope.id===r.scope.id);
  const unclear=rivals.some(other=>other.scope.start===r.scope.start&&other.scope.end===r.scope.end&&!r.scope.headed&&!r.scope.anchor);
  r.safe=unclear?[]:r.facts.filter(f=>!rivals.some(other=>(other.scope.headed||!r.scope.headed)&&other.facts.some(g=>overlaps(g.span,f.span))));
  if(r.safe.length)r.safe=chainFacts(r.safe,source);
 }
 return /** @type {Grounded[]} */ (winners).filter(r=>r.safe.length).sort((a,b)=>a.index-b.index);
}

// A period next to this unique heading belongs to the candidate even when the model only quoted its actions.
/** @param {string} source @param {Span} scope @param {string} title */
function headingPeriod(source,scope,title){
 const fragment=source.slice(scope.start,scope.end),lines=fragment.split(/\r?\n/);
 const hits=lines.map((line,i)=>({line,i})).filter(({line})=>line.includes(title)&&line.length<=140&&!/[。！？]/.test(line));
 if(hits.length!==1)return null;
 const {line,i}=hits[0],header=line.trim(),suffix=header.slice(header.indexOf(title)+title.length).replace(/^[\s|｜·,，;；:：]+/,'');
 const adjacent=lines.slice(i+1).find(s=>s.trim())?.trim();
 for(const quote of [suffix,adjacent]){
  const period=experiencePeriod(quote);
  if(period&&!period.rest)return {period,quote:/** @type {string} */ (quote)};
 }
 return null;
}

// Accept a date embedded in a complete answer to this candidate's date question.
// Other events, action dates, alternatives and estimates are not experience boundaries.
const monthToken = /(?:19|20)\d{2}\s*[年./-]\s*\d{1,2}(?:\s*月(?:\s*\d{1,2}\s*[日号])?|[./-]\d{1,2})?/g;
const answerSubject = /^(?:我(?:的)?|本人(?:的)?)?(?:(?:(?:这(?:一)?段|这次|这份|本次|本段|该)[\p{Script=Han}]{0,8}?)?(?:实习|项目|工作|经历|活动|学业|学习))?/u;
// Older organizers sometimes tagged a structural question as free text. Only
// disambiguate a single explicit field; its answer still has to stand on its own.
/** @param {string} question */
const asksPeriod = question => /起止|(?:时间|日期|年月)(?:的)?(?:范围|区间|跨度)|(?:开始|起始).{0,8}(?:和|与|到|及|何时).{0,4}结束|(?:何时|哪年|哪月).{0,5}(?:至|到).{0,5}(?:何时|哪年|哪月)/.test(question??'');
/** @param {Binding} binding */
export function boundField(binding){
 if(binding.field!=='content')return binding.field;
 const q=binding.question??'';
 const fields=/** @type {[string,RegExp][]} */ ([
  ['role',/(?:职位|岗位|职务)(?:的)?名称|(?:担任|承担)(?:了)?(?:什么|哪个)(?:职位|职务|岗位|角色)/],
  ['start',/(?:开始|起始|入职|入学).{0,5}(?:年月|时间|日期|哪年|何时)|(?:哪年哪月|何时|什么时候).{0,3}(?:开始|入职|入学)/],
  ['end',/(?:结束|离职|毕业).{0,5}(?:年月|时间|日期|哪年|何时)|(?:哪年哪月|何时|什么时候).{0,3}(?:结束|离职|毕业)/],
 ]).filter(([,pattern])=>pattern.test(q));
 return fields.length===1?fields[0][0]:'content';
}
/** @param {string} raw */
function roleClaim(raw){
 const text=raw.normalize('NFKC').trim().replace(/[。.!！]$/,'').trim();
 if(!text||/[？?]/.test(text)||/并非|(?:不|未|没|想|拟|将|会|可能|预计|计划|打算|考虑|希望|准备|代为|临时替).{0,6}(?:担任|出任|任职|岗位|职位)|(?:不确定|不记得|记不清|好像|也许|或者|另一段|其他经历|如果|但其实|并不是)/.test(text))return null;
 const explicit=text.match(/^(?:(?:我|本人)(?:曾经|曾|当时)?(?:在|于)([^，,。；;！？\n]{1,48}?)|(?:我|本人)?(?:曾经|曾|当时)?)(?:担任(?:了)?|出任|任职为|的(?:岗位|职位|职务)(?:名称)?是)([^，,。；;！？\n]{1,36})$/u);
 if(explicit?.[1]&&/(?:的同事|的同学|的上司|的主管|的朋友|另一个项目)/.test(explicit[1]))return null;
 const role=(explicit?.[2]??text).trim();
 if(!role||!/^[\p{L}\p{N}·、 /-]{1,36}$/u.test(role)||/[、/或]|(?:和|以及).*(?:经理|员|师|生|组长)|(?:参与|负责了|协助|整理了|担任|不|没|预计|计划|想做|可能|希望|尚未|工作内容)/.test(role))return null;
 if(!explicit&&/^(?:我|你|他|她|本人|同事|同学|朋友)|(?:是|并非|可能|希望|曾经|担任|计划)/.test(role))return null;
 if(!explicit&&!/^(?:[\p{L}\p{N}· -]{0,22})(?:实习生|工程师|设计师|分析师|专员|助理|经理|组长|队长|成员|志愿者|负责人|编辑|顾问|代表|老师|讲师|店员|职员|主管|总监|协调员|调度员)$/u.test(role))return null;
 return {role,organization:explicit?.[1]?.trim()};
}
/** @param {string} quote @returns {{role:string,organization?:string}|null} */
function projectResponsibility(quote){
 const text=quote.trim(),match=text.match(/^(?:我|本人)?(?:主要)?((?:负责|承担)[^，,。；;！？\n]{2,48})(?=[，,。；;！？\n]|$)/u);
 // A responsibility phrased as a question or attributed to a different person is not a personal claim.
 if(!match||/^[?？]/.test(text.slice(match[0].length))||/[?？]|记不清|不记得|说不准|不清楚|无法确认|好像|也许/.test(match[1])||/如果|可能|预计|考虑|计划|打算|未确定|不确定|另外的项目|别人的|并非|其实没有|实际未|并没有|并不负责|不是我|另有他人/.test(text))return null;
 const attribution=match[1].match(/^((?:负责|承担).+?)(?:的(?:人)?|负责人|承担者)(?:是|为)(.+)$/u);
 if(attribution)return /^(?:我|本人|我本人|我自己)$/.test(attribution[2])?{role:attribution[1]}:null;
 return {role:match[1]};
}
/** @param {string} source @param {Binding[]} answers @param {string|undefined} existingInstitution @param {string|undefined} kind */
export function roleFromAnswers(source,answers,existingInstitution,kind){
 /** @type {Map<string,Suggestion>} */
 const roles=new Map();
 for(const answer of answers){
  if(boundField(answer)!=='role')continue;
  const quote=source.slice(answer.start,answer.end),claim=roleClaim(quote)??(kind==='project'?projectResponsibility(quote):null);
  if(!claim)continue;
  if(existingInstitution&&claim.organization&&claim.organization!==existingInstitution){
   const suffix=claim.organization.startsWith(existingInstitution)?claim.organization.slice(existingInstitution.length):null;
   if(!suffix||!/^(?:服务)?(?:工作室|有限公司|有限责任公司|股份有限公司|公司|团队)$/.test(suffix))continue;
  }
  roles.set(claim.role,{value:claim.role,quote,span:{start:answer.start,end:answer.end},sourceType:'ai_quote',evidenceId:null,status:'suggested',needsReview:false});
 }
 return roles.size===1?roles.values().next().value:null;
}
/** @param {string} field @param {string} raw */
function answerBoundary(field,raw){
 const text=raw.normalize('NFKC').trim().replace(/\s+/g,'').replace(/[。.!！]+$/u,'');
 const explicitNow=field==='end'&&text.match(/^(.+?)[,，;；。](?:预计|计划|预期)(?:于|在)?(?:19|20)\d{2}[^,，;；。]{0,15}(?:结束|毕业|离职)$/);
 if(explicitNow && answerBoundary('end',explicitNow[1])==='至今')return '至今';
 if(!text || /预计|预期|计划|拟于|可能|也许|大约|大概|不确定|不清楚|记不清|好像|举例|例如|假如|另一|其他|上一次|上一份|之前那|不是|并非|或者|还是/.test(text))return null;
 const clause=text.replace(answerSubject,'');
 if(field==='end'&&/^(?:至今|迄今|(?:目前|现在|截至目前)?(?:仍在(?:进行|继续|实习|职|读)中?|还在(?:进行|实习|读)|尚未结束|未结束)|(?:持续|一直)至今)$/.test(clause))return '至今';
 const matches=[...text.matchAll(monthToken)];
 if(matches.length!==1)return null;
 const date=matches[0][0];
 if(text===date)return date;
 const phrasing=clause.replace(date,'#');
 const pattern=field==='start'
  ? /^(?:(?:是)?(?:从|自|于)?#(?:起|起始|开始|入职|入学)(?:的)?|(?:开始|起始|入职|入学)(?:的)?(?:日期|时间|年月)?(?:是|为|在|于|[:：])?#)$/
  : /^(?:(?:已(?:经)?)?(?:于|在|到)?#(?:结束|离职|毕业|截止)(?:的)?|(?:已(?:经)?(?:结束|离职|毕业)[,，。]?)?(?:结束|离职|毕业|截止)(?:的)?(?:日期|时间|年月)?(?:是|为|在|于|[:：])?#)$/;
 return pattern.test(phrasing)?date:null;
}

// Accept only an unambiguous date literal in a declared start/end field or its own answer.
/** @param {string} source @param {Located[]} facts @param {Binding[]} answers @param {Span|null} [scope] @param {string} [title] */
export function sourcedMonths(source,facts,answers,scope,title) {
 /** @type {Record<string,Map<string,Suggestion>>} */
 const dates={start:new Map(),end:new Map()};
 /** @param {string} key @param {string} raw @param {string} quote */
 function record(key,raw,quote){
  if(key==='end'&&/^(至今|迄今|目前|现在)[。.]?$/.test(raw.trim())){dates.end.set('至今',{value:'至今',quote,sourceType:'ai_quote',evidenceId:null,status:'suggested',needsReview:false});return;}
  const m=raw.trim().replace(/\s+/g,'').match(/^((?:19|20)\d{2})[年./-](\d{1,2})(?:月(?:(\d{1,2})[日号])?|[./-](\d{1,2}))?[。.]?$/);
  if(!m)return;
  const month=Number(m[2]),day=Number(m[3]??m[4]??1);
  if(month<1||month>12||day<1||day>new Date(Date.UTC(Number(m[1]),month,0)).getUTCDate())return;
  const value=m[1]+'-'+String(month).padStart(2,'0');
  if(!dates[key].has(value)||m[3]||m[4])dates[key].set(value,{value,quote,sourceType:'ai_quote',evidenceId:null,status:'suggested',needsReview:false});
 }
 for(const f of facts){
  if(f.needs_confirmation || f.answer!==undefined && /** @type {readonly (string|undefined)[]} */ (['start','end']).includes(f.field))continue;
  for(const line of f.source_quote.split(/\r?\n/)){
   const period=experiencePeriod(line);
   if(period&&(period.label||!period.rest)){
    record('start',period.start,line);if(!period.expectedEnd)record('end',period.end,line);
   }
   const m=line.trim().match(/^(开始|起始|入职|入学|结束|截止|毕业|离职)(?:日期|时间|年月)?\s*(?:[:：]|于)\s*(.+)$/);
   if(m)record(/^(开始|起始|入职|入学)$/.test(m[1])?'start':'end',m[2],line);
  }
 }
 if(scope&&title){const header=headingPeriod(source,scope,title);if(header){
  record('start',header.period.start,header.quote);if(!header.period.expectedEnd)record('end',header.period.end,header.quote);
 }}
 for(const a of answers){
  const field=boundField(a),rangeQuestion=asksPeriod(a.question);
  if(field!=='start'&&field!=='end'&&!(field==='content'&&rangeQuestion))continue;
  const raw=source.slice(a.start,a.end);
  const period=experiencePeriod(raw.trim().replace(/^(?:从|自)\s*/,''));
  if(period&&!period.rest){
   record('start',period.start,raw);
   if(!period.expectedEnd)record('end',period.end,raw);
   continue;
  }
  if(rangeQuestion){
   // A single bare month in a two-ended question does not identify an endpoint.
   if(standaloneExperienceDate(raw.replace(/\s+/g,'')))continue;
   for(const key of ['start','end']){const boundary=answerBoundary(key,raw);if(boundary)record(key,boundary,raw);}
  }else{const boundary=answerBoundary(field,raw);if(boundary)record(field,boundary,raw);}
 }
 return dates;
}

/** @param {string} s */
const escapeRegex=s=>s.replace(/[.*+?^$()|[\]\\]/g,'\\$&');
// Preserve dates of actual actions and the original quote. Trim only a grounded experience period.
/** @param {Fact} fact @param {Details} fields */
export function periodPoint(fact,fields){
 if(fact.organizationNeedsConfirmation)return null;
 const projected=educationFieldPoint(fact.text,fields);if(projected!==null&&educationFieldPoint(fact.organizationQuote,fields)!==null)return projected;
 const text=experiencePeriod(fact.text);
 if(!text||text.start!==fields.start||(text.expectedEnd?Boolean(fields.end&&!(fields.end==='至今'&&fields.expectedGraduation===text.end)):text.end!==fields.end))return null;
 const source=String(fact.organizationQuote??'').split(/\r?\n/).map(experiencePeriod).find(p=>p&&p.start===text.start&&p.end===text.end&&p.expectedEnd===text.expectedEnd);
 if(!source||text.rest&&!(source.label||text.label)||!text.rest&&source.rest)return null;
 return text.rest;
}
// A standalone boundary or disclaimer supplies context, not a separate accomplishment.
// Keep mixed sentences and qualifications attached to real work.
/** @param {Fact} fact @param {Material} material */
function contextOnlyPoint(fact,material){
 if(fact.organizationNeedsConfirmation)return false;
 /** @param {unknown} s */
 const clean=s=>String(s??'').normalize('NFKC').replace(/[。.!！]+$/,'').trim();
 const text=clean(fact.text);
 const scopeOnly=/^(?:(?:本次|该|此次)?[^，,。；;：:\n]{0,16}(?:分析|统计|覆盖|数据|工作|项目|职责)?范围(?:仅|只)?(?:限于?|涵盖|包括|覆盖|为|是)|(?:这些|本次|此次|以上)(?:分析|数据|结论|统计)(?:仅|只)(?:限于?|覆盖|针对|适用于?))[^，,。；;：:\n]{1,32}$/;
 const generic=/^(?:(?:以上|上述)(?:仅|只是)?(?:为|是)?(?:本人|我)?(?:的)?(?:个人)?(?:工作|实习|项目)?(?:经历|总结|描述|情况)(?:总结)?|(?:以上|本次)(?:数据|结论|内容)?仅供参考|不代表(?:全(?:行业|公司|部门|市)|所有门店)(?:的)?(?:情况|表现|水平)?|不能据此推断(?:全行业|其他门店)(?:的)?(?:情况|表现)?)$/;
 if(generic.test(text))return true;
 if(scopeOnly.test(text)){
  const subject=/** @type {string} */ (text.split(/限于?|涵盖|包括|覆盖|适用于?|为|是/).at(-1));
  if(!/(?:开发|分析了|整理|核对|复核|编制|绘制|制作|搭建|设计|维护|交付|交接|撰写|调研|测算|比较|优化|建议|跟进|负责|提升|降低|完成|编写)/.test(subject))return true;
 }
 const span=fact.organizationSpan;
 const owner=material.answers.find(a=>span&&span.start>=a.start&&span.end<=a.end);
 if(!owner)return false;
 const field=boundField(owner);
 if(field==='role'){
  const claim=roleClaim(material.source.slice(owner.start,owner.end));
  if(claim&&(text===claim.role||roleClaim(text)?.role===claim.role))return true;
 }
 if(field!=='start'&&field!=='end')return false;
 return !!answerBoundary(field,text)||standaloneExperienceDate(text);
}
// Keep every quotation and its owner intact. Only shorten the editable display
// text. Separate events or independently supplied answers do not share a key.
/** @param {Fact[]} facts @param {Binding[]} answers */
export function conciseExperiencePoints(facts,answers){
 /** @type {{span:Span,answer?:Binding,keys:string[],lists:string[],separate:boolean}[]} */
 const seen=[];
 /** @param {string} text */
 const signature=text=>text.normalize('NFKC').replace(/\s+/g,'')
  .replace(/^(?:我们|我)(?=使用|按|比较|对比|核对|用)/,'')
  .replace(/^(按[\p{L}]{1,8})?对比/u,'$1比较')
  .replace(/^([^，。]{0,12}(?:时|期间))?(?:找出|定位|识别出)(?=.{3,64}的(?:渠道|订单|样本|记录|站点|客户|批次)$)/u,'$1识别');
 const reference=/这个|该项|这(?:一|张|份|次|种|项)|上述|此前|前述|后来|后续/;
 const separate=/另(?:一项|一次|一个|一段|一场|一份)|其他(?:公司|单位|项目|门店)|改为|取代|不同于|(?:第[一二三四]|上|下)(?:季|月|周|学期)|去年|次年/;
 // Compare complete enumerations, including qualifiers, units and order. When
 // a follow-up confirms a new use of an already-listed measure set, keep the
 // new use without enumerating all the same measures twice.
 const metrics=/(对比|比较|列出|列示|并列呈现|统计|记录)((?:各|每个|不同)[\p{L}]{1,6}的)?([\p{L}\d%]{2,16}(?:、[\p{L}\d%]{2,16})+(?:(?:以及|及|和|与)[\p{L}\d%]{2,16})?)$/u;
 /** @param {string} clause */
 const measureList=clause=>{
  const m=clause.match(metrics);if(!m)return null;
  const terms=m[3].split(/、|以及|和|与|及/);
  return terms.length>=3&&terms.every(t=>/(?:率|量|额|数|占比|时长|耗时|成本|均值)$/.test(t))?{key:(m[2]??'')+terms.join('|'),text:m[3],scope:m[2]}:null;
 };
 for(const fact of facts){
  if(fact.organizationNeedsConfirmation||!fact.organizationSpan)continue;
  const span=fact.organizationSpan,answer=answers.find(a=>a.start<=span.start&&a.end>=span.end);
  const quote=fact.organizationQuote??'',continuing=answer?.field==='content'&&reference.test(answer.question+' '+quote)&&!separate.test(quote);
  const earlier=seen.filter(entry=>!entry.separate&&!separate.test(quote)&&(overlaps(entry.span,span)||continuing&&!entry.answer));
  const keys=new Set(earlier.flatMap(entry=>entry.keys)),lists=new Set(earlier.flatMap(entry=>entry.lists));
  const ownKeys=/** @type {string[]} */ ([]),ownLists=/** @type {string[]} */ ([]),parts=[];
  const chunks=fact.text.match(/[^，。；！？]+[，。；！？]*/gu)??[];
  let changed=false;
  for(const chunk of chunks){
   let clause=chunk.replace(/[，。；！？]+$/u,'');
   const punctuation=chunk.slice(clause.length);
   if(answer&&parts.length===0&&chunks.length>1&&/^(?:有|有的|是的|对的|嗯|好的)$/.test(clause)){changed=true;continue;}
   const adoption=clause.match(/^([^，。；！？]{0,32}?(?:建议|方案|做法|流程|模板|设计|报告|清单))被(?:负责[^，。；！？]{1,20}的)?(?:同事|同学|组员)(?:所)?(采纳|采用|使用)(?:了)?$/u);
   const active=clause.match(/^(?:负责[^，。；！？]{1,20}的)?(?:同事|同学|组员)(采纳|采用|使用)了(?:这个|这项|这份|该)(建议|方案|做法|流程|模板|设计|报告|清单)$/u);
   if(adoption||active){
    const subject=adoption?.[1]??/** @type {RegExpMatchArray} */ (active)[2],verb=adoption?.[2]??/** @type {RegExpMatchArray} */ (active)[1];
    if(quote.includes(verb)&&!/(?:未|没(?:有)?|不会|尚未)(?:被)?(?:采纳|采用|使用)|可能|预计/.test(quote)){
     clause=subject+(verb==='采纳'?'获采纳':'已被'+verb);changed=true;
    }
   }
   // Drop a rhetorical alternative only when the positive clause already
   // explicitly contains that measure. Preserve contrasts such as budget vs actual.
   const aside=clause.match(/^而(?:非|不是)(?:只|仅)(?:看|关注|比较|对比)(.{2,24})$/u);
   if(aside&&ownKeys.some(key=>key.includes(signature(aside[1])))){changed=true;continue;}
   const key=signature(clause);
   if(key.length>=6&&!separate.test(quote)&&(keys.has(key)||ownKeys.includes(key))){changed=true;ownKeys.push(key);continue;}
   const list=measureList(clause);
   if(list){
    if(continuing&&lists.has(list.key)){
     const before=clause.slice(0,-list.text.length);
     clause=list.scope?before.slice(0,-1)+'指标':before+'这些指标';changed=true;
    }
    ownLists.push(list.key);
   }
   ownKeys.push(key);parts.push({clause,punctuation});
  }
  seen.push({span,answer,keys:ownKeys,lists:ownLists,separate:separate.test(quote)});
  if(changed){
   if(!parts.length){fact.text='';continue;}
   // Keep a single grounded point when a later answer only repeats its wording.
   const last=/** @type {typeof parts[number]} */ (parts.at(-1));if(/[。；！？]$/.test(fact.text)&&!/[。！？]$/.test(last.punctuation))last.punctuation='。';
   else if(last.punctuation==='，')last.punctuation='';
   const compact=parts.map(part=>part.clause+part.punctuation).join('');
   fact.organizationOriginalText??=fact.text;fact.text=compact;fact.sourceQuote=compact;
  }
 }
}
/** @param {Fact} fact @param {Details} fields @param {Material} [material] */
export function fieldOnly(fact,fields,material){
 if(material&&contextOnlyPoint(fact,material))return true;
 if(periodPoint(fact,fields)==='')return true;
 if(fact.organizationNeedsConfirmation)return false;
 /** @param {unknown} s */
 const strip=s=>String(s??'').trim().replace(/[。.!！]$/,'');
 const text=strip(fact.text),quote=strip(fact.organizationQuote);
 if(text===quote){
  if(material&&standaloneExperienceDate(text)&&!material.answers.some(a=>a.field!=='start'&&a.field!=='end'&&fact.organizationSpan?.start>=a.start&&fact.organizationSpan.end<=a.end)){
   const span=fact.organizationSpan;
   if(span){
    const start=material.source.lastIndexOf('\n',span.start-1)+1,next=material.source.indexOf('\n',span.end);
    if(material.source.slice(start,next<0?material.source.length:next).trim()===fact.organizationQuote.trim())return true;
   }
  }
  if(!fields.end&&/^(?:结束|截止|离职|毕业)(?:时间|日期|年月)?\s*[：:]\s*(未知|不详|未定|待定|暂未确定)$/.test(text))return true;
  if(fields.end==='至今'&&/^(?:(?:结束|截止)(?:时间|年月|日期)?\s*[：:]\s*)?(?:至今|迄今|目前|现在)$/.test(text))return true;
 }
 if(fields.institution&&fields.role){
  const org=escapeRegex(fields.institution),role=escapeRegex(fields.role);
  const identity=new RegExp('^(?:我|本人)?(?:曾)?(?:在|于)'+org+'(?:担任|任职为|任|实习担任)'+role+'$');
  if(identity.test(text)&&quote.includes(fields.institution)&&quote.includes(fields.role))return true;
 }
 for(const [k,v] of Object.entries(fields)){
  if(!v)continue;
  const s=escapeRegex(v),patterns=/** @type {Record<string,string>} */ ({
   institution:'(?:(?:组织|单位|学校|公司)[：:]\\s*)?'+s+'|(?:这次|本次)?(?:校园活动|活动|项目|实习|工作|竞赛)?由'+s+'(?:组织|举办|主办|承办)',
   role:'(?:(?:我|本人)?(?:担任|担任了|是)|(?:角色|职位|职务|岗位)[：:]\\s*)?'+s,
   major:'(?:(?:所学)?专业[：:]\\s*)?'+s,degree:'(?:(?:学历|学位)[：:]\\s*)?'+s,
   location:'(?:(?:工作地点|地点|所在城市)[：:]\\s*)?'+s,courses:'(?:(?:主修|相关|主要)?课程[：:]\\s*)?'+s,
  });
  if(patterns[k]){
   const only=new RegExp('^(?:'+patterns[k]+')$');
   if(only.test(text)&&only.test(quote))return true;
  }
  if((k==='start'||k==='end')&&/^\d{4}-\d{2}$/.test(v)){
   const [y,m]=v.split('-'),date=y+'[年./-]0?'+Number(m)+'(?:月(?:[0-3]?\\d[日号])?|[./-](?:0?[1-9]|[12]\\d|3[01]))?(?!\\d)',dir=k==='start'?'开始|起始|入职|入学':'结束|离职|毕业';
   const whole=new RegExp('^(?:(?:(?:'+dir+')(?:时间|日期|年月)?[：:]\\s*)?'+date+'|(?:'+dir+')于'+date+'|(?:[\\p{Script=Han}]{0,10})从'+date+'(?:'+dir+')|'+date+'(?:'+dir+'))$','u');
   if(!/不|未|可能|大概|预计|计划|约|或/.test(text)&&whole.test(text)&&quote.split(/\r?\n/).every(l=>whole.test(strip(l)))&&new RegExp(date).test(quote))return true;
  }
 }
 return false;
}
