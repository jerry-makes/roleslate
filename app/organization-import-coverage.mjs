// @ts-check
import {experiencePeriod,roleFromExperienceHeader} from './public/resume-experience-source.mjs';

/**
 * @typedef {{text:string, start:number}} Line
 * @typedef {Line & {end:number, id:string}} SourceRange
 * @typedef {{text:string, category:string}} Fact
 * @typedef {Record<string,string>} Details
 * @typedef {{kind:'education'|'project', title:string, start:number, end:number, anchor:string,
 *   date:string, duration:NonNullable<ReturnType<typeof experiencePeriod>>, facts:Fact[],
 *   details:Details, detailQuotes:Details, identity?:string}} Entry
 * @typedef {{entries:Entry[], cuts:number[]}} Coverage
 * @typedef {{text:string, source_quote:string, needs_confirmation:boolean, question:string,
 *   fact_category:string, metadata_fields?:string[]}} ProviderFact
 * @typedef {{category:string, kind:string, title:string, source_id?:string, source_anchor?:string,
 *   facts?:ProviderFact[]}} Candidate
 * @typedef {{items:Candidate[], questions?:{item_index:number}[]}} Reply
 */

const heading=/^(?:#{1,4}\s*)?(教育(?:背景|经历|情况)|学历(?:背景|教育)|项目(?:经历|经验|实践)|实践项目|(?:专业|技术|核心|个人)?技能(?:与工具|特长|清单)?|自我评价|个人简介|实习(?:经历|经验)|工作(?:经历|经验)|校园(?:经历|活动)|组织经历|证书(?:与荣誉)?|获奖(?:情况|经历)|【原件\s+\d+[:：].+】)\s*[:：]?$/u;
/** @param {string} s */
const clean=s=>s.trim().normalize('NFKC').replace(/\s+/g,'').toLowerCase();
const school=/(?:大学|学院|中学|高等专科学校|职业技术学校|研究院)$/u;
const qualification=/(博士|硕士|研究生|本科|学士|大专|专科|高中|中专)$/u;
const roleName=/^(?:[^\s，,。；;：:]{0,22})?(?:负责人|成员|组长|队长|导师|开发者|设计师|工程师|经理|助理|开发|运营|测试|主导)$/u;
const fieldWords=/^(?:主要工作|项目简介|项目描述|项目过程|项目成果|项目目标|成果|结果|职责|工作内容|技术栈|背景|行动|贡献|核心工作|负责内容)\s*[:：]/u;
const generic=/^(?:项目|经历|项目(?:经历|名称|实践)|[一二三四五六七八九十\d]+|待补充|无|不详|暂无|未说明)$/u;
/** @param {unknown} s */
const snapshot=s=>typeof s==='string'?s:'';
const nfields=['institution','role','major','degree','location','courses'];
/** @param {string} source @returns {Line[]} */
function lines(source){
 return [...source.matchAll(/[^\r\n]+/g)].flatMap(m=>{
  const text=m[0].trim();return text?[{text,start:m.index+m[0].indexOf(text)}]:[];
 });
}
/** @param {string} text */
function classify(text){
 if(/^(?:项目(?:成果)?|实施)?(?:结果|成果)/u.test(text))return 'result';
 if(/^(?:项目简介|项目描述|项目目标|背景)/u.test(text))return 'background';
 return 'action';
}
const notRecord=/^(?:拟报考|计划(?:申请|就读|学习|参加|报考)|打算|准备(?:申请|参加|报考)|想要|意向|希望(?:参加|申请|就读)|目标院校|未曾|未参加|尚未|没有|求职意向|联系方式|电话|邮箱|姓名)/u;
const unrelated=/[:：@]|\d{11}/u;
const bullet=/^[-•●▪·]\s*\S/u;
/** @param {string} source @param {Line} first @param {Line} last */
function adjacent(source,first,last){
 return first===last||/^[ \t]*\r?\n[ \t]*$/u.test(source.slice(first.start+first.text.length,last.start));
}
/** @param {string} source @param {Line[]} body @returns {Fact[]} */
function projectFacts(source,body){
 const facts=[];
 for(let i=0;i<body.length;i++){
  const first=body[i],labelled=fieldWords.test(first.text);
  if(!labelled&&!bullet.test(first.text))continue;
  const value=first.text.replace(labelled?fieldWords:/^[-•●▪·]\s*/u,'').trim();
  if(notRecord.test(value)||/^(?:拟于|计划(?:于|在|完成|开展)|尚无|暂无|未开始)/u.test(value))continue;
  // A soft line break inside a field must not truncate the cited passage.
  while(labelled&&i+1<body.length){
   const next=body[i+1];
   if(fieldWords.test(next.text)||bullet.test(next.text)||experiencePeriod(next.text)||notRecord.test(next.text)||
      unrelated.test(next.text)||next.start+next.text.length-first.start>10000||/[。！？；;]$/u.test(body[i].text)||!adjacent(source,body[i],next))break;
   i++;
  }
  const text=source.slice(first.start,body[i].start+body[i].text.length);
  if(!labelled||text.replace(fieldWords,'').trim())facts.push({text,category:classify(first.text)});
 }
 return facts;
}
// Date, school and qualification may share a line or be in adjacent table cells.
// Use the original offsets for citations; never manufacture a joined source string.
/**
 * @param {string} source
 * @param {Line[]} xs
 * @param {number} i
 * @param {number} from
 * @param {number} end
 * @returns {Entry | undefined}
 */
function educationAt(source,xs,i,from,end){
 const row=xs[i],duration=experiencePeriod(row.text);
 if(!duration)return;
 /** @param {Line} line */
 const bareSchool=line=>line.text.replace(/^(?:毕业院校|学校|院校)\s*[:：]\s*/u,'');
 let schoolRow=row,next=i+1;
 if(!duration.rest){
  if(i>from&&!experiencePeriod(xs[i-1].text)&&school.test(bareSchool(xs[i-1])))schoolRow=xs[i-1];
  else if(next<end&&!experiencePeriod(xs[next].text)&&adjacent(source,row,xs[next])&&school.test(bareSchool(xs[next])))schoolRow=xs[next++];
  else return;
 }
 const institution=duration.rest?duration.rest.split(/[\s，,|｜·;；/]+/u,1)[0]:bareSchool(schoolRow);
 if(!school.test(institution)||institution.length>90||notRecord.test(institution)||unrelated.test(institution))return;
 const inline=duration.rest.slice(institution.length).replace(/^[\s，,|｜·;；/]+/u,'');
 const study=inline||(next<end?xs[next].text:'');
 const degree=qualification.exec(study)?.[1];
 const major=degree?study.slice(0,-degree.length).replace(/[\s、，,|｜；;·/—–-]+$/u,'').replace(/^(?:专业|主修专业)\s*[:：]\s*/u,'').trim():'';
 const learned=!!degree&&major.length<=90&&!experiencePeriod(study)&&!notRecord.test(major)&&!unrelated.test(major)&&!/[。！？]/u.test(major);
 if(inline&&!learned)return;
 const start=Math.min(schoolRow.start,row.start),anchor=schoolRow.text;
 /** @type {Details} */
 const details={institution};
 /** @type {Details} */
 const detailQuotes={institution:anchor};
 const facts=[{text:row.text,category:'background'}];
 if(learned){
  const quote=inline?row.text:study;
  Object.assign(details,{degree,major});Object.assign(detailQuotes,{degree:quote,major:quote});
  if(!inline){facts.push({text:study,category:'background'});next++;}
 }
 // Take only the value adjacent to an explicit course label, within this record.
 const label=next<end&&xs[next].text.match(/^(?:相关|主修|主要|核心)?课程\s*[:：]\s*(.*)$/u);
 if(label){
  const last=label[1]?next:next+1;
  const courses=last<end?(label[1]||xs[last].text):'';
  if(courses&&courses.length<=500&&!unrelated.test(courses)&&!school.test(courses)&&!experiencePeriod(courses)&&
     !notRecord.test(courses)&&adjacent(source,xs[next],xs[last])){
   details.courses=courses;detailQuotes.courses=source.slice(xs[next].start,xs[last].start+xs[last].text.length);
   next=last+1;
  }
 }
 return {kind:'education',title:institution,start,end:xs[next]?.start??source.length,anchor,date:row.text,duration,facts,details,detailQuotes};
}
// Only recover explicitly bounded records. Loose prose, school names without context and
// title-like lines without corroborating content are still handled by the ordinary extractor.
/** @param {string} source @returns {Coverage} */
export function inspectImportSections(source){
 const xs=lines(source);
 /** @type {Entry[]} */
 const entries=[];
 /** @type {Set<number>} */
 const cuts=new Set();
 /** @param {number} i */
 const h=(i)=>xs[i]?.text.match(heading)?.[1]??'';
 for(let p=0;p<xs.length;p++){
  const label=h(p);if(!label)continue;
  const from=p+1;let end=from;while(end<xs.length&&!h(end))end++;
  if(!/^(?:教育|学历|项目|实践项目)/u.test(label)){p=end-1;continue;}
  cuts.add(xs[p].start);if(xs[end])cuts.add(xs[end].start);
  if(/^(?:教育|学历)/u.test(label)){
   for(let i=from;i<end;i++){
    const entry=educationAt(source,xs,i,from,end);
    if(!entry)continue;
    cuts.add(entry.start);cuts.add(entry.end);entries.push(entry);
   }
  }else{
   const markers=[];
   for(let i=from;i+1<end;i++){
    const first=xs[i],period=experiencePeriod(first.text);
    // Compact tables have a dated header ending in a distinct role column.
    const columns=period?.rest.match(/^(.{2,100}?)[\s，,|｜]+([^\s，,|｜]{1,24})$/u);
    const inline=period&&columns&&roleFromExperienceHeader(period.rest,columns[1])===columns[2]&&fieldWords.test(xs[i+1].text);
    if(period&&!inline)continue;
    const date=inline?first:xs[i+1],duration=inline&&period?{...period,rest:columns[2]}:experiencePeriod(date.text);
    const title=(inline?columns[1]:first.text).replace(/^(?:项目名称|项目名)\s*[:：]\s*/u,'').replace(/^#{1,4}\s+/u,'').trim();
    if(title.length<2||title.length>100||heading.test(title)||generic.test(title)||/^[（(]|[。！？.?!；;，,]$/u.test(title)||unrelated.test(title)||notRecord.test(title)||fieldWords.test(title)||!duration)continue;
    if(!inline&&duration.rest&&!roleName.test(duration.rest))continue;
    markers.push({i,title,duration,date:date.text,bodyStart:inline?i+1:i+2,anchor:source.slice(first.start,date.start+date.text.length)});
   }
   for(const [j,m] of markers.entries()){
    // Even an unrecognized dated entry starts a new scope. It remains available
    // to the model, but cannot donate its facts to the previous project.
    let bound=m.bodyStart;
    const limit=markers[j+1]?.i??end;
    while(bound<limit&&!experiencePeriod(xs[bound].text))bound++;
    const facts=projectFacts(source,xs.slice(m.bodyStart,bound));
    if(!facts.length)continue;
    const start=xs[m.i].start,boundary=xs[bound]?.start??source.length;
    cuts.add(start);cuts.add(boundary);
    entries.push({kind:'project',title:m.title,start,end:boundary,anchor:m.anchor,date:m.date,duration:m.duration,
      facts,details:{role:m.duration.rest},detailQuotes:{role:m.duration.rest?m.date:''}});
   }
  }
  p=end-1;
 }
 for(const e of entries)e.identity=[e.kind,clean(e.title),e.duration.start,e.duration.end,clean(e.details.degree??''),clean(e.details.major??''),e.duration.expectedEnd,
   // Only collapse a fully repeated record, not complementary versions.
   clean(source.slice(e.start,e.end))].join('|');
 return {entries,cuts:[...cuts].filter(n=>n>0&&n<source.length)};
}

/** @param {Entry} entry @param {SourceRange} range @param {boolean} indexed */
function literal(entry,range,indexed){
 const date=entry.duration;
 /** @type {Details} */
 const details={...Object.fromEntries([...nfields,'start','end','expectedGraduation'].map(k=>[k,''])),...entry.details,start:date.start,
  ...(date.expectedEnd?{expectedGraduation:date.end}:{end:date.end})};
 /** @type {ProviderFact[]} */
 const facts=entry.facts.map(({text,category})=>({text,source_quote:text,needs_confirmation:false,question:'',fact_category:category,metadata_fields:[]}));
 return {category:entry.kind==='education'?'education':'experience',kind:entry.kind,title:entry.title,details,
  certificate:{name:'',issuer:'',date:'',description:''},
  date_evidence:{start:entry.date,end:date.expectedEnd?'':entry.date,expectedGraduation:date.expectedEnd?entry.date:''},
  ...(indexed?{source_id:range.id,source_anchor:entry.anchor}:{}),
  field_evidence:Object.fromEntries(nfields.map(k=>[k,entry.detailQuotes[k]??''])),
  unprovided_fields:[...nfields,'start','end','expectedGraduation'].filter(k=>!details[k]),
  facts};
}
/** @param {Candidate} candidate @param {Entry} e @param {SourceRange} range */
function belongsToRange(candidate,e,range){
 const sameRange=candidate.source_id===range.id;
 const claims=[snapshot(candidate.source_anchor),...(Array.isArray(candidate.facts)?candidate.facts.map(f=>snapshot(f?.source_quote)):[])].filter(Boolean);
 if(!sameRange&&!(clean(snapshot(candidate.title))===clean(e.title)&&claims.some(q=>range.text.includes(q))))return false;
 return true;
}

/**
 * @param {string} source
 * @param {Reply} value
 * @param {Coverage|null} coverage
 * @param {SourceRange[]} sections
 */
export function ensureImportCoverage(source,value,coverage,sections){
 if(!coverage?.entries.length||!Array.isArray(value?.items))return value;
 const indexed=sections.length>1;
 const owned=coverage.entries.flatMap(e=>{const range=sections.find(s=>s.start===e.start&&s.end===e.end);
  return range?[{e,range}]:[];});
 if(!owned.length)return value;
 const consumed=new Set(), identities=new Set(), items=[],remap=new Map();
 // A backed-up local row is the anchor for a structured heading. Keep only
 // provider facts with a literal, single-occurrence quote inside that row.
 for(const {e,range} of owned){
  const row=literal(e,range,indexed);
  for(const [i,candidate] of value.items.entries()){
   if(consumed.has(i)||candidate?.category!==row.category)continue;
   if(candidate.kind!==row.kind&&!(row.kind==='project'&&candidate.kind==='other'))continue;
   if(!belongsToRange(candidate,e,range))continue;
   consumed.add(i);
   for(const f of Array.isArray(candidate.facts)?candidate.facts:[]){
    const q=snapshot(f?.source_quote).trim(),t=snapshot(f?.text).trim();
    if(!q||!t||!range.text.includes(q)||range.text.indexOf(q)!==range.text.lastIndexOf(q)||t.length>10000||row.facts.some(r=>r.source_quote.includes(q)||q.includes(r.source_quote)))continue;
    // A recognized local block already carries the authored text. Keep AI extras
    // only when they are literal, too; do not widen what this recovery can assert.
    if(t!==q||typeof f.needs_confirmation!=='boolean'||!['action','result','background','skill','unclassified'].includes(f.fact_category))continue;
    row.facts.push({...f,source_quote:q,text:t});
   }
  }
  if(!identities.has(e.identity)){identities.add(e.identity);items.push(row);}
 }
 for(const [i,row] of value.items.entries())if(!consumed.has(i)){remap.set(i,items.length);items.push(row);}
 const questions=Array.isArray(value.questions)?value.questions.filter(q=>remap.has(q?.item_index)).map(q=>({...q,item_index:remap.get(q.item_index)})):[];
 return {...value,items,questions};
}
