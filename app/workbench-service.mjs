// @ts-check
/** @import { Stored, Workflow, FullSnapshot, Options } from '../ui/workbench-host.ts' */
import {createMailAccounts} from './mail-accounts.mjs';
import {createApprovalCheck,createTaskRunner} from './automation-runner.mjs';
import {createSummaryReader} from './automation-summary.mjs';
import {createMailStartup} from './mail-startup.mjs';
import {createWorkActivity} from './workbench-activity.mjs';
import {createScheduler} from './automation-scheduler.mjs';
import {createWorkQueries} from './workbench-queries.mjs';
import {createHash} from 'node:crypto';
import {prepareWorkAction} from './assistant-data.mjs';
import {localTaskResult} from './automation-tasks.mjs';
import {effectiveZone} from './public/automation-schedule.mjs';
import {createExecutor} from './automation-execution.mjs';
import {readImapMessages} from './mail-imap.mjs';
/** @param {string} s */
const hash=s=>createHash('sha256').update(s).digest('hex');
/** @type {Record<string,string>} */
export const WORKBENCH_ERRORS={automation_public_directory_unavailable:'本轮未能读取公开招聘目录，请稍后重试。',automation_public_query_unsupported:'公开目录支持简短岗位名称，也可以留空搜索。',mail_job_removed:'该岗位已移出我的岗位，请重新选择。',automation_scope_too_large:'新增岗位超过1000个。请缩小任务的城市、岗位方向或时间范围后再使用 AI 汇总。',mail_body_source_changed:'原邮件已移除或收件箱标识已变化，未替换缓存正文。请到原邮箱核对。',mail_body_unavailable:'暂时无法读取这封邮件的正文，已保留原缓存。请稍后重试或到原邮箱核对。',career_revision_conflict:'本轮安排已变化，请重新打开邮件后再确认。',mail_time_stale:'这封邮件早于已确认的新安排，未覆盖当前时间。',ai_configuration_changed:'当前模型或任务已经改变，请核对后重试。',ai_capability_required:'请在 AI 配置中测试当前模型的结构化输出能力。',ai_model_incompatible:'当前模型暂不可用，请前往 AI 配置检查。',ai_automation_not_ready:'当前模型暂不可用，请前往 AI 配置检查。',ai_automation_task_required:'任务的 AI 汇总设置已变更，请重新检查任务。',ai_model_required:'请前往 AI 配置选择当前模型。',ai_strength_required:'当前模型尚未配置强度，请添加强度后重新选择。',automation_confirmation_required:'任务已改为 AI 调用，请刷新后确认费用再运行。',ai_cancelled:'AI 请求已停止。',assistant_invalid_input:'请检查必填内容、时间和邮箱设置。',assistant_revision_conflict:'记录已更新，请重新打开后确认。',mail_account_required:'请先连接一个可用邮箱。',mail_reauthorize:'请重新保存此邮箱的授权码。',mail_encryption_unavailable:'本机安全存储不可用，未保存邮箱凭据。',mail_calendar_exists:'此邮件已经关联日程，请到日程中查看或编辑。',mail_sync_busy:'邮箱正在同步，请等待完成或停止。',automation_busy:'已有任务运行中，请等待完成或停止。',automation_collection_busy:'岗位池正在更新，请等本轮完成后再试。',mail_host_blocked:'仅支持公开互联网邮箱的加密 IMAP 连接。',mail_connection_failed:'连接失败。请核对IMAP开关、服务器、授权码和网络；仅支持授权码或应用密码，不支持OAuth专用账号。',mail_sync_failed:'同步未完成，已保存的邮件仍保留，可重试续传。',automation_failed:'执行未完成，请检查网络、来源或邮箱授权后手动重试。'};
const sqliteErrors={SQLITE_BUSY:'本地数据正在使用，未保存本次操作，请稍后重试。',SQLITE_FULL:'本地存储空间不足，未保存本次操作，请释放空间后重试。',SQLITE_READONLY:'本地数据暂时无法写入，请检查应用数据目录的写入权限后重试。'};
/** @param {{message:string,code?:string,failure?:{message?:string}}} e */
export const workbenchError=e=>e.failure?.message??WORKBENCH_ERRORS[e.message]??sqliteErrors[/** @type {keyof typeof sqliteErrors} */ (e.code)]??(e.message==='mail_invalid_email'?'请填写完整、有效的邮箱地址。':'操作未完成，已保存数据仍保留。');
/** @param {Options} options */
export function createWorkbenchService({store,vault,imapReader=/** @type {NonNullable<Options['imapReader']>} */ (readImapMessages),discovery,manualCollectionBusy=()=>false,publicJobSearch,now=Date.now,mailTimeouts={},aiModels}=/** @type {Options} */ ({})){
  /** @param {string} key @param {Workflow} [input] */
  const snapshot=(key,input)=>store.snapshotWorkflow?store.snapshotWorkflow(key,input):store.snapshot(key);
  const {mailFlights,connections,runs,activeFor,hasActiveWork,lane,blocked,mailboxBusy,
    stopMail,stopTask,abortAll}=createWorkActivity(manualCollectionBusy);
  const registered=/** @type {Set<string>} */ (new Set());let closed=false,suspended=false;
  /** @param {string} key @param {(d:Stored,state:unknown)=>void} fn @param {()=>void} [guard] */
  const edit=(key,fn,guard)=>store.editAssistantData(key,(d,s)=>{fn(d,s);d.revision++;return d;},guard);
  const {autoEnabled,currentDestination,connectionProgress,notificationSnapshot,historyPage,taskViews,view,mail,mailAssociation}=
    createWorkQueries({store,snapshot,aiModels,vault,activeFor,blocked,mailFlights,connections,now});

  const {refreshMailBody,pasteMail,syncMail,startSync,saveAccount,testAccount,removeAccount,setManualSyncLimit}=
    createMailAccounts({
      store,edit,now,hash,mailboxBusy,mailFlights,mailTimeouts,connections,vault,imapReader,
      closed:()=>closed,stopped:()=>closed||suspended
    });

  /** @param {FullSnapshot} s */
  function pending(s){
    return localTaskResult(s,'check_followups',{conditions:{reminderDays:7,staleDays:7}},now(),effectiveZone({timeZoneMode:'system'}));
  }
  const checkAI=createApprovalCheck(aiModels);
  const execute=createExecutor({now,store,snapshot,discovery,publicJobSearch,syncMail,checkAI,aiModels,edit});
  const {runTask,startTask}=createTaskRunner({
    store,edit,now,activeFor,manualCollectionBusy,blocked,lane,runs,autoEnabled,currentDestination,checkAI,
    stopped:()=>closed||suspended,graceFor:task=>graceFor(task),execute,workbenchError
  });
  const startMail=createMailStartup({store,vault,syncMail,stopped:()=>closed||suspended});
  const {graceFor,recover,tick,start,stopTimer}=createScheduler({
    store,edit,now,activeFor,blocked,lane,runs,connections,mailFlights,
    autoEnabled,currentDestination,registered,runTask,startMail,
    get closed(){return closed},
    get suspended(){return suspended}
  });
  function close(){closed=true;stopTimer();abortAll();}
  const summaryPage=createSummaryReader(store,snapshot);
  return {isUpdatingPool:/** @param {string} key */ key=>activeFor(key).some(r=>r.type==='update_jobs'),
    hasActiveWork,view,taskViews,notificationSnapshot,historyPage,summaryPage,mail,mailAssociation,pasteMail,refreshMailBody,connectionProgress,saveAccount,testAccount,removeAccount,setManualSyncLimit,syncMail,startSync,stopMail,pending,execute,runTask,startTask,recover,tick,start,close,
    async suspend(){suspended=true;abortAll();const deadline=Date.now()+5000;while(hasActiveWork()){if(Date.now()>deadline)throw Error('backup_busy');await new Promise(resolve=>setTimeout(resolve,10));}},
    async resume(){for(const key of registered)await recover(key);suspended=false;},
    /** @param {string} key */
    startCollection(key){
      return new Promise((resolve,reject)=>{
        runTask(key,null,{oneShot:'update_jobs',onStarted:()=>resolve({started:true})}).catch(reject);
      });
    },
    stopTask,
    prepare:prepareWorkAction,
    /** @param {string} key @param {unknown} input @param {()=>void} [guard] */
    async action(key,input,guard){return store.applyAssistantAction(key,input,guard,undefined,now);}};
}
