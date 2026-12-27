// @ts-check
/** @import {Environment,LocalRecord,SupportInput,SupportIssue,ReportInput,Report} from '../troubleshooting-contract.ts' */
/** @typedef {Record<'main'|'lightweight',Record<string,unknown>>} LegacySlots */
import {TROUBLESHOOTING_FORMAT,pageLabels,troubleshootingReport,troubleshootingNote} from './troubleshooting-data.mjs';
// Shared allowlist: browser preview and native file/clipboard output use one format.
const scalarKeys = ['version','os','node','electron','provider','strength','model','configured','connection','localServer','errorCategory','dataSchemaVersion','storageEngine','dbSchemaVersion','foreignKeys','journalMode','synchronous','lastBackupAt'];
/** @param {unknown} value */
const scalar = value => typeof value === 'boolean' || typeof value === 'number' && Number.isFinite(value) || typeof value === 'string' && value.length <= 160 && !/[\\/]|sk-[\w-]{12,}|@/.test(value);
/** @param {unknown} rows @returns {LocalRecord[]} */
export function safeErrors(rows) {
  return (Array.isArray(rows) ? rows : []).filter(r => r && ['browser_error','unhandled_promise','request_error','operation_error'].includes(r.category) && Number.isFinite(Date.parse(r.time)) && typeof r.route === 'string' && /^\/[a-zA-Z0-9/_-]{0,80}$/.test(r.route)).slice(-100).map(r => ({time:new Date(r.time).toISOString(),route:r.route,category:r.category,...(typeof r.source === 'string' && /^\/[a-zA-Z0-9/_-]+\.m?js$/.test(r.source) ? {source:r.source} : {}),...(['request_error','operation_error'].includes(r.category)&&typeof r.code==='string'&&/^[a-z][a-z0-9_]{0,79}$/i.test(r.code)?{code:r.code}:{}),...(r.category==='request_error'&&Number.isInteger(r.httpStatus)&&r.httpStatus>=100&&r.httpStatus<=599?{httpStatus:r.httpStatus}:{}),...(Number.isSafeInteger(r.line) && r.line > 0 ? {line:r.line} : {}),...(Number.isSafeInteger(r.column) && r.column > 0 ? {column:r.column} : {})}));
}
/** @param {SupportIssue|null|undefined} value */
export function supportIssue(value){
 if(!value)return null;const issue={summary:String(value.summary??'').trim().slice(0,2000),steps:String(value.steps??'').trim().slice(0,4000)};
 if(/\bsk-[a-zA-Z0-9_-]{16,}|\bAIza[\w-]{25,}|\bBearer\s+[a-zA-Z0-9._-]{16,}|-----BEGIN (?:[A-Z ]*PRIVATE KEY)-----/i.test(issue.summary+'\n'+issue.steps))throw new Error('support_issue_secret');
 return issue.summary||issue.steps?issue:null;
}
/** @param {SupportInput} [options] */
export function supportReport({desktop = null, ui = null, errors = [], createdAt,issue=null,screenshots=[],delivery='separate'} = {}) {
  const safeDesktop = desktop && typeof desktop === 'object' ? Object.fromEntries(scalarKeys.filter(k => scalar(desktop[k])).map(k => [k,desktop[k]])) : null;
  // Nested legacy slots contain configuration metadata only; never arbitrary runtime objects.
  if (safeDesktop) for (const slot of /** @type {const} */ (['main','lightweight']))
    if (/** @type {LegacySlots} */ (desktop)[slot] && typeof /** @type {LegacySlots} */ (desktop)[slot] === 'object')
      safeDesktop[slot] = Object.fromEntries(['provider','providerName','strength','model','configured','connection','strategy'].filter(k => scalar(/** @type {LegacySlots} */ (desktop)[slot][k])).map(k => [k,/** @type {LegacySlots} */ (desktop)[slot][k]]));
  if(safeDesktop&&('provider' in safeDesktop||'model' in safeDesktop||safeDesktop.main))safeDesktop.aiMetadataScope='旧版桌面兼容配置';
  const images=(Array.isArray(screenshots)?screenshots:[]).slice(0,3).filter(s=>s&&['image/png','image/jpeg'].includes(s.type)&&Number.isSafeInteger(s.size)&&s.size>0&&s.size<=10000000).map((s,i)=>({name:'screenshot-'+(i+1)+(s.type==='image/png'?'.png':'.jpg'),type:s.type,size:s.size,delivery:delivery==='bundle'?'included_in_bundle':'attach_separately'}));
  return {format:/** @type {const} */ ('career-safe-support-v1'),createdAt:Number.isFinite(Date.parse(/** @type {string} */ (createdAt))) ? new Date(/** @type {string} */ (createdAt)).toISOString() : new Date().toISOString(),issue:supportIssue(issue),desktop:safeDesktop,...(delivery==='bundle'?{delivery:'bundle'}:{}),ui:ui ? {theme:ui.theme==='dark'?'dark':'white',colorMode:['light','dark','system'].includes(ui.colorMode)?ui.colorMode:'light',accent:['purple','blue','teal','custom'].includes(ui.accent)?ui.accent:'purple',fontSize:['compact','standard','large'].includes(ui.fontSize) ? ui.fontSize : 'compact',reduceMotion:ui.reduceMotion === true} : null,errors:safeErrors(errors),screenshots:images,privacy:'基础诊断不含密钥或业务原文；错误记录仅含最多100条界面错误类别、请求错误代码和模块位置，不是完整后台日志。手填问题按原文导出，请核对隐私。'+(delivery==='bundle'?'所选原图随排障包提供；没有自动上传。':'截图只列清单，不含图片，需自行另附；没有自动上传。')};
}
/** @param {unknown} input */
export function supportHandoffNote(input){const report=checkedSupportReport(input);if(report.format===TROUBLESHOOTING_FORMAT)return troubleshootingNote(report);return ['请根据我附上的排障文件'+(report.screenshots.length?'与截图':'')+'，帮助定位 RoleSlate 的问题。','', '问题：'+(report.issue?.summary||'请结合附件核对，问题描述未填写。'),'操作步骤：'+(report.issue?.steps||'未填写，请需要时向我确认。'),'资料时间：'+report.createdAt,'浏览器错误记录：'+report.errors.length+' 条。','截图：'+(report.screenshots.length?report.screenshots.length+(report.delivery==='bundle'?' 张，随排障包提供，位于 screenshots 目录；文件使用序号别名。':' 张，需另外附上已核对的原图；清单名为序号别名。'):'未选择，需要时我再提供。'),'','先区分观察证据与推测；资料不足时明确还需要哪些信息。','如有本项目访问与修改权限，先定位原因，再做最小修复，并用隔离数据验证。','保留现有用户资料、凭据和未提交改动；不要通过清空数据或重置配置恢复使用。','不要自动上传其他文件、调用收费服务或连接我的邮箱。'].join('\n');}
/** @param {unknown} input */
export function checkedSupportReport(input) {
  if (!input || !['career-safe-support-v1',TROUBLESHOOTING_FORMAT].includes(/** @type {{format:string}} */ (input).format) || JSON.stringify(input).length > 100000) throw new Error('invalid_support_report');
  return /** @type {{format:string}} */ (input).format===TROUBLESHOOTING_FORMAT?troubleshootingReport(/** @type {ReportInput} */ (input)):supportReport(/** @type {SupportInput} */ (input));
}
/** @param {unknown[]} errors @param {Environment} environment */
export function settingsLogFile(errors,environment,createdAt=new Date().toISOString()){
 const diagnosticLog=safeErrors(errors).map(row=>({...row,page:row.route}));
 const record=/** @type {Report & Required<Pick<Report,"diagnosticLog">>} */ (troubleshootingReport({diagnosticLog,environment,createdAt}));
 const lines=['求职工作台日志','导出时间：'+record.createdAt,'版本：'+(record.environment?.version??'未记录'),
  '运行平台：'+(record.environment?.platform??'web'),'','本机错误记录（'+record.diagnosticLog.length+'）'];
 for(const row of record.diagnosticLog){
  lines.push([row.time,pageLabels[row.page],row.category,row.code,row.httpStatus].filter(Boolean).join('  '));
 }
 const stamp=record.createdAt.replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
 return {name:'求职工作台日志-'+stamp+'.txt',text:lines.join('\r\n')+'\r\n',type:'text/plain;charset=utf-8'};
}

/** @param {unknown} input */
export function supportExportFile(input){
 const report=checkedSupportReport(input);
 if(report.format===TROUBLESHOOTING_FORMAT){
  if(report.kind==='agent')return {name:'career-agent-guide.txt',extension:'txt',type:'text/plain',text:troubleshootingNote(report)};
  return {name:'career-issue-report.json',extension:'json',type:'application/json',text:JSON.stringify(report,null,2)};
 }
 return {name:'career-safe-diagnostics.json',extension:'json',type:'application/json',text:JSON.stringify(report,null,2)};
}
