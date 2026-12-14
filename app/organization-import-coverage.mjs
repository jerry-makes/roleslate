
import {experiencePeriod} from './public/resume-experience-source.mjs';

const heading=/^(?:#{1,4}\s*)?(教育(?:背景|经历|情况)|学历(?:背景|教育)|项目(?:经历|经验|实践)|实践项目|(?:专业|技术|核心|个人)?技能(?:与工具|特长|清单)?|自我评价|个人简介|实习(?:经历|经验)|工作(?:经历|经验)|校园(?:经历|活动)|组织经历|证书(?:与荣誉)?|获奖(?:情况|经历)|【原件\s+\d+[:：].+】)\s*[:：]?$/u;
const clean=s=>s.trim().normalize('NFKC').replace(/\s+/g,'').toLowerCase();
const school=/(?:大学|学院|中学|高等专科学校|职业技术学校|研究院)$/u;
const qualification=/(博士|硕士|研究生|本科|学士|大专|专科|高中|中专)$/u;
const roleName=/^(?:[^\s，,。；;：:]{0,22})?(?:负责人|成员|组长|队长|导师|开发者|设计师|工程师|经理|助理|开发|运营|测试|主导)$/u;
const fieldWords=/^(?:主要工作|项目简介|项目描述|项目过程|项目成果|项目目标|成果|结果|职责|工作内容|技术栈|背景|行动|贡献|核心工作|负责内容)\s*[:：]/u;
const generic=/^(?:项目|经历|项目(?:经历|名称|实践)|[一二三四五六七八九十\d]+|待补充|无|不详|暂无|未说明)$/u;
const snapshot=s=>typeof s==='string'?s:'';
const nfields=['institution','role','major','degree','location','courses'];
function lines(source){
 return [...source.matchAll(/[^\r\n]+/g)].flatMap(m=>{
  const text=m[0].trim();return text?[{text,start:m.index+m[0].indexOf(text)}]:[];
 });
}
function classify(text){
 if(/^(?:项目(?:成果)?|实施)?(?:结果|成果)/u.test(text))return 'result';
 if(/^(?:项目简介|项目描述|项目目标|背景)/u.test(text))return 'background';
 return 'action';
}
// Only recover explicitly bounded records. Loose prose, school names without context and
// title-like lines without corroborating content are still handled by the ordinary extractor.
export function inspectImportSections(source){
 const xs=lines(source),entries=[],cuts=new Set(),h=(i)=>xs[i]?.text.match(heading)?.[1]??'';
 for(let p=0;p<xs.length;p++){
  const label=h(p);if(!label)continue;
  const from=p+1;let end=from;while(end<xs.length&&!h(end))end++;
  if(!/^(?:教育|学历|项目|实践项目)/u.test(label)){p=end-1;continue;}
  cuts.add(xs[p].start);if(xs[end])cuts.add(xs[end].start);
  if(/^(?:教育|学历)/u.test(label)){
   for(let i=from;i<end;i++){
    const row=xs[i],duration=experiencePeriod(row.text);
    const separateSchool=xs[i-1]?.text.replace(/^(?:毕业院校|学校|院校)\s*[:：]\s*/u,'');
    const institution=duration?.rest?.split(/[，,|｜]/u,1)[0]?.trim()||((i>from&&school.test(separateSchool??''))?separateSchool:'');
    if(!duration||!school.test(institution)||institution.length>90)continue;
    const start=duration.rest?row.start:xs[i-1].start;
    const study=xs[i+1]?.text??'',degree=qualification.exec(study)?.[1];
    const major=degree?(study.slice(0,-degree.length).replace(/[\s、，,|｜；;]+$/u,'').replace(/^(?:专业|主修专业)\s*[:：]\s*/u,'').trim()):'';
    const learned=!!degree&&i+1<end&&major.length<=90;
    const facts=[{text:row.text,category:'background'},...(learned?[{text:study,category:'background'}]:[])];
    const boundary=xs[learned?i+2:i+1]?.start??source.length;
    cuts.add(start);cuts.add(boundary);
    const details={institution,...(learned?{degree,major}:{})};
    entries.push({kind:'education',title:institution,start,end:boundary,anchor:duration.rest?row.text:xs[i-1].text,date:row.text,duration,facts,details,detailQuotes:{institution:duration.rest?row.text:xs[i-1].text,...(learned?{degree:study,major:study}:{})}});
   }
  }else{
   const markers=[];
   for(let i=from;i+1<end;i++){
    const first=xs[i],date=xs[i+1],duration=experiencePeriod(date.text);
    const title=first.text.replace(/^(?:项目名称|项目名)\s*[:：]\s*/u,'').replace(/^#{1,4}\s+/u,'').trim();
    if(title.length<2||title.length>100||heading.test(first.text)||generic.test(title)||/^[（(]|[。！？.?!；;，,]$/u.test(title)||/[:：]/u.test(title)||experiencePeriod(first.text)||fieldWords.test(first.text)||!duration)continue;
    if(duration.rest&&!roleName.test(duration.rest))continue;
    markers.push({i,title,duration,anchor:first.text,date:date.text});
   }
   for(const [j,m] of markers.entries()){
    const bound=markers[j+1]?.i??end,body=xs.slice(m.i+2,bound);
    const useful=body.filter(l=>fieldWords.test(l.text)||/^[-•●▪·]\s*\S/u.test(l.text));
    if(!useful.length)continue;
    const start=xs[m.i].start,boundary=xs[bound]?.start??source.length;
    cuts.add(start);cuts.add(boundary);
    const header=source.slice(start,xs[m.i+1].start+m.date.length);
    entries.push({kind:'project',title:m.title,start,end:boundary,anchor:header,date:m.date,duration:m.duration,
      facts:useful.map(l=>({text:l.text,category:classify(l.text)})),details:{role:m.duration.rest},detailQuotes:{role:m.duration.rest?m.date:''}});
   }
  }
  p=end-1;
 }
 for(const e of entries)e.identity=[e.kind,clean(e.title),e.duration.start,e.duration.end,clean(e.details.degree??''),clean(e.details.major??''),e.duration.expectedEnd,
   // Only collapse a fully repeated record, not complementary versions.
   clean(source.slice(e.start,e.end))].join('|');
 return {entries,cuts:[...cuts].filter(n=>n>0&&n<source.length)};
}

function literal(entry,range,indexed){
 const date=entry.duration,details={...Object.fromEntries([...nfields,'start','end','expectedGraduation'].map(k=>[k,''])),...entry.details,start:date.start,
  ...(date.expectedEnd?{expectedGraduation:date.end}:{end:date.end})};
 return {category:entry.kind==='education'?'education':'experience',kind:entry.kind,title:entry.title,details,
  certificate:{name:'',issuer:'',date:'',description:''},
  date_evidence:{start:entry.date,end:date.expectedEnd?'':entry.date,expectedGraduation:date.expectedEnd?entry.date:''},
  ...(indexed?{source_id:range.id,source_anchor:entry.anchor}:{}),
  field_evidence:Object.fromEntries(nfields.map(k=>[k,entry.detailQuotes[k]??''])),
  unprovided_fields:[...nfields,'start','end','expectedGraduation'].filter(k=>!details[k]),
  facts:entry.facts.map(({text,category})=>({text,source_quote:text,needs_confirmation:false,question:'',fact_category:category,metadata_fields:[]}))};
}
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
   const sameRange=candidate.source_id===range.id;
   const claims=[snapshot(candidate.source_anchor),...(Array.isArray(candidate.facts)?candidate.facts.map(f=>snapshot(f?.source_quote)):[])].filter(Boolean);
   if(!sameRange&&!(clean(snapshot(candidate.title))===clean(e.title)&&claims.some(q=>range.text.includes(q))))continue;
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
