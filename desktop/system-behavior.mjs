// @ts-check
/** @typedef {import('../ui/desktop-contract.ts').SystemPreferences} SystemPreferences */
/** @typedef {import('../ui/desktop-contract.ts').TrayHandle} TrayHandle */
import {join} from 'node:path';
import {atomicJson,readJson} from './settings.mjs';

/** @type {SystemPreferences} */
const defaults={wakeDuringCollection:false,closeMode:'quit'};
/** @type {ReadonlySet<unknown>} */
const closeModes=new Set(['quit','tray','ask']);
/** @param {string} key @param {unknown} value */
function valid(key,value){
  return key==='wakeDuringCollection'?typeof value==='boolean':key==='closeMode'&&closeModes.has(value);
}

/** @param {import('../ui/desktop-contract.ts').BehaviorHost} options */
export async function desktopBehavior({directory,power,makeTray,window,quit,ask,otherWork=()=>false,report=()=>{}}){
  const path=join(directory,'desktop-behavior-v1.json');
  const stored=/** @type {Record<string,unknown>|null} */ (await readJson(path,{}).catch(()=>({})));
  /** @type {SystemPreferences & Record<string,unknown>} */
  const prefs={...defaults};
  for(const key of Object.keys(defaults))
    if(valid(key,stored?.[key]))
      prefs[key]=/** @type {NonNullable<typeof stored>} */ (stored)[key];
  const tasks=new Set();
  /** @type {number|null} */
  let blocker=null;
  /** @type {TrayHandle|null} */
  let tray=null;
  let closing=false,prompting=false;
  /** @type {Promise<unknown>} */
  let queue=Promise.resolve();
  function reconcile(){
    const needed=!closing&&prefs.wakeDuringCollection&&tasks.size>0;
    try{
      if(needed&&blocker===null)blocker=power.start('prevent-app-suspension');
      if(!needed&&blocker!==null){power.stop(blocker);blocker=null;}
    }catch{report('power_blocker_unavailable');}
  }
  function beginCollection(){
    if(closing)return ()=>{};
    const token=Symbol();tasks.add(token);reconcile();
    return ()=>{if(tasks.delete(token))reconcile();};
  }
  /** @param {Record<string,unknown>} input @returns {Promise<SystemPreferences>} */
  function save(input){
    const keys=Object.keys(input??{});
    if(keys.length!==1||!valid(keys[0],input[keys[0]]))throw Error('invalid_desktop_behavior');
    const key=keys[0],value=input[key];
    const next=queue.then(async()=>{
      const updated={...prefs,[key]:value};await atomicJson(path,updated);Object.assign(prefs,updated);reconcile();
      return {...prefs};
    });
    queue=next.catch(()=>{});return next;
  }
  function restore(){
    const main=window();
    if(closing||!main||main.isDestroyed())return;
    if(main.isMinimized())main.restore();
    main.show();main.focus();
  }
  function shutdown(){
    closing=true;tasks.clear();reconcile();
    if(tray){tray.destroy();tray=null;}
  }
  /** @param {boolean} explicitQuit */
  async function decide(explicitQuit){
    if(prompting||closing)return;
    prompting=true;
    const active=()=>tasks.size>0||otherWork();
    const warning='正在运行的任务将中断。';
    try{
      /** @type {SystemPreferences['closeMode']|'cancel'|undefined} */
      let mode=explicitQuit?'quit':prefs.closeMode;
      let confirmedActive=false;
      if(mode==='ask'){
        confirmedActive=active();
        const choice=await ask({message:'关闭主窗口？',...(confirmedActive?{detail:'退出会中断正在运行的任务。隐藏到系统托盘，任务会继续运行。'}:{}),
          buttons:['继续使用','隐藏到托盘','退出应用'],defaultId:0,cancelId:0});
        mode=/** @type {const} */ (['cancel','tray','quit'])[choice];
      }
      if(closing||mode==='cancel'||!mode)return;
      if(mode==='tray'){
        try{
          if(!tray||tray.isDestroyed())tray=makeTray(restore,()=>void decide(true));
          if(!tray||tray.isDestroyed())throw Error();
        }catch{
          report('tray_unavailable');
          confirmedActive=active();
          const fallback=await ask({message:'系统托盘不可用',...(confirmedActive?{detail:'退出会中断正在运行的任务。'}:{}),buttons:['保持窗口打开','退出应用'],defaultId:0,cancelId:0});
          if(closing||fallback!==1)return;
          mode='quit';
        }
        if(mode==='tray'){window()?.hide();return;}
      }
      if(!confirmedActive&&active()&&await ask({message:'退出工作台？',detail:warning,buttons:['继续使用','退出应用'],defaultId:0,cancelId:0})!==1)return;
      if(!closing)quit();
    }catch{report('window_action_failed');}
    finally{prompting=false;}
  }
  return {preferences:()=>({...prefs}),save,beginCollection,restore,shutdown,
    /** @param {{preventDefault(): void}} event */
    close(event){if(closing)return;event.preventDefault();void decide(false);}};
}
