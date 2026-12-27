// @ts-check
/**
 * @typedef {import('../experience-document.mjs').Details} Details
 * @typedef {import('../../ui/experience-contract.ts').SourceProfile} Profile
 * @typedef {import('../../ui/experience-contract.ts').StructuredEntry} Entry
 * @typedef {import('../../ui/experience-contract.ts').Origin} Origin
 * @typedef {import('../../ui/experience-contract.ts').Proposal} Proposal
 * @typedef {import('../../ui/experience-contract.ts').Project} Project
 */
// Conservative source mapping, shared by extraction and the editor. No semantic AI
// is simulated here: only labelled fields and recognizable resume headers qualify.
export {experiencePeriod} from './resume-experience-source.mjs';
import {roleFromExperienceHeader,experiencePeriod} from './resume-experience-source.mjs';
export const experienceDetailLabels={institution:'学校 公司或组织',role:'角色或职位',start:'开始年月',end:'结束年月',major:'专业',degree:'学历',expectedGraduation:'预计毕业年月',courses:'相关课程',location:'地点'};
/** @type {Record<string,keyof typeof experienceDetailLabels>} */
const aliases={学校:'institution',院校:'institution',毕业院校:'institution',公司:'institution',单位:'institution',实习单位:'institution',所属单位:'institution',组织:'institution',角色:'role',担任角色:'role',项目角色:'role',参赛角色:'role',担任职务:'role',职位:'role',岗位:'role',职务:'role',专业:'major',所学专业:'major',学历:'degree',学位:'degree',主修课程:'courses',相关课程:'courses',主要课程:'courses',课程:'courses',地点:'location',工作地点:'location',实习地点:'location',所在城市:'location',开始时间:'start',起始年月:'start',入学时间:'start',入职时间:'start',结束时间:'end',结束年月:'end',毕业时间:'end',离职时间:'end'};
const aliasPattern=Object.keys(aliases).sort((a,b)=>b.length-a.length).join('|');
/** @param {unknown} value */
const normal=value=>String(value??'').normalize('NFKC').replace(/\s+/g,' ').trim();
const monthPattern='((?:19|20)\\d{2})\\s*[年./-]\\s*(\\d{1,2})\\s*月?';
/** @param {unknown} value */
export function normalizedMonth(value){const s=normal(value),m=s.match(new RegExp('^'+monthPattern+'$'));return m&&+m[2]>=1&&+m[2]<=12?m[1]+'-'+m[2].padStart(2,'0'):s;}
/** @param {string} value */
const trim=value=>value.trim().replace(/^[|｜·,，;；]+\s*|\s*[|｜·,，;；]+$/g,'').trim();
/** @param {unknown} a @param {unknown} b */
const same=(a,b)=>normal(a)===normal(b);

/** @param {Profile} profile @param {Entry} experience @returns {Origin[]} */
function sources(profile,experience){
 /** @type {Origin[]} */
 const result=[];
 for(const f of profile.evidence??[]){if(f.experienceId!==experience.id||f.state==='inactive')continue;
  // Current corrections are authoritative. Never resurrect retired source text.
  const candidate=f.organizationNeedsConfirmation!=null&&!f.organizationSourceId&&f.organizationQuote;
  const text=candidate?/** @type {string} */(f.organizationQuote):f.state==='pending'?(f.sourceQuote??f.text):f.text;
  result.push({text,evidenceId:f.id,sourceType:'fact',needsReview:f.state==='pending'||f.resumeReviewState==='needs_review'||f.organizationNeedsConfirmation===true});
 }
 if(experience.origin==='user_provided'||result.some(row=>row.text.includes(experience.title)))result.push({text:experience.title,evidenceId:null,sourceType:'title',needsReview:experience.origin!=='user_provided'});
 return result;
}

/** @param {Profile} profile @param {Entry} experience @param {{proposedDetails?:Details,allowQuotedCandidates?:boolean,headedMaterial?:string}} [options] */
export function experienceStructure(profile,experience,{proposedDetails={},allowQuotedCandidates=false,headedMaterial=''}={}){
 const values=/** @type {Map<string,Proposal[]>} */(new Map());
 /** @type {import('../../ui/experience-contract.ts').Review[]} */
 const unresolved=[];
 const allSources=sources(profile,experience);
 // Read only contiguous, explicitly labelled lines immediately after the verified heading.
 // Record the original line as field evidence without turning it into a resume bullet.
 const labelStart=new RegExp('^(?:'+aliasPattern+')\\s*[:：]');
 for(const raw of headedMaterial.trimStart().split(/\r?\n/).slice(1)){
  const line=raw.trim(),period=experiencePeriod(line);
  if(!labelStart.test(line)&&!(period?.label&&!period.rest))break;
  allSources.push({text:line,evidenceId:null,sourceType:'ai_quote',needsReview:false,verifyProposal:true});
 }
 /** @param {string} key @param {string} value @param {Origin} source @param {string} quote */
 function add(key,value,source,quote){
  value=trim(value);if(!value)return;
  if(['start','end'].includes(key)){
   value=normalizedMonth(value);if(['现在','目前'].includes(value))value='至今';
   if(!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(value)&&!(key==='end'&&value==='至今')){unresolved.push({key,value,quote,reason:'原文日期不完整或月份无效'});return;}
  }
  if(source.verifyProposal){
   const candidate=proposedDetails[key];
   if(!candidate||!same(value,['start','end'].includes(key)?normalizedMonth(candidate):candidate))return;
  }
  if(value.length>500){unresolved.push({key,value,quote,reason:'原文超过字段长度，保留全文待整理'});return;}
  const rows=values.get(key)??[];
  if(!rows.some(r=>same(r.value,value)))rows.push({value,quote,evidenceId:source.evidenceId,sourceType:source.sourceType,needsReview:source.needsReview});
  else{const old=/** @type {Proposal} */(rows.find(r=>same(r.value,value)));if(old.sourceType==='title'&&source.sourceType==='fact')Object.assign(old,{quote,evidenceId:source.evidenceId,sourceType:'fact',needsReview:source.needsReview});}
  values.set(key,rows);
 }
 for(const source of allSources){
  for(const raw of String(source.text??'').split(/\r?\n/)){
   const line=raw.trim();if(!line)continue;
   // Adjacent explicit labels may share a line. Narrative text is not a label.
   const marks=[...line.matchAll(new RegExp('(?:^|[\\s|｜,，;；])('+aliasPattern+')\\s*[:：]\\s*','g'))];
   for(let i=0;i<marks.length;i++){const m=marks[i];add(aliases[m[1]],line.slice(m.index+m[0].length,marks[i+1]?.index??line.length),source,line);}
   const courses=line.match(/^(?:主修课程|相关课程|主要课程)\s+(?![:：])(.+)$/);if(courses)add('courses',courses[1],source,line);
   const dated=experiencePeriod(line);
   let header=line;
   if(dated&&(dated.label||!dated.rest||(experience.kind==='project'&&roleFromExperienceHeader(dated.rest,experience.title))||/^[^，。；！？]{1,60}(?:大学|学院|学校|公司|集团|中心|工作室|实验室|协会|社团|学生会)/.test(dated.rest))){
    add('start',dated.start,source,line);if(!dated.expectedEnd)add('end',dated.end,source,line);header=dated.rest;
   }
   if(experience.kind!=='education'){const role=roleFromExperienceHeader(header,experience.title);if(role)add('role',role,source,line);}
   if(experience.kind==='education'){
    const m=header.match(/^([^\s|｜·,，;；:：]{2,60}(?:大学|学院|学校))(?=\s|[|｜·,，;；/]|$)/);
    if(m){add('institution',m[1],source,line);const rest=header.slice(m[0].length).replace(/^[\s|｜·,，;；/-]+/,'').trim();
     const degree=rest.match(/(?:^|[\s|｜·,，;；/-])(本科|专科|大专|硕士(?:研究生)?|博士(?:研究生)?|学士)(?:\s*(在读|毕业))?$/);
     if(degree){add('degree',degree[1]+(degree[2]??''),source,line);const major=rest.slice(0,degree.index).replace(/[\s|｜·,，;；/-]+$/,'').trim();if(major&&major.length<=60&&!/[。！？:：]/.test(major))add('major',major,source,line);}
    }
   }else if(dated){
    const m=header.match(/^([^\s|｜·,，;；:：]{2,80}(?:公司|集团|事务所|研究所|中心|工作室|实验室|协会|社团|学生会))(?=\s|[|｜·,，;；/]|$)/);
    if(m){add('institution',m[1],source,line);const role=header.slice(m[0].length).replace(/^[\s|｜·,，;；/-]+/,'').trim();if(role&&role.length<=60&&!/[。！？:：]/.test(role)&&!/^(?:负责(?!人)|参与|完成|期间|主要)/.test(role))add('role',role,source,line);}
   }
  }
 }
 const reviewFields=(experience.resumeDetailReview??[]).filter(row=>Object.hasOwn(experienceDetailLabels,row.key)&&!experience.resumeDetails?.[row.key]?.trim()&&!experience.resumeDetailSources?.[row.key]?.cleared).map(row=>({...row}));
 // AI fields are proposals, never a second source of truth. A literal owner quote
 // is required; the organization dialog still requires explicit user confirmation.
 for(const [key,input]of Object.entries(proposedDetails)){
  if(!Object.hasOwn(experienceDetailLabels,key)||typeof input!=='string'||!input.trim())continue;
  const value=['start','end'].includes(key)?normalizedMonth(input):normal(input);
  const rows=values.get(key)??[];if(rows.some(r=>same(r.value,value)))continue;
  const source=allSources.find(s=>s.sourceType==='fact'&&s.text.includes(input.trim()));
  if(allowQuotedCandidates&&source)add(key,value,{...source,needsReview:true},source.text);
  else reviewFields.push({key,value:input,reason:'没有找到与该字段对应的明确原文依据'});
 }
 const stored=experience.resumeDetails??{},details={...stored};
 /** @type {Record<string,Proposal>} */
 const additions={};
 /** @type {{key:string;stored:string;candidates:Proposal[]}[]} */
 const conflicts=[];
 for(const [key,rows]of values){
  if(stored[key]?.trim()){
   const other=rows.filter(r=>!same(['start','end'].includes(key)?normalizedMonth(stored[key]):stored[key],r.value));if(other.length)conflicts.push({key,stored:stored[key],candidates:other});continue;
  }
  if(experience.resumeDetailSources?.[key]?.cleared)continue;
  if(rows.length===1){details[key]=rows[0].value;additions[key]=rows[0];}
  else conflicts.push({key,stored:'',candidates:rows});
 }
 if(details.start&&details.end&&details.end!=='至今'&&/^\d{4}-\d{2}$/.test(details.start)&&/^\d{4}-\d{2}$/.test(details.end)&&details.start>details.end){
  for(const key of ['start','end'])if(additions[key]){unresolved.push({key,value:additions[key].value,quote:additions[key].quote,reason:'与现有时间组合后顺序不一致'});delete additions[key];if(stored[key]!=null)details[key]=stored[key];else delete details[key];}
 }
 return {details,additions,conflicts,unresolved,reviewFields};
}

/** @param {Profile} profile @param {Entry} experience @param {Details} details @param {string[]} [clearedFields] */
export function detailSourcesAfterEdit(profile,experience,details,clearedFields=[]){
 const existing=experience.resumeDetails??{},result={...(experience.resumeDetailSources??{})},mapped=experienceStructure(profile,experience);
 for(const [key,value]of Object.entries(details)){
  if(!Object.hasOwn(experienceDetailLabels,key))continue;
  if(same(existing[key],value)&&!clearedFields.includes(key))continue;
  const suggested=mapped.additions[key];result[key]=suggested&&same(suggested.value,value)?{...suggested,status:'confirmed',needsReview:false}:{value,quote:value,sourceType:'manual',evidenceId:null,status:'confirmed',...(value===''&&(existing[key]||clearedFields.includes(key))?{cleared:true}:{})};
 }
 return result;
}

// Display only: a metadata-only record may be omitted when the header actually
// shows every value. Narrative, conflicting, partial and unconfirmed facts stay.
/** @param {import('../../ui/experience-contract.ts').Evidence|null} fact @param {string} title @param {Details} [displayedDetails] */
export function coveredExperienceHeader(fact, title, displayedDetails = {}) {
  if (!fact || fact.state === 'pending' || fact.resumeReviewState === 'needs_review') return false;
  let remaining = normal(fact.text);
  if (!remaining || ![title,displayedDetails.institution].filter(Boolean).some(v => remaining.includes(normal(v)))) return false;
  /** @param {string} value */
  const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const identity = [title, ...Object.entries(displayedDetails).filter(([k]) => !['start','end'].includes(k)).map(([,v]) => v)]
    .filter(v => typeof v === 'string' && v.trim()).map(normal).sort((a,b) => b.length-a.length);
  // Date spelling differs between imported raw text and normalized metadata.
  for (const key of ['start','end']) {
    const value = normalizedMonth(displayedDetails[key] ?? '');
    const match = /^(\d{4})-(\d{2})$/.exec(value);
    if (match) remaining = remaining.replace(new RegExp(match[1]+'\\s*[年./-]\\s*0?'+Number(match[2])+'(?:\\s*月)?(?!\\d)','g'),' ');
    else if (value === '至今') remaining = remaining.replace(/至今/g,' ');
  }
  for (const value of identity) remaining = remaining.replace(new RegExp(escape(value),'g'),' ');
  // Labels require their own displayed field; don't erase unrelated text.
  for (const [alias,key] of Object.entries(aliases)) {
    if (displayedDetails[key]) remaining = remaining.replace(new RegExp(escape(alias)+'\\s*[:：]','g'),' ');
  }
  return /^[\s|｜·,，;；/—–~～\-:：()（）【】\[\]至到]*$/.test(remaining);
}

/** @param {string} title */
export function importProjectKey(title){
 const value=normal(title).toLowerCase().replace(/\s+/g,'').replace(/[\u2010-\u2015]/g,'-').replace(/^(?:项目名称|项目名|项目经历)[:：]/,'');
 if(Array.from(value).length<4||/^(?:个人|课程|专业|校内|团队|创新|竞赛|毕业|工作)?(?:实践|毕业)?(?:设计|项目|经历|作业)$/.test(value))return '';
 return value;
}
/** @param {string} key @param {unknown} value */
const comparableProjectField=(key,value)=>['start','end','expectedGraduation'].includes(key)?normalizedMonth(value):normal(value).toLowerCase();
// A title narrows the candidates. No conflict is not evidence of identity.
/** @param {string} value */
const identityText=value=>normal(value).toLowerCase().replace(/[\u3002.!?\uff01\uff1f]+$/u,'');
/** @param {Profile} profile @param {string} id */
export function importProjectFacts(profile,id){
 return (profile.evidence??[]).filter(f=>f.experienceId===id&&f.state==='active'&&f.resumeReviewState==='eligible').map(f=>f.text);
}
/** @template {Project & {id:string}} T @param {T[]} projects @param {Project} incoming @param {(entry:T)=>readonly string[]|undefined} [factsFor] @returns {import('../../ui/experience-contract.ts').ProjectMatch} */
export function importProjectMatch(projects,incoming,factsFor=record=>record.facts){
 const key=incoming.kind==='project'&&importProjectKey(incoming.title);
 if(!key)return {status:'none'};
 const candidates=projects.filter(e=>e.kind==='project'&&importProjectKey(e.title)===key);
 if(!candidates.length)return {status:'none'};
 /** @param {readonly string[]|undefined} texts */
 const anchors=texts=>new Set((texts??[]).map(identityText).filter(text=>Array.from(text).length>=12));
 const evidence=anchors(incoming.facts);
 const matches=candidates.map(record=>{
  const before=record.resumeDetails??{},after=incoming.resumeDetails??{};
  /** @param {string} k */
  const equal=k=>Boolean(comparableProjectField(k,before[k])&&comparableProjectField(k,before[k])===comparableProjectField(k,after[k]));
  const fields=Object.keys(after).filter(k=>comparableProjectField(k,before[k])&&comparableProjectField(k,after[k])&&!equal(k));
  const start=normalizedMonth(before.start||after.start||''),end=normalizedMonth(before.end||after.end||'');
  if(/^\d{4}-\d{2}$/.test(start)&&/^\d{4}-\d{2}$/.test(end)&&start>end)fields.push('start','end');
  const sharedMonth=['start','end'].some(k=>/^\d{4}-\d{2}$/.test(normalizedMonth(before[k]))&&equal(k));
  const facts=factsFor(record)??[],stored=anchors(facts),shared=[...evidence].filter(text=>stored.has(text)).length;
  const allIncoming=new Set((incoming.facts??[]).map(identityText).filter(Boolean));
  const allStored=new Set(facts.map(identityText).filter(Boolean));
  const replay=shared>0&&[...allIncoming].every(text=>allStored.has(text))&&
   Object.keys(after).every(k=>!comparableProjectField(k,after[k])||equal(k));
  const identity=(equal('institution')&&sharedMonth)||shared>=2||(shared>0&&(sharedMonth||equal('institution')))||replay;
  return {id:record.id,fields:[...new Set(fields)],identity};
 });
 const evidenced=matches.filter(m=>m.identity);
 if(evidenced.length>1)return {status:'ambiguous'};
 const choice=evidenced[0]??(matches.length===1?matches[0]:null);
 if(!choice)return {status:'uncertain'};
 return {status:choice.fields.length?'conflict':choice.identity?'unique':'uncertain',id:choice.id,fields:choice.fields};
}
