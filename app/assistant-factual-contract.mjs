// @ts-check
// Narrow guards for explicit résumé bullets and application summaries.
// User material and material actually returned by read_profile are the only
// evidence for how the applicant performed an action; JD and assistant text are not.
/** @param {unknown} raw @param {number} count */
export function exactBulletText(raw,count){
 const text=String(raw??'').trim();
 let list;
 try{const value=JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/gi,''));list=Array.isArray(value)?value:value?.bullets;}catch{}
 if(!Array.isArray(list)){
  list=text.split(/\r?\n/u).map(line=>/^\s*(?:[-*+][ \t]+|[1-9]\d*[.)、．）][ \t]*)(\S.*)$/u.exec(line)?.[1]).filter(Boolean);
 }
 if(list.length!==count||list.some(value=>typeof value!=='string'||!value.trim()||value.length>1200||/[\n\r]/.test(value)))return null;
 return list.map((line,i)=>(i+1)+'. '+line.trim()).join('\n');
}

/** @type {[string,RegExp][]} */
const actions=[['sort',/归类|分类|归为|分为|分组/],['review',/复核|核对|校验|核验|复查/],['analyse',/分析|统计/],['write',/写作|撰写|改写|编写/],['build',/搭建|设计|制作/]];
/** @param {string} text */
function methodEdges(text){
 const rows=[];
 for(const part of String(text??'').normalize('NFKC').split(/[。.!！？!?；;，,\r\n]/u)){
  const m=/(?:使用|利用|用|借助|通过|运用)\s*([a-z][a-z0-9+#_/-]{2,24})(?:\s*(?:数据透视表|透视表|表格|脚本|工具|平台))?\s*(.{0,42})/iu.exec(part);
  if(!m||/(?:没有|未|不用|不曾|不|是否|也许|可能|建议|可以|可考虑|可|尝试|打算|拟|计划|准备|将来|如需)\s*$/u.test(part.slice(0,m.index)))continue;
  const best=actions.flatMap(([group,words])=>{const at=m[2].search(words);return at<0?[]:[{group,at}];}).sort((a,b)=>a.at-b.at)[0];
  if(best)rows.push({tool:m[1].toLowerCase(),action:best.group});
 }
 return rows;
}
/** @param {string} text @param {string[]} authority */
export function reassignsConfirmedMethod(text,authority){
 const supported=new Map();
 for(const source of authority)for(const {tool,action} of methodEdges(source)){
  if(!supported.has(tool))supported.set(tool,new Set());
  supported.get(tool).add(action);
 }
 // This checks conflicting associations for a tool explicitly linked to another
 // action. It is not a generic truth detector or a ban on proposing future methods.
 return methodEdges(text).some(({tool,action})=>supported.has(tool)&&!supported.get(tool).has(action));
}
const targetFields='(?:目标岗位|目标职位|投递目标|投递岗位)';
const statedTargetPart=new RegExp(targetFields+'(?:已经|已)?(?:确定为|明确为|定为|是|为|[：:])\\s*(.{2,140})','u');
const unsettledTargetPart=new RegExp('(?:'+targetFields+'.{0,8}(?:未确定|没确定|不确定|还没|尚未|待确定|待确认|待选|待定|重新选)|(?:暂不确定|没确定|撤回|放弃).{0,8}'+targetFields+')','u');
/** @param {string[]} authority @param {{title?:string}|null} [verifiedJob] */
export function confirmedTarget(authority,verifiedJob){
 for(const text of [...authority].reverse()){
  const clauses=String(text??'').split(/[\n。；;？?!！]/u);
  for(const clause of clauses.reverse()){
   if(unsettledTargetPart.test(clause))return '';
   const match=statedTargetPart.exec(clause);
   if(match&&!/(?:可能|暂定|候选|不确定|待定|没确定|待确认|是否|还是|或者)/u.test(clause.slice(Math.max(0,match.index-12),match.index)+match[1]))return match[1].trim();
  }
 }
 return verifiedJob?.title??'';
}
const pendingJobIdentity=/^(?:请\s*)?(?:(?:需要|再次|待)\s*)?(?:确认|明确|选择|确定|核对)?(?:最终的?|具体的?)?\s*(?:目标岗位|目标职位|投递目标|投递岗位)\s*(?:[:：是为（(].*|[。！？?.!]?)$/u;
/** @param {import("../ui/src/agent-store-contract").DocumentSection[]} sections @param {string} target */
export function removeSettledTarget(sections,target){
 if(!target)return sections;
 const label=target.normalize('NFKC').replace(/[\s。；:：]/gu,'');
 return sections.flatMap(section=>{
  if(section.type!=='text'||!/^(?:仍需|尚|还|需)?\s*(?:待确认|需确认|待核实|仍需确认)(?:事项|内容|信息)?[：:]?$/u.test(section.heading.trim()))return [section];
  const lines=section.body.split(/\r?\n/u).filter(raw=>{
   const line=raw.trim().replace(/^(?:[-*•]|\d+[.、)])\s*/u,'');
   if(!pendingJobIdentity.test(line)||/是否|还在招|在招情况|截止|截止日期|联系人|地点|待遇|薪资|要求|投递渠道|面试|已经投递/u.test(line))return true;
   const tail=line.match(/[:：是为（(]\s*(.*)$/u)?.[1]?.normalize('NFKC').replace(/[\s。；:：()（）]/gu,'');
   return !!tail&&!(label.includes(tail)||tail.includes(label));
  });
  const body=lines.join('\n').trim();return body?[{...section,body}]:[];
 });
}
