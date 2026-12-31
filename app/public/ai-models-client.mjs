// @ts-check
/**
 * @typedef {Parameters<typeof import('./appearance-page.mjs').mountModelConfiguration>[1]} Screen
 * @typedef {{model:{id:string,localSimulation?:boolean},configurationSignature:string,consentGeneration?:number|string|null}} Description
 * @typedef {{currentModelId?:string,onModelChoice?:Screen['onModelChoice']}} Selection
 * @typedef {(url:string,request:{action:'describe',feature:string,id?:string,materialsScope?:string})=>Promise<Description>} Describe
 */
import {providerGuides} from './ai-provider-guide.mjs';
import {modelPool,sameName,modelTitle} from './ai-model-pool.mjs';
import {pageState} from './session-navigation.mjs';
import {tutorialPreview} from './product-tour-topics.mjs';
import {beginRegionRead} from './read-state.mjs';
import {removeSurface,reducedSurfaceMotion} from './surface-motion.mjs';
import {showResultToast,protectNavigation,pagerAtListEnd,closeIcon,confirmAction,emptyState} from './ui-surfaces.mjs';
import {QIANWEN_PLAN,modelSupport,effortLabel,effectiveEffort,allowedModelChoice,workbenchModel,pickerSuggestions,balanceRoute,billingConsole} from './ai-model-options.mjs';
const endpoint='/api/profile/ai-models';

/** @type {Record<string,string>} */
const messages={
  ai_qianwen_binding:'千问 API、Token Plan 和百炼需分别添加连接。',
  ai_qianwen_endpoint:'请使用千问 API 的按量或 Token Plan 专属地址和对应密钥。',
  ai_test_only_local:'此测试档案只使用本地模拟模型，不连接外部服务。',
  ai_model_incompatible:'此模型不支持工作台的文本生成，请选择其他型号。',
  ai_preview_expired:'目录已过期，请刷新模型后保存。',
  ai_model_wrong_connection:'此模型不属于所选连接，请核对型号。',
  ai_provider_key_required:'更换服务商需填写对应 API Key；原密钥不会跨服务商沿用。',
  ai_effort_unsupported:'此型号、地址或协议不支持所选推理设置，请在当前模型下选择可用项。',
  ai_tools_unsupported:'此模型不能调用工具。普通对话仍可使用，读取工作台资料需切换到支持工具的模型。',
  ai_tools_protocol_required:'此型号调用工具需要 Responses 协议。',
  ai_feature_assignment_removed:'所有功能共用当前模型，请在服务连接中选择。',
  ai_connection_in_use:'此连接仍被模型使用，请重新打开服务商后删除。',
  ai_connection_required:'请选择有效服务商。',
  ai_key_required:'系统密钥不可用，请重新保存 API Key。',
  ai_configuration_changed:'模型或计划已改变，请核对后重试。',
  ai_automation_not_ready:'请前往 AI 配置检查当前模型。',
  ai_encryption_unavailable:'当前系统无法安全保存密钥，请在桌面应用中配置。',
  ai_invalid_url:'请输入无账号、查询参数的 HTTPS Base URL。',
  ai_model_required:'请在当前模型中选择可用的型号。',
  ai_strength_required:'请在当前模型中选择可用的强度并保存。',
  ai_test_confirmation_required:'请确认后开始能力测试。',
  ai_auth_failed:'认证失败，请检查 API Key。',
  ai_balance_insufficient:'提供商账户余额不足。',
  ai_rate_limited:'请求受限，请稍后重试。',
  ai_network_failed:'连接失败，请检查网络和 Base URL。',
  ai_capability_required:'该模型尚未通过所需能力测试。',
  ai_revision_conflict:'AI 配置已更新。本次修改未保存，请先核对最新设置。',
  ai_busy:'已有请求正在处理，请稍后重试。',
  ai_cancelled:'请求已停止。',
  ai_invalid_settings:'请填写完整配置。',
  ai_capability_failed:'未完成能力验证，请查看测试结果。',
  ai_invalid_response:'服务商返回的结果不符合本次测试要求。',
  ai_provider_failed:'服务商未接受请求，请查看测试结果或稍后重试。',
  ai_balance_auth_failed:'余额认证失败，请在服务连接检查 API Key。',
  ai_balance_forbidden:'余额访问被服务商拒绝，请核对账号权限或访问限制。',
  ai_balance_payment_required:'服务商报告账户计费受限，请到官方控制台核对。',
  ai_balance_endpoint_unavailable:'官方余额接口当前不可用，请稍后重试或到控制台查看。',
  ai_balance_request_invalid:'工作台未能构造余额请求，请打开官方账单查看。',
  ai_balance_timeout:'余额查询超时，请稍后重试。',
  ai_balance_network_failed:'无法连接余额服务，请检查网络后重试。',
  ai_balance_service_unavailable:'服务商余额服务暂时异常，请稍后重试。',
  ai_balance_invalid_response:'服务商未返回有效的余额数据，请稍后重试。',
  ai_balance_unavailable:'无法获取官方余额，请稍后重试。'
};
/** @param {unknown} e */
export const aiError=e=>messages[/** @type {{message:string}} */(e).message]??'操作未完成，请稍后重试。';
// The requested action starts the operation. Validate the exact recipient
// again when dispatching, including preloaded previews and cancel/replace.
/**
 * @param {Describe} api @param {string} feature @param {string|undefined} id
 * @param {AbortSignal|null|undefined} signal
 * @param {{description?:Description,materialsScope?:string}} [options]
 */
export async function bindAIRequest(api,feature,id,signal,{description,materialsScope}={}){
  signal?.throwIfAborted();
  const info=description??await api(endpoint,{action:'describe',feature,id,materialsScope});
  signal?.throwIfAborted();
  if(!info.model.localSimulation){
    const latest=await api(endpoint,{action:'describe',feature,id:info.model.id,materialsScope});
    signal?.throwIfAborted();
    if(latest.model.id!==info.model.id||latest.configurationSignature!==info.configurationSignature||
       latest.consentGeneration!==info.consentGeneration)throw Error('ai_configuration_changed');
  }
  return info.configurationSignature;
}
/** @param {HTMLElement} root @param {Screen['api']} api @param {Selection} [options] */
export async function renderAIModels(root,api,{currentModelId,onModelChoice=null}={}){
 // Request binding is also used without a renderer. Load the tour's React
 // components only alongside the configuration screen that consumes them.
 const [, {mountModelConfiguration}, {updateTourInventory}]=await Promise.all([
   aiStyles(),import('./appearance-page.mjs'),import('./product-tour-examples.mjs')
 ]);
 await mountModelConfiguration(root,{
  api,endpoint,currentModelId,onModelChoice,providerGuides,modelPool,sameName,modelTitle,
  pageState,updateTourInventory,tutorialPreview:()=>tutorialPreview,beginRegionRead,reducedSurfaceMotion,
  showResultToast,protectNavigation,pagerAtListEnd,confirmAction,emptyState,aiError,closeIcon,removeSurface,
  QIANWEN_PLAN,modelSupport,effortLabel,effectiveEffort,allowedModelChoice,workbenchModel,
  pickerSuggestions,balanceRoute,billingConsole,asset:()=>import('./appearance-page.mjs')
 });
}

/** @type {Promise<void|Event>|null|undefined} */
let aiStyleReady;
function aiStyles(){
  if(aiStyleReady)return aiStyleReady;
  aiStyleReady=new Promise((resolve,reject)=>{
    let link=/** @type {HTMLLinkElement|null} */(document.querySelector('link[href="/ai-models.css"]'));
    if(link?.sheet){resolve();return;}
    if(!link){
      link=document.createElement('link');
      link.rel='stylesheet';link.href='/ai-models.css';
      document.head.insertBefore(link,document.querySelector('link[href="/unified-surfaces.css"]'));
    }
    link.addEventListener('load',resolve,{once:true});
    link.addEventListener('error',()=>{
      aiStyleReady=null;reject(Error('ai_styles_unavailable'));
    },{once:true});
  });
  return aiStyleReady;
}
