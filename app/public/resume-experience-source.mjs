// @ts-check
/** @typedef {Record<string,unknown>} Reference */
/** @typedef {{value:string;quote:string;sourceType:'ai_quote';evidenceId:null;status:'suggested';needsReview:false}} MaterialField */
// Keep provenance differences meaningful without exposing internal JSON to the user.
export const RESUME_SKILL_LIMIT=100;
export const RESUME_SECTION_LIMITS={skills:RESUME_SKILL_LIMIT,education:30,certificates:100,experiences:100};
// Membership only. Keep the original source order within each section.
// Education lives in basics when the document has its own education rows.
export const RESUME_EXPERIENCE_KINDS=Object.freeze({
  education:Object.freeze(['education']),
  work:Object.freeze(['work','internship']),
  project:Object.freeze(['project']),
  campus:Object.freeze(['campus','organization']),
  other:Object.freeze(['competition','other']),
});
export const EXPERIENCE_SECTION=Object.freeze(Object.fromEntries(
  Object.entries(RESUME_EXPERIENCE_KINDS).flatMap(([section,kinds])=>kinds.map(kind=>[kind,section])),
));
/** @param {object} source */
export function resumeReferenceRecord(source){
 return structuredClone(Object.fromEntries(Object.entries(source).filter(([,value])=>value!==null&&value!==undefined)));
}
/** @param {string} kind @param {Reference} current @param {Reference} source */
export function resumeReferenceDifference(kind,current,source){
 const fields=kind==='skills'?['name']:['name','date','issuer','description'];
 /** @type {Record<string,string>} */
 const labels={name:'名称',date:'取得时间',issuer:'颁发机构',description:'说明'};
 /** @param {Reference} item @param {string} key */
 const value=(item,key)=>String(item[key]??'').trim();
 const changed=fields.filter(key=>value(current,key)!==value(source,key));
 const provenance=['evidenceId','evidenceIds','origin','supportLost'].some(key=>JSON.stringify(current[key]??null)!==JSON.stringify(source[key]??null));
 if(!changed.length&&!provenance)return null;
 /** @param {Reference} item */
 const describe=item=>fields.filter(key=>value(item,key)).map(key=>labels[key]+'：'+value(item,key)).join('；')||'未填写';
 return {label:changed.length?'更新'+(kind==='skills'?'技能':'证书'):'同步经历依据',description:changed.length?'当前简历：'+describe(current)+'\n我的经历：'+describe(source):'名称与内容未变，更新与我的经历的关联依据。'};
}
// Import one source experience as one record. Only explicit date/title headers
// are parsed; ambiguous free text is retained verbatim for the user to edit.
/** @param {string} header @param {string} title */
export function roleFromExperienceHeader(header,title){
 /** @param {unknown} text */
 const normalize=text=>String(text??'').normalize('NFKC').replace(/\s+/g,' ').trim();
 const line=normalize(header),name=normalize(title);
 if(!name)return null;
 const rolePattern='成员|负责人|主要负责人|组长|项目负责人|项目成员|团队负责人|技术负责人|核心成员|开发者|实习生|志愿者|队长|副队长|部长|副部长|干事|班长|副班长|社长|团支书';
 const possible=[name];const composite=name.match(new RegExp('^(.+?)[\\s|·,，:：/—-]+('+rolePattern+')$'));if(composite)possible.push(composite[1]);
 for(const owner of possible){if(!line.toLowerCase().startsWith(owner.toLowerCase()))continue;
  const suffix=line.slice(owner.length);if(!/^[\s|·,，:：/—-]/.test(suffix))continue;
  const role=suffix.replace(/^[\s|·,，:：/—-]+/,'').replace(/^(?:担任角色|项目角色|角色|职位|职务)\s*[:：]\s*/,'').trim();
  if(new RegExp('^(?:'+rolePattern+')$').test(role))return role;
 }
 return null;
}
const dateToken='(?:19|20)\\d{2}\\s*[年./-]\\s*\\d{1,2}(?:\\s*月(?:\\s*\\d{1,2}\\s*[日号])?|[./-]\\d{1,2}(?!\\d))?';
const loneDate=new RegExp('^'+dateToken+'[。.]?$');
/** @param {string} line */
export function standaloneExperienceDate(line){
 const text=String(line??'').trim();
 if(!loneDate.test(text))return false;
 const [year,month,day=1]=/** @type {RegExpMatchArray} */(text.match(/\d+/g)).map(Number);
 return month>=1&&month<=12&&day>=1&&day<=new Date(Date.UTC(year,month,0)).getUTCDate();
}
const periodPattern=new RegExp('^('+dateToken+')\\s*(?:(?:[-–—~～]|至|到)\\s*('+dateToken+')|(?:[-–—~～]|到)?\\s*(至今|迄今|目前|现在)|(?:至|到)\\s*(今|目前|现在))(?=$|[\\s，,。；;|｜·（(])');
const periodLabel=/^(?:(?:经历|实习|项目|任职|工作|活动|在校|就读|任职起止|经历起止|起止)(?:时间|年月|日期|期间)|时间段|时间)\s*(?:[：:]|为|是)\s*/;
/** @param {string|undefined} line */
export function experiencePeriod(line){
 const source=String(line??'').trim(),label=source.match(periodLabel)?.[0]??'',m=source.slice(label.length).match(periodPattern);
 if(!m)return null;
 /** @param {string} token */
 function month(token){const [year,value,day=1]=/** @type {RegExpMatchArray} */(token.match(/\d+/g)).map(Number);
  return value>=1&&value<=12&&day>=1&&day<=new Date(Date.UTC(year,value,0)).getUTCDate()?year+'-'+String(value).padStart(2,'0'):null;}
 const start=month(m[1]),end=m[2]?month(m[2]):'至今';
 if(!start||!end||end!=='至今'&&end<start)return null;
 const rest=source.slice(label.length+m[0].length).trim().replace(/^[，,。；;|｜·]\s*/,'').trim();
 const forecast=end!=='至今'&&rest.match(/^(?:[（(](?:预计|预期|计划|预估)(?:毕业)?[）)]|(?:预计|预期)毕业(?=$|[\s，,。；;|｜·]))[\s，,。；;|｜·]*(.*)$/);
 const expectedEnd=Boolean(forecast);
 if(!expectedEnd&&/^[（(]?(?:预计|预期|计划|预估|待定)/.test(rest))return null;
 return {start,end,rest:expectedEnd?/** @type {RegExpMatchArray} */(forecast)[1].trim():rest,label:Boolean(label),expectedEnd};
}
// Called only for newly supplied education material. Keep forecasts separate from actual end dates.
/** @param {string} material @param {{start?:string,end?:string,now?:Date|string|number}} [options] */
export function educationMaterialFields(material,{start='',end='',now=new Date()}={}){
 const result=/** @type {Partial<Record<'courses'|'start'|'end'|'expectedGraduation',MaterialField>>} */({});
 /** @type {Map<string,string>} */
 const courses=new Map();
 /** @type {Map<string,string>} */
 const expected=new Map();
 const starts=new Set(start?[start]:[]);
 let actualEnd=false;
 for(const raw of String(material??'').split(/\r?\n/)){
  const line=raw.trim(),period=experiencePeriod(line);
  if(period?.expectedEnd){starts.add(period.start);expected.set(period.end,line);}
  if(period&&!period.expectedEnd&&!period.rest&&period.end!=='至今')actualEnd=true;
  const course=line.match(/^(?:相关|主修|主要|核心)?课程\s*[:：]\s*(.+)$/);
  if(course){const value=course[1].replace(/[。；;]+$/,'').trim();if(value&&value.length<=500&&!/^(?:无|暂无|待补充|未提供|请核对.*)$/.test(value))courses.set(value,line);}
  const token='((?:19|20)\\d{2}\\s*[年./-]\\s*(?:1[0-2]|0?[1-9])(?!\\d)\\s*月?)';
  const enrollment=line.match(new RegExp('^(?:入学(?:时间|年月|日期)?|开始就读)\\s*[:：于]?\\s*'+token+'(?:\\s*[。；;]|$)'))??line.match(new RegExp('^'+token+'\\s*入学(?:[。；;，,]|$)'));
  if(enrollment){const [y,m]=/** @type {RegExpMatchArray} */(enrollment[1].match(/\d+/g));starts.add(y+'-'+m.padStart(2,'0'));}
  const forecast=line.match(new RegExp('(?:预计|预期)\\s*(?:于|毕业(?:时间|年月|日期)?\\s*[:：]?)?\\s*'+token+'\\s*(?:毕业|[。；;，,]|$)'))??line.match(new RegExp(token+'\\s*(?:预计|预期)毕业'));
  if(forecast){const m=/** @type {RegExpMatchArray} */(forecast[1].match(/\d+/g));expected.set(m[0]+'-'+m[1].padStart(2,'0'),line);}
 }
 /** @param {string} value @param {string} quote @returns {MaterialField} */
 const row=(value,quote)=>({value,quote,sourceType:'ai_quote',evidenceId:null,status:'suggested',needsReview:false});
 if(courses.size===1){const [value,quote]=/** @type {[string,string]} */(courses.entries().next().value);result.courses=row(value,quote);}
 if(starts.size===1&&!start){const value=/** @type {string} */(starts.values().next().value);const quote=String(material).split(/\r?\n/).find(l=>experiencePeriod(l)?.start===value||/入学|开始就读/.test(l));if(quote)result.start=row(value,quote);}
 if(expected.size!==1)return result;
 const [forecast,quote]=/** @type {[string,string]} */(expected.entries().next().value);result.expectedGraduation=row(forecast,quote);
 const today=new Date(now),month=today.getFullYear()+'-'+String(today.getMonth()+1).padStart(2,'0');
 const finished=/已完成(?:本科|硕士|博士|专科)(?:阶段)?学业|实际毕业(?:时间|年月|日期)?\s*[：:]|已(?:经)?(?:取得|获得|领取)[^，。；\n]{0,12}(?:学位|毕业证)|已于[^，。；\n]{0,22}(?:毕业|退学|离校)|(?:已经|已)(?:经)?(?:正式)?(?:毕业|结业|退学|离校|休学)|(?:办理|申请并完成)(?:了)?(?:退学|休学)|(?:^|[，,。；;\n])\s*(?:退学|休学|结业|肄业|已获学位)(?:[，,。；;\n]|$)|(?:19|20)\d{2}\s*[年./-]\s*\d{1,2}\s*月?\s*(?:正式毕业|毕业了)/.test(material);
 if(!actualEnd&&!end&&starts.size===1&&[...starts][0]<=month&&forecast>month&&!finished)result.end=row('至今',quote);
 return result;
}
/** @param {string} text @param {import("../experience-document.mjs").Details} details */
export function educationFieldPoint(text,details){
 const value=String(text??'').trim(),cut=value.search(/[，,；;。]/),lead=cut<0?value:value.slice(0,cut),rest=cut<0?'':value.slice(cut+1).trim();
 if(!details.expectedGraduation||!/(?:预计|预期)/.test(lead)||!/^((?:预计|预期)\s*(?:于|毕业(?:时间|年月|日期)?\s*[:：]?)?\s*(?:19|20)\d{2}\s*[年./-]\s*\d{1,2}\s*月?\s*(?:毕业)?|(?:19|20)\d{2}\s*[年./-]\s*\d{1,2}\s*月?\s*(?:预计|预期)毕业)$/.test(lead))return null;
 return educationMaterialFields(lead).expectedGraduation?.value===details.expectedGraduation?rest:null;
}
/** @param {import('../../ui/experience-contract.ts').ReferenceSource} source */
export function resumeExperienceSource(source){
 const result=structuredClone(source),details={...(source.resumeDetails??{})};
 /** @type {{id:string;text:string}[]} */
 const consumed=[];
 result.evidence=(source.evidence??[]).flatMap(f=>{
  const lines=f.text.split('\n'),line=lines[0].trim(),dates=experiencePeriod(line);
  if(!dates)return [f];
  const rest=dates.rest,title=source.title.trim(),index=rest.toLowerCase().indexOf(title.toLowerCase());
  if(index!==0)return [f];const role=rest.slice(title.length).replace(/^[\s|·，,:：]+/,'').replace(/^(?:担任角色|角色|职位)\s*[:：]\s*/,'').trim();
  if(role&&!/^(成员|负责人|组长|项目负责人|项目成员|团队负责人|技术负责人|开发者|实习生|志愿者)$/.test(role))return [f];
  details.start||=dates.start;if(!dates.expectedEnd)details.end||=dates.end;if(role)details.role||=role;
  consumed.push({id:f.id,text:f.text});const text=lines.slice(1).join('\n').trim();return text?[{...f,text}]:[];
 });
 result.resumeDetails=details;result.consumedHeaders=consumed;return result;
}
