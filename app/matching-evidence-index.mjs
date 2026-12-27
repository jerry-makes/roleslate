// @ts-check
/**
 * @import {EvidenceProfile, Feature, EvidenceJob, SelectionCriteria, Scorer, LocalIndex} from './matching-contract.ts'
 * @typedef {Pick<Feature,'key'>[]} PatternKeys
 * @typedef {{i:number,length:number,left:boolean,right:boolean}} Ending
 * @typedef {{children:Map<string,Branch>,fail:Branch|null,suffix:Branch|null,end:Ending|null}} Branch
 * @typedef {{id:string,denied:boolean,clause:string}} Mention
 * @typedef {{key:string,records:Set<Mention>}} Topic
 * @typedef {Map<string,Set<string>>} Postings
 */
import {GEOGRAPHY_CITIES} from './geography-catalog.mjs';
const cityNames=GEOGRAPHY_CITIES.map(city=>city.replace(/市$/u,''));
// Shared by the local ranking worker and by the per-job prompt builder.
// Method families describe observable work. A family match never supplies a new claim or quotation.
/** @type {[string, RegExp][]} */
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
/** @param {unknown} value */
const norm = value=>String(value??'').normalize('NFKC').toLowerCase().trim();
/** @param {string} value */
const lexical = value=>'word:'+value;
/** @param {string | undefined} ch */
const ascii = ch=>!!ch&&/[a-z0-9_]/.test(ch);
const canonicalWords=new Set('sql join 去重 查重 透视表 仪表盘 仪表板 dashboard dashboards'.split(' '));
const shortTech=/(?<![\w])(?:c\+\+|c#|f#|\.net)(?![\w+])/gi;
const negative=/(?:没有|没(?:做过|用过|接触过|参与过|掌握)|从未|并未|尚未|未曾|未能|未(?:亲自|实际|独立|直接)(?:做|用|参与|负责|操作)|未接触|未实践|未开展|未参加|未负责|未掌握|未参与|未做|未使用|不(?:曾|会|具备|涉及|熟悉|掌握|负责|要求|需要|考虑|擅长|使用)|无(?:须|需)|无[^，。；;]{1,16}(?:经验|经历|基础)|(?:计划|打算|希望)学习|想学|而非|而不是|并非|仅(?:听说|了解)|\b(?:no experience|never|not required|unfamiliar)\b)/iu;

const restriction=/(?:从来没|没(?:写|尝试|开发|参与|带|独立|负责)|拒绝|不懂|零基础|未曾|不能|无法|不接受|不愿|不支持|不去|不了解|不希望|未用|未学|未操作|没学|没操作|尚无|缺乏|经验不足|经验不够|不会|不具备|\b(?:cannot|unable to|no prior|have not)\b)/iu;
/** @param {unknown} value */
const clauses=value=>norm(value).split(/[\n。；;！!？?，,]+|但是|但|然而|不过|同时也|而是|(?=而非|而不是|并非)|(?:并且|且|并)(?=不|未|无法|从未|需|要求|必须|可以|能|愿意|可接受|只接受|拒绝)/u);
/** @param {unknown} value */
function positiveClauses(value,profile=false){
 const result=[];
 for(const raw of clauses(value)){
  const clause=raw.trim();if(!clause)continue;
  if(profile&&restriction.test(clause))continue;
  const neg=negative.exec(clause);
  if(!neg){result.push(clause);continue;}
  // A trailing denial can qualify the subject to its left. Retain only clearly separate positive clauses.
  if(neg.index>0){const prefix=clause.slice(0,neg.index).trim();if(/(?:[；;]|且|但|而|并且|并|同时)$/u.test(prefix))result.push(prefix.replace(/(?:并且|同时|且|但|而|并)$/u,''));}
 }
 return result;
}
/** @param {string} clause @returns {Set<string>} */
function wordFeatures(clause){
 /** @type {Set<string>} */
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

// All entries are local objects. Allocate once per new key and retain insertion order.
/** @template {object} T @param {Map<string,T>} index @param {string} key @param {()=>T} create @returns {T} */
function lookup(index,key,create){
 const found=index.get(key);
 if(found!==undefined)return found;
 const value=create();
 index.set(key,value);
 return value;
}

// The serialized part contains only feature names, weights and preference groups; postings stay local.
/** @param {EvidenceProfile} profile @param {Partial<Pick<SelectionCriteria,'preferredRoles'>>} criteria @returns {LocalIndex} */
export function buildEvidenceIndex(profile,criteria){
 /** @type {Postings} */
 const postings=new Map();
 /** @type {Postings} */
 const skillNames=new Map();
 /** @type {Map<string,Omit<Feature,'weight'|'support'> & Partial<Pick<Feature,'weight'|'support'>>>} */
 const features=new Map();
 /** @type {Postings} */
 const vocabulary=new Map();
 /** @param {string} key */
 const feature=key=>lookup(features,key,()=>({key,skill:false,roles:[],target:false}));
 /** @param {string} value */
 const collect=value=>{
  const text=norm(value);
  return lookup(vocabulary,text,()=>{
   /** @type {Set<string>} */
   const keys=new Set();
   for(const clause of positiveClauses(text,true))for(const key of wordFeatures(clause))keys.add(key);
   return keys;
  });
 };
 /** @param {Postings} map @param {string} key @param {string} value */
 const add=(map,key,value)=>lookup(map,key,()=>new Set()).add(value);
 for(const f of profile.facts){for(const key of collect(f.text)){feature(key);add(postings,key,f.id);}}
 for(const skill of profile.skills){
  const keys=new Set(collect(skill)),name=norm(skill);
  if(name&&!generic.has(name)&&!negative.test(name)&&!restriction.test(name)&&!canonicalWords.has(name))keys.add(lexical(name));
  for(const key of keys){feature(key).skill=true;add(skillNames,key,skill);}
 }
 /** @param {string|null|undefined} name @param {number|null} i */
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
 const distinct=new Set(profile.facts.map(f=>norm(f.text)));
 /** @type {Map<string,number>} */
 const frequency=new Map();
 for(const text of distinct)for(const key of collect(text))frequency.set(key,(frequency.get(key)??0)+1);
 for(const entry of lexicon){
  const count=frequency.get(entry.key)||0;
  entry.support=!!count||entry.skill;
  const word=entry.key.startsWith('word:'),specific=!word||ascii(entry.key[5])||entry.key.slice(5).length>=3;
  entry.weight=!entry.support?0:!word?12:entry.skill?10:specific?8:5;
  if(word&&count>=4&&count*2>distinct.size)entry.weight=Math.max(3,entry.weight-2);
 }
 /** @type {LocalIndex['contextFor'] | undefined} */
 let contextLookup;
 return {lexicon:/** @type {Feature[]} */ (lexicon),postings,skillNames,contextFor(job,positive){
  contextLookup??=buildContextLookup(profile.facts);
  return contextLookup(job,positive);
 }};
}

// Failure links make a multi-pattern scan linear in the job text plus the matches, even for long common prefixes.
/** @param {PatternKeys} lexicon @returns {(text:string,hits:Set<number>)=>void} */
function wordMatcher(lexicon){
 /** @returns {Branch} */
 const state=()=>({children:new Map(),fail:null,suffix:null,end:null});
 const root=state();root.fail=root;
 for(const [i,{key}] of lexicon.entries()){
  if(!key.startsWith('word:'))continue;
  const word=key.slice(5);let node=root;
  for(let j=0;j<word.length;j++){
   node=lookup(node.children,word[j],state);
  }
  node.end={i,length:word.length,left:ascii(word[0]),right:ascii(word.at(-1))};
 }
 const queue=[...root.children.values()];
 for(const node of queue)node.fail=root;
 for(let head=0;head<queue.length;head++){
  const node=queue[head];
  for(const [ch,child] of node.children){
   let fallback=/** @type {Branch} */ (node.fail);
   while(fallback!==root&&!fallback.children.has(ch))fallback=/** @type {Branch} */ (fallback.fail);
   child.fail=fallback.children.get(ch)??root;
   child.suffix=child.fail.end?child.fail:child.fail.suffix;
   queue.push(child);
  }
 }
 return (text,hits)=>{
  let node=root;
  for(let j=0;j<text.length;j++){
   const ch=text[j];
   while(node!==root&&!node.children.has(ch))node=/** @type {Branch} */ (node.fail);
   node=node.children.get(ch)??root;
   for(let out=node.end?node:node.suffix;out;out=out.suffix){
    const end=/** @type {Ending} */ (out.end);
    if(!(end.left&&ascii(text[j-end.length])||end.right&&ascii(text[j+1])))hits.add(end.i);
   }
  }
 };
}
/** @param {string} value */
function workText(value){
  // Remove clearly labelled benefits/company boilerplate while keeping unlabelled work descriptions.
  let ignore=false;
  return value.split(/[\n；;。]|(?=【)/u).filter(line=>{
   if(/^\s*(?:【|\[)?(?:福利待遇|薪酬福利|薪资福利|岗位福利|公司介绍|公司简介|关于我们)(?:】|\]|[:：]|\s*$)/u.test(line))ignore=true;
   else if(/^\s*(?:【|\[)?(?:岗位职责|职位职责|工作职责|工作内容|职责描述|任职要求|任职资格|岗位要求|职位要求|任职条件)(?:】|\]|[:：]|\s*$)/u.test(line))ignore=false;
   return !ignore;
  }).join('\n');
}
// Context terms have no weights or role metadata. Give that path only the
// lookup it needs, keeping its memo separate from the scored lexicon.
/** @param {PatternKeys} lexicon @param {number[]} emptyKeys */
function createHitLookup(lexicon,emptyKeys){
 const words=wordMatcher(lexicon),byKey=new Map(lexicon.map((e,i)=>[e.key,i]));
 const activeMethods=methods.filter(([key])=>byKey.has(key));
 /** @type {Map<string,number[]>} */
 const cache=new Map();
 /** @param {string | null | undefined} value */
 function hits(value){
  if(!value)return emptyKeys;
  const cached=cache.get(value);if(cached)return cached;
  /** @type {Set<number>} */
  const result=new Set();
  const work=workText(value);
  for(const clause of positiveClauses(work)){
   words(clause,result);
   for(const [key,re] of activeMethods){
    if(re.test(clause))result.add(/** @type {number} */ (byKey.get(key)));
   }
  }
  const list=[...result];
  if(value.length<=4096){
   if(cache.size===2048)cache.delete(/** @type {string} */ (cache.keys().next().value));
   cache.set(value,list);
  }
  return list;
 }
 return hits;
}
/** @param {Feature[]} lexicon @returns {Scorer} */
export function createJobMatcher(lexicon){
 const empty={priority:0,lane:0,keys:[]};
 const hits=createHitLookup(lexicon,empty.keys);
 /** @param {EvidenceJob} job */
 function evaluate(job){
  const title=hits(job.title),requirements=hits(job.requirements),description=hits(job.description||(!job.requirements?job.normalizedContent:''));
  const education=hits(job.education),experience=hits(job.experience);
  if(!title.length&&!requirements.length&&!description.length&&!education.length&&!experience.length)return empty;
  /** @type {Map<number,number>} */
  const strength=new Map();
  for(const i of education)strength.set(i,1);
  for(const i of experience)strength.set(i,1);
  for(const i of description)strength.set(i,2);
  for(const i of requirements)strength.set(i,3);
  for(const i of title)strength.set(i,3);
  let preferred=0,role=0,target=0;
  /** @type {[index:number,score:number][]} */
  const supported=[];
  /** @type {string[]} */
  const exactRoles=[];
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
 return {evaluate,hits};
}
/** @param {EvidenceJob} job @param {LocalIndex} index @param {Scorer} matcher */
export function materialsForJob(job,index,matcher){
 const {keys}=matcher.evaluate(job);
 /** @type {Set<string>} */
 const ids=new Set();
 /** @type {Set<string>} */
 const skills=new Set();
 /** @type {Set<string>} */
 const weak=new Set();
 for(const i of keys){
  const entry=index.lexicon[i];
  for(const id of index.postings.get(entry.key)||[]){
   // One method, named tool or specific phrase; otherwise require corroborating terms in this same fact.
   if(entry.weight>=7||weak.has(id))ids.add(id);
   else weak.add(id);
  }
  for(const name of index.skillNames.get(entry.key)||[])skills.add(name);
 }
 return {ids,skills,context:index.contextFor(job,ids)};
}
// Extra context is only consulted for jobs already in a round. It never enters the
// ranking lexicon: mentioning a tool in a denial must not boost a job using it.
const contextNoise=new Set('必须 独立 至少 最多 目前 曾经 任何 实际 从事 主要 亲自 直接 具体 接受 考虑 参加 没有 接触 操作 条件 资格 相关人员 选择 希望 意向 本人 限制 不足 不能 负责 处理 准备 岗位要求 有限 说明 能力 有过 包括 学习 尝试 过往 只有 熟练掌握 掌握 年限 系统 精通 时间 线上 线下 日常 方式 水平 独自 岗位 职场'.split(' '));
// These are topics to compare, not rules for deciding eligibility. In particular,
// a rotating shift is not itself proof that night work is required.
const facets=[
 /(?:早班|日班|白班|白天(?:上班|到岗|工作|值[班守]))/u,
 /夜班|夜间值[班守]|通宵(?:班|值班)|大夜|日夜(?:轮|倒)|昼夜(?:轮|倒)|夜间工作|(?:仅|只)(?:接受|能上|能|考虑)?(?:白班|日班|白天)/u,
 /晚班|晚间值[班守]/u,
 /周[六日天末]|星期[六日天]|双休|周一至周五/u,
 /(?:每周|一周|每星期).{0,10}[天日]|(?:到岗|出勤).{0,6}天/u,
 /出差|差旅/u,
 /远程办公|远程工作|居家办公|到岗办公|现场办公|坐班/u,
 /(?:本科|专科|大专|硕士|博士|高中|中专|学历)/u,
 /驾驶证|驾照|驾[驶车].{0,4}(?:手动挡|自动挡)/u,
];
/** @param {string} clause */
function contextTerms(clause){
 const keys=wordFeatures(clause);
 // Recover the named occupation when the tokenizer separates a role suffix
 // from its root. A duration alone never identifies the relevant trade.
 const role=clause.match(/(?:[\d一二三四五六七八九十两半]+(?:年半?|个月|月))\s*(?:的)?([\p{Script=Han}]{2,12}?)(?:(?:相关)?(?:工作|从业|实习)?(?:经验|经历)|(?<=[员工师手岗])$)/u)?.[1];
 if(role)keys.add(lexical(role));
 // ICU often splits compact Chinese trade terms into individual characters.
 // Join adjacent singletons, without arbitrary slices across word boundaries.
 let previous='';
 for(const {segment,isWordLike} of segmenter.segment(clause)){
  if(isWordLike&&/^\p{Script=Han}$/u.test(segment)){
   const pair=previous+segment;
   previous=segment;
   if(pair.length===2&&!/[的了和为有没不未能去写做我只在各对每用与从可要须需及将到]/u.test(pair))keys.add(lexical(pair));
  }else previous='';
 }
 for(const key of keys)if(key.startsWith('word:')){
  const word=key.slice(5);
  if(generic.has(word)||contextNoise.has(word)||/^[一二三四五六七八九十\d]+[个月年天日]$/u.test(word))keys.delete(key);
 }
 return keys;
}
/** @param {EvidenceProfile['facts']} facts @returns {LocalIndex['contextFor']} */
function buildContextLookup(facts){
 /** @type {Map<string,number>} */
 const terms=new Map();
 /** @type {Topic[]} */
 const entries=[];
 /** @type {Set<string>[]} */
 const topics=facets.map(()=>new Set());
 /** @type {{id:string,cities:string[],only:boolean}[]} */
 const places=[];
 /** @param {string} key @param {Mention} record */
 const add=(key,record)=>{
  if(!terms.has(key)){terms.set(key,entries.length);entries.push({key,records:new Set()});}
  entries[/** @type {number} */ (terms.get(key))].records.add(record);
 };
 const texts=new Map(facts.map(f=>[f.id,norm(f.text)]));
 for(const [id,text] of texts){
  for(const clause of clauses(text)){
   if(!clause)continue;
   const denied=negative.test(clause)||restriction.test(clause);
   const record={id,denied,clause};
   for(const key of contextTerms(clause))add(key,record);
   facets.forEach((re,i)=>{if(re.test(clause))topics[i].add(id);});
   const only=/(?:仅限|只考虑|只能|仅考虑|只接受|只在)/u.test(clause);
   if(only||/(?:不接受|不能|无法|不考虑|不去|不愿|愿意|可以|可接受|接受|能去)/u.test(clause)){
    const cities=cityNames.filter(city=>clause.includes(city));
    // A city in a past course, visit or employer name is not an availability constraint.
    const availability=/(?:上班|到岗|工作|任职|就业|办公|驻场|驻点|求职|入职|实习)(?!过)/u.test(clause)||
     cities.some(city=>clause.endsWith(city)||clause.endsWith(city+'市'));
    if(cities.length&&availability)places.push({id,cities,only});
   }
  }
 }
 const hits=createHitLookup(entries,[]);
 return (job,positive)=>{
  /** @type {Map<string,{weight:number,topic:string}>} */
  const candidates=new Map();
  /** @type {Map<string,string>} */
  const weak=new Map();
  /** @param {string} id @param {number} weight @param {string} topic */
  const offer=(id,weight,topic)=>{
   const previous=candidates.get(id);
   if(!previous||previous.weight<weight)candidates.set(id,{weight,topic});
  };
  /** @param {...(string|null|undefined)} values */
  const fields=(...values)=>values.filter(Boolean)
   .flatMap(v=>positiveClauses(workText(/** @type {string} */ (v)))).join('\n');
  const title=fields(job.title),duties=fields(job.requirements,job.description);
  const work=[title,duties,fields(job.education,job.experience,job.type)].join('\n');
  for(const {cities,id,only} of places){
   if(!job.location)continue;
   const listed=cities.some(c=>/** @type {string} */ (job.location).includes(c));
   if(only!==listed)offer(id,5,'location');
  }
  facets.forEach((re,i)=>{if(re.test(work))for(const id of topics[i])offer(id,5,'facet:'+i);});
  for(const i of hits(work)){
   const {key,records}=entries[i];
   const word=key.slice(5),strong=!key.startsWith('word:')||ascii(word[0])||word.length>=3;
   for(const {id,denied,clause} of records){
    // A lone short action ("train") may refer to a different object. Require
    // corroboration, or a term directly qualified by a limitation or duration.
    const qualified=word!=='模型'&&(denied||/(?:年|个月|半年).{0,8}经验/u.test(clause))&&
     (clause.endsWith(word)||['经验','经历','基础','能力','证书','工作'].some(s=>clause.includes(word+s)));
    const corroborated=!strong&&title.includes(word)&&duties.includes(word)&&
     /(?:熟悉|掌握|负责|会做|会用|擅长|做过|从事|操作过|经验|参与|完成|熟练|具备)/u.test(clause);
    if(strong||qualified||corroborated)offer(id,denied?4:2,key);
    else if(weak.has(id)&&weak.get(id)!==key)offer(id,denied?4:1,key);
    else weak.set(id,key);
   }
  }
  const seen=new Set([...positive].map(id=>texts.get(id)));
  /** @type {Set<string>} */
  const context=new Set();
  // Stable across input order. Bound additional material only, never truncate
  // the original facts, and leave the per-request packing limits in force.
  const sorted=[...candidates].sort(([a,x],[b,y])=>
   y.weight-x.weight||/** @type {string} */ (texts.get(a)).localeCompare(/** @type {string} */ (texts.get(b)),'zh')||a.localeCompare(b));
  // Repeated statements about one tool must not crowd out a work constraint.
  /** @type {Set<string>} */
  const topicsSeen=new Set();
  /** @type {string[]} */
  const first=[];
  /** @type {string[]} */
  const rest=[];
  for(const [id,{topic}] of sorted){
   if(seen.has(texts.get(id)))continue;
   (topicsSeen.has(topic)?rest:first).push(id);
   topicsSeen.add(topic);
  }
  for(const id of first.concat(rest)){
   const text=texts.get(id);
   if(seen.has(text))continue;
   seen.add(text);context.add(id);
   if(context.size===8)break;
  }
  return context;
 };
}
