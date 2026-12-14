// Shared by the local ranking worker and by the per-job prompt builder.
// Method families describe observable work. A family match never supplies a new claim or quotation.
const methods = [
 ['query', /\bsql\b|结构化查询语言|数据库查询|查询语句|编写查询/iu],
 ['join', /\b(?:left |inner |outer |right )?join\b|(?:多表|跨表|数据表|两张表|两表)(?:数据)?(?:连接|关联|联接)|(?:连接|关联|联接)(?:多张|两张|多个|不同的?|两份)表|\bsql\s*(?:表)?关联/iu],
 ['deduplicate', /去重|查重|(?:排查|识别|清除|清理|删除|剔除|合并|筛除|检测)(?:[\p{Script=Han}]{0,6})重复(?:项|值|行|数据|条目|记录|签到)|\bdeduplicat(?:e|ion|ing)\b/iu],
 ['reconcile', /(?:数据|账目|指标|记录|数量)[\p{Script=Han}]{0,6}(?:核对|对账|对齐口径)|(?:核对|对账)[\p{Script=Han}]{0,6}(?:数据|账目|指标|记录|数量)/u],
 ['dashboard', /可视化看板|数据看板|仪表板|仪表盘|\bdashboards?\b/iu],
 ['pivot', /数据透视(?:表)?|透视表|\bpivot tables?\b/iu],
 ['testing', /回归测试|回归验证|\bregression test(?:ing|s)?\b/iu],
 ['research', /用户访谈|访谈用户|用户深访|访谈目标用户|\buser interviews?\b/iu],
 ['acquisition', /拓展(?:客户|渠道)|(?:客户|渠道)拓展|开发新客户|开发渠道/u],
 ['design', /交互原型|可交互原型|原型设计|制作原型|\bprototyp(?:e|ing)\b/iu],
 ['experiments', /a\s*[/／-]\s*b\s*(?:测[试验]|实验|test(?:ing)?)|分流实验|对照实验/iu],
];
const generic = new Set(('工作 项目 经历 负责 完成 相关 进行 参与 使用 能力 熟悉 良好 可以 具备 企业 公司 要求 优先 实习 岗位 专业 学习 工具 以及 具有 工作室 团队 协助 支持 任务 合作 学习能力 沟通能力 富有 热情 积极 态度 认真 踏实 工作经验 工作能力 根据 具备 沟通协调 岗位职责 '+
 '沟通 协作 能够 日常 了解 熟练 管理 业务 数据 经验 根据 其他 以上 有关 处理 负责 通过 知识 基础 方案 服务 方法 内容 记录 核对 重复 核心 结果 职责 职位 进行 包括 '+
 '需要 运用 开展 提供 具有 事务 组织 个人 执行 完成 strong related team work skills experience required requirements communication teamwork responsible tasks duties and the with for using').split(/\s+/u));
const segmenter = new Intl.Segmenter('zh',{granularity:'word'});
const norm = value=>String(value??'').normalize('NFKC').toLowerCase().trim();
const lexical = value=>'word:'+value;
const ascii = ch=>!!ch&&/[a-z0-9_]/.test(ch);
const canonicalWords=new Set('sql join 去重 查重 透视表 仪表盘 仪表板 dashboard dashboards'.split(' '));
const shortTech=/(?<![\w])(?:c\+\+|c#|f#|\.net)(?![\w+])/gi;
const negative=/(?:没有|没(?:做过|用过|接触过|参与过|掌握)|从未|并未|尚未|未曾|未能|未(?:亲自|实际|独立|直接)(?:做|用|参与|负责|操作)|未接触|未实践|未开展|未参加|未负责|未掌握|未参与|未做|未使用|不(?:曾|会|具备|涉及|熟悉|掌握|负责|要求|需要|考虑|擅长|使用)|无(?:须|需)|无[^，。；;]{1,16}(?:经验|经历|基础)|(?:计划|打算|希望)学习|想学|而非|而不是|并非|仅(?:听说|了解)|\b(?:no experience|never|not required|unfamiliar)\b)/iu;

function positiveClauses(value){
 const result=[];
 for(const raw of norm(value).split(/[\n。；;！!？?，,]+|但是|但|然而|不过|同时也|而是|(?=而非|而不是|并非)/u)){
  const clause=raw.trim();if(!clause)continue;
  const neg=negative.exec(clause);
  if(!neg){result.push(clause);continue;}
  // A trailing denial can qualify the subject to its left. Retain only clearly separate positive clauses.
  if(neg.index>0){const prefix=clause.slice(0,neg.index).trim();if(/(?:[；;]|且|但|而|并且|并|同时)$/u.test(prefix))result.push(prefix.replace(/(?:并且|同时|且|但|而|并)$/u,''));}
 }
 return result;
}
function wordFeatures(clause){
 const keys=new Set();
 for(const token of clause.match(shortTech)??[])keys.add(lexical(token));
 if(/^(?:r|c)$/.test(clause))keys.add(lexical(clause));
 let previous='';
 for(const {segment,isWordLike} of segmenter.segment(clause)){
  if(isWordLike&&segment.length>=2&&!generic.has(segment)&&!canonicalWords.has(segment)&&/\p{L}/u.test(segment))keys.add(lexical(segment));
  // A short domain word by itself can be ambiguous; retain its exact object (e.g. a type of report).
  if(previous&&!generic.has(previous)&&/^(?:数据|记录|表格|报告|模型|标准|流程|系统)$/u.test(segment)&&/^[\p{Script=Han}]{2,}$/u.test(previous))keys.add(lexical(previous+segment));
  previous=isWordLike?segment:'';
 }
 for(const [method,re] of methods)if(re.test(clause))keys.add(method);
 return keys;
}

// The serialized part contains only feature names, weights and preference groups; postings stay local.
export function buildEvidenceIndex(profile,criteria){
 const postings=new Map(),skillNames=new Map(),features=new Map(),vocabulary=new Map();
 const feature=key=>{if(!features.has(key))features.set(key,{key,skill:false,roles:[],target:false});return features.get(key)};
 const collect=value=>{
  const text=norm(value);
  if(!vocabulary.has(text)){
   const keys=new Set();
   for(const clause of positiveClauses(text))for(const key of wordFeatures(clause))keys.add(key);
   vocabulary.set(text,keys);
  }
  return vocabulary.get(text);
 };
 const add=(map,key,value)=>{if(!map.has(key))map.set(key,new Set());map.get(key).add(value);};
 for(const f of profile.facts){for(const key of collect(f.text)){feature(key);add(postings,key,f.id);}}
 for(const skill of profile.skills){
  const keys=new Set(collect(skill)),name=norm(skill);
  if(name&&!generic.has(name)&&!negative.test(name)&&!canonicalWords.has(name))keys.add(lexical(name));
  for(const key of keys){feature(key).skill=true;add(skillNames,key,skill);}
 }
 const addRole=(name,i)=>{
  const full=norm(name);if(!full)return;
  for(const key of new Set([lexical(full),...collect(full)])){
   const entry=feature(key);
   if(i===null)entry.target=true;else entry.roles.push([i+1,key===lexical(full)]);
  }
 };
 (criteria.preferredRoles??[]).forEach(addRole);addRole(profile.targetRole,null);
 const lexicon=[...features.values()].sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0);
 // Count distinct material, not how many copies of a line the profile contains.
 const distinct=new Set(profile.facts.map(f=>norm(f.text))), frequency=new Map();
 for(const text of distinct)for(const key of collect(text))frequency.set(key,(frequency.get(key)??0)+1);
 for(const entry of lexicon){
  const count=frequency.get(entry.key)||0;
  entry.support=!!count||entry.skill;
  const word=entry.key.startsWith('word:'),specific=!word||ascii(entry.key[5])||entry.key.slice(5).length>=3;
  entry.weight=!entry.support?0:!word?12:entry.skill?10:specific?8:5;
  if(word&&count>=4&&count*2>distinct.size)entry.weight=Math.max(3,entry.weight-2);
 }
 return {lexicon,postings,skillNames};
}

// Failure links make a multi-pattern scan linear in the job text plus the matches, even for long common prefixes.
function wordMatcher(lexicon){
 const state=()=>({children:new Map(),fail:null,suffix:null,end:null});
 const root=state();root.fail=root;
 for(const [i,{key}] of lexicon.entries()){
  if(!key.startsWith('word:'))continue;
  const word=key.slice(5);let node=root;
  for(let j=0;j<word.length;j++){
   const ch=word[j];if(!node.children.has(ch))node.children.set(ch,state());
   node=node.children.get(ch);
  }
  node.end={i,length:word.length,left:ascii(word[0]),right:ascii(word.at(-1))};
 }
 const queue=[...root.children.values()];
 for(const node of queue)node.fail=root;
 for(let head=0;head<queue.length;head++){
  const node=queue[head];
  for(const [ch,child] of node.children){
   let fallback=node.fail;
   while(fallback!==root&&!fallback.children.has(ch))fallback=fallback.fail;
   child.fail=fallback.children.get(ch)??root;
   child.suffix=child.fail.end?child.fail:child.fail.suffix;
   queue.push(child);
  }
 }
 return (text,hits)=>{
  let node=root;
  for(let j=0;j<text.length;j++){
   const ch=text[j];
   while(node!==root&&!node.children.has(ch))node=node.fail;
   node=node.children.get(ch)??root;
   for(let out=node.end?node:node.suffix;out;out=out.suffix){
    const end=out.end;
    if(!(end.left&&ascii(text[j-end.length])||end.right&&ascii(text[j+1])))hits.add(end.i);
   }
  }
 };
}
export function createJobMatcher(lexicon){
 const words=wordMatcher(lexicon),byKey=new Map(lexicon.map((e,i)=>[e.key,i]));
 const activeMethods=methods.filter(([key])=>byKey.has(key));
 const cache=new Map(),empty={priority:0,lane:0,keys:[]};
 function hits(value){
  if(!value)return empty.keys;
  const cached=cache.get(value);if(cached)return cached;
  const result=new Set();
  // Remove clearly labelled benefits/company boilerplate while keeping unlabelled work descriptions.
  let ignore=false;
  const work=value.split(/[\n；;。]|(?=【)/u).filter(line=>{
   if(/^\s*(?:【|\[)?(?:福利待遇|薪酬福利|薪资福利|岗位福利|公司介绍|公司简介|关于我们)(?:】|\]|[:：]|\s*$)/u.test(line))ignore=true;
   else if(/^\s*(?:【|\[)?(?:岗位职责|职位职责|工作职责|工作内容|职责描述|任职要求|任职资格|岗位要求|职位要求|任职条件)(?:】|\]|[:：]|\s*$)/u.test(line))ignore=false;
   return !ignore;
  }).join('\n');
  for(const clause of positiveClauses(work)){words(clause,result);for(const [key,re] of activeMethods)if(re.test(clause))result.add(byKey.get(key));}
  const list=[...result];
  if(value.length<=4096){if(cache.size===2048)cache.delete(cache.keys().next().value);cache.set(value,list);}
  return list;
 }
 function evaluate(job){
  const title=hits(job.title),requirements=hits(job.requirements),description=hits(job.description||(!job.requirements?job.normalizedContent:''));
  const education=hits(job.education),experience=hits(job.experience);
  if(!title.length&&!requirements.length&&!description.length&&!education.length&&!experience.length)return empty;
  const strength=new Map();
  for(const i of education)strength.set(i,1);
  for(const i of experience)strength.set(i,1);
  for(const i of description)strength.set(i,2);
  for(const i of requirements)strength.set(i,3);
  for(const i of title)strength.set(i,3);
  let preferred=0,role=0,target=0;
  const supported=[],exactRoles=[];
  for(const [i,level] of strength){
   const e=lexicon[i];
   if(e.support)supported.push([i,e.weight*level]);
   if(e.target)target=Math.max(target,level*4);
   if(e.roles.some(([,exact])=>exact))exactRoles.push(e.key.slice(5));
   for(const [id,exact] of e.roles){const points=(exact?16:6)*level;if(points>preferred||points===preferred&&id<role){preferred=points;role=id;}}
  }
  supported.sort((a,b)=>b[1]-a[1]||a[0]-b[0]);
  // Distinct skills and operations matter; repeating words within a job or many profile lines does not.
  const scores=supported.slice(0,3).map(v=>v[1]);
  // An explicit second direction can break a tie. Nested names for the same direction do not add points.
  let separateRoles=false;
  if(exactRoles.length>1){
   exactRoles.sort((a,b)=>a.length-b.length);
   separateRoles=exactRoles.some((name,i)=>i>0&&!name.includes(exactRoles[i-1]));
  }
  const priority=preferred+(separateRoles?6:0)+target+(scores[0]||0)+Math.round((scores[1]||0)*0.55)+Math.round((scores[2]||0)*0.30);
  const strongest=supported[0];
  const lane=strongest&&lexicon[strongest[0]].weight>=7?(role?-role:strongest[0]+1):0;
  return {priority,lane,keys:strength.keys()};
 }
 return {evaluate};
}
export function materialsForJob(job,index,matcher){
 const {keys}=matcher.evaluate(job),ids=new Set(),skills=new Set(),weak=new Set();
 for(const i of keys){
  const entry=index.lexicon[i];
  for(const id of index.postings.get(entry.key)||[]){
   // One method, named tool or specific phrase; otherwise require corroborating terms in this same fact.
   if(entry.weight>=7||weak.has(id))ids.add(id);
   else weak.add(id);
  }
  for(const name of index.skillNames.get(entry.key)||[])skills.add(name);
 }
 return {ids,skills};
}