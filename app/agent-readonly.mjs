// @ts-check
/**
 * @typedef {NonNullable<ReturnType<typeof managementTarget>>} Destination
 * @typedef {{data:{experiences:NonNullable<Material['experiences']>}}} ProfileRead
 * @typedef {import('../ui/src/agent-store-contract').StoredSession} StoredSession
 * @typedef {NonNullable<StoredSession['context']>} Context
 * @typedef {import('./agent-material-scope.mjs').SelectionScope} Scope
 * @typedef {import('./public/agent-navigation.mjs').Guide} Guide
 * @typedef {{name:string;description:string;parameters:object;
 *   read?:(...args:never[])=>unknown;write?:boolean;prepare?:unknown;execute?:unknown}} ReadTool
 * @typedef {{id?:string;subject?:string;sender?:string;receivedAt?:string;
 *   body?:string;type?:string;status?:string;applicationId?:string;todoId?:string;
 *   profileRevision?:number;pages?:{experiences?:{total:number}};
 *   experiences?:{id:string;kind:string;title:string;evidence:{id:string;text:string}[]}[]
 * }} Material
 * @typedef {Material & {total?:number;nextCursor?:string;nextId?:string;
 *   jdPage?:{nextOffset?:number|null};nextPartOffset?:number}} Result
 * @typedef {{text:string;scope:Scope;policy:{kind:string;written?:boolean};guide?:Guide;
 *   observations:{name:string;data:Result;firstPage?:boolean}[];hrefs:Set<string>;
 *   declined?:Set<string>;denied?:boolean;unavailable?:boolean;
 *   stale?:boolean;outOfScope?:boolean;failed?:boolean}} ReadTurn
 */
import {groundedAnswer} from './agent-evidence.mjs';
export {materialScope} from './agent-material-scope.mjs';
import {managementTarget,workbenchAgentRoute,assistantPolicy} from './public/agent-navigation.mjs';

// Capability boundary. No write implementation or generic action resolver is passed
// to the conversation loop. Unknown future tools are unavailable by default.
const reads=new Set(['search_jobs','read_job','compare_jobs','read_profile','list_duplicate_experiences',
 'read_resumes','query_progress','query_calendar','read_notes','query_mail','query_automations','check_followups']);
/** @template {ReadTool} T @param {{entries:ReadonlyArray<T>}} input */
export function readRegistry({entries}){
 /** @type {Map<string, Readonly<Pick<T,'name'|'description'|'parameters'> & {read:NonNullable<T['read']>}>>} */
 const tools=new Map();
 for(const {name,description,parameters,read,write,prepare,execute} of entries){
   if(!reads.has(name)||write||prepare||execute||typeof read!=='function')continue;
   tools.set(name,Object.freeze({name,description,parameters,read}));
 }
 return Object.freeze({
   definitions:[...tools.values()].map(({name,description,parameters})=>({type:'function',name,description,parameters})),
   /** @param {string} name */
   has:name=>tools.has(name),
   /** @param {string} name */
   get(name){
     const tool=tools.get(name);
     if(!reads.has(name)||!tool)throw Error('agent_read_only');
     return tool;
   }
 });
}

/** @param {StoredSession} session @param {number} start @param {number} end */
export function oldMessages(session,start,end){
 /** @type {Set<string|undefined>} */
 const pending=new Set(session.operations.filter(o=>['pending','executing'].includes(o.status)).map(o=>o.id));
 const result=session.messages.slice(start,end);
 for(const [i,m] of result.entries()){
   if(!pending.has(m.operationId))continue;
   // No history is passed here. The continuation-only branch requires a prior turn.
   const policy=/** @type {{kind:string}} */ (assistantPolicy(session.messages.slice(0,start+i).findLast(v=>v.role==='user')?.text??'',/** @type {string} */ (session.context?.page)));
   const guide={kind:policy.kind};
   result[i]={id:m.id,at:m.at,role:'assistant',guide,text:'旧请求不能再确认。'+/** @type {Destination} */ (managementTarget(guide)).text};
 }
 return result;
}

/** @param {Context} context @param {Scope} scope */
export function modelContext(context,scope){
 if(!scope.isolated)return context;
 const {page,timeZone}=context;
 // A page title, employer or status can itself be unrelated private information.
 /** @type {Context} */
 const minimal={page,timeZone};
 if(scope.current&&scope.permits('read_profile'))minimal.experienceId=context.experienceId;
 if(scope.permits('read_job'))Object.assign(minimal,{jobOpportunityId:context.jobOpportunityId,workspaceId:context.workspaceId});
 if(scope.permits('read_resumes'))minimal.resumeId=context.resumeId;
 if(scope.permits('query_progress'))minimal.applicationId=context.applicationId;
 return minimal;
}
/** @param {string} tool @param {{id?:string}} args @param {Material} data @param {Scope} scope */
export function selectedMaterial(tool,args,data,scope){
 if(tool==='query_mail'&&args.id){
   const {id,subject,sender,receivedAt,body,type,status,applicationId,todoId}=data;
   if(id!==args.id)throw Error('agent_context_changed');
   return {id,subject,sender,receivedAt,body,bodyAvailable:!!body,source:'本地已同步邮件',type,status,applicationId,todoId,href:'/mailbox?mail='+encodeURIComponent(id)};
 }
 if(tool==='read_profile'&&scope.isolated&&data.experiences){
   if(scope.recordIds&&(data.profileRevision!==scope.revision||data.experiences.some(e=>!/** @type {Set<string>} */ (scope.recordIds).has(e.id))))throw Error('agent_context_changed');
   const experiences=data.experiences.map(({id,kind,title,evidence})=>({id,kind,title,evidence:evidence.map(({id,text})=>({id,text}))}));
   return {profileRevision:data.profileRevision,pages:{experiences:data.pages?.experiences},experiences};
 }
 return data;
}

const malformed=/(?:\uFFFD|锟斤拷|烫烫烫|[\u0000-\u0008\u000b\u000c\u000e-\u001f]|\x60{3}|<\s*(?:script|html|iframe|code)\b|[{"']\s*["']?\w+["']?\s*:\s*["'{\[]|\b(?:TypeError|ReferenceError|SyntaxError|Traceback|Error:|function_call|tool_calls?)\b|(?:agent|workbench|create|update|delete|query|read|save|remove|draft|propose|merge|list|sync|search)_[a-z_]+|(?:^|\n)\s*(?:at\s+\S+|(?:const|let|var|function|import)\s+\w+))/iu;
const rawControl=/[{}\x60]|https?:|\b(?:API|JSON|HTTP|ERR_[A-Z_]+)\b|\w+\(.*\)|[\u0080-\u009f]|\/(?:api|app)\/|^(?:\s*[\[<])[^\n]+[>\]]\s*$/iu;
const falseSuccess=/(?:已经|成功|刚刚|帮你|替你|为你).{0,12}(?:修改|更新|删除|新建|创建|添加|写入|导出|提交|同步|启动|保存|完成操作|安排好|发出|发送|设置|改成|改为|合并|生成文件|执行任务)|(?:修改|保存|提交|删除|创建|写入|导出|同步|操作|更新)(?:成功|完成|好了)|已(?:为你|替你)?(?:修改|删除|新建|创建|添加|导出|提交|启动|保存成功|发出|发送|设置|改成|改为|合并|生成文件)|确认卡|核对卡|点击确认|确认后.{0,5}(?:操作|保存|执行)/u;
const certainty=/(?:不存在|已下架|已经下线|肯定没有|绝对没有|没有任何|确定没有)/u;

/** @param {string} body @param {Pick<ReadTurn,'hrefs'|'policy'>} run */
function checkedLinks(body,run){
 const links=run.hrefs;
 return body.replace(/\[([^\]\n]+)\]\(([^)\n]+)\)/g,(_,label,url)=>{
   if(run.policy.written)return /^前往|^去(?:查看|管理|操作)/u.test(label)?'':label;
   return workbenchAgentRoute(url)&&(links.has(url)||!/[?#]/.test(url))?'['+label+']('+url+')':label;
 }).replace(/\/(?:opportunities#opportunity=|my-jobs\?job=|mailbox\?mail=)[\w.~:-]+/g,url=>links.has(url)?url:'');
}
/** @param {unknown} raw @param {ReadTurn} run */
export function answerFor(raw,run){
 const {policy,observations,scope}=run;
 const guide=run.guide??{kind:policy.kind};
 const notice=/** @type {Destination} */ (managementTarget(guide)).text;
 let body=typeof raw==='string'?raw.trim():'';
 if(run.denied||policy.written&&(rawControl.test(body)||/已(?:经)?(?:帮你|为你)?(?:保存|同步|执行|更新)了/.test(body))||malformed.test(body)||falseSuccess.test(body.replace(/[\s*_]/gu,'')))return {text:notice,guide};
 if(run.unavailable)return {text:'我目前无法读取这类资料，没法核实结果。你可以在对应页面查看。'+(policy.written?'\n\n'+notice:''),guide};
 if(run.stale)body='资料版本已变化，这次结果无法核实。请重新查询后再比较。';
 else if(run.outOfScope)body='我没有读取超出指定范围的资料。请选中要使用的记录，或在聊天里提供原文。';
 else if(scope.ambiguous)body='请先选中要用的那段经历，或告诉我具体名称。';
 else if(!body||run.failed&&!observations.length)body='这次没能核实结果，请补充具体对象或换一种问法。';
 else {
   const partial=observations.some(({data})=>data.total===0||data.nextCursor||data.nextId||data.jdPage?.nextOffset||data.nextPartOffset);
   if(certainty.test(body)&&(partial||!observations.length))body='本次查询范围内还没找到足够的依据，不能确定是否存在。请核对筛选条件或继续查找。';
   if(observations.length&&observations.every(({data})=>data.total===0||Array.isArray(data)&&!data.length))
     body='这次在本地按当前条件没有找到匹配记录，不能据此判断记录不存在。可以换个关键词或扩大日期范围。';
   body=checkedLinks(body,run);
   const profile=observations.find(o=>o.name==='read_profile'&&o.data.experiences);
   if(scope.isolated&&profile?.data.pages?.experiences?.total===0)
     body='已核对'+(scope.label??'指定范围内的经历')+'，没有找到可用记录。请补充这一类经历的原文，我再帮你核对或起草。';
   else if(scope.draft&&scope.isolated&&(scope.kinds?.length||scope.current)&&!/** @type {ProfileRead|undefined} */ (profile)?.data.experiences.length)
     body='还没有核对你指定的经历。请先选中材料并允许读取，我再根据原文起草。';
   else body=groundedAnswer(body,run);
   if(run.declined?.size){
     if(observations.some(o=>o.name==='query_progress'&&o.data.total===0))
       body='已核对本地投递进度，没有找到匹配记录。无法据此确定是否投递或被拒。';
     body=(run.declined.has('query_mail')?'本轮未发送邮件资料。':'本轮未发送你拒绝的资料。')+body;
   }
 }
 return policy.written?{text:body+'\n\n'+notice,guide}:{text:body};
}
