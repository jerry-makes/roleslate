import {calendarEntries} from './career-management.mjs';

const states={running:'运行中',completed:'已完成',partial:'部分完成',failed:'失败',cancelled:'已停止',interrupted:'已中断',never:'尚未执行',untested:'尚未测试',connected:'已连接',connection_failed:'连接失败',syncing:'同步中',sync_failed:'同步失败',reauthorize:'需重新连接',missed:'已错过'};
export function sidebarSummary(state,page,timeZone='Asia/Shanghai',now=Date.now()){
  const date=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'});
  const day=value=>/^\d{4}-\d{2}-\d{2}$/.test(value??'')?value:value&&Number.isFinite(Date.parse(value))?date.format(new Date(value)):null;
  const stamp=value=>value&&Number.isFinite(Date.parse(value))?new Intl.DateTimeFormat('zh-CN',{timeZone,month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(value)):'';
  const cards=[],card=(title,items,href)=>cards.push({title,items:items.slice(0,5),href});
  const item=(label,detail,href)=>({label:String(label??'').slice(0,200),detail:String(detail??'').slice(0,200),href});
  const apps=state.applications??[],profile=state.profile,career=state.career??{},d=state.assistantData??{accounts:[],messages:[],automations:[],runs:[]};
  const schedules=()=>calendarEntries(state).filter(t=>!t.completed).sort((a,b)=>(a.dueAt??'9999').localeCompare(b.dueAt??'9999'));
  const scheduleRows=rows=>rows.slice(0,4).map(t=>item(t.title,t.dueAt?String(t.dueAt).length===10?t.dueAt+' · 全天':stamp(t.dueAt):'未定日期','/organizer?calendar='+encodeURIComponent(t.id)));
  if(page==='/'||page==='/assistant'){
    card('求职进度',[item('进行中的申请',apps.filter(a=>a.status!=='closed').length,'/my-jobs'),item('面试中',apps.filter(a=>a.status==='interview').length,'/my-jobs'),item('Offer',apps.filter(a=>a.status==='offer').length,'/my-jobs')],'/my-jobs');
    card('今日待办',scheduleRows(schedules().filter(t=>day(t.dueAt)===date.format(new Date(now)))),'/organizer');
    card('近期安排',scheduleRows(schedules().filter(t=>t.dueAt&&day(t.dueAt)>date.format(new Date(now)))),'/organizer');
  }else if(page==='/organizer'){
    card('今天的安排',scheduleRows(schedules().filter(t=>day(t.dueAt)===date.format(new Date(now)))),'/organizer');
    card('待处理与近期截止',scheduleRows(schedules()),'/organizer');
    card('完成记录',[item('已完成事项',calendarEntries(state).filter(t=>t.completed).length,'/organizer')],'/organizer');
  }else if(page==='/mailbox'){
    card('招聘通知',[item('待处理',d.messages.filter(m=>m.relevant&&!m.ignored&&m.status==='pending').length,'/mailbox')],'/mailbox');
    card('最近招聘邮件',[...d.messages].filter(m=>m.relevant).sort((a,b)=>(b.receivedAt??'').localeCompare(a.receivedAt??'')).slice(0,3).map(m=>item(m.subject,stamp(m.receivedAt),'/mailbox?mail='+encodeURIComponent(m.id))),'/mailbox');
    card('邮箱同步',d.accounts.map(a=>item(({qq:'QQ 邮箱','163':'网易 163 邮箱','126':'网易 126 邮箱'})[a.provider]??'自定义邮箱',(states[a.lastStatus]??'尚未连接')+(a.lastSyncedAt?' · '+stamp(a.lastSyncedAt):''),'/mailbox')),'/mailbox');
  }else if(page==='/automations'){
    card('任务状态',[item('已启用',d.automations.filter(t=>t.enabled).length,'/automations'),item('运行中',d.runs.filter(r=>r.status==='running').length,'/automations')],'/automations');
    card('下次执行',d.automations.filter(t=>t.enabled&&t.nextRunAt).sort((a,b)=>a.nextRunAt.localeCompare(b.nextRunAt)).map(t=>item(t.title,stamp(t.nextRunAt),'/automations')),'/automations');
    card('最近执行',[...d.runs].sort((a,b)=>(b.startedAt??'').localeCompare(a.startedAt??'')).map(r=>item(r.title,(states[r.status]??'状态待核实')+' · '+stamp(r.finishedAt??r.startedAt),'/automations')),'/automations');
  }else if(['/profile','/personal-profile','/roles'].includes(page)){
    card('我的资料',[item('真实经历',(profile.experiences??[]).length,'/profile'),item('已记录技能',(profile.skills??[]).length,'/profile'),item('已保存简历版本',(career.resumes??[]).length,'/personal-profile')],'/personal-profile');
    const p=profile.personalInformation??{},missing=[!p.name&&'姓名',!p.phone&&!p.email&&'联系方式',!profile.experiences?.some(e=>e.kind==='education')&&'教育经历'].filter(Boolean);
    card('待完善资料',missing.map(label=>item(label,'填写真实信息','/personal-profile')),'/personal-profile');
    if(page==='/roles')card('已保存的方向',(state.roles?.saved??[]).map(r=>item(r.title??r.direction??'已保存方向','查看方向记录','/roles')),'/roles');
  }else if(['/crawler','/jobs','/job-search'].includes(page)){
    const discovery=state.opportunityDiscovery??{},sources=Object.values(discovery.sourceStates??{});
    card('岗位发现记录',[item('最近更新',stamp(discovery.lastRefresh)||'尚未更新','/opportunities'),item('有采集记录的来源',sources.length,'/crawler')],'/crawler');
    card('最近来源记录',sources.slice(-4).map(s=>item(s.source?.name??s.name??'招聘来源',({success:'已完成',completed:'已完成',partial:'部分完成',failed:'需检查',stopped:'已停止'})[s.status]??'查看采集记录','/crawler')),'/crawler');
  }else if(page==='/settings'||page==='/api-config'){
    card('本地资料',[item('经历记录',profile.experiences.length,'/profile'),item('简历版本',(career.resumes??[]).length,'/personal-profile')],'/personal-profile');
    card(page==='/settings'?'备份与帮助':'AI 使用',page==='/settings'?[item('备份与恢复','在设置中管理本地备份','/settings')]:[item('查看 AI 服务配置','配置不代表连接已经验证','/api-config')],page);
  }else{
    card('继续求职准备',[item('查看真实岗位','岗位池','/opportunities'),item('我的经历','维护真实资料','/profile'),item('投递进度',apps.length+' 条申请记录','/my-jobs')],'/my-jobs');
  }
  return {cards};
}
