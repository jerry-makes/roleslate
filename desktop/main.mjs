import packageMetadata from '../package.json' with {type:'json'};
import {createSettingsLogFiles} from './settings-log-files.mjs';
import {desktopBehavior} from './system-behavior.mjs';
import {assistantDocumentFiles} from './assistant-document-files.mjs';
import {openRoadmapPractice} from './roadmap-practice.mjs';
import {chapterForPath} from '../app/public/roadmap-steps.mjs';
import {createTutorialPreferences} from './tutorials.mjs';
import {windowPlacementStore,startupBounds,normalMinimum,followWorkArea} from './window-placement.mjs';
import {createPresentationStore,validatePresentation,windowThemeColor} from './presentation.mjs';
import {buildSupportBundle} from '../app/public/support-bundle.mjs';
import {checkedSupportReport,supportHandoffNote,supportExportFile} from '../app/public/support-diagnostics.mjs';
import {dialogCopy} from '../app/public/dialog-copy.mjs';
import { app, BrowserWindow, safeStorage, ipcMain, shell, dialog, clipboard, session, powerMonitor, powerSaveBlocker, screen, nativeTheme, Tray, Menu, nativeImage, net } from 'electron';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes,createHash } from 'node:crypto';
import { writeFile, mkdir, readFile, stat } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import {createUpdatePolicy} from './update-policy.mjs';
import { automaticNsisArguments, createDesktopUpdates, createUpdateHandoff } from './desktop-updates.mjs';
import { createAppServer } from '../app/server.mjs';
import { createProfileStore } from '../app/profile-store.mjs';
import { createJobRadarSnapshotAdapter, createJobRadarSnapshotLoader } from '../app/jobradar-snapshot.mjs';
import { atomicJson,prepareDirectories,readJson } from './settings.mjs';
import {loadLocalJobIndex} from '../app/job-index-catalog.mjs';
import {approvedEndpoint} from '../app/job-index-adapter.mjs';
import {installDistributedSources} from './distributed-sources.mjs';
import { createDesktopRuntime } from './runtime.mjs';
import {createMailVault} from './mail-vault.mjs';
import {createJobSessionVault} from './job-session-vault.mjs';
import { resolvePreset } from './providers.mjs';
import { createMetadataLogger } from './logging.mjs';
import { createBackupService, BACKUP_EXTENSION } from './backup.mjs';
import { windowPreferences, desktopCsp, requestAllowed, trustedSender, externalUrl } from './security.mjs';
import { createLocalDesktopBootstrap } from './pilot-bootstrap.mjs';
import { createConsentPlanResolver } from '../app/job-screening.mjs';
import { createBudgetConfiguration,loadBudgetConfiguration } from './budget-config.mjs';
import { createBudgetEvidenceLoader } from './budget-evidence.mjs';
import { createMvpBudgetConfiguration,estimateDeepSeekUsageCnyNano } from './mvp-budget.mjs';
import {pilotPreparationRequestAllowed,pilotPreparationIpcAllowed} from './pilot-local-live-preparation.mjs';
import {assertIsolatedRoot} from '../scripts/web-dev-isolation.mjs';
import {createPilotExecutionProposal,createPilotExecutionReview,pilotExecutionIpcAllowed} from './pilot-execution.mjs';
import {pilotLiveRequestAllowed,pilotLiveCredentialActionAllowed} from './pilot-live-execution.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export async function startDesktop({ fetchImpl, userDataPath, fileDialogs = dialog, restartAfterRestore, discoverySourceOptions, screeningOptions,
  aiEnvironment=process.env,governanceOptions={},pilotPreparationOnly=false,pilotExecutionOnly=false,
  pilotSessionReused=false,budgetMaterialsPresent=false,pilotLiveExecutionOnly=false,showWindow=true,acceptance,isolatedFixtures } = {}) {
  if((acceptance&&isolatedFixtures)||acceptance?.modelRuntime)throw Error('acceptance_mode_conflict');
  // Fixtures swap data and service transports, not the product edition or tutorial.
  const simulation=isolatedFixtures??acceptance;
  // Keep the launcher identity independent of the user-facing window title.
  const displayTitle = simulation?.title ?? 'RoleSlate 求职工作台';
  if(pilotPreparationOnly&&pilotExecutionOnly)throw Error('pilot_mode_conflict');
  if(pilotLiveExecutionOnly&&!pilotExecutionOnly)throw Error('pilot_mode_conflict');
  if((pilotSessionReused||budgetMaterialsPresent)&&!pilotExecutionOnly)throw Error('pilot_mode_conflict');
  if(!showWindow||simulation)assertIsolatedRoot(userDataPath,isolatedFixtures?.profileParent);
  if(simulation&&(app.isPackaged||pilotPreparationOnly||pilotExecutionOnly||typeof fetchImpl!=='function'))throw Error('acceptance_mode_conflict');
  if(simulation){app.setName(simulation.title);if(process.platform==='win32')app.setAppUserModelId(simulation.appId??'local.career.workbench.acceptance');}
  if(pilotPreparationOnly||pilotExecutionOnly){
    assertIsolatedRoot(userDataPath);
    if(aiEnvironment.AI_MODE!=='local'||typeof fetchImpl!=='function')throw Error('pilot_preparation_invalid');
  }
  // A normal desktop install is BYOK/local by default. Mock remains available
  // when explicitly selected (for development); Pilot entries keep their own mode.
  const effectiveAiEnvironment=pilotPreparationOnly||pilotExecutionOnly?aiEnvironment:
    {...aiEnvironment,AI_MODE:aiEnvironment.AI_MODE??'local'};
  let window, server, origin, ai, practice, practiceOpening, practiceReturn, practiceReturning=false, stopping = false, errorCategory = null, logEvent = () => {};
  let maintenance = false, requests = 0, runtimeOperations = 0, backupOperation = false,workbenchRuntime;
  app.on('second-instance', () => { if (window && showWindow) { if (window.isMinimized()) window.restore(); window.show(); window.focus(); } });
  if (userDataPath) app.setPath('userData', userDataPath);
  else if (!app.isPackaged) app.setPath('userData', join(app.getPath('appData'), 'CareerWorkbench-desktop-dev'));
  if (!app.requestSingleInstanceLock()) { app.quit(); return; }
  await app.whenReady();
  simulation?.isolateNetwork();
  try {
    const directories = await prepareDirectories(app.getPath('userData'));
    const licensedPublicBoards=pilotPreparationOnly||pilotExecutionOnly?undefined:
      await readJson(join(directories.settings,'licensed-public-boards.json'),null).catch(()=>null);
    const settingsLogs=createSettingsLogFiles({directory:()=>generatedFiles.preference(),version:packageMetadata.version,
      platform:process.platform,showInFolder:file=>shell.showItemInFolder(file)});
    const presentation = await createPresentationStore(directories.settings);
    let appearance=presentation.initial;
    nativeTheme.themeSource=appearance.colorMode;
    const paintFrame=()=>{if(window&&!window.isDestroyed())window.setBackgroundColor(windowThemeColor(appearance,nativeTheme.shouldUseDarkColors));};
    const placement = await windowPlacementStore(directories.settings);
    const system=await desktopBehavior({
      directory:directories.settings,power:powerSaveBlocker,window:()=>window,quit:()=>app.quit(),
      otherWork:()=>backupOperation||runtimeOperations>0||!!workbenchRuntime?.hasActiveWork(),
      report:event=>logEvent({event}),
      ask:async options=>{
        const spec={type:'question',noLink:true,...options};
        return (await (window?.isVisible()?fileDialogs.showMessageBox(window,spec):fileDialogs.showMessageBox(spec))).response;
      },
      makeTray:(restore,exit)=>{
        const image=nativeImage.createFromPath(join(here,'assets','icon.png'));
        if(image.isEmpty())throw Error('tray_icon_unavailable');
        const tray=new Tray(image);
        try{
          tray.setToolTip(displayTitle);tray.on('click',restore);
          tray.setContextMenu(Menu.buildFromTemplate([{label:'打开 '+displayTitle,click:restore},{type:'separator'},{label:'退出',click:exit}]));
          return tray;
        }catch(error){tray.destroy();throw error;}
      }
    });
    const tours = await createTutorialPreferences(directories.settings,{persist:!acceptance});
    const roadmapTutorial=!acceptance&&!pilotPreparationOnly&&!pilotExecutionOnly;
    const roadmapSeenFile=join(directories.settings,'roadmap-seen-v1.json');
    let roadmapSeen=false;
    if(roadmapTutorial){
      const recorded=await readJson(roadmapSeenFile,null).catch(()=>null);
      // Existing installs keep their startup route and can open the new tutorial manually.
      const existing=tours.initial.length>0||await stat(join(directories.settings,'runtime.json')).then(()=>true,()=>false);
      roadmapSeen=typeof recorded==='boolean'?recorded:existing;
      if(typeof recorded!=='boolean')await atomicJson(roadmapSeenFile,roadmapSeen).catch(()=>{});
    }
    const roadmapPracticeAvailable=roadmapTutorial;
    logEvent = createMetadataLogger(directories.logs); logEvent({ event: 'app_startup' });
    const runtime = await createDesktopRuntime({ directories, safeStorage, fetchImpl });
    const store = createProfileStore(directories.data,{onIntegrityCheck:state=>logEvent({event:'job_storage_integrity',state})});
    let pilotFixture,pilotQuery,pilotSnapshot,pilotExecution;
    if(pilotPreparationOnly||pilotExecutionOnly){
      const {loadPilotSynthetic,PILOT_FIXTURE_ID}=await import('./pilot-synthetic-preparation.mjs');
      pilotFixture=await loadPilotSynthetic({root:userDataPath,store,key:runtime.profileKey,
        fixtureId:PILOT_FIXTURE_ID,reuse:pilotExecutionOnly&&pilotSessionReused});
    }
    let consentPreview;
    const providerMetadata=async()=>{
        const preferences=runtime.preferences();
        if(preferences.lightweight.strategy==='disabled')throw Error('lightweight_disabled');
        const selected=preferences.lightweight.strategy==='follow_main'?preferences.main:preferences.lightweight;
        return resolvePreset(selected.provider,selected.strength);
      };
    const budgetPath=join(directories.settings,'ai-budget-config.json');
    const evidenceLoader=createBudgetEvidenceLoader({confirmNative:async review=>fileDialogs.showMessageBox({
      type:'warning',title:dialogCopy('P135').title,message:dialogCopy('P135').message,
      detail:`${review.binding.provider} / ${review.binding.model} / ${review.binding.modelRevision}\n价格版本：${review.binding.pricingVersion}；meter：${review.binding.meterVersion}\n地址：${review.binding.endpoint}\n核验时间：${review.verification.verifiedAt}\n${review.evidence.map(e=>`${e.kind}：${e.sourceUrl}\n摘要：${e.contentHash}\n${JSON.stringify(e.kind==='meter'?{methodDescription:e.data.methodDescription,unmeasuredOverhead:e.data.unmeasuredOverhead,requests:e.data.requests}:e.data)}`).join('\n')}\n请先自行核对官方资料。离线文件及摘要不能证明官方真实性，Token 为估算而非严格上界。\n本次只认可预算证据，不创建调用授权、不接受收费风险、不发送数据。重启后须重新核验。`,
      buttons:dialogCopy('P135').buttons,defaultId:0,cancelId:0,noLink:true})});
    const readBudget=async(allowReview=false)=>{
      const options={metadata:await providerMetadata(),trustedEvidence:governanceOptions.trustedBudgetEvidence??[]};
      if(governanceOptions.budgetConfig)return createBudgetConfiguration(governanceOptions.budgetConfig,options);
      if(governanceOptions.trustedBudgetEvidence)return loadBudgetConfiguration(budgetPath,options);
      if(!pilotPreparationOnly&&!pilotExecutionOnly)return createMvpBudgetConfiguration({metadata:options.metadata,
        limits:runtime.preferences().aiUsage});
      return evidenceLoader.load({directory:directories.settings,metadata:options.metadata,allowReview});
    };
    let budgetBundle,budgetError=false,pilotBudgetFailure;
    if(effectiveAiEnvironment.AI_MODE==='local'){
      try{budgetBundle=await readBudget(true);}catch(error){budgetError=true;if(pilotExecutionOnly)pilotBudgetFailure=error.message;}
    }
    const resolveConsentPlan=createConsentPlanResolver({root:directories.data,policy:()=>budgetError?null:(budgetBundle?.policy??governanceOptions.consentPlanPolicy),
      readPreview:(input,metadata)=>{if(!consentPreview)throw Error('consent_preview_unavailable');return consentPreview.plan(input,metadata);},providerMetadata});
    ai=createLocalDesktopBootstrap({...governanceOptions,catalog:budgetBundle?.catalog??governanceOptions.catalog,root:directories.data,
      consentOptions:{verifyConfiguration:async expectedHash=>{
        if(budgetError)return false;
        if(!budgetBundle)return true;
        return (await readBudget())?.configurationHash===expectedHash;
      },resolvePlan:async input=>{
        if(budgetError)throw Error('budget_config_unavailable');
        if(budgetBundle)budgetBundle=await readBudget();
        const plan=await resolveConsentPlan(input);
        if(pilotExecutionOnly){
          if(input.runId!==pilotSnapshot?.preview.runId)throw Error('pilot_execution_preview_denied');
          createPilotExecutionProposal({snapshot:pilotSnapshot,plan,bundle:budgetBundle});
        }
        return plan;
      },confirmNative:async snapshot=>{
        if(!window||window.isDestroyed()||maintenance)throw Error('consent_window_unavailable');
        const amount=nano=>`${(Number(BigInt(nano))/1e9).toFixed(6)} ${snapshot.currency}`;
        const risk=snapshot.mode==='BOUNDED_RISK'?'费用为有限风险估算，可能超过估算和预留；客户端目标不是服务商扣费上限。':'仅在当前费用上界证据满足门禁时执行；客户端预算不是服务商扣费上限。';
        return fileDialogs.showMessageBox(window,{type:'warning',title:dialogCopy('P134').title,
          message:dialogCopy('P134').message+`\n最多发送 ${snapshot.maxRequests} 次请求。`,
          detail:`地址：${snapshot.endpoint}\n模式：${snapshot.mode}\n单次预算：${amount(snapshot.budgets.request.limitNano)}；批次预算：${amount(snapshot.budgets.batch.limitNano)}\n各请求估算：${snapshot.quotes.map(q=>amount(q.estimateNano??q.boundNano)).join('、')}\n各请求预留（含风险余量）：${snapshot.quotes.map(q=>amount(q.reserveNano)).join('、')}\n风险接受：尚未确认；仅点击本次确认后生效。\n停止条件：${snapshot.stopConditions.join('、')}\n${risk}\n并发：1；自动重试：0。\n数据范围：${snapshot.dataFields.join('、')}\n${snapshot.promptSummary}\n输出结构：${snapshot.schemaSummary}\n输入版本：${snapshot.bindings.map(b=>`${b.sampleId}: ${b.inputHash}`).join('；')}\n授权到期：${new Date(snapshot.expiresAt).toISOString()}\n本地留存至：${snapshot.retention.until}；保留完整响应：${snapshot.retention.rawResponse?'是':'否'}\n留存目录：${snapshot.retention.directory}\n撤销或输入变化后停止新的发送；已发出的第三方请求无法撤回。`,
          buttons:dialogCopy('P134').buttons,defaultId:0,cancelId:0,noLink:true});
      }},
      instanceId:createHash('sha256').update(runtime.profileKey).digest('hex'),env:effectiveAiEnvironment,runtime,networkStub:fetchImpl,fetchImpl});
    const generatedFiles=assistantDocumentFiles({store,key:runtime.profileKey,documents:simulation?join(userDataPath,'exports'):app.getPath('documents'),parent:()=>window,dialogs:fileDialogs,showInFolder:file=>shell.showItemInFolder(file)});
    const backup = await createBackupService({ store, runtime, directory: join(app.getPath('userData'), 'backups'), appVersion: packageMetadata.version });
    await backup.startup({backgroundReadyIntegrity:true});
    if(app.isPackaged&&!acceptance&&!pilotPreparationOnly&&!pilotExecutionOnly){
      await installDistributedSources({store,key:runtime.profileKey,settingsDirectory:directories.settings,
        file:join(process.resourcesPath,'distributed-job-sources.json')}).catch(()=>logEvent({event:'distributed_job_sources_failed'}));
    }
    const maintain = async action => {
      if (maintenance) throw new Error('backup_busy');
      maintenance = true;
      try {
        await workbenchRuntime?.suspend();
        // Existing HTTP mutations finish first; new ones cannot enter while the snapshot is captured.
        const deadline = Date.now() + 5000;
        while (requests > 0 || runtimeOperations > 0) { if (Date.now() > deadline) throw new Error('backup_busy'); await new Promise(res => setTimeout(res, 20)); }
        return await action();
      } catch (error) {
        if (error.message === 'restore_rollback_required') {
          errorCategory = 'restore_recovery_required';
          // Do not let this process serve hybrid data. Startup retries durable rollback.
          server?.close(); server?.closeAllConnections();
        }
        throw error;
      } finally { maintenance = errorCategory === 'restore_recovery_required';if(!maintenance)workbenchRuntime?.resume(); }
    };
    const token = randomBytes(32).toString('base64url');
    const betaCode = randomBytes(32).toString('base64url');
    const betaConfig={accessCode:betaCode,ttlSeconds:3600,windowSeconds:60,maxRequests:30,allowInsecureLocalhost:true};
    await mkdir(join(directories.credentials,'ai-models'),{recursive:true,mode:0o700});
    const jobRadar=pilotPreparationOnly||pilotExecutionOnly?undefined:createJobRadarSnapshotAdapter({
      load:createJobRadarSnapshotLoader({directory:join(store.sourceCacheDirectory,'jobradar')})});
    const isolatedSession = session.fromPartition('desktop-workbench');
    const mailVault=createMailVault({directory:directories.credentials,safeStorage});
    const modelVault=simulation?.modelRuntime?undefined:createMailVault({directory:join(directories.credentials,'ai-models'),safeStorage});
    const acceptanceModel=await simulation?.modelRuntime?.({store,key:runtime.profileKey});
    if(simulation)await simulation.seed({store:acceptanceModel?.store??store,key:runtime.profileKey,directories,mailVault,modelVault});
    // Optional operator-managed data stays outside the package and user records.
    const indexDirectory=!simulation&&!pilotPreparationOnly&&!pilotExecutionOnly?directories.settings:null;
    const jobIndex=!practice&&indexDirectory
      ?await loadLocalJobIndex(join(indexDirectory,'job-index-catalog.json'),(url,options)=>{
        if(url!==approvedEndpoint||options.method!=='POST'||practice)throw Error('job_index_unavailable');
        return session.fromPartition('public-job-index',{cache:false}).fetch(url,{...options,credentials:'omit',redirect:'error'});
      }):null;
    server = createAppServer({ profileStore: store, roadmapTutorial,
      pointerMode:()=>appearance.pointerMode,
      pointerAccent:()=>appearance.defaultAccent===true?'purple':appearance.accent,
      cacheSessionAssets:!isolatedSession.isPersistent()&&!pilotPreparationOnly&&!pilotExecutionOnly, discoverySourceOptions:{...discoverySourceOptions,...simulation?.discoverySourceOptions,beginCollection:system.beginCollection},opportunityDiscoveryOptions:{jobIndex,jobRadar,beginCollection:system.beginCollection,licensedPublicBoards,...simulation?.opportunityDiscoveryOptions},
      ...(simulation?{configurationEnv:{},acceptanceEdition:!!acceptance,publicSourceOptions:simulation.publicSourceOptions,sourceSearchOptions:simulation.sourceSearchOptions,fetchJobSource:simulation.fetchJobSource,checkRecruitment:simulation.checkRecruitment}:{}),
      bossSourceOptions:{vault:createJobSessionVault({directory:join(directories.credentials,'job-sessions'),safeStorage}),browserDirectory:join(directories.credentials,'boss-browser'),driver:simulation?.platformDriver},
      jobPlatformOptions:Object.fromEntries(['zhilian','51job','liepin'].map(platform=>[platform,{vault:createJobSessionVault({directory:join(directories.credentials,'job-sessions',platform),safeStorage}),driver:simulation?.platformDriver}])),
      workbenchOptions:{vault:mailVault,...simulation?.workbenchOptions,...(acceptanceModel?{store:acceptanceModel.store}:{})},
      aiModelOptions:{enabled:!pilotPreparationOnly&&!pilotExecutionOnly&&effectiveAiEnvironment.AI_MODE==='local',vault:modelVault,fetchImpl:fetchImpl??((input,options)=>net.fetch(input,options)),legacyStatus:()=>runtime.status().configured,legacyProvider:()=>runtime.provider('A'),...acceptanceModel},
      registerWorkbenchRuntime:value=>{workbenchRuntime=value;},
      agentOptions:{providerOptions:{getProvider:action=>{if(effectiveAiEnvironment.AI_MODE==='mock'||pilotPreparationOnly||pilotExecutionOnly)throw Error('agent_mode_unavailable');return runtime.provider(action);},fetchImpl}},
      screeningOptions:{...screeningOptions,maxRequests:()=>runtime.preferences().aiUsage.maxRequests,
        estimateCostCnyNano:estimateDeepSeekUsageCnyNano},
      registerConsentPreview:query=>{consentPreview=query;},
      registerPilotPreview:pilotPreparationOnly||pilotExecutionOnly?query=>{pilotQuery=query;}:undefined,
      logEvent,
      desktopProfileKey: runtime.profileKey,
      betaConfig,
      governanceFactory:!pilotPreparationOnly&&!pilotExecutionOnly&&effectiveAiEnvironment.AI_MODE==='local'?undefined:ai.governanceFactory,
      semanticOptions: { provider: { ...resolvePreset('deepseek', 'standard'), getApiKey: () => '' }, ...ai.semanticOptions },
      ...(!pilotPreparationOnly&&!pilotExecutionOnly&&effectiveAiEnvironment.AI_MODE==='local' ? {
        desktopResumeImport:{getProvider:stage=>{if(stage!=='X')throw Error('unsupported_task');return runtime.provider('X');},fetchImpl},
      } : {}),
      configurationStatus: () => ({ configured: !!acceptance||runtime.status().configured, provider: runtime.status().provider,
        model: runtime.status().model, desktop: true }),
      customDesktopPage:simulation?async (url)=>{try{return (await simulation.publicPage(url)).text;}catch{return '<!DOCTYPE html><html lang="zh-CN"><meta charset="UTF-8"><title>测试版链接</title><h1>测试版不打开真实网站</h1><p>可用 Alt + ← 返回工作台。</p></html>';}}:undefined,
      requestGuard: (request, response) => {
        response.setHeader('Content-Security-Policy', desktopCsp);
        if (!origin || maintenance || !requestAllowed(request, origin, token)) return false;
        if(pilotPreparationOnly&&!pilotPreparationRequestAllowed(request))return false;
        if(pilotExecutionOnly&&!(pilotLiveExecutionOnly
          ?pilotLiveRequestAllowed(request,pilotExecution,ai.consentRuntime?.plans()):pilotPreparationRequestAllowed(request)))return false;
        requests++; let finished = false;
        const done = () => { if (!finished) { finished = true; requests--; } };
        response.once('finish', done); response.once('close', done); return true;
      },
    });
    if(pilotPreparationOnly||pilotExecutionOnly)pilotSnapshot=await pilotFixture.snapshot(pilotQuery,await providerMetadata());
    if(pilotExecutionOnly){
      if(budgetError&&budgetMaterialsPresent&&pilotBudgetFailure==='budget_evidence_required')
        pilotBudgetFailure='budget_evidence_incomplete';
      if(!budgetError&&budgetBundle){
        try{pilotExecution=createPilotExecutionProposal({snapshot:pilotSnapshot,bundle:budgetBundle,
          plan:await resolveConsentPlan({runId:pilotSnapshot.preview.runId})});}catch(error){pilotBudgetFailure=error.message;}
      }
      if(!pilotExecution)pilotExecution=createPilotExecutionReview({snapshot:pilotSnapshot,reason:pilotBudgetFailure,
        budgetProposal:await readJson(join(userDataPath,'pilot-budget-proposal.json'),null)});
    }
    await new Promise((res, rej) => { server.once('error', rej); server.listen(0, '127.0.0.1', res); });
    origin = `http://127.0.0.1:${server.address().port}`;
    logEvent({ event: 'server_startup', port: server.address().port });
    if(simulation||roadmapPracticeAvailable)isolatedSession.webRequest.onBeforeRequest((details,callback)=>{if(!simulation&&(!practice||practiceReturning)){callback({cancel:false});return}let allow=false;try{allow=new URL(details.url).origin===(practice&&!practiceReturning?practice.origin:origin)||['data:','blob:'].some(prefix=>details.url.startsWith(prefix));}catch{}callback({cancel:!allow});});
    isolatedSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));

    // These two downloads already have a client-side Blob (paginated HTML
    // or a profile bundle). Only suggest a folder to the existing Save As
    // dialog. No bytes, destination or path are accepted from the page.
    const pendingDownloads=new Map();
    async function prepareDownload(input){
      const kind=input?.kind,url=input?.url;
      if(!['profile','resume'].includes(kind)||typeof url!=='string'||Object.keys(input).length!==2||
         !url.startsWith('blob:'+origin+'/')||!/^[0-9a-f-]{36}$/i.test(url.slice(origin.length+6)))return {ok:false};
      const folder=await generatedFiles.folder(kind==='profile'?'经历档案':'简历');
      pendingDownloads.set(url,{folder,kind});
      setTimeout(()=>pendingDownloads.delete(url),60000).unref();
      return {ok:true};
    }
    isolatedSession.on('will-download',(_event,item,source)=>{
      const url=item.getURL(),intent=pendingDownloads.get(url);
      if(!intent||source!==window?.webContents)return;
      pendingDownloads.delete(url);
      const name=item.getFilename().replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_');
      if(!name||name.length>150||/^(con|prn|aux|nul|com\d|lpt\d)\./i.test(name))return;
      if(intent.kind==='profile'?!/\.(jobprofile|json)$/i.test(name):!name.toLowerCase().endsWith('.html'))return;
      item.setSaveDialogOptions({defaultPath:join(intent.folder,name)});
    });
    isolatedSession.setPermissionCheckHandler(() => false);
    await isolatedSession.cookies.set({ url: origin, name: 'desktop_session', value: token, httpOnly: true, sameSite: 'strict' });
    const renewBeta = async () => {
      const response = await fetch(`${origin}/api/beta-access`, { method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: `desktop_session=${token}`, Origin: origin },
        body: JSON.stringify({ access_code: betaCode }) });
      if (!response.ok) throw new Error('desktop_session_failed');
      const value = response.headers.get('set-cookie').match(/^beta_session=([^;]+)/)?.[1];
      if (!value) throw new Error('desktop_session_failed');
      await isolatedSession.cookies.set({ url: origin, name: 'beta_session', value, httpOnly: true, sameSite: 'lax' });
    };
    await renewBeta();
    const renewal = setInterval(() => renewBeta().catch(() => { errorCategory = 'local_session'; }), 45 * 60000);
    renewal.unref();
    let initialBounds={};
    try{initialBounds=startupBounds(placement.last(),screen.getAllDisplays(),screen.getPrimaryDisplay());}catch{}
    const pinnedSidebar=roadmapTutorial&&!simulation;
    window = new BrowserWindow({ width: 1480, height: 960, ...normalMinimum,...initialBounds,show:false,
      backgroundColor:windowThemeColor(appearance,nativeTheme.shouldUseDarkColors),
      title: displayTitle, icon: join(here, 'assets', 'icon.png'),
      webPreferences: { ...windowPreferences, preload: join(here, 'preload.cjs'), session: isolatedSession, additionalArguments: [...(pinnedSidebar?['--career-pinned-sidebar']:[]),...(roadmapTutorial?['--career-roadmap='+(roadmapSeen?'seen':'new')]:[]),...(roadmapPracticeAvailable?['--career-roadmap-practice']:[]),'--career-tours='+tours.initial.join(','), '--career-presentation='+encodeURIComponent(JSON.stringify(presentation.initial))] } });
    if(simulation)window.on('page-title-updated',event=>{event.preventDefault();window.setTitle(displayTitle);});
    nativeTheme.on('updated',paintFrame);
    window.once('closed',()=>nativeTheme.off('updated',paintFrame));
    window.removeMenu();
    if(initialBounds.width!==undefined){
      const frame=window.getBounds();
      try{
        const display=screen.getDisplayMatching(frame);
        // Windows rounds the outer frame on scaled displays. Clamp its position
        // with the measured size, without feeding an enlarged frame back into setBounds.
        const fitted=startupBounds(placement.last(),screen.getAllDisplays(),display,frame);
        if(fitted.x!==undefined){
          if(initialBounds.minWidth!==fitted.minWidth||initialBounds.minHeight!==fitted.minHeight)
            window.setMinimumSize(fitted.minWidth,fitted.minHeight);
          const width=Math.max(fitted.minWidth,Math.min(initialBounds.width,fitted.width));
          const height=Math.max(fitted.minHeight,Math.min(initialBounds.height,fitted.height));
          if(frame.x!==fitted.x||frame.y!==fitted.y||initialBounds.width!==width||initialBounds.height!==height)
            window.setBounds({x:fitted.x,y:fitted.y,width,height});
        }
      }catch{}
    }
    followWorkArea(window,screen);
    if(showWindow){
      if(placement.last()?.maximized)window.maximize();
      window.show();
    }
     let quitRequested = false, updateHandoff;
    let lastWindowBounds;
    window.on('close', event => {
      lastWindowBounds = {...window.getNormalBounds(),maximized:window.isMaximized()};
      if (!quitRequested) system.close(event);
    });
    window.webContents.on('will-prevent-unload', event => {
      // Electron vetoes navigation silently unless the host resolves the renderer's dirty guard.
      const options = {
        type: 'question', noLink: true, message: '放弃未保存的修改？',
        buttons: ['继续编辑', quitRequested ? '放弃并退出' : '放弃并离开'], defaultId: 0, cancelId: 0
      };
      const leave = window.isVisible() ? fileDialogs.showMessageBoxSync(window, options) : fileDialogs.showMessageBoxSync(options);
      if (leave === 1) event.preventDefault();
      else {
        quitRequested=false;updateHandoff?.cancel();
        if(!window.webContents.isDestroyed())window.webContents.send('desktop:navigation-stayed');
      }
    });
    window.on('session-end',system.shutdown);
    app.once('will-quit',system.shutdown);
    const pendingExternalUrls = new Set();
    const openExternal = async url => {
      if (practice || !externalUrl(url) || pendingExternalUrls.has(url)) return;
      pendingExternalUrls.add(url);
      try {
        if(simulation){await window.loadURL(origin+'/__acceptance/site?url='+encodeURIComponent(url));return;}
        await shell.openExternal(url);
      } catch {
        errorCategory = 'external_link';
      } finally {
        pendingExternalUrls.delete(url);
      }
    };
    window.webContents.setWindowOpenHandler(({ url }) => { openExternal(url); return { action: 'deny' }; });
    window.webContents.on('will-navigate', (event, url) => {
      try { if (new URL(url).origin === (practice?.origin??origin)) return; } catch {}
      event.preventDefault(); openExternal(url);
    });
    window.webContents.on('will-attach-webview', event => event.preventDefault());
    if(simulation)window.webContents.on('before-input-event',(event,input)=>{if(input.type==='keyDown'&&input.alt&&input.key==='ArrowLeft'&&window.webContents.navigationHistory.canGoBack()){event.preventDefault();window.webContents.navigationHistory.goBack();}});
    let cancelPracticeStart=false;
    async function startPractice(){
      if(practice||practiceOpening||!roadmapPracticeAvailable)return {ok:false};
      const entry=new URL(window.webContents.getURL());
      if(entry.origin!==origin||!chapterForPath(entry.pathname))return {ok:false};
      cancelPracticeStart=false;
      practiceOpening=(async()=>{
        try{
          practice=await openRoadmapPractice({parent:app.getPath('temp'),token,betaConfig,sidebarMode:appearance.sidebarMode,pointerMode:appearance.pointerMode});
          if(cancelPracticeStart){const cancelled=practice;practice=null;await cancelled.close();return {ok:false}}
          if(stopping||window.isDestroyed())throw Error('practice_window_closed');
          practiceReturn=entry.href;
          await window.loadURL(practice.origin+entry.pathname+'?__roadmap_start=1');
          return {ok:true};
        }catch(error){
          if(!showWindow)console.error("roadmap_practice_start_failed",error.message);
          const failed=practice;practice=null;practiceReturn=null;await failed?.close();
          return {ok:false};
        }
      })();
      try{return await practiceOpening}finally{practiceOpening=null}
    }
    async function endPractice(){
      // A slow fixture build may still be running on the original page.
      if(practiceOpening&&!practice){cancelPracticeStart=true;return {ok:true}}
      if(!practice||!practiceReturn)return {ok:false};
      const leaving=practice;
      practiceReturning=true;
      // Return to the entry route, including its filters, even after visiting another chapter.
      try{await window.loadURL(practiceReturn)}finally{practiceReturning=false}
      practice=null;practiceReturn=null;
      await leaving.close();
      return {ok:true};
    }
    let backupStatus = await backup.status();
    const diagnostics = async () => ({ ...(await store.storageDiagnostics(runtime.profileKey)), version: app.getVersion(), os: process.platform, node: process.versions.node,
      electron: process.versions.electron, provider: runtime.status().provider, strength: runtime.status().strength,
      model: runtime.status().model, configured: runtime.status().configured, connection: runtime.status().connection,
      main: runtime.status().main, lightweight: runtime.status().lightweight,
      localServer: server.listening ? 'running' : 'stopped', errorCategory,
      dataSchemaVersion: backupStatus.data_schema_version, lastBackupAt: backupStatus.last_backup_at, lastMigration: backupStatus.last_migration });
    const updateEnabled=app.isPackaged&&process.platform==='win32'&&process.arch==='x64'&&!simulation&&!pilotPreparationOnly&&!pilotExecutionOnly;
    const updateConfig=updateEnabled?await readFile(join(process.resourcesPath,'workbench-update.json'),'utf8').then(JSON.parse).catch(()=>null):null;
    const updates=createDesktopUpdates({config:updateConfig,currentVersion:packageMetadata.version,enabled:updateEnabled});
    const simulatedUpdates=await simulation?.createUpdates?.(packageMetadata.version,directories.settings);
     const updateWorkBusy=()=>backupOperation||runtimeOperations>0||maintenance||requests>0||!!workbenchRuntime?.hasActiveWork();
    function updateChanged(){
      if(window.isDestroyed()||window.webContents.isDestroyed())return;
      if(window.webContents.getURL().startsWith(origin+'/'))window.webContents.send('desktop:update-changed');
    }
    updateHandoff=createUpdateHandoff({updates,isBusy:updateWorkBusy,requestQuit:()=>app.quit(),onCancel:updateChanged});
    const updatePolicy=await createUpdatePolicy({
      directory:directories.settings,onChange:updateChanged,
      service:simulatedUpdates??{
        status:updateHandoff.snapshot, check:updates.check, download:updates.download,
        cancelDownload:updates.cancelDownload, apply:updateHandoff.apply,
      },
    });
    const handlers = {
      status: () => ({ ...runtime.status(), version: app.getVersion(),
        aiGovernance: { ...ai.status, consentEntryAvailable: !!ai.consentRuntime },
        ...(pilotPreparationOnly?{pilotPreparation:structuredClone(pilotSnapshot)}:{}),
        ...(pilotExecutionOnly?{pilotExecution:structuredClone({...pilotExecution,runId:pilotSnapshot.preview.runId})}:{}) }),
      save: input => runtime.save(input), configure: input => runtime.configure(input),
      delete: input => input === undefined ? runtime.delete() : typeof input?.provider === 'string' && Object.keys(input).length === 1 ? runtime.delete(input.provider) : { ok: false, error: '请求不被允许。' },
      // This is a local configuration check only; it must never probe the Provider.
      test: () => runtime.test(),
      'save-usage': async input=>{
        const result=await runtime.saveUsage(input);
        if(result.ok&&!pilotPreparationOnly&&!pilotExecutionOnly&&effectiveAiEnvironment.AI_MODE==='local'){
          try{budgetBundle=await readBudget();budgetError=false;}
          catch{budgetError=true;return {ok:false,error:'用量设置已保存，但预算配置暂不可用；尚未授权或发送请求。'};}
        }
        return result;
      },
      'consent-prepare': input => {if(!ai.consentRuntime)throw Error('consent_disabled');return ai.consentRuntime.prepare(input);},
      'consent-confirm': input => {if(!ai.consentRuntime)throw Error('consent_disabled');return ai.consentRuntime.confirm(input);},
      'consent-inspect': input => {if(!ai.consentRuntime)throw Error('consent_disabled');return ai.consentRuntime.inspect(input);},
      'consent-revoke': input => {if(!ai.consentRuntime)throw Error('consent_disabled');return ai.consentRuntime.revoke(input);},
      diagnostics,
       'update-status':updatePolicy.status,
       'update-check':updatePolicy.check,
       'update-auto-download':updatePolicy.setAutoDownload,
       'update-apply':updatePolicy.apply,
       'update-defer':updatePolicy.defer,
       'update-install-ready':updatePolicy.installReady,
      'system-preferences':system.preferences,
      'system-save':input=>system.save(input),
      'system-info':()=>({version:packageMetadata.version,platform:process.platform,electron:process.versions.electron,chromium:process.versions.chrome}),
      'backup-status': async () => { backupStatus = await backup.status(); return { ...backupStatus, ui: runtime.preferences().ui, ui_restore_id: runtime.uiRestoreId() }; },
      'backup-export': async input => {
        if (input !== undefined && (!input || Object.keys(input).some(name => name !== 'ui'))) throw new Error('backup_invalid_settings');
        const selection = await fileDialogs.showSaveDialog(window, { title: '导出完整备份',
          defaultPath: `求职工作台-${new Date().toISOString().slice(0,10)}.${BACKUP_EXTENSION}`, filters: [{ name: '求职工作台备份', extensions: [BACKUP_EXTENSION] }] });
        if (selection.canceled) return { canceled: true };
        const path = selection.filePath.endsWith('.' + BACKUP_EXTENSION) ? selection.filePath : selection.filePath + '.' + BACKUP_EXTENSION;
        const result = await maintain(() => backup.export(path, input?.ui));
        backupStatus = await backup.status(); return result;
      },
      'backup-inspect': async () => {
        backup.cancel();
        const selection = await fileDialogs.showOpenDialog(window, { title: '选择 RoleSlate 求职工作台备份', properties: ['openFile'], filters: [{ name: '求职工作台备份', extensions: [BACKUP_EXTENSION] }] });
        if (selection.canceled) return { canceled: true };
        if (selection.filePaths.length !== 1) throw new Error('backup_preview_required');
        return backup.inspect(selection.filePaths[0]);
      },
      'backup-cancel': token => {
        if (token !== undefined && (typeof token !== 'string' || !token)) throw new Error('backup_preview_required');
        return backup.cancel(token);
      },
      'backup-restore': async input => {
        if (!input || Object.keys(input).some(name => !['token','confirmed','ui'].includes(name)) || typeof input.token !== 'string' || input.confirmed !== true) throw new Error('backup_preview_required');
        const result = await maintain(() => backup.restore(input.token, input.ui));
        // A process restart also clears old task-runner caches and in-memory analysis, not only the DOM.
        setTimeout(() => { if (restartAfterRestore) restartAfterRestore(); else { app.relaunch(); app.quit(); } }, 500);
        return result;
      },
      'notification-disposition':input=>store.editNotificationDisposition(runtime.profileKey,input),
      'document-prepare-download':prepareDownload,
      'document-directory':generatedFiles.preference,
      'document-directory-reveal':generatedFiles.revealDirectory,
      'document-directory-reset':generatedFiles.reset,
      'document-directory-choose':generatedFiles.choose,
      'document-export':async()=>({ok:false,error:'助理只能在聊天里起草文字，不能导出文件。'}),
      'document-reveal':generatedFiles.reveal,
      'tour-seen': input => tours.mark(input),
      ...(roadmapTutorial?{'roadmap-seen':()=>atomicJson(roadmapSeenFile,true).then(()=>({ok:true}))}:{}),
      ...(roadmapPracticeAvailable?{'roadmap-practice-enter':startPractice,'roadmap-practice-leave':endPractice}:{}),
      'presentation-save': async input=>{
        const next=validatePresentation(input);
        const result=await presentation.save(next);
        const previous=appearance;
        appearance=next;
        // Saving a navigation preference must not invalidate the native
        // theme and repaint both renderer surfaces during a fold.
        const modeChanged=nativeTheme.themeSource!==next.colorMode;
        if(modeChanged)nativeTheme.themeSource=next.colorMode;
        const dark=nativeTheme.shouldUseDarkColors;
        if(modeChanged||windowThemeColor(previous,dark)!==windowThemeColor(next,dark))paintFrame();
        return result;
      },
      'support-copy': input => {const report=checkedSupportReport(input);clipboard.writeText(JSON.stringify(report,null,2));return {ok:true};},
      'support-copy-note': input => {clipboard.writeText(supportHandoffNote(input));return {ok:true};},
      'support-export-bundle': async input => {
        const bytes=await buildSupportBundle(input?.report,input?.images);
        const selection=await fileDialogs.showSaveDialog(window,{title:'保存离线排障包',defaultPath:join(await generatedFiles.folder('排查资料'),'career-support-bundle.zip'),filters:[{name:'ZIP',extensions:['zip']}]});
        if(selection.canceled)return {canceled:true};
        await writeFile(selection.filePath,bytes,{mode:0o600});return {ok:true};
      },
      'settings-log-save':settingsLogs.save,
      'settings-log-reveal':settingsLogs.reveal,
      'support-export': async input => {
        const file=supportExportFile(input);
        const selection=await fileDialogs.showSaveDialog(window,{title:'保存排查资料',defaultPath:join(await generatedFiles.folder('排查资料'),file.name),filters:[{name:file.extension.toUpperCase(),extensions:[file.extension]}]});
        if(selection.canceled||!selection.filePath)return {canceled:true};
        await writeFile(selection.filePath,file.text,{mode:0o600});return {ok:true};
      },
      'copy-diagnostics': async () => { clipboard.writeText(JSON.stringify(await diagnostics(), null, 2)); return { ok: true }; },
      'export-diagnostics': async () => {
        const selection = await fileDialogs.showSaveDialog(window, { title: '导出诊断', defaultPath: join(await generatedFiles.folder('导出诊断'), 'desktop-diagnostics.json'),
          filters: [{ name: 'JSON', extensions: ['json'] }] });
        if (selection.canceled) return { canceled: true };
        await writeFile(selection.filePath, JSON.stringify(await diagnostics(), null, 2), { mode: 0o600 }); return { ok: true };
      },
    };
    for (const [name, handler] of Object.entries(handlers)) ipcMain.handle(`desktop:${name}`, async (event, input) => {
      const backupAction = ['backup-export','backup-inspect','backup-restore','backup-cancel'].includes(name);
      const runtimeAction = name==='settings-log-save'||name.startsWith('document-')||['save','configure','delete','test','save-usage'].includes(name)||name.startsWith('consent-');
      let entered = false;
      try {
        const training=practice&&trustedSender(event,practice.origin,window.webContents);
        if(training&&name!=='roadmap-practice-leave')return {ok:false};
        if ((!training&&!trustedSender(event, origin, window.webContents)) || maintenance ||
            !['update-auto-download','update-defer','update-install-ready','system-save','document-prepare-download','document-export','document-reveal','tour-seen','presentation-save','settings-log-save','settings-log-reveal','support-copy','support-copy-note','support-export','support-export-bundle','notification-disposition','save', 'test', 'configure', 'delete','save-usage', 'backup-export', 'backup-restore','backup-cancel','consent-prepare','consent-confirm','consent-inspect','consent-revoke'].includes(name) && input !== undefined) return { ok: false, error: '请求不被允许。' };
        if(pilotPreparationOnly&&!pilotPreparationIpcAllowed(name))return {ok:false,error:'Pilot准备实例仅供查看，不允许写入、授权或执行。'};
        if(pilotExecutionOnly&&!pilotExecutionIpcAllowed(name)&&
          !(pilotLiveExecutionOnly&&pilotLiveCredentialActionAllowed(name,input)))
          return {ok:false,error:'请求不被允许。'};
        if (backupAction && backupOperation) throw new Error('backup_busy');
        if (backupAction) backupOperation = true;
        if (runtimeAction) runtimeOperations++;
        entered = true;
        return await handler(input);
      } catch (error) { errorCategory = 'local_operation';
        if(name==='system-save')return {ok:false,error:'设置未保存，请重试。'};
        if(name.startsWith('consent-'))return {ok:false,error:'授权未完成或已失效。请检查本次输入、价格与预算；未因此发送请求。'};
        if(name.startsWith('document-'))return {ok:false,error:/^(?:文件夹不可用|草稿已改变|请使用所选格式|写入失败|文件已写入|文件格式无效|导出记录无效。$|找不到这份导出记录。$|无法定位这个文件。$)/.test(error.message)?error.message:'操作未完成，请检查文件夹权限后重试。'};
        if(backupAction){
          const code=error.code??error.message;
          if(['ENOENT','EISDIR','ENOTDIR'].includes(code))return {ok:false,error:'找不到备份文件或目标目录，请重新选择。'};
          if(['EPERM','EACCES','EBUSY'].includes(code))return {ok:false,error:'文件被占用或无法读写，请检查权限后重试。'};
          if(code==='ENOSPC')return {ok:false,error:'磁盘空间不足，请腾出空间后重试。'};
          if(['backup_unknown_entry','backup_sensitive_field','backup_invalid_schema','backup_invalid_settings','sqlite_invalid'].includes(error.message))return {ok:false,error:'备份包含不支持的数据结构或设置，请重新导出完整备份。'};
          if(['backup_invalid_json','backup_invalid_compression','backup_format_invalid','Z_BUF_ERROR','Z_DATA_ERROR'].includes(error.message)||['Z_BUF_ERROR','Z_DATA_ERROR'].includes(code))return {ok:false,error:'备份为空、格式不对或文件不完整，请重新选择完整备份。'};
          if(error.message==='sqlite_upgrade_required')return {ok:false,error:'备份来自较新的岗位库，请升级应用后再恢复。'};
        }
        const messages = { upgrade_required:'备份来自较新的数据版本，请升级应用后再恢复。', backup_task_running:'请等待当前 AI 任务结束后再恢复。', backup_checksum_mismatch:'备份校验失败，请选择完整的备份文件。', backup_size_limit:'备份超过安全容量上限。', restore_rollback_required:'恢复未完成，请重新启动应用以恢复原有资料。', backup_preview_required:'请先选择并预览备份。', backup_busy:'另一项本机操作正在进行，请稍后再试。' };
        return { ok: false, error: messages[error.message] ?? '操作未完成，原有资料保持不变。请检查备份文件或磁盘权限后重试。' };
      } finally { if (entered && backupAction) backupOperation = false; if (entered && runtimeAction) runtimeOperations--; }
    });
    let checkingAnalysisExit=false,approvedAnalysisExit=false;
     app.on('before-quit',event=>{
       if(updateHandoff.pending()&&updateWorkBusy()){
         event.preventDefault();quitRequested=false;approvedAnalysisExit=false;
         updateHandoff.cancel('更新已下载，当前操作完成后可继续安装。');return;
       }
      const contents=window&&!window.isDestroyed()?window.webContents:null;
      const url=contents?.getURL();
      if(stopping||approvedAnalysisExit||!url||url.split(/[?#]/)[0]!==origin+'/analysis'){
        approvedAnalysisExit=false;quitRequested=true;return;
      }
      event.preventDefault();
      if(checkingAnalysisExit)return;
      checkingAnalysisExit=true;
      // The renderer decides only for its own editors. Other unload guards still run.
       void contents.executeJavaScript('globalThis.confirmAnalysisExit?.() ?? true')
         .catch(()=>!updateHandoff.pending()).then(leave=>{
           if(leave&&!contents.isDestroyed()&&contents.getURL()===url){approvedAnalysisExit=true;app.quit();}
           else updateHandoff.cancel();
         }).finally(()=>{checkingAnalysisExit=false;});
    });
    // will-quit runs after the windows have accepted closing. A veto keeps the server alive.
    const finishQuit = event => {
      event.preventDefault();
      if (stopping) return;
      stopping = true; clearInterval(renewal);
      ai.consentRuntime?.close();
      void Promise.allSettled([updatePolicy.close(),placement.record(lastWindowBounds),workbenchRuntime?.suspend(),practiceOpening?.then(()=>practice?.close())??practice?.close()]).finally(()=>{
        server.close(()=>void Promise.allSettled([store.waitForCompanyReads(),store.waitForNotificationWrites()]).then(()=>{
          app.off('will-quit', finishQuit);
           const pendingInstaller=updateHandoff.take();
           if(!pendingInstaller){app.quit();return;}
           const child=spawn(pendingInstaller,automaticNsisArguments,{detached:true,stdio:'ignore',windowsHide:true});
          child.once('spawn',()=>{child.unref();app.quit();});
          child.once('error',()=>{dialog.showErrorBox('未能打开更新安装程序','请重启工作台后重新检查更新。');app.quit();});
        }));
        server.closeAllConnections();
      });
    };
    app.on('will-quit', finishQuit);
    powerMonitor.on('suspend',()=>{void workbenchRuntime?.suspend().catch(()=>{});});
    powerMonitor.on('resume',()=>{void workbenchRuntime?.resume().catch(()=>{});});
    app.on('window-all-closed', () => app.quit());
    await window.loadURL(pilotPreparationOnly||pilotExecutionOnly||roadmapTutorial&&!roadmapSeen?origin:origin+'/opportunities');
    if(pinnedSidebar){
      const {attachSidebar}=await import('./sidebar-pane.mjs');
      await attachSidebar(window,origin,()=>practice?.origin);
    }
    updatePolicy.start();
    return { window, server, runtime, directories, origin, store, backup };
  } catch (error) {
    const category = error.message === 'upgrade_required' ? 'data_upgrade_required' : 'startup_data_unavailable';
    logEvent({ event: 'desktop_fatal', errorCategory: category });
    server?.close(); server?.closeAllConnections();ai?.consentRuntime?.close();
    if(!showWindow||simulation&&error.message!=='profile_selection_required')throw error;
    const result = await dialog.showMessageBox({ type: 'error', title: 'RoleSlate 求职工作台启动失败',
      message: '无法打开本机工作台',
      detail: error.message==='profile_selection_required'
        ? '发现本机已有资料，但当前设置无法对应到原档案。未新建档案。请核对使用的工作台入口，或从同一份本机备份恢复与原档案配套的设置后再启动。'
        : error.message === 'upgrade_required' ? '本机资料来自较新版本。原有资料保留，升级工作台后可再打开。' : '迁移或恢复未完成时，原有资料和安全备份会保留。请检查目录权限、磁盘空间或安全软件后重新启动。',
      buttons: ['关闭', '复制诊断信息', '重新启动'], defaultId: 0, cancelId: 0 });
    if (result.response === 1) clipboard.writeText(JSON.stringify({ version: app.getVersion(), os: process.platform,
      electron: process.versions.electron, errorCategory: category }));
    if (result.response === 2) app.relaunch();
    app.quit();
  }
}
// electron . supplies the project directory, not the resolved package main file.
if (app.isPackaged || process.argv.slice(1).some(argument => [fileURLToPath(import.meta.url), resolve(here, '..')].includes(resolve(argument)))) void startDesktop();
