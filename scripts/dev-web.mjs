// Web-only development entry: no Electron imports, credentials or packaged data.
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createAppServer } from '../app/server.mjs';
import { createProfileStore } from '../app/profile-store.mjs';
import { configurationView } from '../app/configuration-view.mjs';
import { aiProviderConfig } from '../app/app-settings.mjs';
import { resolveWebDevIsolation, isolationGuard } from './web-dev-isolation.mjs';
import { createProductGovernanceFactory } from '../app/ai-governance/product.mjs';
import { createAccountingCatalog } from '../app/ai-governance/accounting.mjs';

export const WEB_DEV_DATA = fileURLToPath(new URL('../.local/web-dev/data/', import.meta.url));
// Public development access code, not a credential; valid only on this loopback server.
export const WEB_DEV_ACCESS = 'web-dev-local-only';
export async function startWebDev({ port = Number(process.env.WEB_DEV_PORT ?? 4173), env = process.env } = {}) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid WEB_DEV_PORT');
  const isolation = resolveWebDevIsolation(env);
  // Old authorization env/files never unlock the new product governance path.
  const governanceFactory = isolation?.userTriggeredLightweightTasks ? createProductGovernanceFactory({
    root:isolation.root,catalog:createAccountingCatalog(),allowDeniedTasks:true,
  }) : undefined;
  const server = createAppServer({
    profileStore: createProfileStore(isolation?.root ?? WEB_DEV_DATA),
    ...(isolation ? { requestGuard: isolationGuard(isolation.root, isolation.userTriggeredLightweightTasks), configurationEnv: {},
      ...(governanceFactory ? {governanceFactory,screeningOptions:{resolveProvider:async()=>{throw Error('isolated_lightweight_not_authorized');}}} : {}),
      semanticOptions: { provider: aiProviderConfig({}), getApiKey: () => undefined,
        fetchImpl: async () => { throw Error('isolated_provider_disabled'); } } } : {}),
    betaConfig: { accessCode: WEB_DEV_ACCESS, ttlSeconds: 3600, windowSeconds: 3600, maxRequests: 20, allowInsecureLocalhost: true },
    configurationStatus: () => ({ ...configurationView(isolation ? {} : env), desktop: false, development: true,
      ...(isolation ? { isolation, configured: false } : {}),
      runtime: isolation ? (isolation.userTriggeredLightweightTasks ?
        '隔离测试 · 用户主动初筛任务已开放；真实调用仍需独立授权与预算核验。' :
        '隔离测试 · AI 与外部发现禁用；仅使用专用测试数据。') : 'Web Dev · 独立测试数据；AI 使用服务端 .env，不读取桌面凭证。DeepSeek Gate 2 v1.3 FAIL。' }),
  });
  server.webDevDataRoot = isolation?.root ?? WEB_DEV_DATA;
  await new Promise((done, fail) => { server.once('error', fail); server.listen(port, '127.0.0.1', done); });
  return server;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const server = await startWebDev();
    console.log(`Web Dev: http://127.0.0.1:${server.address().port}`);
    console.log(`Independent test data: ${server.webDevDataRoot}`);
    console.log(`Development-only access code: ${WEB_DEV_ACCESS}`);
    if (process.env.WEB_DEV_ISOLATED === 'true') console.log('ISOLATED: MAIN, resume extraction, autonomous AI and external discovery disabled. User LIGHTWEIGHT tasks require opt-in; live calls require separate authorization and budget gates.');
    console.log('Desktop secure credentials and native backup/restore are unavailable. No AI request runs at startup.');
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { server.close(); server.closeAllConnections(); });
  } catch { console.error('Web Dev failed to start; check WEB_DEV_PORT, isolation configuration and directory safety.'); process.exitCode = 1; }
}
