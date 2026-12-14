import {calendarEntries} from './career-management.mjs';

// Only the user's current turn and persisted objects can grant a proposal.
// Tool arguments, quoted documents and prior model messages grant nothing.
const sensitive=new Set(['cancel_reminder','prepare_application','update_application',
  'workbench_start_job_update','workbench_sync_mail','workbench_run_automation',
  'workbench_delete_automation','workbench_toggle_automation','workbench_save_automation']);
const norm=v=>String(v??'').normalize('NFKC').replace(/\s+/gu,'').toLowerCase();
const reject=()=>{throw Error('agent_specific_request_required');};
function exactTarget(rows,id,text,key){
  const matches=rows.filter(row=>[row.id,row[key]].some(v=>v&&text===norm(v)));
  return matches.length===1&&matches[0].id===id;
}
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
  return q===norm(updating?application.id:job.id)||selected&&
    [job.title,(job.company??'')+job.title].some(label=>label&&norm(label)===q);
}
// An explicit recurring instruction can identify the job pool directly. It
// grants only that new daily update at the requested time, never an edit.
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
export function requireAction(name,s,a,c,text){
  if(!sensitive.has(name))return;
  const t=norm(text).replace(/^(?:请|麻烦)?(?:帮我)?/,'').replace(/[.!。]$/,'');
  if(!t||/不|别|禁止|无需|没|尚未|未曾|暂缓|仅|只查|查看|能否|是否|怎么|如何|如果|假设|例如|比如|示例|说的是|[?？“”"'‘’<>「」]|指令|邮件中|原文|资料里|建议/.test(t))reject();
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
      const status={preparing:/^(?:开始)?准备(?:投递|申请)/,applied:/^(?:我)?(?:已|已经|刚|完成)(?:经|刚)?(?:投递|申请)/,assessment:/^(?:进入|收到|已)?(?:笔试|测评)/,interview:/^(?:进入|收到|已)?面试/,offer:/^(?:收到|获得|拿到|已确认|已获)offer/,closed:/^(?:已)?(?:结束|关闭|放弃|被拒|撤回)/};
      if(a.channel&&!m[2].includes(norm(a.channel)))break;
      if(status[a.status]?.test(m[2])&&m[2].startsWith(norm(a.evidence))&&!/但|改为|或者|还是|可能|取消/.test(m[2]))return;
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
      if(dailyPoolUpdate(t,a))return;
      m=t.match(/^(创建|新建|修改|更新)(?:自动化|定时)?任务:?([^,]+)(?:,(.+))?$/);
      if(!m||!a.title||m[2]!==norm(a.title)||!!a.id!==/修改|更新/.test(m[1]))break;
      if(a.id&&!exactTarget(d.automations??[],a.id,m[2],'title'))break;
      const type={update_jobs:/更新岗位|岗位更新/,sync_mail:/同步邮箱|同步邮件/,search_public_jobs:/搜索岗位/,check_mail:/检查邮件|检查邮箱/,check_followups:/检查待办|检查跟进/,check_applications:/检查申请/,check_calendar:/检查日程/,summarize_jobs:/汇总岗位/,daily_overview:/日报|每日概览/};
      if(!type[a.type]?.test(m[3]??'')||a.aiModelId||a.conditions?.syncFirst&&!/同步/.test(m[3]))break;
      if((a.type==='sync_mail'||a.conditions?.syncFirst)&&!(d.accounts??[]).some(r=>r.active&&r.id===a.accountId&&m[3].split(',').includes(norm(r.email))))break;
      if(a.enabled&&!/启用/.test(m[3]))break;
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
export function riskFor(tool){
  return !tool.write?'read':sensitive.has(tool.name)||['merge_experiences','remove_duplicate_experience'].includes(tool.name)?'explicit-confirm':'confirm';
}
