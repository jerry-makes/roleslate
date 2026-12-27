// @ts-check
/** @typedef {import('../../ui/src/notification-contract.ts').NotificationKind} Kind */
/** @typedef {import('../../ui/src/notification-contract.ts').NoticeSnapshot} Snapshot */
/** @typedef {import('../../ui/src/notification-contract.ts').NoticeRow} Notice */
/** @typedef {import('../../ui/src/notification-contract.ts').NoticeLinks} Links */
/** @typedef {import('../../ui/src/notification-contract.ts').SearchSummary} Search */

/** @satisfies {Record<Kind,[string,string,string]>} */
export const kinds={source:['招聘来源','/crawler','M3 7h18M7 3v8m10-8v8M4 14h16v6H4z'],pool:['岗位池','/opportunities','M3 7h18v13H3zM8 7V4h8v3m-13 6h18'],automation:['自动化任务','/automations','M12 5v7l4 2m5-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z'],mail:['招聘邮箱','/mailbox','M3 5h18v14H3zM3 6l9 7 9-7'],calendar:['日程提醒','/organizer','M4 6h16v14H4zM4 10h16M8 3v5m8-5v5'],assistant:['求职助理回复','/assistant','M4 5h16v11H9l-5 4V5zM8 9h8m-8 3h5']};
/** @type {Record<string,string>} */
export const phases={mail_review:'待确认',mail_event:'查看邮件',mail_done:'已处理',reminder:'提醒',replied:'已回复',starting:'正在准备',pending:'排队中',running:'进行中',stopping:'正在停止',completed:'已完成',partial:'部分完成',failed:'未完成',stopped:'已停止',cancelled:'已停止',interrupted:'已中断',missed:'已错过',unsupported:'暂不支持',disabled:'没有可用来源',no_retryable_failures:'没有可重试来源',deduplicated:'已跳过',waiting_authorization:'未执行',scheduled:'待运行'};
export const running=new Set(['starting','pending','running','stopping']);
export const pageSize=32;
const format=new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});

/** @param {string|undefined} time */
export function timestamp(time) {
  const stamp=Date.parse(time??'');
  if(!Number.isFinite(stamp))return '';
  const d=new Date(stamp),now=new Date();
  return d.toDateString()===now.toDateString()
    ? '今天 '+format.formatToParts(d).filter(p=>['hour','minute'].includes(p.type)).map(p=>p.value).join(':')
    : format.format(d);
}

/** @param {string} label @param {number|undefined} n @param {string} unit */
function metric(label,n,unit) {
  return typeof n==='number' && Number.isSafeInteger(n) && n>=0
    ? label+' '+n.toLocaleString('zh-CN')+' '+unit : null;
}
/** @param {...(string|null|undefined)} values */
const line=(...values)=>values.filter(Boolean).join(' · ');

/**
 * @param {Kind} type @param {string} id @param {string} title @param {string} status
 * @param {string|undefined} time @param {string|undefined} detail @param {Links} extra
 * @returns {Notice}
 */
const row=(type,id,title,status,time,detail,extra={})=>({type,id,title,status,time,detail,...extra});

/** @param {Search} source */
function searchRow(source) {
  const sync=source.mode==='sync',live=running.has(source.status);
  const label=sync?'更新招聘来源':'AI 搜索招聘来源';
  const detail=live ? (sync?source.name:'正在查找招聘来源和岗位') : line(
    metric('找到',source.found,'项'),metric('新增',source.added,'个岗位'),
    (source.failed??0)>0?metric('失败',source.failed,'项'):null);
  return row('source',(sync?'local-sync:':'search:')+source.id,label,source.status,
    source.finishedAt??source.startedAt,detail,{
      eventTime:source.finishedAt,done:source.done??source.checked,total:live?source.total:null,
      searchRun:source.background?source.id:null,view:source.background?'search:'+source.id:null
    });
}

/** @param {NonNullable<Snapshot['pool']>} pool */
function poolRow(pool) {
  const type=pool.requestedSourceId?'source':'pool',live=running.has(pool.status);
  const total=(pool.totalSources??0)>0?pool.totalSources:null,done=pool.completedSources??0;
  const detail=live ? line(typeof pool.source==='string'?pool.source:null,
    total?'已处理 '+done+' / '+total+' 个来源':null) : line(
    metric('新增',Array.isArray(pool.imported)?pool.imported.length:pool.added,'个岗位'),
    metric('更新',Array.isArray(pool.updated)?pool.updated.length:pool.updated,'个岗位'),
    (pool.failed??0)>0?metric('失败',pool.failed,'个来源'):null);
  return row(type,'pool:'+pool.runId,type==='pool'?'岗位池更新':'同步招聘来源',
    pool.status,pool.finishedAt??pool.startedAt,detail,{
      eventTime:pool.finishedAt,done,total:live?total:null,
      view:pool.requestedSourceId?'source:'+pool.requestedSourceId:'pool:all'
    });
}

/** @param {Notice[]} rows @param {Snapshot} snapshot */
function appendMail(rows,{mailEvents=[],syncs=[],accounts=[]}) {
  for(const m of mailEvents){
    const id='mail:message:'+m.id;
    rows.push(row('mail',id,line(m.company,m.category),m.handled?'mail_done':m.review?'mail_review':'mail_event',
      m.time,m.subject===m.category?'':m.subject,{eventTime:m.time,mailId:m.id,view:id}));
  }
  const flights=new Map(syncs.map(s=>[s.accountId,s]));
  for(const a of accounts){
    const flight=flights.get(a.id),last=flight??a.lastSync;
    if(!last||(!flight&&last.status==='running'))continue;
    const status=flight?(flight.stopping?'stopping':'running'):last.status;
    const detail=line(last.added===0&&!flight&&status==='completed'?'没有新邮件':metric('新增',last.added,'封'),
      (last.recruitment??0)>0?metric('招聘通知',last.recruitment,'封'):null);
    const id='mail:'+a.id+':'+(last.startedAt??last.finishedAt);
    rows.push(row('mail',id,a.email?'同步 '+a.email:'同步招聘邮箱',status,last.finishedAt??last.startedAt,detail,{
      eventTime:flight?null:last.finishedAt,done:last.processed??0,total:flight&&(last.total??0)>0?last.total:null,view:id
    }));
  }
}

/**
 * @param {Snapshot} snapshot
 * @param {Search|Search[]|null} [local]
 * @param {{viewed?:ReadonlySet<string>, cleared?:ReadonlySet<string>, recentLimit?:number}} [options]
 */
export function notificationRows(snapshot={},local,{viewed,cleared,recentLimit=pageSize}={}) {
  const {pool,runs=[],upcoming=[],sourceSearches=[],calendar=[],replies=[],settings={}}=snapshot;
  /** @type {Notice[]} */
  const rows=[];
  for(const source of [...sourceSearches,...(Array.isArray(local)?local:local?[local]:[])]){
    if(source.id)rows.push(searchRow(source));
  }
  if(pool?.runId&&phases[pool.status])rows.push(poolRow(pool));
  appendMail(rows,snapshot);
  for(const r of runs){
    const summary=r.result??{};
    const detail=line(metric('新增',summary.added,r.type==='sync_mail'?'封':'条'),metric('更新',summary.updated,'条'));
    rows.push(row('automation','run:'+r.id,r.title||'自动化任务',r.status,r.finishedAt??r.startedAt,detail,
      {eventTime:r.finishedAt,view:'automation:'+r.id,runId:typeof r.id==='string'?r.id:''}));
  }
  for(const entry of calendar){
    rows.push(row('calendar','calendar:'+entry.id+':'+entry.dueAt,entry.title,'reminder',entry.time,
      entry.allDay?'今天 · 全天':'安排时间：'+timestamp(entry.dueAt),
      {calendarId:entry.id,eventTime:entry.time,view:'calendar:'+entry.id}));
  }
  for(const entry of replies){
    rows.push(row('assistant','reply:'+entry.id,entry.title||'求职助理有新回复','replied',entry.time,'',
      {sessionId:entry.sessionId,eventTime:entry.time,view:entry.sessionId?'assistant:'+entry.sessionId:null}));
  }
  const visible=rows.filter(r=>settings[r.type]!==false&&!viewed?.has(r.id));
  visible.sort((a,b)=>((Date.parse(b.time??'')||0)-(Date.parse(a.time??'')||0)));
  return {
    active:visible.filter(r=>running.has(r.status)),
    recent:visible.filter(r=>!running.has(r.status)&&!cleared?.has(r.id)).slice(0,recentLimit),
    upcoming:(settings.automation===false?[]:upcoming).map(t=>
      row('automation','next:'+t.id,t.title||'自动化任务','scheduled',t.nextRunAt,''))
  };
}

const attention=new Set(['mail_review','partial','failed','interrupted','missed','waiting_authorization']);
/**
 * @param {(id:string)=>boolean} notificationRead
 * @param {(entry:Notice,target:string)=>void} go
 * @returns {(entry:Notice)=>import('../../ui/src/notification-contract.ts').FeedEntry}
 */
export function notificationPresenter(notificationRead,go){
 return function rowView(entry){
  const [label,target,glyph]=kinds[entry.type],isRunning=running.has(entry.status);
  return {
   id:entry.id,type:entry.type,label,glyph,status:entry.status,
   unread:!isRunning&&entry.status!=='scheduled'&&!notificationRead(entry.id),
   clock:timestamp(entry.time),title:entry.title,detail:entry.detail,
   total:entry.total,done:entry.done,phase:phases[entry.status]??'状态待查看',
   tone:isRunning?'active':attention.has(entry.status)?'warn':['completed','replied'].includes(entry.status)?'good':'neutral',
   open:()=>void go(entry,target)
  };
 };
}
