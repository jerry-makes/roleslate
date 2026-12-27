// @ts-check
// User-facing guide registry. Only actually implemented providers have guides.
export const commonApiGuide = [
  ['API 与费用', 'API Key 是连接凭证，不是聊天密码。BYOK 表示使用你自己的账户；API 费用由服务商收取，普通聊天会员不等于 API 额度。'],
  ['安全与隐私', '密钥仅以本机系统加密方式保存。相关经历与岗位内容会发送给所选服务商。'],
];
export const providerGuideRegistry = { deepseek: [
  ['注册并登录', '打开 DeepSeek 开放平台并登录。'],
  ['创建 API Key', '进入 API keys，点击“创建 API key”。及时复制并妥善保管，不要放在截图或公开文件中。'],
  ['检查余额与充值', '在开放平台的余额或充值入口查看额度，按需要充值。不是网页或 APP 普通聊天服务。'],
  ['返回 RoleSlate', '选择 DeepSeek → 标准 · 推荐，粘贴刚才复制的 Key。'],
  ['保存配置', '粘贴 API Key 并点击“保存配置”。应用会使用 Windows 本机加密保存，不会把密钥放进网页或日志。'],
  ['开始使用', '从公开招聘看板导入岗位，或手动粘贴 JD。查看发送内容和费用估算后，再通过 Windows 原生确认开始 AI 初筛；不会发送单独的连接测试请求。'],
] };
