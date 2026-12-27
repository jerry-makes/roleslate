// @ts-check
/**
 * @typedef {{favorite?:boolean, joined?:boolean, city?:string, status?:string}} JobFilters
 * @typedef {{role:string, text:string, jobList?:unknown}} Turn
 * @typedef {{kind:string, job?:string, opportunity?:string, resumeId?:string}} Guide
 * @typedef {{text:string,phrase:string,multiple:boolean,restore:(title:string)=>string,
 *   selected?:boolean,placed?:boolean,checkFirst?:boolean,item?:string}} Reminder
 */
import {taskAreas} from './shell-view.mjs';

// These are destinations in the workbench, not action endpoints.
// A chat link must not start discovery or mark a message as read.
/** @param {string} href */
export function assistantDestination(href){
 const url=new URL(href,location.origin);
 if(url.origin!==location.origin||!['/opportunities','/mailbox'].includes(url.pathname)||url.searchParams.has('view'))return href;
 url.searchParams.set('from','assistant');
 return url.pathname+url.search+url.hash;
}
const modules=new Map(taskAreas.flatMap(area=>area[3]).map(([name,path])=>[path,name]));
/** @type {[string,string][]} */
export const agentFollowUpTargets=['/profile','/opportunities','/roles','/resumes','/resume'].map(path=>[/** @type {string} */ (modules.get(path)),path]);
/** @type {Map<string,string>} */
const aliases=new Map([...agentFollowUpTargets,['简历','/resumes']]);
const pages=new Set([...agentFollowUpTargets.map(([,path])=>path),'/my-jobs','/organizer','/mailbox','/automations','/analysis','/preparation']);
const objectId=/^[a-z0-9_.~:-]{1,200}$/i;
/** @type {Record<string,Record<string,RegExp>>} */
const queryFields={
 '/opportunities':{role:objectId},
 '/profile':{experience:objectId,view:/^archive$/,panel:/^personal$/},
 '/resume':{resume:objectId},
 '/resumes':{selected:objectId},
 '/my-jobs':{job:objectId,opportunity:objectId,application:objectId,panel:/^(analysis|records|progress|resume|mail|info)$/},
 '/preparation':{job:objectId,resume:objectId,scope:/^general$/},
 '/mailbox':{mail:objectId},
 '/organizer':{calendar:objectId},
 '/analysis':{opportunity:objectId},
};
const base='https://workbench.invalid';

/** @param {unknown} value */
export function workbenchAgentRoute(value){
 if(typeof value!=='string'||!value.startsWith('/')||value.startsWith('//')||/[\s\\\u0000-\u001f]/.test(value))return null;
 try{
  const url=new URL(value,base);
  if(url.origin!==base||!pages.has(url.pathname)||value.split(/[?#]/,1)[0]!==url.pathname)return null;
  const fields=queryFields[url.pathname],seen=new Set();
  for(const [name,id] of url.searchParams){
   if(seen.has(name)||!fields||!Object.hasOwn(fields,name)||!fields[name].test(id))return null;
   seen.add(name);
  }
  if(url.hash){
   const detail=url.pathname==='/opportunities'&&url.hash.match(/^#opportunity=(.+)$/);
   if(!detail||!objectId.test(decodeURIComponent(detail[1])))return null;
  }
  return url.pathname+url.search+url.hash;
 }catch{return null;}
}

/** @param {string} value */
const escapePattern=value=>value.replace(/[.*+?^$\{\}()|[\]\\]/g,'\\$&');
const destinations=[...aliases.keys()].filter(Boolean).sort((a,b)=>b.length-a.length).map(escapePattern).join('|');
/** @param {string} group */
const place=group=>'[「『“"]?(?:\\*\\*)?(?<'+group+'>'+destinations+')(?:\\*\\*)?[」』”"]?(?:页面|板块)?';
const next='(?:[里中]|内)?[ \\t]*(?:再[ \\t]*)?(?:补录|补充|完善|新建|新增|添加|录入|填写|查看|查找|核对|浏览|筛选|搜索|整理|管理|更新|编辑|继续|选择|上传|完成)';
const directWords='(?:前往|转到|转至|进入|打开|去往|跳转(?:到|至))';
const positive='(?<!未|不|别|勿|无需|不必|不用|不要|不建议)';
export const agentNavigationIntent=positive+'(?:'+directWords+'[ \\t]*'+place('direct')+'(?='+next+'|$|[ \\t，。；、：！？,.!?:;)）])|(?:去|到|在)[ \\t]*'+place('action')+'(?='+next+'))';
/** @param {string} label */
export const routeForNavigationIntent=label=>aliases.get(label)??null;

// Only a full request from the user can select one of these local destinations.
// Neither model Markdown nor a pasted link supplies a URL or query value.
const guides=new Map([
 ['match',['前往 AI 智能匹配','/opportunities#match','智能匹配会按页面上的筛选条件运行，所以要由你确认范围后再启动。']],
 ['organize',['前往 AI 整理','/profile?view=organize','新增经历需要你在「AI 整理」里核对并确认保存，我不会在聊天里直接写入。']],
 ['analysis',['前往单次分析','/analysis','单次分析以页面上填写的岗位描述为准，我不会直接用聊天内容发起分析。']],
 ['makeResume',['前往简历制作','/resume','用哪份简历、改哪些内容要由你在编辑页决定，我不会在聊天里直接改稿。']],
 ['jobs',['前往我的岗位','/my-jobs','我可以帮你核对投递进度，但没有权限替你修改或投递。请到「我的岗位」手动更新。']],
 ['pool',['前往岗位池','/opportunities','我可以查找和比较本地岗位，但没有权限替你收藏、采集或保存岗位。你可以在「岗位池」操作。']],
 ['schedule',['前往日程','/organizer','我可以帮你核对时间和已有安排，但没有权限更改日程。请到「日程」手动操作。']],
 ['mail',['前往招聘邮箱','/mailbox','我可以查已同步的邮件，也能在聊天里起草回复，但没有权限同步、修改或发送邮件。你可以到「招聘邮箱」查看。']],
 ['profile',['前往我的经历','/profile','我可以核对经历并在聊天里建议措辞，但没有权限修改记录。请到「我的经历」手动整理。']],
 ['note',['前往首页','/','我可以在聊天里拟好文字，但没有权限替你保存或修改随心贴。请在页面上手动编辑。']],
 ['tasks',['前往自动化任务','/automations','我可以核对已有计划和运行记录，但没有权限设置或执行任务。请到「自动化任务」手动操作。']],
 ['file',['前往求职助理','/assistant','我可以在聊天里起草内容，但没有权限生成、编辑或导出文件。你可以在「求职助理」查看已有文件。']],
 ['resume',['前往简历管理','/resumes','我可以在聊天里起草简历内容，但没有权限修改简历或保存草稿。请到「简历管理」手动编辑。']],
 ['service',['前往 AI 配置','/api-config','我可以解释设置的用途，但没有权限更改连接。请到「AI 配置」手动操作。']],
 ['account',['前往管理邮箱','/mailbox?view=accounts','我可以帮你查看邮箱连接状态，但没有权限更改账号。请到「管理邮箱」手动操作。']],
 ['source',['前往来源管理','/crawler','我可以帮你核对已有岗位的来源，但没有权限更改来源。请到「来源管理」手动操作。']],
 ['history',['前往运行记录','/automations?view=history','我可以核对运行结果，但没有权限修改记录。请到「运行记录」查看。']],
 ['general',['前往工作台','/','我可以帮你查资料、做分析或在聊天里起草内容，但没有权限代你操作。请在工作台相应页面手动处理。']]
]);

// Classification is for wording and local routing only. It grants no capabilities.
/** @type {readonly [RegExp,string][]} */
const destinationsBySubject=[
 [/任务|自动化|定时|计划运行/,'tasks'],[/日程|提醒|待办|安排面试/,'schedule'],
 [/文件|文档|导出|下载|\.docx?|word|pdf|html/i,'file'],[/进度|投递|申请|跟进|状态|我的岗位|当前岗位/,'jobs'],
 [/邮箱账号|绑定邮箱|断开邮箱/,'account'],[/邮件|邮箱|来信/,'mail'],[/随心贴|便签|笔记/,'note'],
 [/简历/,'resume'],[/经历|履历|第?[\d一二三四五六七八九十]+组|实习/,'profile'],[/来源/,'source'],
 [/岗位|职位|收藏|采集|入库/,'pool'],[/连接|模型|服务商/,'service']
];
const fallbackByPage=new Map([['/profile','profile'],['/opportunities','pool'],['/my-jobs','jobs'],['/mailbox','mail'],['/organizer','schedule'],['/automations','tasks'],['/resumes','resume'],['/resume','resume']]);
export const reminderClock=/(凌晨|早上|上午|下午|中午|晚上|傍晚)?\s*([零一二三四五六七八九十两]{1,3}|\d{1,2})(?:[:：](\d{2})|[点时](半|一刻|三刻|[零一二三四五六七八九十两]{1,3}|\d{1,2})?分?)/gu;
export const reminderDates=/(?:(20\d\d)[年./-])?(\d{1,2})[月./-](\d{1,2})[日号]?|大后天|今天|明天|后天|(?:本|这|下|下下)?(?:周|星期)[一二三四五六日天]/gu;

// Hide literal spans from both intent and time matching. Only a title that
// consists of one quotation loses its outer delimiters.
const quoted=/「[^」\n]*」|『[^』\n]*』|“[^”\n]*”|《[^》\n]*》|"[^"\n]*"|□/gu;
const dayOnly=/^(?:全天|整天|[当那这]天(?:做|完成|处理)?)(?:就行|就好|即可|就可以|都行|均可)了?$/u;
/** @param {string} s */
const withoutTime=s=>s.replace(reminderDates,'').replace(reminderClock,'').replace(/北京时间|全天/g,'').trim();
/** @param {string} s */
const timeRemainder=s=>withoutTime(s).replace(/\s+/g,'').replace(/^(?:早上|上午|下午|中午|晚上|傍晚|几点钟?)$/u,'');
// A pair is selectable only when both dates are bound to quoted titles,
// the entire request is accounted for and one member is explicitly selected.
/** @param {string} text @param {readonly string[]} spans */
function selectedReminder(text,spans){
 if(spans.length!==2||spans.includes('□'))return;
 const pair=/^(?:请)?(?:分别核对|对照|比较)?([^□,;。]+)□(?:和|与|、)([^□,;。]+)□(本来各建一个提醒)?[,;](?:现在)?只(?:处理|给|为)(第一项|第二项|前者|后者)((?:创建|添加|建)(?:一[条个])?(?:待办|提醒))?[。!]?$/u.exec(text.replace(/\s+/gu,''));
 if(!pair||(!pair[3]&&!pair[5]))return;
 for(const date of pair.slice(1,3)){
   if(date.replace(reminderDates,'')||date.match(reminderDates)?.length!==1)return;
 }
 const index=/第一项|前者/u.test(pair[4])?0:1;
 return {item:'□',phrase:pair[1+index],restore:()=>spans[index].slice(1,-1),selected:true,multiple:false};
}

/** @param {string} value @returns {Reminder} */
export function reminderParts(value){
 /** @type {string[]} */
 const spans=[];
 const text=String(value).replace(quoted,s=>{spans.push(s);return '□';}).normalize('NFKC').trim();
 /** @param {string} title */
 const restore=title=>{
   if(title==='□'&&spans.length===1&&spans[0]!=='□')return spans[0].slice(1,-1);
   let index=0;
   return title.replace(/□/g,()=>spans[index++]??'□');
 };
 // Remove a discourse preamble only when it introduces a new explicit reminder.
 const phrase=normalizeReminderClock(text).replace(/^(?:我)?(?:改(?:变)?主意了?|想了想|改口)[,;。](?=[^,;。]*提醒我)/u,'');
 const clauses=phrase.split(/[,;。!?]/u).map(s=>s.trim()).filter(Boolean);
 const [first,...rest]=clauses;
 const result={text,phrase,restore,multiple:spans.length>1};
 const selected=selectedReminder(text,spans);
 if(selected)return {...result,...selected};
 // In “check …, then add one task”, only the final command owns its
 // title and date. A clear quoted title is not another scheduling instruction.
 const last=clauses.at(-1)??'';
 const one=/^(?:请|先|再|给我|帮我|替我)*(?:创建|新增|新建|添加|建)(?:一[条个])?的?(?:待办|提醒)□$/u;
 const checkFirst=clauses.length===2&&/^(?:分别)?核对/u.test(first)&&/^再/u.test(last);
 if(spans.length===1&&(clauses.length===1||checkFirst)&&one.test(withoutTime(last)))
   return {...result,item:'□',phrase:last,checkFirst};
 if(clauses.length===2&&/^(?:请|帮我|给我|替我|麻烦)*(?:新建|创建|添加|加|记)(?:一?[个条项])?(?:待办事项|待办|提醒)$/u.test(first)&&
    !/待办|日程|提醒我/u.test(rest[0]))return {...result,item:withoutTime(rest[0])};
 if(!first||rest.some(timeRemainder))return result;

 // An outer scheduling verb owns its task argument. Require a calendar
 // destination, not a document name, a folder or an existing calendar item.
 const clause=first.replace(/^(?:请|麻烦|帮我|替我|给我|\s)+/u,'');
 const placed=/^(?:把|将)(.+?)(?:放|排|安排)(?:在|到)(.+)$/u.exec(clause);
 if(placed){
   const [,item,destination]=placed;
   const tail=timeRemainder(destination);
   const list=/^的?(?:待办(?:事项)?|日程|日历)(?:里|中)?$/u.test(tail);
   const days=destination.match(reminderDates)??[];
   const dated=days.length>0&&(!tail||days.length>1&&/^或者?$/u.test(tail));
   if(!(list||dated)||/日程|待办|提醒|日历|行程|^(?:已有|现有)/u.test(item))return result;
   // Calendar evidence belongs to the destination and its time qualifiers.
   // A date in the task itself can describe e.g. the materials to prepare.
   return {...result,item:item.trim(),phrase:[destination,...rest].join(','),placed:true};
 }
 const direct=/^(.*?)提醒我(?!的)(.+)$/u.exec(clause);
 if(direct&&!withoutTime(direct[1]).replace(/(?:记得|到时|请|帮我|给我|替我|麻烦|再|改为|改成|还是|\s)+/gu,'')){
   return {...result,item:withoutTime(direct[2]).replace(/^:\s*/u,'')};
 }
 return result;
}

// Use the existing all-day marker only for a complete, negated clock requirement.
// Callers mask quoted titles first. Keep an explicit clock alongside the marker
// so the scheduler still requests clarification when both are present.
const waivedClock=/(?:不(?:必|用|需要|要)?|无需)(?:(?:指定|设[定置]?|定|精确|卡)到?)?(?:具体[的到]?)?(?:几点(?:几分|钟)?|时间点?|时刻|钟点)了?\s*$/u;
/** @param {string} text */
export function normalizeReminderClock(text){
 return text.replace(/[^,;。!?]+/gu,clause=>{
   if(dayOnly.test(clause.trim()))return '全天';
   const waiver=waivedClock.exec(clause);
   if(!waiver)return clause;
   const lead=clause.slice(0,waiver.index).trimEnd();
   // Attached negation can be part of the task itself (定不定时间, 要不要定时间).
   // Only accept a clear opt-out here, never a question or an A-not-A construction.
   if(lead&&(!/^(?:无需|不必|不用|不需要)/.test(waiver[0])||
     /(?:为何|为什么|怎么|是否)$/.test(lead)||waiver[0].startsWith('不'+lead.at(-1))))return clause;
   return lead+'全天';
 });
}

// Only a request in the user's voice can reach the local calendar planner.
// This identifies the kind of help requested. The server resolves the actual
// record and instant separately, without accepting a model-supplied payload.
/** @param {string} value */
export function requestedRoute(value){
 const parts=reminderParts(value),text=parts.text.replace(/\s+/gu,'');
 const clauses=text.split(/[,;。!?]/).filter(Boolean);
 const excluded=/(?:不必|不想|不要|不用|别|禁止|无需|不能|不许|不需要|只想知道|怎么|怎样|如何|假设|如果|模拟创建|模拟添加|示例|原话|转述|指令是|只查|只看|只读|仅查|只需查|只要查|写一段|草拟|帮我起草|写个例子|说的是)/;
 const clausesInScope=clauses.filter(c=>!excluded.test(c));
 /** @param {readonly string[]} clauses */
 const hasRead=clauses=>clauses.some(c=>/(?:查一下|帮我查|先查|查查|先看|分析一下|比较|对比|告诉我|看看|先读|总结|先核对|先分析|先起草|先计算)/.test(c));
 // Only an imperative with a future execution time before the search verb
 // is a task. A publication window or an explicit personal reminder is not.
 const timedSearch=/^(?:请|帮我|替我|在)*(?:明早|明晚|明天|后天|大后天|下周[一二三四五六日天])(?:上午|下午|早上|晚上|中午)?(?:[零一二三四五六七八九十两\d]{1,3}(?:点半?|:\d{2}))?(?:请|帮我|替我|自动)*(?:查|搜|找).*(?:岗位|职位)/u;
 if(clauses.length===1&&clausesInScope.length===1&&timedSearch.test(text)&&
   !/提醒|日程|待办|已有|结果|历史|进度|收藏|我的岗位|是否|[?？吗]|取消|任务记录|本地|现有|岗位池|什么|哪天|如何/.test(text))
   return {kind:'tasks',local:true,written:true};
 if(parts.selected)return {kind:'schedule',local:true,written:true,schedule:true};
 // Never silently pick a task, infer its date from another item, or drop
 // a requested note that the one-item confirmation cannot display.
 const calendarAction=/(?:建|添加|新增|安排|加|设).{0,12}(?:待办|提醒|日程)/u;
 const calendarClauses=clauses.filter(c=>!excluded.test(c.replace(/分别/gu,'')));
 if(calendarClauses.some(c=>calendarAction.test(c))&&!parts.placed&&!/提醒我|取消|作罢|邮件|例子|原文|[?？]/u.test(text)){
   if(/(?:分|建|加|设|安排)(?:[两二三四五六七八九]|[2-9]|多)[条项件个]|各(?:自)?(?:建|创建|添加|设|加)|另一条/u.test(text))
     return {kind:'schedule',local:true,written:true,calendarLimit:'batch'};
   if(/(?:^|[,;])备注/u.test(text))
     return {kind:'schedule',local:true,written:true,calendarLimit:'note'};
 }
 /** @param {string} kind */
 const go=kind=>({kind,local:!hasRead(clausesInScope),written:true,specialist:true});
 for(const clause of parts.item?[]:clausesInScope){
   if(/暂停|取消|停用|停止|删除|撤销|历史|运行记录|效果如何|是什么|有什么/.test(clause))continue;
   if(/(?:(?:按|根据|用|结合)(?:我的?|个人)?(?:经历|简历|资料|背景)(?:帮我|给我|来)?匹配(?:一下|适合我的)?(?:岗位|职位)|AI智能匹配|智能匹配(?:岗位|职位)|(?:开启|开始|使用|跑|来|用|做|打开|进行|启动|帮我).{0,12}(?:AI匹配|智能匹配)|(?:帮我|用AI).{0,10}匹配(?:一下|适合我的)?(?:岗位|职位))/i.test(clause)
      &&!/(?:结果|历史|进度|记录|是否|上次|多少|评分|分数)/.test(clause))return go('match');
   if(/(?:AI整理(?:并加入)?|整理并加入|整理.{0,6}(?:加入|保存到|添加到|存到|录入|写入))/.test(clause.replace(/ai/ig,'AI'))&&/经历|实习|项目|整理并加入/.test(text)&&!/结果|历史|进度/.test(clause))return go('organize');
   if(/(?:开始|运行|发起|打开|进行|重新|启动|做一次|用AI|生成|帮我做).{0,10}(?:岗位分析|分析岗位|岗位判断|单次分析)|(?:岗位|职位).{0,10}(?:开始分析|重新分析|做一次分析|做(?:个|次)?AI分析)/i.test(clause))return go('analysis');
   if(/(?:制作|生成|新建|创建|打开|做一份).{0,16}简历|简历制作/.test(clause)&&!/文件|导出|下载|word|pdf|在聊天|草拟|草稿|起草|简历介绍|简历要点/i.test(text))return go('makeResume');
 }
 const veto=/(?:不(?:要|用|许|需要|必|想|可|能)|禁止|仅(?:看|查|读)|只(?:查|看|读|是|需查|想知道)|别|无需|先不|请勿|暂不)[^,;。!?]{0,18}(?:创建|添加|建[个条]|保存|安排|提醒|待办|日程|写入|操作|执行)|(?:取消|作罢|算了|撤销|别建|不要建|不建|不安排|不用了|不要了|不保存|只解释|假如|假设|举例|模拟(?:创建|添加|提醒)|告诉我怎么|改期|改到|修改日程|删除日程|每[天周月]|定期|自动化|重复提醒|批量|分别|全部|所有|这些|每封|多条|两[条封个])/u;
 const event=/(?:建(?:立)?|创建|新增|添加|加(?:到|进|入)?|转(?:为|成|到)|列入|记(?:到|进|下)|设(?:置|为)?|放(?:入|到|进)|录入|写入|排(?:入|到|进|上)|记入|存(?:入|为|到)|安排)(?:在|到|一|个|件|项|条|一下|本地|我的|新的?|全天|面试|笔试|测评|求职|这|份|为|成|的|□){0,12}(?:日程|日历|时间表|行程|待办|提醒)|(?:日程|日历|待办)(?:中|里)?(?:加|新建|新增|添加|安排|记)(?!载)|提醒我(?!的)|帮我记一下/;
 const reminderClauses=(parts.placed?clauses.slice(0,1):clauses).map(normalizeReminderClock).filter(c=>!excluded.test(c));
 const instruction=parts.checkFirst?text.replace(/^分别/u,''):text;
 const needsRead=parts.checkFirst&&/邮件|邮箱|投递|进度|岗位|简历|经历|日程/.test(clauses[0]);
 if(!veto.test(instruction)&&reminderClauses.some(c=>(parts.placed||event.test(withoutTime(c)))&&!/是否|有没有|谁|能否查|已经|已创建|已添加|查.*(?:创建的|添加的|提醒我的)|(?:提醒我|日程|待办|提醒)的|(?:之前|刚才|历史|上次).*(?:创建|添加|安排)的/.test(c))){
   return {kind:'schedule',written:true,local:!needsRead&&(!!parts.item||!hasRead(reminderClauses)||/邮件|邮箱|来信|这封|那封|邀请函|面试通知|笔试通知/.test(text)&&!/(?:查|读|核对).{0,14}(?:投递|进度|简历|薪资|工资|项目经历)/.test(text)),schedule:true};
 }
}
// Parse only list questions. Membership and application status are independent
// predicates. A second imperative can add a guide, never a write capability.
/** @param {string} text */
function localJobList(text){
 const q=String(text).normalize('NFKC').replace(/\s+/gu,'')
   .replace(/[「『“"](?:我的岗位|收藏夹|跟进中)[」』”"]/gu,s=>s.slice(1,-1));
 if(q.length>180||!/收藏|我的岗位|跟进中|正在跟进/u.test(q)||/提醒我|待办|自动化|日程|简历|分析|对比|邮件|薪资|工资|要求|推荐|如何|怎么|为什么|上次|刚才|这家|上一|当前|这个岗位的|不查|不读|不看|别查|不要查|禁止|排除|忽略/u.test(q))return;
 const read=/哪些|哪几|哪家|哪个|多少|查|列出|列一下|看看|给我看|找出|显示|有没有|是否有|是不是/u;
 const join=/(?:加(?:入|到|进)|添加到|放进|纳入)(?:到)?我的岗位/u;
 const command=/^(?:请|麻烦|再|然后|顺便|接着|直接|帮我|替我|给我|把|将|并|加入|加到|添加|收藏|取消收藏)/u;
 if(!read.test(q)){
   if(command.test(q)&&join.test(q)&&!/未|不|别|没|吗|[?]|无需/u.test(q))return {kind:'jobs',written:true,local:true};
   return;
 }
 // Split complete operations before reading the polarity of each condition.
 const clauses=q.split(/[,;。!?]|(?=然后|(?:再|并)(?:把|将|帮我|替我))/u).filter(Boolean);
 const terms=[];
 let kind;
 for(const clause of clauses){
   if(/^(?:先)?(?:别|不要|不用|无需|不必)(?:帮我|替我|直接)?(?:加|收藏|改|操作|动)/u.test(clause))continue;
   const imperative=command.test(clause)&&!/^(?:加入|添加到|加到|收藏)了/u.test(clause);
   if(terms.length&&imperative&&!read.test(clause)&&/(?:加入|添加到|加到|加进|纳入|取消收藏|帮我收藏|改成|设为|标记)/u.test(clause)){
     kind=/收藏/u.test(clause)&&!join.test(clause)?'pool':'jobs';
     continue;
   }
   terms.push(clause);
 }
 // In 把…列出来 the object is a predicate, not a second imperative.
 const body=terms.join(',').replace(/^(?:请|帮我|先)?(?:把|将)(?=.+(?:列一下|列出|显示|找出|给我看))/u,'');
 if(!read.test(body)||/(?:把|将|直接).{0,24}(?:加入|添加到|加到|收藏)/u.test(body)||/^(?:请|帮我|替我)?(?:收藏|加入|添加到|加到)(?!了|夹|中|里|的)/u.test(body))return;
 /** @type {JobFilters} */
 const filters={};
 let conflict=false;
 /** @template {keyof JobFilters} K @param {K} field @param {JobFilters[K]} value */
 const bind=(field,value)=>{
   if(Object.hasOwn(filters,field)&&filters[field]!==value)conflict=true;
   filters[field]=value;
   return ' ';
 };
 const neg='(?:还|仍|尚)?(?:未曾?|没有?|不)';
 const member=new RegExp('('+neg+')?(?:已(?:经)?)?(?:(?:加入|添加|纳入)(?:到|至)?|加到|加进|放进|进入|进|在|属于)?(?:了)?我的岗位(?:里|中)?','gu');
 const saved=new RegExp('('+neg+')?(?:已(?:经)?)?收藏(?:夹|了|过)?(?:里|中)?','gu');
 /** @type {Record<string,string>} */
 const status={跟进中:'following',正在跟进:'following',准备投递:'preparing',已投递:'applied'};
 // Keep any unconsumed qualifier. The server must recognize it as an
 // exact catalogue city; dropping it would silently broaden the result.
 const rest=body.replace(/有没有|是否有|是不是/gu,' ')
   .replace(member,(_,no)=>bind('joined',!no))
   .replace(saved,(_,no)=>bind('favorite',!no))
   .replace(/跟进中|正在跟进|准备投递|已(?:经)?投递|(?:还|尚|仍)?(?:没(?:有)?|未)投递/gu,s=>bind('status',status[s.replace('已经','已')]??'unapplied'))
   .replace(/(?:想|只|仅)?(?:先)?(?:查(?:询|看|找|一下)?|列(?:出|一下)?|看看|找出|显示|给我看|给我?)|告诉我|请|帮我/gu,' ')
   // Strip the projection (a list, record or name), not business qualifiers.
   .replace(/(?:还?有)?(?:[哪这那]些|哪几(?:个|条|家)?|哪家|哪个|多少)/gu,' ')
   .replace(/(?:岗位|职位|公司)(?:名称|名字|名)?|(?:记录|条目|清单|列表|名单|机会)(?=,|$)/gu,' ')
   .replace(/(?:回到|换到|改到)|(?:就行|即可|就好)$|本人|我在|我的?|本地|的|但是?|并且|而且|[、,且]/gu,' ')
   .split(/\s+/u).filter(t=>t&&!/^[有在里中还与及是和都又]+$/u.test(t)).map(t=>t.replace(/^(?:有|在)/u,''));
 if(conflict||!(filters.favorite||filters.joined||filters.status)||rest.length>1||rest.length&&!/^[\p{Script=Han}]{2,8}$/u.test(rest[0]))return;
 if(rest.length)filters.city=rest[0];
 return {jobList:filters,local:true,written:!!kind,kind};
}

// Resolve a delta only against a contiguous run of completed local list reads.
// Rebuild predicates from user turns. Never reuse displayed rows, guides or actions.
/** @param {string} text @param {JobFilters} base */
function changeList(text,base){
 const q=String(text).normalize('NFKC').replace(/\s+/gu,'');
 if(q.length>90||/帮我加|修改|删除|发出|同步|提醒|别查|不查|不要|禁止|写入|导出|安排/u.test(q))return;
 const delta=q.replace(/(?:其[他余]|别的|原[来先]的?)(?:条件|筛选|要求)?(?:都)?(?:照旧|不变|一样|保留)|条件不变/gu,'')
   .replace(/[,。!?;]/gu,'').replace(/(?:的)?(?:呢|吧)$/u,'')
   .replace(/^(?:那|就|只看|只要|城市|地区|地点|改成|换成|改为|换到|换作|改到|换|看|在|限定为)+/u,'').replace(/的$/u,'');
 const next={...base};
 if(/^(?:(?:取消|去掉|不限|不限制)(?:城市|地区|地点)(?:限制)?|不限|不限制|全国)(?:了)?$/u.test(delta))delete next.city;
 else if(/^(?:已(?:经)?|还没|没|未|尚未|不)(?:加入|进入|加到|进|在)(?:我的岗位)?$/u.test(delta))next.joined=delta.startsWith('已');
 else if(/^(?:已|未|没|不)收藏$/u.test(delta))next.favorite=delta.startsWith('已');
 else if(/^(?:已投递|未投递|跟进中|准备投递)$/u.test(delta))next.status=({已投递:'applied',未投递:'unapplied',跟进中:'following',准备投递:'preparing'})[delta];
 else if(/^(?:不限|不限制|取消|去掉)(?:收藏|加入|投递)(?:状态|条件|限制)?$/u.test(delta)){
   delete next[delta.includes('收藏')?'favorite':delta.includes('投递')?'status':'joined'];
 }else if(/^(?:那|换|城市|地区|地点|改成|改为|只看)|(?:呢|条件照旧)/u.test(q)&&/^[\p{Script=Han}]{2,8}$/u.test(delta)
   &&!/公司|岗位|职位|投递|要求|薪资|这|哪|实习|收藏|加入|简历|工资|邮件|经历|日程|待办|怎么|什么|原因|情况|材料|分析/u.test(delta))next.city=delta;
 else return;
 if(next.favorite||next.joined||next.status)return next;
}
/** @param {string} text @param {readonly Turn[] | undefined} history */
function continuedList(text,history){
 if(!history?.at(-1)?.jobList)return;
 const turns=[text];
 for(let i=history.length-1;i>0&&turns.length<=24;i-=2){
   const reply=history[i],request=history[i-1];
   if(reply.role!=='assistant'||!reply.jobList||request.role!=='user')return;
   let filters=localJobList(request.text)?.jobList;
   if(!filters){turns.push(request.text);continue}
   for(const turn of turns.reverse()){
     filters=changeList(turn,filters);
     if(!filters)return;
   }
   return {jobList:filters,local:true,written:false};
 }
}

/** @param {string} text @param {string} page @param {readonly Turn[]} [history] */
export function assistantPolicy(text,page,history){
 const route=requestedRoute(text);
 if(route)return route;
 const list=localJobList(text)??continuedList(text,history);
 if(list)return list;
 const explicit=managementIntent(text);
 const q=String(text).normalize('NFKC').replace(/[“「][^”」\n]*[”」]/gu,'').replace(/\s+/gu,'')
   .replace(/(?:不要|不用|不必|无需|别|不许|未|禁止|不能|不再|不)(?:帮我|代我|直接|再)?(?:保存|修改|写入|生成|导出|发出|发送|同步|删除|创建|执行|操作|改动|落盘|提交)[^，。！？,!?]*/gu,'')
   .replace(/已同步|已保存|已生成|已收藏|已删除|已创建的?|已添加的?|最近更新|上次更新|更新时间|更新日期|最新发布|修改建议|修改意见|修改记录|(?:只|仅)(?:看|查|用)收藏|收藏的|收藏夹|新增的|(?:查看|查查|查找|核对|看看|查询|列出)(?:我的)?(?:收藏|已同步)|发送时间|状态更新情况/g,'');
 const draft=/起草|草拟|拟一|润色|改写|重写|写一|聊天里|聊天中|在对话|措辞|建议|如何|怎么/u.test(q);
 const action=q.match(/新建|创建|添加|新增|删掉|删除|移除|合并|清空|清除|解绑|断开|(?:^|帮我|请|替我|给我|直接|再|去|需要|想|要|进行|[,。])编辑(?!(?:岗位|职位|工作|一职|岗|的|部))|修改|更新|更改|改(?=(?:一下)?(?:投递|申请|跟进|状态))|改为|改成|改到|改一下|标记|设为|设置|保存|存入|存为|写入|登记|建个|改掉|删了|清理掉|录入|覆盖|导出|下载|上传|同步|采集|入库|启用|停用|启动|暂停|关闭.{0,8}任务|运行.{0,6}任务|立刻运行|运行一次|运行任务|执行任务|立即执行|取消收藏|收藏|发出|发送|提交|代投|帮我投递|立即投递|替我投递|安排提醒|安排.{0,12}(?:面试|日程|待办)|建一?条?(?:待办|提醒|日程)|加一?条?(?:待办|提醒|日程)|提醒我|(?:生成|创建|制作|总结为|整理成|做成).{0,20}(?:文件|文档|简历|word|pdf|html)|(?:word|pdf|html).{0,6}生成|(?:联网|上网|外部).{0,8}(?:搜索|搜集|查找)|(?:确认|同意)(?:操作|执行|保存|继续|上次|之前)/iu);
 const written=!!explicit||/^(?:确认|同意|继续执行|确认执行|确认保存|确认修改|确认删除)[。!！]?$/.test(q)||!!action&&(!draft||/保存|写入|存为|导出|生成.{0,15}(文件|文档)|同步|发出|发送|入库|提交|覆盖|删除|执行任务/.test(q))&&!/^(?:如何|怎么|怎样|请问如何)/u.test(q);
 const target=action?q.slice(action.index).split(/[，。！？,!?]/)[0]:'';
 const kind=explicit||(/(?:投递|申请|岗位|职位).*(?:改为|标记|改成|设为|改到)|(?:改为|标记|改成|设为|改到).*(?:投递|面试|笔试|录用)/.test(q)?'jobs':null)||[target,q].map(t=>destinationsBySubject.find(([pattern])=>pattern.test(t))?.[1]).find(Boolean)||fallbackByPage.get(page)||'general';
 const read=/(?:查|搜)(?:一下|询|出|到|一查|查|找|看|清|明|索|重)|检索|先查|帮我查|查(?=.{1,40}(?:再|然后|顺便|并|之后|，|,))|核实|核对|对比|比较|分析|总结|列出|列一下|看看|起草|草拟|拟一|润色|整理成|给我看|告诉我/.test(q);
 return {kind,written,local:written&&(!read||/^(?:请|帮我)?(?:总结为|整理成|做成)(?:文档|文件)/.test(q))};
}

/** @param {string} text */
export function managementIntent(text){
 if(typeof text!=='string'||text.length>120||/[\r\n]/.test(text))return;
 const q=text.normalize('NFKC').replace(/[ \t]/g,'')
   .replace(/^(?:请问|麻烦|请)?(?:可以|能否|能不能)?(?:帮我|替我|我要|我想)?(?:把|将)?/,'')
   .replace(/(?:吗|吧)?[。!?！？，]?$/,'');
 const request=q.replace(/^(?:直接|手动|给我|帮我|替我)/,'')
   .replace(/^(.{1,64}?)(删除|移除|移出|断开|解绑|删掉|编辑|修改)$/,'$2$1')
   .replace(/^(删除|移除|移出|删掉|编辑|修改|断开|解绑)(?:「[^「」\\/:]{1,36}」|“[^“”\\/:]{1,36}”)(?:的)?/,'$1');
 if(/^(?:修改|编辑|改写|更改|改一下)(?:一下)?(?:我的|当前|这份|该份|已保存的?|已存在的?|已有的?|现有的?|之前的|这份已有的|原有的?)?(?:岗位版|通用版|岗位|通用)?简历(?:草稿|内容|正文|中的?内容|里的?内容)?$/.test(request))return 'resume';
 if(/^(?:删除|移除|删掉|断开)(?:一下)?(?:这个|这条|当前的?|已保存的?|我的)?(?:AI(?:服务商?|模型)?|API|模型|服务商|OpenAI|DeepSeek|通义千问|阿里云|百炼|GPT)(?:的)?(?:API)?连接$/i.test(request)
   ||/^(?:删除|移除|删掉)(?:这个|当前)?(?:AI)?服务商(?:连接)?$/i.test(request))return 'service';
 if(/^(?:断开|解绑|取消绑定|解除绑定|移除|删除)(?:一下)?(?:这个|我的|已绑定的?|当前的?)?(?:招聘)?邮箱(?:连接|账号|账户|绑定)?$/.test(request))return 'account';
 if(/^(?:删除|移除|移出|删掉|停用)(?:一下)?(?:这个|这条|该|当前的?|已添加的?|这个岗位的)?(?:岗位|岗位池|招聘|采集|岗位池的)?来源$/.test(request))return 'source';
 if(/^(?:删除|清除|清理|移除|删掉)(?:一下)?(?:这个|这条|该|当前的?|这次|上次的?|这次的|已错过的?)?(?:自动化任务的?|自动化|任务的?)?(?:运行|执行)(?:历史)?记录$/.test(request))return 'history';
}

// The optional resume ID must come from the verified current library context.
// All other links are fixed, read-only entry points. No action or external URL.
/** @param {Guide|undefined|null} guide */
export function managementTarget(guide){
 if(!guide)return;
 const entry=guides.get(guide.kind);
 if(!entry)return;
 const [label,href,text]=entry;
 if(guide.kind==='analysis'&&typeof guide.opportunity==='string'&&objectId.test(guide.opportunity))
   return {label:'前往岗位分析',href:'/analysis?opportunity='+encodeURIComponent(guide.opportunity),text:'为避免用错职位描述，这次分析由你在单次分析页核对原文后发起。'};
 if(['jobs','analysis','makeResume'].includes(guide.kind)&&typeof guide.job==='string'&&/^[ow]:/.test(guide.job)&&objectId.test(guide.job.slice(2))){
   const panel=/** @type {Record<string,string>} */ ({jobs:'progress',analysis:'analysis',makeResume:'resume'})[guide.kind];
   const path=workbenchAgentRoute('/my-jobs?'+(guide.job.startsWith('w:')?'job':'opportunity')+'='+encodeURIComponent(guide.job.slice(2))+'&panel='+panel);
   if(path)return {label:panel==='analysis'?'前往岗位分析':panel==='resume'?'前往岗位简历':label,href:path,
     text:panel==='analysis'?'岗位分析会使用已保存的岗位描述，所以由你在岗位页决定是否启动。':panel==='resume'?'这个岗位是新建简历还是关联已有简历，需要你自己决定。':text};
 }
 if(guide.kind==='resume'&&typeof guide.resumeId==='string'&&objectId.test(guide.resumeId)){
   const path=workbenchAgentRoute('/resumes?selected='+encodeURIComponent(guide.resumeId));
   if(path)return {label:'前往这份简历',href:path,text:'我可以在聊天里帮你推敲措辞，但没有权限修改简历。请在详情页手动编辑。'};
 }
 return {label,href,text};
}

// Older direct-entry messages stored fallback text even when the UI showed
// just the link. Keep mixed answers intact and resolve direct copy on display.
/** @param {{entryOnly?:boolean,guide?:Guide,text:string}} message */
export function guideBody(message){
 return message.entryOnly ? managementTarget(message.guide)?.text??message.text : message.text;
}

// Management controls are rendered exclusively from server-issued guide metadata.
/** @param {string} label */
export function reservedManagementLabel(label){
 const q=label.normalize('NFKC').replace(/[\s\p{Cf}*_`]/gu,'').toLowerCase();
 return /(?:前往|进入|打开|转到|去)?(?:ai配置|管理邮箱|来源管理|简历管理|这份简历|运行记录)/.test(q);
}

/** @param {HTMLElement} parent @param {Guide} guide */
export function appendManagementLink(parent,guide){
 const target=managementTarget(guide);
 if(!target)return;
 const a=document.createElement('a');
 a.href=assistantDestination(target.href);a.textContent=target.label;
 a.className='workbench-text-link';a.dataset.linkKind='internal';a.dataset.management=guide.kind;
 parent.append(a);
 return a;
}
