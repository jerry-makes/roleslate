// Official documentation and console links checked 2026-11-13; no live inference.
import {QIANWEN_BASE} from './ai-model-options.mjs';
export const providerGuides={
 deepseek:{name:'DeepSeek',baseUrl:'https://api.deepseek.com',console:'https://platform.deepseek.com/api_keys',docs:'https://api-docs.deepseek.com/',key:'登录 DeepSeek 开放平台，在 API keys 页面创建并复制密钥。',model:'选择账号可用的 DeepSeek 型号。网页聊天会员与 API 余额分开计算。',trouble:'认证失败时检查密钥是否完整。余额不足请到 DeepSeek 开放平台核对。'},
 openai:{name:'OpenAI',baseUrl:'https://api.openai.com/v1',console:'https://platform.openai.com/settings/organization/api-keys',docs:'https://developers.openai.com/api/reference/overview',key:'登录 API Platform，选择对应项目，在 API keys 中创建密钥。',model:'选择当前项目可访问的模型。API 权限与额度以项目为准。',trouble:'权限错误时核对项目、模型权限和 API 计费账户。协议可在高级设置切换。'},
 qianwen:{name:'千问 API',baseUrl:QIANWEN_BASE,console:'https://platform.qianwenai.com/home/api-keys',docs:'https://platform.qianwenai.com/docs/api-reference/preparation/api-key',key:'在千问 AI 平台创建 API Key。',model:'按量付费使用默认地址。Token Plan 使用套餐专属地址和密钥。',trouble:'核对千问 API Key、接口地址和模型权限。'},
 qwen:{name:'阿里云百炼',baseUrl:'https://dashscope.aliyuncs.com/compatible-mode/v1',console:'https://bailian.console.aliyun.com/cn-beijing/model/settings/api-key',docs:'https://help.aliyun.com/zh/model-studio/get-api-key/',key:'在百炼控制台选择地域和业务空间，再创建 API Key。此处默认北京地域。',model:'选择当前地域可用的模型。其他地域需在高级设置修改地址，密钥不能跨地域混用。',trouble:'认证失败先核对地域、业务空间和模型权限。不要混用 Coding Plan 专用密钥。'},
 zhipu:{name:'智谱（BigModel）',baseUrl:'https://open.bigmodel.cn/api/paas/v4',console:'https://bigmodel.cn/usercenter/proj-mgmt/apikeys',docs:'https://docs.bigmodel.cn/cn/guide/develop/openai/introduction',key:'登录 BigModel 开放平台，在 API Keys 管理页创建并复制密钥。',model:'选择账号可用的模型。使用其 OpenAI 兼容接口，不填写聊天网页地址。',trouble:'检查模型权限和密钥，再按需测试对应能力。'},
 gemini:{name:'Google Gemini',baseUrl:'https://generativelanguage.googleapis.com/v1beta/openai',console:'https://aistudio.google.com/apikey',docs:'https://ai.google.dev/gemini-api/docs/openai',key:'在 Google AI Studio 创建 Gemini API Key，确认项目和 API 可用地域。',model:'使用 Gemini 的 OpenAI 兼容接口。AI Studio Key 与 Vertex AI 凭据不同，不能混用。',trouble:'检查项目权限、地域和配额。网页订阅不代表 API 授权。'},
 kimi:{name:'月之暗面（Kimi）',baseUrl:'https://api.moonshot.cn/v1',console:'https://platform.moonshot.cn/console/api-keys',docs:'https://platform.moonshot.cn/docs/guide/use-reasoning-effort',key:'在 Kimi 开放平台创建 API Key。此处预设中国站 API。',model:'选择 Kimi K3 系列型号。国际站需在地址与协议中改用 api.moonshot.ai/v1，并使用对应站点密钥。',trouble:'核对站点、模型权限及 API 余额。Kimi Code 专用凭据不能作为开放平台密钥使用。'},
 minimax:{name:'MiniMax',baseUrl:'https://api.minimax.cn/v1',console:'https://platform.minimax.cn/user-center/basic-information/interface-key',docs:'https://platform.minimax.cn/docs/api-reference/text-openai-api',key:'在 MiniMax 开放平台创建 API Key。此处预设中国站 API。',model:'通过 OpenAI 兼容接口选择 M3 系列。国际站需改用 api.minimax.io/v1 及对应站点密钥。',trouble:'核对账户、站点和模型权限。订阅专用密钥与普通 API 计费凭据可能不同。'},
 custom:{name:'自定义兼容接口',baseUrl:'',key:'从所选服务商取得 API 密钥，核对服务主体与数据接收地址。',model:'按服务商文档填写完整 Base URL、模型 ID 和支持的接口协议。',trouble:'404 先检查地址和协议。认证失败检查密钥。请确认接收资料的地址。'}
};
export function connectionGuide({node,surface,select}){
 function guideLinks(parent,guide,tutorial=false){
  const links=node(parent,'div',undefined,'ai-config-actions');
  for(const [label,url]of [[tutorial?'打开 API 控制台':'API 控制台',guide.console],[tutorial?'查看官方文档':'官方文档',guide.docs]]){
   if(!url)continue;
   const a=node(links,'a',label,'workbench-text-link');
   a.href=url;a.target='_blank';a.rel='noopener noreferrer';
  }
  if(!links.childElementCount)links.remove();
 }
 function providerHelp(parent,provider,editing){
  const guide=providerGuides[provider]??providerGuides.custom;
  parent.replaceChildren();node(parent,'summary','配置说明');
  guideLinks(parent,guide);
  for(const text of [guide.key,guide.model,guide.trouble,
   '请只在 API Key 框填写密钥。密钥在本机加密保存，编辑时留空可沿用原密钥。',
   editing?'此处只更新这条连接。要使用其他账号，请点「添加连接」。保存不运行能力测试。':'不选模型时只保存连接。选好模型后保存会立即启用。保存不运行能力测试。'])node(parent,'p',text);
 }
 function showGuide(provider='deepseek'){
  const {fields,open}=surface('AI 配置教程');
  const options=Object.entries(providerGuides).map(([id,g])=>[id,g.name]);
  const service=select(fields,'服务商','tutorialProvider',options,providerGuides[provider]?provider:'custom');
  const steps=node(fields,'div',undefined,'ai-config-tutorial');
  function paint(){
   const guide=providerGuides[service.value];
   steps.replaceChildren();
   function step(title,...lines){
    const section=node(steps,'section',undefined,'ai-config-tutorial-step');
    node(section,'h3',title);
    for(const text of lines)node(section,'p',text);
    return section;
   }
   const first=step('1. 获取 '+guide.name+' 的 API Key',guide.key);
   guideLinks(first,guide,true);
   node(first,'p','密钥只填在本机的 API Key 框内，请勿发送到聊天或截图中。');
   step('2. 添加连接','在「服务连接」点「添加连接」，选择服务商并粘贴密钥。可直接保存连接，不会切换当前模型。','如需自定义接口地址或接入协议，展开「高级设置」。已有连接可点「编辑连接」更新密钥。');
   step('3. 选择模型并保存','打开「当前模型」，选择服务商，再选型号和可用强度，点「保存」启用。下方列表用于管理连接。添加连接时也可以选好模型，一次保存并启用。',guide.model);
   step('4. 按需排查',guide.trouble,'已保存连接后，选好模型和强度就能点「测试能力」，无需先启用。测试只发送固定内容，可能计入服务商用量。');
  }
  service.onchange=paint;paint();open();
 }
 return {providerHelp,showGuide};
}
