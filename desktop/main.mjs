import {createDesktopActivity} from './desktop-activity.mjs';
import packageMetadata from '../package.json' with {type:'json'};
import {createSettingsLogFiles} from './settings-log-files.mjs';
import {desktopBehavior} from './system-behavior.mjs';
import {documentActions} from './document-actions.mjs';
import {assistantDocumentFiles} from './assistant-document-files.mjs';
import {openRoadmapPractice} from './roadmap-practice.mjs';
import {roadmapSession} from './roadmap-session.mjs';
import {prepareRoadmap,workspaceActions} from './workspace-actions.mjs';
import {createTutorialPreferences} from './tutorials.mjs';
import {workbenchTitle,workbenchWindowOptions} from './window-startup.mjs';
import {windowPlacementStore} from './window-placement.mjs';
import {openingBounds,restoreWindowFrame,bindWindowExit} from './window-lifecycle.mjs';
import {createPresentationStore} from './presentation.mjs';
import {createWindowAppearance} from './window-appearance.mjs';
import {supportActions} from './support-actions.mjs';
import {dialogCopy} from '../app/public/dialog-copy.mjs';
import { app, BrowserWindow, safeStorage, ipcMain, shell, dialog, clipboard, session, powerMonitor, powerSaveBlocker, screen, nativeTheme, Tray, Menu, nativeImage, net } from 'electron';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes,createHash } from 'node:crypto';
import { writeFile, mkdir, readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import {runtimeActions} from './runtime-actions.mjs';
import {settingsActions} from './settings-actions.mjs';
import {createUpdatePolicy} from './update-policy.mjs';
import {bindDesktopExit} from './desktop-exit.mjs';
import { createDesktopUpdates, createUpdateHandoff } from './desktop-updates.mjs';
import { createAppServer } from '../app/server.mjs';
import { createProfileStore } from '../app/profile-store.mjs';
import { createJobRadarSnapshotAdapter, createJobRadarSnapshotLoader } from '../app/jobradar-snapshot.mjs';
import { prepareDirectories,readJson } from './settings.mjs';
import {loadLocalJobIndex} from '../app/job-index-catalog.mjs';
import {approvedEndpoint} from '../app/job-index-adapter.mjs';
import {installDistributedSources} from './distributed-sources.mjs';
import { createDesktopRuntime } from './runtime.mjs';
import {createMailVault} from './mail-vault.mjs';
import {createJobSessionVault} from './job-session-vault.mjs';
import { resolvePreset } from './providers.mjs';
import { createMetadataLogger } from './logging.mjs';
import { createBackupService } from './backup.mjs';
import {backupActions} from './backup-actions.mjs';
import {bindDesktopChannels} from './desktop-channels.mjs';
import { desktopCsp, requestAllowed, externalUrl } from './security.mjs';
import { createLocalDesktopBootstrap } from './pilot-bootstrap.mjs';
import { createConsentPlanResolver } from '../app/job-screening.mjs';
import { createBudgetConfiguration,loadBudgetConfiguration } from './budget-config.mjs';
import { createBudgetEvidenceLoader } from './budget-evidence.mjs';
import { createMvpBudgetConfiguration,estimateDeepSeekUsageCnyNano } from './mvp-budget.mjs';
import {pilotPreparationRequestAllowed} from './pilot-local-live-preparation.mjs';
import {assertIsolatedRoot} from '../scripts/web-dev-isolation.mjs';
import {createPilotExecutionProposal,createPilotExecutionReview} from './pilot-execution.mjs';
import {pilotLiveRequestAllowed} from './pilot-live-execution.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export async function startDesktop({ fetchImpl, userDataPath, fileDialogs = dialog, restartAfterRestore, discoverySourceOptions, screeningOptions,
  aiEnvironment=process.env,governanceOptions={},pilotPreparationOnly=false,pilotExecutionOnly=false,
  pilotSessionReused=false,budgetMaterialsPresent=false,pilotLiveExecutionOnly=false,showWindow=true,acceptance,isolatedFixtures } = {}) {
  if((acceptance&&isolatedFixtures)||acceptance?.modelRuntime)throw Error('acceptance_mode_conflict');
  // Fixtures swap data and service transports, not the product edition or tutorial.
  const simulation=isolatedFixtures??acceptance;
  const displayTitle = workbenchTitle(simulation);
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
  const exitState={stopping:false,quitRequested:false};
  let window, server, origin, ai, practice, practiceReturning=false, errorCategory = null, logEvent = () => {};
  let workbenchRuntime;
  const activity=createDesktopActivity({
    runtime:()=>workbenchRuntime,
    recoveryRequired:()=>errorCategory==='restore_recovery_required',
    requireRecovery(){
      // Startup retries durable rollback. Never serve partially restored data.
      errorCategory='restore_recovery_required';
      server?.close(); server?.closeAllConnections();
    },
  });
  const {maintain,otherWork,updateWorkBusy}=activity;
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
    const frameAppearance=createWindowAppearance(presentation,nativeTheme,()=>window);
    const placement = await windowPlacementStore(directories.settings);
    const system=await desktopBehavior({
      directory:directories.settings,power:powerSaveBlocker,window:()=>window,quit:()=>app.quit(),
      otherWork,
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
    const roadmap=await prepareRoadmap(directories.settings,tours,roadmapTutorial);
    const roadmapSeen=roadmap.seen;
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
        if(!window||window.isDestroyed()||activity.maintenance)throw Error('consent_window_unavailable');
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
      pointerMode:()=>frameAppearance.current().pointerMode,
      pointerAccent:frameAppearance.pointerAccent,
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
        if (!origin || activity.maintenance || !requestAllowed(request, origin, token)) return false;
        if(pilotPreparationOnly&&!pilotPreparationRequestAllowed(request))return false;
        if(pilotExecutionOnly&&!(pilotLiveExecutionOnly
          ?pilotLiveRequestAllowed(request,pilotExecution,ai.consentRuntime?.plans()):pilotPreparationRequestAllowed(request)))return false;
        activity.trackResponse(response); return true;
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

    const downloads=documentActions({
      origin,session:isolatedSession,files:generatedFiles,current:()=>window?.webContents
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
    const initialBounds=openingBounds(placement,screen);
    const pinnedSidebar = roadmapTutorial && !simulation;
    window = new BrowserWindow(workbenchWindowOptions({
      here, displayTitle, initialBounds, backgroundColor:frameAppearance.color(), session:isolatedSession,
      pinnedSidebar,
      roadmapTutorial, roadmapSeen, roadmapPracticeAvailable, tours:tours.initial, presentation:presentation.initial
    }));
    if(simulation)window.on('page-title-updated',event=>{event.preventDefault();window.setTitle(displayTitle);});
    frameAppearance.follow(window);
    window.removeMenu();
    restoreWindowFrame(window,screen,placement,initialBounds,showWindow);
     let updateHandoff;
    const lastWindowBounds=bindWindowExit(window,{
      fileDialogs,system,quitting:()=>exitState.quitRequested,
      stay(){exitState.quitRequested=false;updateHandoff?.cancel();}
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
    const tutorialSession=roadmapSession({
      enabled:roadmapPracticeAvailable,
      get current(){return practice;},
      set current(value){practice=value;},
      set returning(value){practiceReturning=value;},
      url:()=>window.webContents.getURL(),
      origin:()=>origin,
      open:()=>openRoadmapPractice({
        parent:app.getPath('temp'),token,betaConfig,
        sidebarMode:frameAppearance.current().sidebarMode,
        pointerMode:frameAppearance.current().pointerMode
      }),
      closed:()=>exitState.stopping||window.isDestroyed(),
      load:url=>window.loadURL(url),
      failed(error){if(!showWindow)console.error("roadmap_practice_start_failed",error.message);}
    });
    let backupStatus = await backup.status();
    const {diagnostics,reports}=supportActions({
      app,runtime,store,server,backup:()=>backupStatus,error:()=>errorCategory,
      get window(){return window;},generatedFiles,settingsLogs,fileDialogs,writeFile,clipboard,
    });
    const updateEnabled=app.isPackaged&&process.platform==='win32'&&process.arch==='x64'&&!simulation&&!pilotPreparationOnly&&!pilotExecutionOnly;
    const updateConfig=updateEnabled?await readFile(join(process.resourcesPath,'workbench-update.json'),'utf8').then(JSON.parse).catch(()=>null):null;
    const updates=createDesktopUpdates({config:updateConfig,currentVersion:packageMetadata.version,enabled:updateEnabled,fallbackRoot:updateEnabled?app.getPath('userData'):undefined});
    function updateChanged(){
      if(window.isDestroyed()||window.webContents.isDestroyed())return;
      if(window.webContents.getURL().startsWith(origin+'/'))window.webContents.send('desktop:update-changed');
    }
    updateHandoff=createUpdateHandoff({updates,isBusy:updateWorkBusy,requestQuit:()=>app.quit(),onCancel:updateChanged});
    const simulatedUpdates=await simulation?.createUpdates?.(packageMetadata.version,directories.settings);
    const updatePolicy=await createUpdatePolicy({
      directory:directories.settings,onChange:updateChanged,
      service:simulatedUpdates??{
        status:updateHandoff.snapshot, check:updates.check, download:updates.download,
        cancelDownload:updates.cancelDownload, apply:updateHandoff.apply,
      },
    });
    const handlers = {
      ...runtimeActions({
        runtime,app,ai,pilotPreparationOnly,pilotExecutionOnly,effectiveAiEnvironment,readBudget,
        pilotStatus:()=>({
          ...(pilotPreparationOnly?{pilotPreparation:structuredClone(pilotSnapshot)}:{}),
          ...(pilotExecutionOnly?{pilotExecution:structuredClone({...pilotExecution,runId:pilotSnapshot.preview.runId})}:{})
        }),
        acceptBudget:bundle=>{budgetBundle=bundle;budgetError=false;},
        failBudget:()=>{budgetError=true;}
      }),
      diagnostics,
      ...settingsActions({system,updatePolicy,packageMetadata}),
      ...backupActions({
        backup,window,runtime,fileDialogs,maintain,restartAfterRestore,app,
        remember:value=>{backupStatus=value;}
      }),
      ...workspaceActions({
        runtime,store,downloads,tours,roadmap,frameAppearance,
        practice:roadmapPracticeAvailable?tutorialSession.actions:null
      }),
      ...reports,
    };
    bindDesktopChannels({
      window,origin,handlers,ipcMain,activity,pilotPreparationOnly,pilotExecutionOnly,pilotLiveExecutionOnly,
      get practice(){return practice;},
      fail(category){errorCategory=category;}
    });
    bindDesktopExit({
      state:exitState,app,window,origin,ai,renewal,server,store,updateHandoff,updateWorkBusy,
      updatePolicy,placement,lastWindowBounds,tutorialSession,spawn,dialog,
      get workbenchRuntime(){return workbenchRuntime;}
    });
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
