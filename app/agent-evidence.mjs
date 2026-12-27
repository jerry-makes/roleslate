// @ts-check
/**
 * @typedef {{name:string;data:unknown;firstPage?:boolean}} Observation
 * @typedef {{id:string;salary?:string;externalId?:string;company?:string;sourceName?:string}} Job
 * @typedef {{job?:Job;jd?:string}} Detail
 * @typedef {{title?:string}} EventRow
 * @typedef {ReturnType<typeof quantities>[number]} Amount
 * @typedef {Amount & {id:string;labels:string[]}} Price
 */
// Work in normalized user-visible units. Identifiers, dates, hashes, page
// counters, internal links and model prose are never operands.
/** @param {string} value */
const normalize=value=>value.normalize('NFKC').replace(/[\s*]/gu,'').replace(/(\d)K/g,'$1k');
const quantity=/(?<![\d.])(\d+(?:\.\d+)?)(%|万元|元|k(?![a-z])|张|份|项|人次|笔|套|位客户|家企业|块|支|箱|家客户|个项目|场活动)/gu;
const amounts=new Set(['万元','元','k']);
const proseFields=new Set(['salary','jd','text','body','evidence','note','notes','title','subject','description','requirements','content','summary','quote']);
/** @param {unknown} data @returns {string[]} */
function sourceText(data,field=''){
 if(typeof data==='string')return proseFields.has(field)?[normalize(data)]:[];
 if(!data||typeof data!=='object')return [];
 return Object.entries(data).flatMap(([k,v])=>sourceText(v,Array.isArray(data)?field:k));
}
/** @param {string} text @param {RegExpExecArray} match */
function rate(text,match){
 const prefix=text.slice(Math.max(0,match.index-6),match.index);
 const suffix=text.slice(match.index+match[0].length);
 const unit=suffix.match(/^\/(场|天|日|月|年|小时|周)/u)?.[1]??prefix.match(/(日|月|年|时|周)薪(?:为|是|约|[:：])?$/u)?.[1];
 return unit==='天'?'日':unit==='小时'?'时':unit;
}
/** @param {string[]} lines */
function quantities(lines){
 return lines.flatMap(t=>[...t.matchAll(quantity)].map(m=>({amount:Number(m[1]),unit:m[2],rate:rate(t,m)})));
}
/** @param {string} answer @param {RegExpExecArray} m @param {Amount[]} facts */
function arithmetic(answer,m,facts){
 const before=answer.slice(Math.max(0,m.index-30),m.index);
 const formula=before.match(/(\d+(?:\.\d+)?)(?:万元|元|k)?([+\-−])(\d+(?:\.\d+)?)(?:万元|元|k)?=$/u);
 const operation=formula?formula[2]==='+'?'sum':'difference'
   :/(?:总计|合计|加起来|共计)(?:为|是|约|[:：])?$/u.test(before)?'sum'
   :/(?:差(?:额|价|距)?|高(?:出)?|低|少|多)(?:了|为|是|约|[:：])?$/u.test(before)?'difference':null;
 if(!operation)return null;
 const pair=facts.filter(x=>x.unit===m[2]&&(!rate(answer,m)||x.rate===rate(answer,m)));
 // Both inputs must actually be quoted as amounts, or shown in the equation.
 const shown=quantities([answer]).filter(x=>x.unit===m[2]).map(x=>x.amount);
 const available=pair.filter(x=>formula?[Number(formula[1]),Number(formula[3])].includes(x.amount):shown.includes(x.amount));
 if(available.length!==2)return false;
 return available.some(a=>available.some(b=>{
   if(a.rate!==b.rate||a===b)return false;
   if(formula&&(a.amount!==Number(formula[1])||b.amount!==Number(formula[3])))return false;
   const result=operation==='sum'?a.amount+b.amount:formula?a.amount-b.amount:Math.abs(a.amount-b.amount);
   return Math.abs(result-Number(m[1]))<1e-8;
 }));
}
// Take one price set per public record. Duplicate reads of the same job
// do not create extra earnings. Search metadata and full JD share the ID.
/** @param {Observation[]} observations */
function priceEvidence(observations){
 /** @type {Map<string,Price[]>} */
 const jobs=new Map();
 for(const {name,data} of observations){
   /** @type {Detail[]|undefined} */
   const rows=name==='compare_jobs'?/** @type {Detail[]} */ (data):
     name==='read_job'?[/** @type {Detail} */ (data)]:
     name==='search_jobs'?/** @type {{items?:Job[]}} */ (data).items?.map(job=>({job})):[];
   for(const {job,jd} of rows??[]){
     if(!job?.id||jobs.has(job.id)&&!jd)continue;
     const lines=job.salary?[job.salary]:(jd??'').split(/[。；\n]/u).filter(line=>/薪|报酬|工资|酬劳|补贴/.test(line));
     const labels=/** @type {string[]} */ ([job.externalId,job.company,job.sourceName].filter(v=>v&&v.length>=2)).map(normalize);
     jobs.set(job.id,quantities(lines.map(normalize)).map(value=>({...value,id:job.id,labels})));
   }
 }
 return [...jobs.values()].flat();
}
// If a line identifies one record, an amount belonging only to another
// record cannot support that line. Derived amounts are checked separately.
/** @param {string} body @param {Price[]} prices */
function preservesOwners(body,prices){
 if(new Set(prices.map(p=>p.id)).size<2)return true;
 for(const clause of body.split(/[。\n，,;；]/u)){
   const text=normalize(clause);
   const owners=prices.filter(p=>p.labels.some(label=>text.includes(label)));
   if(!owners.length)continue;
   for(const m of text.matchAll(quantity)){
     if(!amounts.has(m[2])||arithmetic(text,m,prices)!==null)continue;
     if(!owners.some(p=>p.amount===Number(m[1])&&p.unit===m[2]))return false;
   }
 }
 return true;
}
/** @param {string} text */
function category(text){
 if(/相关证据|部分支持|不完整|部分匹配/u.test(text))return 'partial';
 if(/不清楚|未知|待核实|待确认|尚无|无证据|未说明|缺少证据/u.test(text))return 'unknown';
 if(/直接证据|已证实|有依据|明确支持/u.test(text))return 'supported';
}
/** @param {string} body @param {string[]} jds */
function tally(body,jds){
 const seen=/** @type {Set<string>} */ (new Set()),counts=/** @type {Map<string,number>} */ (new Map());
 for(const line of body.split('\n')){
   const columns=normalize(line).replace(/^\||\|$/gu,'').split('|');
   const item=columns[0];
   if(columns.length<2||item.length<3||!jds.some(t=>t.includes(item))||seen.has(item))continue;
   seen.add(item);
   const group=category(columns[1]);if(group)counts.set(group,(counts.get(group)??0)+1);
 }
 return {total:seen.size,counts};
}
/** @param {string} text @param {RegExpExecArray} m @param {ReturnType<typeof tally>} table */
function supportsCount(text,m,table){
 const after=text.slice(m.index+m[0].length).split(/[。,;！!？?、\d]/u)[0];
 const group=category(after);
 if(group)return Number(m[1])===table.counts.get(group);
 return /^(?:职责|条件|要求|内容|核对点|条目)/u.test(after)&&Number(m[1])===table.total&&table.total>0;
}
// A calendar count is a property of one complete read. Repeated calls,
// other units and partial windows are not evidence for such a claim.
/** @param {string} answer @param {RegExpExecArray} match @param {Observation[]} observations */
function calendarCount(answer,match,observations){
 const reads=observations.filter(o=>o.name==='query_calendar');
 if(reads.length!==1||!reads[0].firstPage)return false;
 // readWindow returns a bare array only for an unpaginated read.
 const data=/** @type {EventRow[]|{items?:EventRow[],nextId?:unknown}} */ (reads[0].data);
 const {items,nextId}=Array.isArray(data)?{items:data}:data;
 if(nextId||!items?.length||items.length!==Number(match[1]))return false;
 const tail=answer.slice(match.index+match[0].length);
 return /^(?:日程|安排|待办|提醒|行程|任务|事项|[:：])/u.test(tail)&&
   items.every(row=>row.title&&answer.includes(normalize(row.title)));
}
const unsupported='材料里没有足够的数字依据，我无法核实这项金额或成果。请提供对应原文。';
/** @param {string} body @param {{observations:Observation[],scope:{draft?:boolean},text:string}} run */
export function groundedAnswer(body,run){
 const {observations,scope}=run;
 const lines=observations.flatMap(o=>sourceText(o.data));
 // Hypothetical numbers in the instruction are not evidence of past results.
 const supplied=run.text.split(/[。！？!?\n]/u).filter(s=>!/(?:能不能|可否|能否|假设|编造|假装|夸大|最好|写成|改成|凑成)/u.test(s)).map(normalize);
 const evidence=[...lines,...supplied];
 const answer=normalize(body);
 const claims=[...answer.matchAll(quantity)];
 if(claims.length){
   const facts=quantities(evidence),prices=priceEvidence(observations);
   if(!preservesOwners(body,prices))return unsupported;
   const jobs=observations.flatMap(o=>o.name==='read_job'?[/** @type {Detail} */ (o.data)]:
     o.name==='compare_jobs'?/** @type {Detail[]} */ (o.data):[]);
   const table=tally(body,jobs.filter(j=>j.jd).map(j=>normalize(/** @type {string} */ (j.jd))));
   for(const m of claims){
     const literal=facts.some(x=>x.unit===m[2]&&x.amount===Number(m[1])&&(!rate(answer,m)||!x.rate||rate(answer,m)===x.rate));
     if(!scope.draft&&amounts.has(m[2])){
       const checked=arithmetic(answer,m,prices);
       if(checked!==null){if(!checked)return unsupported;continue;}
     }
     if(literal)continue;
     if(!scope.draft&&m[2]==='项'&&(supportsCount(answer,m,table)||calendarCount(answer,m,observations)))continue;
     return unsupported;
   }
 }
 if(scope.draft){
   const material=evidence.join('\n');
   if(/改期|另约|约定|调整时间|改到|原定|已约/.test(run.text)){
     body=body.replace(/(?:技术|现场|线上|视频|电话)?(?:面试|笔试|复试|初试|终面|会议|签约|入职|培训|考核|测评)(?:安排)?/gu,
       label=>material.includes(label)?label:'约定');
   }
   for(const claim of ['独立负责','独立完成','主导','荣获','获得录用','通过面试','已获同意','已经同意','已确认改期']){
     if(body.includes(claim)&&!material.includes(claim))return '现有材料无法证实这项表述。请补充原文，或只描述已经确认的工作。';
   }
 }
 return body;
}
