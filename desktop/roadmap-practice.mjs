// @ts-check
/**
 * @typedef {import('node:http').Server} Server
 * @typedef {import('./roadmap-practice-snapshot.mjs').LocalVault} LocalVault
 * @typedef {{accessCode:string, ttlSeconds:number, windowSeconds:number, maxRequests:number, allowInsecureLocalhost:boolean}} Access
 */
import {randomBytes} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {dirname,join,resolve,basename} from 'node:path';
import {createAppServer} from '../app/server.mjs';
import {createProfileStore} from '../app/profile-store.mjs';
import {preparePracticeSnapshot} from './roadmap-practice-snapshot.mjs';
import {roadmapOffline,roadmapSources,roadmapMailReader} from './roadmap-practice-data.mjs';
import {prepareDirectories} from './settings.mjs';
import {desktopCsp,requestAllowed} from './security.mjs';

// A separate local origin and store keep every tutorial operation away from the workspace.
/** @param {{parent:string,token:string,betaConfig:Access,sidebarMode?:string,pointerMode?:string}} options */
export async function openRoadmapPractice({parent,token,betaConfig,sidebarMode,pointerMode}){
  const root=await mkdtemp(join(parent,'roadmap-practice-'));
  /** @type {Server} */
  let server;
  /** @type {string} */
  let origin;
  /** @type {string|undefined} */
  let betaSession;
  const close=async()=>{
    if(server){
      const stopped=new Promise(resolve=>server.close(resolve));
      server.closeAllConnections();
      await stopped;
    }
    if(dirname(resolve(root))===resolve(parent)&&/^roadmap-practice-[A-Za-z0-9]+$/.test(basename(root)))
      await rm(root,{recursive:true,force:true,maxRetries:3,retryDelay:80}).catch(()=>{});
  };
  try{
    const directories=await prepareDirectories(root);
    const store=createProfileStore(directories.data),key=randomBytes(32).toString('base64url');
    /** @returns {LocalVault} */
    const localVault=()=>{
      /** @type {Map<string,unknown>} */
      const values=new Map();
      return {available:()=>true,has:async(_key,id)=>values.has(id),save:async(_key,id,value)=>{values.set(id,value)},read:async(_key,id)=>values.get(id),remove:async(_key,id)=>values.delete(id)};
    };
    const mailVault=localVault(),modelVault=localVault();
    const examples=await preparePracticeSnapshot(directories.data,{store,key,mailVault,modelVault});
    const options=/** @satisfies {NonNullable<Parameters<typeof createAppServer>[0]> & {
      desktopProfileKey:string, checkRecruitment:()=>Promise<never>, configurationStatus:()=>{configured:boolean,desktop:boolean},
      requestGuard:(req:import("node:http").IncomingMessage,res:import("node:http").ServerResponse)=>boolean
    }} */({
      profileStore:store,desktopProfileKey:key,betaConfig,configurationEnv:{},
      roadmapTutorial:true,roadmapPractice:{...examples,sidebarMode,pointerMode},
      workbenchOptions:{vault:mailVault,imapReader:roadmapMailReader},
      opportunityDiscoveryOptions:{sources:roadmapSources,fetcher:roadmapOffline,directoryOptions:{enabled:false}},
      discoverySourceOptions:{fetcher:roadmapOffline},publicSourceOptions:{fetcher:roadmapOffline},
      fetchJobSource:roadmapOffline,checkRecruitment:roadmapOffline,
      aiModelOptions:{enabled:true,vault:modelVault,fetchImpl:roadmapOffline},
      agentOptions:{model:roadmapOffline},
      configurationStatus:()=>({configured:true,desktop:true}),
      /** @param {import("node:http").IncomingMessage} request @param {import("node:http").ServerResponse} response */
      requestGuard(request,response){
        response.setHeader('Content-Security-Policy',desktopCsp);
        if(!origin||!requestAllowed(request,origin,token))return false;
        if(request.method!=='GET'&&!(request.method==='POST'&&request.url==='/api/beta-access'&&!betaSession))return false;
        if(betaSession)request.headers.cookie=(/** @type {string} */(request.headers.cookie)).split(';').filter(field=>!field.trim().startsWith('beta_session=')).concat(betaSession).join('; ');
        return true;
      },
    });
    server=createAppServer(options);
    await /** @type {Promise<void>} */(new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)}));
    origin='http://127.0.0.1:'+(/** @type {import('node:net').AddressInfo} */(server.address())).port;
    const response=await fetch(origin+'/api/beta-access',{method:'POST',headers:{'Content-Type':'application/json',Cookie:'desktop_session='+token,Origin:origin},body:JSON.stringify({access_code:betaConfig.accessCode})});
    betaSession=response.headers.get('set-cookie')?.match(/^beta_session=[^;]+/)?.[0];
    await response.arrayBuffer();
    if(!response.ok||!betaSession)throw Error('practice_session_unavailable');
    return {origin,close};
  }catch(error){await close();throw error}
}
