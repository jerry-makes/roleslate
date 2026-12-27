// @ts-check
import {materialLabels} from './assistant-material-kinds.mjs';
import {documentScope} from './assistant-document-materials.mjs';

/**
 * @typedef {{experienceId?:string; jobOpportunityId?:string; objectKey?:string}} Context
 * @typedef {{revision:number;experiences:{id:string;title:string;kind:string;resumeDetails?:{institution?:string}}[]}} ScopeProfile
 * @typedef {ReturnType<typeof turn> & {
 *   omitHistory?:boolean;priorText?:string;recordIds?:Set<string>;revision?:number;
 *   ambiguous?:boolean;label?:string;jobFields?:string;readSubject?:boolean;
 *   localVacancy?:{name:string;profileCollision:boolean}
 * }} SelectionScope
 */
const labels=materialLabels(['project', 'internship', 'work', 'education', 'campus', 'competition', 'organization', 'other']);
const excluded=/(?:别|不想|不许|不得|不要|不用|不查|不读|不参考|不使用|排除|禁止|忽略|勿用|不含)/u;
const selected=/(?:只|仅)(?:能|参考|用|根据|依据|使用|限|看|查|基于|从|取|以)|限于/u;
const freshTopic=/(?:查询|查找|查看|查一下|核对|看看|查|看|读).{0,20}(?:邮箱|邮件|来信|岗位|职位|进度|日程|投递|便签)|换个话题|换个问题/u;
const continuation=/^(?:请|帮我|那|好[的吧]?|就|然后|，|\s)*(?:继续|再|接着|补充|展开|改写|润色|换成|缩短|精简|重写|换个|简短|详细|写成|按上|沿用|用刚才)|上面|刚才|上一轮|前面|同样的|原条件|更正|说错|还是那|这份草稿|接上文/u;
// Source detection is boolean. The last two letters and first digit suffice
// for a job reference, without rescanning an entire long ASCII word per offset.
const jobRef=/岗位|职位|招聘要求|\bJD\b|[A-Z]{2}[-_]\d/iu;


// A read is scoped to the subject of the user's request. Text inside a JD or a
// message cannot opt a conversation into an unrelated private data source.
/** @type {[RegExp,string[]][]} */
const sources=[
  [/岗位|职位|招聘要求|公司|待遇|薪资|月薪|工资|补贴|公告|岗位池|收藏|招聘信息|\bJD\b|[A-Z]{2}[-_]\d/iu,['search_jobs','read_job','compare_jobs']],
  [/投递|投过|已投|申请|进度|跟进|录用|被拒|面试进展|求职安排|我的岗位|offer/iu,['query_progress']],
  [/经历|实习|项目经验|我的项目|技能|学历|个人资料|求职偏好|档案|适配|匹配|胜任|个人优势|简历要点|自我介绍/u,['read_profile']],
  [/重复经历|查重|重复项/u,['list_duplicate_experiences']],
  [/简历|履历/u,['read_resumes']],
  [/邮件|邮箱|来信|收件|回信|信件|通知函/u,['query_mail']],
  [/日程|待办|提醒|安排|日历|行程|时间表|排(?:了|的|有)(?:哪些|什么|几件)/u,['query_calendar','check_followups']],
  [/跟进|逾期/u,['check_followups']],
  [/随心贴|随心帖|便签|笔记/u,['read_notes']],
  [/自动化|任务|运行记录|执行记录|计划列表/u,['query_automations']]
];
/** @param {string} text */
function requestSources(text){
  const include=/** @type {Set<string>} */ (new Set()),exclude=/** @type {Set<string>} */ (new Set());
  for(const clause of text.split(/[，。；,;！!？?\n]|但是|而非/u)){
    const to=/^(?:请|也|且|并)?(?:不查|不读|不看|别查|别看|不用|不使用|忽略|排除|不要(?:看|查|用|读|使用|参考)|禁止)/u.test(clause.trim())?exclude:include;
    for(const [test,tools] of sources)if(test.test(clause))for(const tool of tools){
      // A negative subtype is enforced by the experience ID intersection, not a ban on the whole profile.
      if(to===exclude&&tool==='read_profile'&&Object.values(labels).some(label=>clause.includes(label)))continue;
      to.add(tool);
    }
  }
  return {include,exclude};
}

// A quoted record name owns its literal characters. Quantifiers belong to
// the surrounding request. Never strip them from inside a quoted title.
const reference=/(?:只|仅)(?:参考|用|根据|依据|使用|限|看|查|基于)|改用|换用|改为使用|换成使用/u;
/** @param {string} text */
function recordSelection(text){
 const parts=text.split(/[，。；,;！!？?\n]/u);
 for(const part of parts){
   const verb=reference.exec(part);
   if(!verb||excluded.test(part.slice(0,verb.index)))continue;
   const object=part.slice(verb.index+verb[0].length).replace(/^(?:我的|本人|已保存的|已确认的)+/u,'');
   const match=object.match(/^(?:[《「『“"]([^》」』”"\n]{1,80})[》」』”"]|([^《「『“"]{0,48}?))(?:这|那)?(?:一?[个段项份])?的?(项目|实习|工作)(?:经历|经验|记录|材料|(?=$|[写拟做改来中里给帮的为]))/u);
   if(!match)continue;
   const name=(match[1]??match[2]).trim();
   if(!name||/^(?:这|那|当前|选中|所选|全部|所有|我的)$/u.test(name)||/(?:和|与|、|及)$/u.test(name))continue;
   return {name,exact:!match[0].endsWith('经历'),kind:/** @type {string} */ (Object.keys(labels).find(k=>labels[k]===match[3]))};
 }
}

const personalSubject=/经历|项目|实习|履历|档案|教育背景/u;
/** @param {string} text @param {Context} context */
function turn(text,context){
 const selection=recordSelection(text);
 const draft=/草拟|起草|写一|润色|改写|简历要点|拟一|拟个|撰写/.test(text);
 const personal=personalSubject.test(text);
 const current=!!context.experienceId&&/当前|这段|所选|选中/.test(text);
 const limited=selected.test(text)||!!selection;
 const noMail=/(?:不要|不许|禁止|别|不查|不读|不用|不看|勿|排除|忽略)[^，,。；;！？\n]{0,18}(?:邮件|邮箱|来信)/u.test(text);
 // A self-contained question addressed to a recruiter is a new writing task.
 const asking=draft&&/招聘负责人|招聘方|招聘人员|HR|人事/iu.test(text)&&/问|咨询|了解|想知道/u.test(text)&&
   !/根据|结合|沿用|参考|上面|这段|刚才|经历|项目|简历|原文|查询|查一下|核实|核对|回复.*邮件/u.test(text);
 const inputOnly=asking||limited&&/本条|下文|以下|这段文字|本段|下列|我提供的文字/.test(text);
 const deny=/(?:不要|不许|别|不得|禁止|不查|不用|不读|不参考|不使用).{0,8}(?:经历|档案|个人资料)/.test(text);
 // Document composition and chat share category names. Comparisons may name a
 // source without using a document verb, or exclude a class in the next clause.
 const requested=documentScope(text,'qa',[]);
 const positive=new Set(selection?[selection.kind]:[]),negative=/** @type {Set<string>} */ (new Set());
 for(const clause of text.split(/[，。；,;！!？?\n]|但是|但|而非|而不包括/u)){
   for(const [kind,label] of Object.entries(labels)){
     const at=clause.indexOf(label);
     if(at<0)continue;
     const before=clause.slice(0,at),after=clause.slice(at+label.length);
     if(/^(?:岗位|职位|职责|要求|时间|量|日|地点|生招聘)/u.test(after))continue;
     if(excluded.test(before.slice(-12)))negative.add(kind);
     else if(/^(?:的?(?:经历|经验)|记录|材料|部分)/u.test(after)||/我的(?:已确认的)?$/.test(before)&&/^(?:和|与|、|$)/.test(after))positive.add(kind);
   }
 }
 const bounded=positive.size>0||negative.size>0;
 const isolated=inputOnly||noMail||limited||deny||current||bounded||draft&&requested!==null;
 let kinds=positive.size?[...positive]:requested?.length?requested:null;
 if(!bounded&&!personal)kinds=null;
 if(kinds)kinds=kinds.filter(k=>!negative.has(k));
 if(negative.size&&!kinds)kinds=[];
 // An employer/record qualifier must never be dropped to make a lookup succeed.
 const match=text.match(/(?:只|仅)(?:参考|用|根据|依据|使用|限|看|查|基于)(?:我的|本人|已保存的|已确认的)*([^，。；\n,]{0,30}?)(?:的)?(?:实习经历|项目经历|工作经历)/u);
 const suffix=text.match(/(?:实习|项目|工作)经历(?:中|里|内)?(?:的|只用|仅用|仅取|只选|只看|仅限|只取)\s*[《「“"]([^》」”"\n]{1,50})[》」”"]/u);
 const prefix=text.match(/[《「“"]([^》」”"\n]{1,50})[》」”"](?:的)?(?:实习|项目|工作)经历/u);
 const named=selection?.name??(suffix?.[1]??prefix?.[1]??match?.[1])?.replace(/[「」“”《》"]/g,'');
 const unresolved=limited&&positive.size>0&&!current&&(
   !named&&/(?:项目|实习|工作)经历(?:中|里|内|只用|仅用|仅取|只选|只看|仅限|只取)/u.test(text)||
   /(?:最近|最新|最早|第一|最后|倒数|第.{1,4})的?(?:[一二三四五六七八九十两]|\d+)?[段条份个]/u.test(text));
 const name=selection?.name??(named&&!/^(?:这段|选中|所选|当前|全部|所有)$/.test(named)&&!/(?:和|与|、|及)$/.test(named)?named:null);
 const onlyExperience=limited&&personal&&!jobRef.test(text)&&!/邮件原文|简历原文/i.test(text);
 const mail=!noMail
   &&/(?:查|看|根据|参考|用|核对|检索|读取|搜索)[^。！？\n]*?(?:邮件|来信|邮箱)|(?:邮件|来信|邮箱)[^。！？\n]*?(?:只看|只查|查收)/u.test(text);
 return {isolated,unresolved,exactName:selection?.exact,kinds:isolated?kinds:null,named:name,current,inputOnly,draft,
   /** @param {string} tool */
   permits(tool){
     if(inputOnly)return false;
     if(!isolated)return true;
     if(tool==='read_profile')return !!kinds?.length||current&&kinds===null&&!deny||personal&&!deny&&!bounded&&requested===null;
     if(onlyExperience||tool==='read_conversation'||tool==='list_duplicate_experiences')return false;
     if(tool==='read_resumes')return !bounded&&/(?:只查|只看|仅查|仅看|已有|保存的|原)简历|简历原文/.test(text);
     if(tool==='query_mail')return mail;
     if(tool==='query_calendar')return /日程|待办|提醒/.test(text);
     if(tool==='query_progress')return /投递|申请|进度|我的岗位/.test(text);
     if(tool==='query_automations')return /自动化|任务|运行记录/.test(text);
     if(tool==='read_notes')return /随心贴|便签/.test(text);
     if(['search_jobs','compare_jobs','read_job'].includes(tool))return jobRef.test(text)||!!context.jobOpportunityId&&/要求|对照|匹配/.test(text);
     return false;
   }};
}


// A bare name can be checked against local listing labels only. Never add
// model tools or turn a previous restriction into consent for a new read.
/** @param {string} text @param {Context} context @param {SelectionScope} scope @param {ReturnType<typeof requestSources>} subject @param {boolean} refers */
function lookupName(text,context,scope,subject,refers){
 if(context.objectKey!=='page:/assistant'||
    refers||scope.isolated||scope.named||scope.draft||scope.ambiguous||subject.exclude.size||
    [...subject.include].some(name=>name!=='read_profile')||!scope.permits('search_jobs'))return;
 const match=text.normalize('NFKC').trim().match(/^(?:请)?(?:帮我|给我)?(?:查[询找看]?|搜索?|检索|找找?|核对|核实)(?:一下|一查)?\s*([\p{L}\p{N} +#·_-]{3,72})[。?!]?$/u);
 if(!match||excluded.test(match[1])||selected.test(match[1])||/我的|经历|经验|档案|技能|简历|个人资料|履历|上次|原文/u.test(match[1]))return;
 const name=match[1].replace(/\s+/gu,'').toLowerCase();
 if(name.length>=3)return {name,profileCollision:personalSubject.test(name)||subject.include.has('read_profile')};
}

/** @param {string} text @param {Context} context @param {{role:string,text:string}[]} [history] @param {ScopeProfile} [profile] */
export function materialScope(text,context,history=[],profile){
 /** @type {SelectionScope} */
 let scope=turn(text,context);
 // A continuation may inherit a restriction, never the earlier authorization
 // or a transcript containing results from before the restriction.
 const freshSource=freshTopic.test(text);
 const follows=!scope.inputOnly&&!scope.named&&(continuation.test(text)||!freshSource&&!scope.isolated);
 if(freshSource&&!scope.isolated&&!follows){
   // A new subject is not a request to re-send earlier restricted records.
   scope.omitHistory=history.some(m=>m.role==='user'&&
     (selected.test(m.text)||/(?:项目|实习|工作)经历/.test(m.text)));
 }
 if(follows){
   for(let i=history.length-1;i>=0;i--){
     const m=history[i];if(m.role!=='user')continue;
     const prior=turn(m.text,context);
     if(prior.isolated){
       const next=scope;
       const kinds=prior.kinds&&next.kinds?prior.kinds.filter(k=>/** @type {string[]} */ (next.kinds).includes(k)):prior.kinds??next.kinds;
       scope={...next,isolated:true,kinds,priorText:m.text,unresolved:prior.unresolved||next.unresolved,current:prior.current||next.current,named:prior.named??next.named,exactName:prior.named?prior.exactName:next.exactName,
         draft:prior.draft||next.draft,inputOnly:prior.inputOnly||next.inputOnly,
         permits:t=>prior.permits(t)&&(!next.isolated||next.permits(t))};
       if(prior.named&&next.named&&prior.named!==next.named)scope.kinds=[];
     }
     if(prior.named||!continuation.test(m.text)&&(prior.isolated||freshTopic.test(m.text)))break;
   }
 }
 if(scope.isolated&&scope.permits('read_profile')&&profile){
   const exclusions=/** @type {string[]} */ ([text,scope.priorText].filter(Boolean)).flatMap(t=>
     t.split(/[，。；,;！!？?\n]/u).filter(c=>/^(?:也|且|并|请)?(?:排除|忽略|禁止|别用|不要用|不要使用|不使用|不用|别参考|不参考)/u.test(c.trim())));
   const pool=profile.experiences.filter(e=>
     !exclusions.some(c=>e.title&&c.includes(e.title))&&
     (!context.experienceId||e.id===context.experienceId)&&(!scope.kinds||scope.kinds.includes(e.kind)));
   const exact=scope.named?pool.filter(e=>e.title===scope.named):[];
   const ids=(exact.length?exact:pool.filter(e=>!scope.named||
     [e.title,e.resumeDetails?.institution].some(v=>scope.exactName?v===scope.named||v===scope.named+labels[e.kind]:v?.includes(/** @type {string} */ (scope.named))))).map(e=>e.id);
   scope.recordIds=new Set(ids);
   scope.revision=profile.revision;
   scope.ambiguous=scope.unresolved||!!scope.named&&ids.length>1;
   scope.label=(scope.current?'当前选中的':scope.named?'「'+scope.named+'」的':'')+
     (scope.kinds?.length?scope.kinds.map(k=>labels[k]).join('、'):scope.current||scope.named?'':'指定范围内的')+'经历';
 }
 // Explicit exclusions still win. Fresh questions don't re-send earlier
 // private answers, even if both questions were asked in the same chat.
 const subject=requestSources(text);
 if(scope.named&&scope.permits('read_profile'))subject.include.add('read_profile');
 const refers=continuation.test(text)||/这个|那个|这家|那家|这条|这份|这两|上次|之前|前面|刚才|第二个|前一|它们|其中|这些|那封|这封|前文|下页|下一页|第[一二三四五六七八九]个|前者|后者|刚刚/u.test(text);
 if(refers&&!scope.inputOnly){
   const last=history.findLast(m=>m.role==='user');
   if(last){
     const prev=requestSources(last.text);
     for(const name of prev.include)subject.include.add(name);
     for(const name of prev.exclude)subject.exclude.add(name);
     // A corrected employer needs the requested fields, not past answers,
     // company lists, conversation memory or tool payloads.
     if(!scope.isolated&&prev.include.has('read_job')&&/更正|说错|改问|应该是|还是那|同样的|换家|换成/u.test(text)){
       scope.omitHistory=true;
       scope.jobFields=[...new Set(last.text.match(/薪资|月薪|年薪|报酬|工资|待遇|福利|硬性条件|条件|职责|工作地点|软件|语言|学历|经验|年限|要求|截止时间|工作时间|岗位名称/gu))].join('、');
     }
   }
 }
 const lookup=lookupName(text,context,scope,subject,refers);
 if(lookup)scope.localVacancy=lookup;
 const permitted=scope.permits;
 if(!subject.include.size&&context.objectKey&&!context.objectKey.startsWith('page:')){
   const source=/** @type {Record<string,string>} */ ({job:'read_job',application:'query_progress',resume:'read_resumes',archive:'read_resumes',experience:'read_profile'})[context.objectKey.split(':')[0]];
   if(source)subject.include.add(source);
 }
 scope.readSubject=subject.include.size>0||scope.isolated;
 if(!scope.isolated&&!refers&&(subject.include.size||history.some(m=>m.role==='user'&&requestSources(m.text).include.size))){
   scope.omitHistory=true;
 }
 scope.permits=name=>permitted(name)&&!subject.exclude.has(name)&&
   (scope.isolated||!subject.include.size||subject.include.has(name)||name==='read_conversation'&&!scope.omitHistory);
 return scope;
}
