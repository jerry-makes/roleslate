// @ts-check
/** @import {Instruction, SearchConstraints, Context, BoundAction, ActionState, Conversation, JobLookup} from '../ui/agent-action-contract.ts' */
import {contradictsCreation} from './agent-reminder-intent.mjs';
import {oneSearchIntent,searchCityMentions} from './one-time-public-search.mjs';
import {canonicalCity,GEOGRAPHY_CITIES} from './geography-catalog.mjs';
import {isDeepStrictEqual as sameSearch} from 'node:util';
import {calendarEntries} from './career-management.mjs';

// Only the user's current turn and persisted objects can grant a proposal.
// Tool arguments, quoted documents and prior model messages grant nothing.
const sensitive=new Set(['cancel_reminder','prepare_application','update_application',
  'workbench_start_job_update','workbench_sync_mail','workbench_run_automation',
  'workbench_delete_automation','workbench_toggle_automation','workbench_save_automation']);
/** @param {unknown} v */
const norm=v=>String(v??'').normalize('NFKC').replace(/\s+/gu,'').toLowerCase();
/** @returns {never} */
const reject=()=>{throw Error('agent_specific_request_required');};
/** @param {{id:string;title?:string;email?:string}[]} rows @param {string|undefined} id @param {string} text @param {'title'|'email'} key */
function exactTarget(rows,id,text,key){
  const matches=rows.filter(row=>[row.id,row[key]].some(v=>v&&text===norm(v)));
  return matches.length===1&&matches[0].id===id;
}
/** @param {ActionState} s @param {Instruction} a @param {Context} c @param {string} q @param {boolean} updating */
function jobRequested(s,a,c,q,updating){
  const application=updating?s.applications.find(row=>row.id===a.id):null;
  const workspaceId=updating?application?.job_workspace_id:c.workspaceId;
  const w=s.workspaces.find(row=>row.id===workspaceId);
  const jobId=updating?w?.origin_opportunity_id:a.jobId??c.jobOpportunityId;
  const job=jobId?s.jobOpportunities.find(row=>row.id===jobId):w;
  if(updating&&!application||!job)return false;
  const selected=updating&&c.applicationId?c.applicationId===a.id:
    !!((c.workspaceId&&c.workspaceId===workspaceId&&(!jobId||w?.origin_opportunity_id===jobId))||
       (c.jobOpportunityId&&jobId===c.jobOpportunityId));
  if(!q||/^(?:这个|当前)(?:岗位|职位|申请)$/.test(q))return selected;
  // An unbound context must identify the actual record, not a model-chosen
  // same-title result from a partial page of job search.
  return q===norm(updating?/** @type {NonNullable<typeof application>} */ (application).id:job.id)||selected&&
    [job.title,(job.company??'')+job.title].some(label=>label&&norm(label)===q);
}
// An explicit recurring instruction can identify the job pool directly. It
// grants only that new daily update at the requested time, never an edit.
/** @param {string} t @param {Instruction} a */
function dailyPoolUpdate(t,a){
  const m=t.match(/^每(?:天|日)(?:早上|上午)?(?:(\d{1,2}):([0-5]\d)|([零一二两三四五六七八九十\d]+)点(?:整)?)(?:更新|同步)岗位(?:池)?$/);
  if(!m||a.id||a.type!=='update_jobs'||a.enabled!==true||a.aiModelId||a.accountId||
    Object.keys(a.conditions??{}).length||a.frequency&&a.frequency!=='daily'||
    a.triggers&&a.triggers.join()!=='daily'||a.weekdays?.length||a.weeklyTime)return false;
  const digit='零一二三四五六七八九',s=(m[1]??m[3]).replace('两','二');
  if(!/^(?:\d{1,2}|[零一二三四五六七八九]|[一二]?十[一二三四五六七八九]?)$/.test(s))return false;
  const [tens,units]=s.split('十');
  const h=/^\d+$/.test(s)?Number(s):s.includes('十')?
    (tens?digit.indexOf(tens):1)*10+(units?digit.indexOf(units):0):digit.indexOf(s);
  const expected=String(h).padStart(2,'0')+':'+(m[2]??'00');
  return h>=0&&h<24&&a.time===expected&&(!a.dailyTime||a.dailyTime===expected);
}
/** @param {string} value */
function clockNumber(value){
  if(/^\d{1,2}$/.test(value))return Number(value);
  const digits='零一二三四五六七八九',s=value.replace('两','二');
  if(/^零[一二三四五六七八九]$/.test(s))return digits.indexOf(s[1]);
  if(s.length===1&&s!=='十')return digits.indexOf(s);
  if(!/^[一二三四五]?十[一二三四五六七八九]?$/.test(s))return NaN;
  const [tens,units]=s.split('十');
  return (tens?digits.indexOf(tens):1)*10+(units?digits.indexOf(units):0);
}
// Do not let a retry silently replace explicit source constraints with defaults.
// The server checks the proposed values, it never infers or writes a missing one.
/** @param {string[]} parts @param {SearchConstraints|undefined} conditions @param {string|undefined} priorCity */
function checkSearchConditions(parts,conditions={},priorCity){
  const invalid=()=>{throw Error('agent_search_conditions_required');};
  if(conditions.maxNewJobs!==undefined)invalid();
  let city;
  /** @param {'searchLimit'|'recentDays'} name @param {string} number */
  const matchLimit=(name,number)=>{
    const value=/^\d+$/u.test(number)?Number(number):clockNumber(number);
    if(!Number.isSafeInteger(value)||value!==conditions[name])invalid();
  };
  for(const part of parts){
    const keyword=part.match(/^(?:搜索岗位)?(?:岗位|搜索)?关键词(?:为|是|:)?(.+)$/u);
    if(keyword){
      const term=keyword[1].replace(/^[“「"'](.*)[”」"']$/u,'$1');
      if((term==='不限'?'':term)!==norm(conditions.query))invalid();
      continue;
    }
    // A city in an exact keyword is data. Only a separate, unambiguous
    // location clause can authorize a recurring geographical filter.
    const location=part.match(/^(?:工作城市|城市|工作地点|地区|地点)(?:为|是|:)?(.+)$/u);
    if(location){
      if(city)invalid();
      city=canonicalCity(location[1]);
      if(!GEOGRAPHY_CITIES.includes(city))invalid();
      continue;
    }
    if(searchCityMentions(part).length)invalid();
    for(const m of part.matchAll(/(?:最近|近|过去|发布)(?:发布)?([0-9零一二两三四五六七八九十百]+)天/gu))matchLimit('recentDays',m[1]);
    for(const m of part.matchAll(/(?:最多|至多|不超过|上限)(?:可)?(?:入库|添加|保存|搜索|为|:)?([0-9零一二两三四五六七八九十百]+)(?=[个条份]|$)/gu))matchLimit('searchLimit',m[1]);
  }
  const proposed=conditions.cities??[];
  if(!Array.isArray(proposed)||proposed.length!==(city?1:0)||(city&&proposed[0]!==city)||(priorCity&&!city))invalid();
}
/** @param {string} instruction @param {Instruction} a @param {Context} c */
function checkClock(instruction,a,c){
  /** @returns {never} */
  const clarify=()=>{throw Error('agent_automation_time_required');};
  if(c?.timeZone&&a.timeZone!==c.timeZone)clarify();
  // The command title was already checked separately. Times and words like
  // "启动" inside a filter value are data, not a schedule or a correction.
  instruction=instruction.split(/[,;。]/).map(clause=>{
    const filter=clause.search(/筛选|关键词|(?:标题|主题|内容)包含/);
    if(filter<0)return clause;
    // An explicit new instruction can follow a filter without punctuation.
    const value=clause.slice(filter);
    const resume=value.search(/(?:并且?|然后|另外|同时|再)(?:把|将)?(?:(?:(?:执行|运行|触发|任务)?时间)?(?:改成|改为|改到|更正为|换成)|在|于|每天|每日|每周)|(?:执行|运行|触发|任务)时间(?:改成|改为|改到|更正为|换成)/);
    return clause.slice(0,filter)+(resume<0?'':','+value.slice(resume));
  }).join(',');
  instruction=instruction.replaceAll('〇','零').replace(/([ap])\.m\.?/g,'$1m').replace(/([点时](?:钟|整)?)一到(?=就|便|即|[,。]|$)/g,'$1');
  const triggers=a.triggers??[a.frequency??'daily'];
  const weekday=instruction.match(/每(?:周|星期)([一二三四五六日天1-7])/);
  if(weekday){
    const d=weekday[1],day=/\d/.test(d)?Number(d)%7:'日一二三四五六'.indexOf(d.replace('天','日'));
    if(a.weekdays?.length!==1||a.weekdays[0]!==day||triggers.join()!=='weekly')clarify();
    const tail=instruction.slice(/** @type {number} */ (weekday.index)+weekday[0].length).replace(/^,/,'');
    // A following numeral can be a clock (周一九点) or more weekdays (周一三五上午九点).
    if(/^(?:至|到|[-~—–、/和与及或])/.test(tail)||
       /^[一二三四五六日天1-7]/.test(tail)&&!/^(?:[一二两三四五六七八九十\d]+)[:点时]/.test(tail))clarify();
    instruction=instruction.replace(weekday[0],'');
  }else if(triggers.includes('weekly'))clarify();
  // A single weekday or a daily trigger cannot stand in for a range or a holiday calendar.
  if(/工作日|休息日|节假日|周末|双休日|每周|每星期|(?:周|星期)[一二三四五六日天1-7]/.test(instruction))clarify();
  // Only the latest explicit correction can supersede an earlier time.
  const matches=[...instruction.matchAll(/(凌晨|早上|早晨|上午|中午|下午|晚上|晚间|早|晚|am|pm)?([零一二两三四五六七八九十\d]+)(?::(\d+)|[点时]钟?(?:整|(半)|([零一二两三四五六七八九十\d]+)分?)?)(am|pm)?/gu)];
  if(!matches.length){
    // A model-supplied default is not permission to schedule a clock time.
    if(triggers.length===1&&triggers[0]==='startup'&&
       /(?:^|,)(?:每次)?(?:启动(?:应用|工作台|软件)?|打开工作台)(?:时|后)?(?:,|$|检查|更新|同步|搜索|汇总)/.test(instruction)&&
       !/每天|每日|每周|定时|早上|上午|下午|晚上|几点/.test(instruction))return;
    clarify();
  }
  const current=/** @type {RegExpExecArray} */ (matches.at(-1));
  const before=instruction.slice(0,current.index).replace(/[()]/g,'').replace(/(?:每天|每日|每周)$/,'');
  const after=instruction.slice(current.index+current[0].length).replace(/[()]/g,'');
  const revision=/(?:改成|改为|改到|更正为|换成)$/;
  if(matches.length>1&&!revision.test(before))clarify();
  // Inspect only modifiers adjoining the selected clock or its correction.
  if(/(?:还是|可能|大概|约|差不多|大致|或|或者|至|到|[-~—–])(?:在|是)?$/.test(before.replace(revision,''))||
     /^(?:左右|前后|上下|附近|过[零一二两三四五六七八九十\d]|am|pm|多|刻|:|[-~—–]|半|[一三]刻|或|还是|至|到|以[前后]|之[前后]|[前后](?!台)|[零一二两三四五六七八九十\d]*秒)/.test(after)||
     /^[,、]?(?:改成|改为|改到|更正为|换成)/.test(after))clarify();
  const [,period,hour,colon,half,minute,suffix]=current;
  // A deadline or a pair of periods cannot identify one exact daily clock.
  if(/^(?:早|晚)$/.test(period)&&/(?:最|稍|提|太|更)$/.test(before)||
     /^(?:晚|晚上|晚间)$/.test(period)&&/早(?:上|晨)?(?:和|与|及|、|,)?$/.test(before))clarify();
  const meridiem=suffix??(/^(?:am|pm)$/.test(period)?period:null);
  let h=clockNumber(hour);
  const min=colon!==undefined?Number(colon):half?30:minute?clockNumber(minute):0;
  if(!Number.isInteger(h)||h<0||h>23||!Number.isInteger(min)||min<0||min>59||colon&&colon.length!==2)clarify();
  if(meridiem){
    if(suffix&&period||h<1||h>12)clarify();
    h=h%12+(meridiem==='pm'?12:0);
  }else if(period){
    if(/凌晨|早|上午/.test(period)){
      if(h>12||h===12&&period!=='凌晨')clarify();
      if(h===12)h=0;
    }else if(h>0&&h<12)h+=12;
    else if(!h||h===12&&/晚/.test(period))clarify();
  }
  const expected=String(h).padStart(2,'0')+':'+String(min).padStart(2,'0');
  if(triggers.length!==1||triggers[0]==='startup'||/每天|每日/.test(instruction)&&triggers[0]!=='daily'||
     [a.time,a.dailyTime,a.weeklyTime].some(v=>v!==undefined&&v!==expected))clarify();
}
// Global preparation needs a literal user target and a fresh, unique local result.
// A job ID supplied by the model or a partial page is never proof of uniqueness.
/** @param {JobLookup} store @param {string} key @param {Conversation} state @param {Instruction} args @param {Context} context @param {string} text @param {string} sessionId */
export async function verifiedPreparation(store,key,state,args,context,text,sessionId){
  if(context.page!=='/assistant'||context.jobOpportunityId||context.workspaceId||!args.jobId)return;
  const q=norm(text).replace(/^(?:请|麻烦)?(?:帮我)?/,'').replace(/[.!。]$/,'');
  const direct=q.match(/^(?:为|给|准备投递)(?:本地)?([\p{Script=Han}]{2,9})的([\p{L}\d+#·]{2,35}?)(?:岗位|岗|职位)?(?:(?:创建)?准备投递(?:记录)?|,(?:请)?(?:只)?为这(?:条|个岗位)创建准备投递记录)(?:[。,]不要向外提交)?(?:,不动([\p{Script=Han}]{2,9})岗位)?$/u);
  const choice=q.match(/^(?:我)?(?:选择|选定|选)([\p{Script=Han}]{2,9})(?:那家|那条|那家公司|的岗位)[。,](?:请)?(?:现在)?(?:只)?(?:为它|为该岗位|为这个岗位)?(?:创建准备投递记录|开始准备投递|准备投递)(?:,等我确认)?$/u);
  if(!direct&&!choice)return;
  const raw=/** @type {RegExpMatchArray} */ (direct??choice)[1],city=canonicalCity(raw);
  if(!GEOGRAPHY_CITIES.includes(city)||!([city,city.replace(/市$/,'')].includes(raw))||
     direct&&(/取消|暂缓|算了|不|别|否|缓|等待|假如|如果|或者|还是|待定|不要|改为|停止/.test(direct[2])||direct[3]&&(!GEOGRAPHY_CITIES.includes(canonicalCity(direct[3]))||canonicalCity(direct[3])===city)))return;
  if(choice){
    const session=state.agent?.sessions?.find(s=>s.id===sessionId);
    const prior=session?.messages.slice(session.memory?.from??0)??[];
    const last=prior.findLastIndex(m=>m.role==='user');
    const previous=prior.slice(0,last).findLastIndex(m=>m.role==='user');
    if(previous<0)return;
    const list=prior.slice(previous+1,last).findLast(m=>m.role==='event'&&m.tool==='search_jobs');
    if(!list?.jobSearch?.total||list.jobSearch.total!==list.links?.length||
      !list.links.some(x=>x.href==='/opportunities#opportunity='+encodeURIComponent(/** @type {string} */ (args.jobId))))return;
  }
  const result=await store.queryJobOpportunities(key,new URLSearchParams({city,page:'1',pageSize:'12'}));
  const row=result.items[0];
  if(result.total!==1||row?.id!==args.jobId||canonicalCity(row.location)!==city||direct&&norm(row.title)!==direct[2])return;
  return row.id;
}

// An old model may use the direct tool for a named, paused local check.
// Keep its narrow non-network contract, then apply the same clock, filter
// and veto checks as the structured proposal, independent of clause order.
/** @param {string} text @param {Instruction} a @param {Context} c */
function pausedLocalReview(text,a,c){
  const name=text.match(/(?:^|[,。;])(?:创建|新建)(?:一个)?(?:名为|叫)(?:「([^「」,。]{1,45})」|“([^“”,。]{1,45})”)/u);
  if(!name)return false;
  if(a.id||a.type!=='check_mail'||a.enabled!==false||a.accountId||a.aiModelId||a.weekdays||a.weeklyTime||
    a.frequency&&a.frequency!=='daily'||a.triggers&&a.triggers.join()!=='daily'||!a.time||
    norm(a.title)!==(name[1]??name[2])||!text.includes('检查本地')||!/停用|暂停|禁用/u.test(text)||
    Object.keys(a.conditions??{}).some(k=>k!=='mailTypes'&&(k!=='syncFirst'||/** @type {SearchConstraints} */ (a.conditions)[k]!==false)))reject();
  verifyLocalCheck(text,{...a,frequency:'daily',conditions:{mailTypes:a.conditions?.mailTypes}},c);
  return true;
}

// Validate typed filter values independently of the ordering of the clauses.
// Match the product's existing categories, never use the task name as a filter.
/** @type {Record<string,RegExp>} */
const mailCategories={
  interview:/面试/u,written_test:/笔试/u,assessment:/测评/u,offer:/录用|offer/iu,
  screening:/简历筛选|初筛/u,applied:/投递通知|已投递/u,rejection:/拒信/u,recruitment:/招聘提醒/u
};
/** @param {string} instruction @param {Instruction} a */
function validateMailFilters(instruction,a){
  const selected=a.conditions?.mailTypes;
  const mentioned=Object.keys(mailCategories).filter(k=>mailCategories[k].test(instruction));
  if(!selected?.length||selected.length!==mentioned.length||!mentioned.every(k=>selected.includes(k)))reject();
}

// Separately ground a *local* daily check in the current turn. No account,
// synchronization, network tool or update of an existing record is expressible.
/** @param {string} text @param {Instruction} a @param {Context} c */
function verifyLocalCheck(text,a,c){
  const title=norm(a.title);
  if(!title||text.split(title).length!==2||a.id||a.accountId||a.aiModelId||a.frequency!=='daily')reject();
  const quoted=['「'+title+'」','“'+title+'”','"'+title+'"'].find(value=>text.includes(value));
  const body=text.replace(quoted??title,'□');
  // A literal title or filter is data, never permission to activate or contact an account.
  if(!quoted&&/□[\p{L}\p{N}]/u.test(body))reject();
  if(!/每天|每日/u.test(body)||/提醒我|我自己|只读说明|[“”"「」]|[?？]|假设|例如|取消|撤回/u.test(body))reject();
  if(!/任务|计划|自动化|定时/u.test(body)||/取消|不要|拒绝|撤销|假设|举例/u.test(title))reject();
  const local=body.replace(/(?:不同步|不要同步|无需同步)(?:邮件|邮箱)?|(?:不|不能|不要|无需)联网|(?:不|不要)启用/gu,'');
  if(/同步|联网|(?<![分区识])别|不|请勿|禁止|无需|没|撤销|算了|作罢|暂缓|如何|怎么|能否|是否|资料里|材料里|原文|建议|邮件中|指令/u.test(local))reject();
  const on=local.split(/[,;。]/u).some(clause=>!/(?:筛选|包含|主题|标题)/u.test(clause)&&/启用/u.test(clause)),off=/停用|禁用|暂停|关闭|(?:不|不要)启用/u.test(body);
  if(on!==a.enabled||on&&off)reject();
  if(a.type!=='check_mail'||!/邮[箱件]|来信/u.test(body)||Object.keys(a.conditions??{}).some(k=>k!=='mailTypes'))reject();
  validateMailFilters(body,a);
  checkClock(body.replace(/筛选/gu,''),a,c);
}
// Model calls via both the typed intent and legacy workbench tool must
// preserve the domain and category set. Run again at confirmation.
/** @param {Instruction} args @param {string} text */
export function verifyRecurringEvidence(args,text){
  if(args.frequency==='once')return;
  const title=norm(args.title),body=norm(text).replace(title,'');
  const mail=/邮箱|邮件|来信/u.test(body);
  if(mail&&/^check_/u.test(/** @type {string} */ (args.type))&&args.type!=='check_mail')reject();
  if(args.type!=='check_mail'||args.conditions?.syncFirst)return;
  if(/提醒我|我自己/u.test(body))reject();
  if(/筛选|仅/u.test(body)||Object.values(mailCategories).some(re=>re.test(body)))
    validateMailFilters(body,args);
}
/** @param {string} name @param {ActionState} s @param {Instruction} a @param {Context} c @param {string} text @param {string} [verifiedId] @param {BoundAction} [resolved] */
export function requireAction(name,s,a,c,text,verifiedId,resolved){
  if(name==='create_reminder'&&contradictsCreation(text,a))reject();
  if(!sensitive.has(name))return;
  if(!resolved&&name==='workbench_save_automation'&&a.frequency==='once'){
    const exact=oneSearchIntent(text,c);if(!exact||!sameSearch(exact,a))reject();return;
  }
  const t=norm(text).replace(/^(?:请|麻烦)?(?:帮我)?/,'').replace(/[.!。]$/,'');
  if(name==='prepare_application'&&verifiedId&&verifiedId===a.jobId)return;
  if(name==='workbench_save_automation'&&resolved?.name===name&&resolved.localCheck&&sameSearch(a,resolved.args)){
    verifyLocalCheck(t,a,c);return;
  }
  if(name==='workbench_save_automation'&&pausedLocalReview(t,a,c))return;
  // A stand-alone positive filter may narrow a mail task. Keep the intent
  // guard on every other occurrence of 仅, including 仅查看 and 仅作示例.
  const intent=name==='workbench_save_automation'&&a.type==='check_mail'?t.replace(/,仅(拒信|面试邀约|笔试|测评|录用通知)(?=,|$)/g,(part,label)=>{
    const type=/** @type {Readonly<Record<string,string>>} */ ({拒信:'rejection',面试邀约:'interview',笔试:'written_test',测评:'assessment',录用通知:'offer'})[label];
    if(a.conditions?.mailTypes?.length!==1||a.conditions.mailTypes[0]!==type)reject();
    return ','+label;
  }):t;
  // Accept a quoted literal only in this specific keyword field. The text
  // inside it still goes through the same negative/quotation intent checks.
  const checked=name==='workbench_save_automation'&&a.type==='search_public_jobs'
    ?intent.replace(/,((?:岗位|搜索)?关键词(?:为|是|:)?)(?:“([^“,”]+)”|"([^",]+)"|「([^「,」]+)」)(?=,|$)/gu,
      (whole,prefix,cn,en,corner)=>','+prefix+(cn??en??corner))
      .replace(/,(?:不限制关键词|(?:岗位|搜索)?关键词不限)(?=,|$)/gu,part=>a.conditions?.query?part:',关键词无要求')
    :intent;
  if(!t||/不|别|禁止|无需|没|尚未|未曾|暂缓|能否|是否|怎么|如何|如果|假设|例如|比如|示例|说的是|[?？“”"'‘’<>「」]|指令|邮件中|原文|资料里|建议/.test(checked))reject();
  // A viewing time and a scope qualifier are data inside a separately
  // validated public-search plan. They never authorize any other write.
  if(!resolved?.onceAt&&/仅|只查|查看/.test(checked))reject();
  if(/[,;。!](?:先|现在)?(?:算了|作罢|停下|等等|等一下|先停|取消|撤销|作废|暂缓|放弃)/.test(t))reject();
  // Only a server-resolved, re-bound plan may cross this boundary.
  // Never treat a free-form model call, a quoted request or a bare ID as such a plan.
  if(resolved?.name===name&&sameSearch(a,resolved.args)){
    if(a.frequency==='daily')checkClock(t,a,c);
    if(name==='prepare_application'||name==='update_application'){
      const reference=/** @type {string} */ (resolved.target).replace(/^这[份条项]/u,'这个');
      if(!jobRequested(s,a,c,reference,name==='update_application'))reject();
    }
    return;
  }
  /** @type {Partial<NonNullable<ActionState["assistantData"]>>} */
  const d=s.assistantData??{};
  let m;
  switch(name){
    case 'cancel_reminder':{
      const rows=calendarEntries(s);
      m=t.match(/^(?:取消|删除|删掉)(?:这条|这个)?(?:日程|提醒|待办)[:：]?(.*)$/);
      if(m&&(m[1]?exactTarget(rows,a.id,m[1],'title'):/这条|这个/.test(t)&&rows.length===1&&rows[0].id===a.id&&
          ((c.jobOpportunityId&&rows[0].jobOpportunityId===c.jobOpportunityId)||(c.workspaceId&&rows[0].workspaceId===c.workspaceId))))return;
      break;
    }
    case 'prepare_application':
      m=t.match(/^(?:为|给)?(.*?)(?:开始)?准备投递$/);
      if(m&&jobRequested(s,a,c,m[1],false))return;
      break;
    case 'update_application':{
      m=t.match(/^(?:请)?(?:记录|更新|登记|修改|标记)(?:一下)?(.*?)(?:的)?(?:申请进度|申请状态|投递状态|投递进度|进度|状态)?(?:为|到|:|,)(.+)$/);
      if(!m||!jobRequested(s,a,c,m[1],true))break;
      /** @type {Record<string,RegExp>} */
      const status={preparing:/^(?:开始)?准备(?:投递|申请)/,applied:/^(?:我)?(?:已|已经|刚|完成)(?:经|刚)?(?:投递|申请)/,assessment:/^(?:进入|收到|已)?(?:笔试|测评)/,interview:/^(?:进入|收到|已)?面试/,offer:/^(?:收到|获得|拿到|已确认|已获)offer/,closed:/^(?:已)?(?:结束|关闭|放弃|被拒|撤回)/};
      if(a.channel&&!m[2].includes(norm(a.channel)))break;
      // Models may quote the whole request rather than just the status.
      // Validate the user's own status clause in both cases.
      const quoted=norm(a.evidence).replace(/^(?:请|麻烦)?(?:帮我)?/,'').replace(/[.!。]$/,'');
      if(a.status!=='closed'&&/拒信|拒绝|被拒|拒录|未通过|落选|淘汰|已关闭|已放弃|已撤回/.test(m[2]))break;
      if(quoted&&status[/** @type {string} */ (a.status)]?.test(m[2])&&(quoted===t||m[2].startsWith(quoted))&&
         !/撤销|作废|放弃修改|等等|待定|未获|未收|未进|但|改为|或|还是|可能|取消|并非|似乎|好像|尚待|据说|改成|尚不|未确定|而非/.test(m[2]))return;
      break;
    }
    case 'workbench_start_job_update':
      if(/^(?:立即|现在)?(?:同步岗位|更新岗位(?:池)?|启动岗位更新|开始获取岗位|运行岗位更新)(?:一次)?$/.test(t))return;
      break;
    case 'workbench_sync_mail':
      m=t.match(/^(?:立即|现在)?同步(?:招聘)?邮箱:?(.*)$/);
      if(m&&exactTarget((d.accounts??[]).filter(r=>r.active),a.accountId,m[1],'email'))return;
      break;
    case 'workbench_save_automation':{
      if(dailyPoolUpdate(t,a)){checkClock(t,a,c);return;}
      // Backwards-compatible structured calls can place the task declaration
      // anywhere. Remove only that clause; check all other clauses in order.
      const words=t.split(/[,;。]/u);
      const declarations=words.map(w=>w.match(/^(创建|新建|修改|更新)(?:自动化|定时)?任务:?(.+)$/u)).filter(Boolean);
      if(declarations.length!==1)break;
      const [declaration,verb,title]=/** @type {RegExpMatchArray} */ (declarations[0]);
      const parts=words.filter(w=>w!==declaration);
      const body=parts.join(',');
      checkClock(body,a,c);
      if(!a.title||title!==norm(a.title)||!!a.id!==/修改|更新/.test(verb))break;
      if(a.id&&!exactTarget(d.automations??[],a.id,title,'title'))break;
      if(a.type==='check_mail'&&!a.conditions?.syncFirst&&a.conditions?.mailTypes?.length&&/筛选|仅/.test(body))
        validateMailFilters(body,a);
      /** @type {Record<string,RegExp>} */
      const type={update_jobs:/更新岗位|岗位更新/,sync_mail:/同步邮箱|同步邮件/,search_public_jobs:/搜索岗位/,check_mail:/检查邮件|检查邮箱/,check_followups:/检查待办|检查跟进/,check_applications:/检查申请/,check_calendar:/检查日程/,summarize_jobs:/汇总岗位/,daily_overview:/日报|每日概览/};
      // Search/filter text is data, never an instruction to enable a task or sync an account.
      const clauses=parts.map(part=>part.split(/筛选|关键词|包含|查找/)[0]);
      if(!type[/** @type {string} */ (a.type)]?.test(clauses.join(','))||a.aiModelId)break;
      if(a.type==='search_public_jobs')checkSearchConditions(parts,a.conditions,a.id&&d.automations?.find(row=>row.id===a.id&&row.type===a.type)?.conditions?.cities?.[0]);
      const sync=clauses.some(part=>/^(?:先|每次先)?同步(?:招聘)?(?:邮箱|邮件)(?:后(?:再)?检查(?:邮件|邮箱)?)?$/.test(part));
      if(a.conditions?.syncFirst&&a.type!=='check_mail'||sync!==(a.type==='sync_mail'||a.type==='check_mail'&&a.conditions?.syncFirst===true))break;
      if(sync&&!(d.accounts??[]).some(r=>r.active&&r.id===a.accountId&&clauses.includes(norm(r.email))))break;
      const on=clauses.some(part=>/^(?:并|同时|保持|立即|直接|默认|保存后)?启用(?:任务|该任务)?$/.test(part));
      const off=clauses.some(part=>/停用|禁用|关闭|暂停/.test(part));
      // A trailing switch embedded in a filter or a delayed request needs clarification.
      if(!on&&parts.some(part=>/启用(?:任务|该任务)?$/.test(part))||on&&off||a.enabled!==on)break;
      return;
    }
    default:{
      const verb=name==='workbench_delete_automation'?'删除':name==='workbench_toggle_automation'?(a.enabled?'启用':'暂停'):'(?:运行|执行|启动)';
      m=t.match(new RegExp('^(?:立即|现在)?'+verb+'(?:一次)?(?:自动化|定时)?任务:?(.+)$'));
      if(m&&exactTarget(d.automations??[],a.id,m[1],'title'))return;
    }
  }
  reject();
}
/** @param {{name:string;write?:boolean}} tool */
export function riskFor(tool){
  return !tool.write?'read':sensitive.has(tool.name)||['merge_experiences','remove_duplicate_experience'].includes(tool.name)?'explicit-confirm':'confirm';
}
