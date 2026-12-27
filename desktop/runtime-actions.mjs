// @ts-check
/**
 * @typedef {import('../ui/preload-contract').PreloadAPI} Bridge
 * @typedef {{
 *   status:()=>object,
 *   save:Bridge['save'], configure:Bridge['configure'], test:()=>ReturnType<Bridge['test']>,
 *   delete:(provider?:string)=>Promise<unknown>,
 *   saveUsage:(input:Parameters<Bridge['saveUsage']>[0])=>Promise<{ok:boolean}>
 * }} LocalSettings
 */

/** @param {LocalSettings} runtime @param {unknown} input */
function removeProvider(runtime,input){
  if(input===undefined)return runtime.delete();
  const command=/** @type {{provider?:unknown}|null} */(input);
  return typeof command?.provider==='string'&&Object.keys(command).length===1
    ?runtime.delete(command.provider):{ok:false,error:'请求不被允许。'};
}

/**
 * Only the main process owns the budget and pilot snapshots. Read them on
 * demand so changes after IPC registration are visible on the next request.
 * @template Budget
 * @param {{
 *   runtime: LocalSettings, app: {getVersion():string},
 *   ai: {status:object,consentRuntime?:Bridge['consent']|null},
 *   pilotPreparationOnly:boolean,pilotExecutionOnly:boolean,
 *   pilotStatus:()=>object, effectiveAiEnvironment:{AI_MODE?:string},
 *   readBudget:()=>Promise<Budget>, acceptBudget:(bundle:Budget)=>void, failBudget:()=>void
 * }} context
 * @returns {import('../ui/desktop-contract').RuntimeChannels}
 */
export function runtimeActions(context){
  const {runtime,app,ai,pilotPreparationOnly,pilotExecutionOnly,effectiveAiEnvironment}=context;
  /** @param {keyof Bridge['consent']} action @param {unknown} input */
  function consent(action,input){
    if(!ai.consentRuntime)throw Error('consent_disabled');
    return ai.consentRuntime[action](input);
  }

  return {
    status:()=>({
      ...runtime.status(),version:app.getVersion(),
      aiGovernance:{...ai.status,consentEntryAvailable:!!ai.consentRuntime},
      ...context.pilotStatus()
    }),
    save:input=>runtime.save(input),
    configure:input=>runtime.configure(input),
    delete:input=>removeProvider(runtime,input),
    // Local configuration only. This must never probe the provider.
    test:()=>runtime.test(),
    'save-usage':async input=>{
      const result=await runtime.saveUsage(input);
      if(result.ok&&!pilotPreparationOnly&&!pilotExecutionOnly&&effectiveAiEnvironment.AI_MODE==='local'){
        try{context.acceptBudget(await context.readBudget());}
        catch{
          context.failBudget();
          return {ok:false,error:'用量设置已保存，但预算配置暂不可用；尚未授权或发送请求。'};
        }
      }
      return result;
    },
    'consent-prepare':input=>consent('prepare',input),
    'consent-confirm':input=>consent('confirm',input),
    'consent-inspect':input=>consent('inspect',input),
    'consent-revoke':input=>consent('revoke',input)
  };
}
