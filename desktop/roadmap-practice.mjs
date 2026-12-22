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
export async function openRoadmapPractice({parent,token,betaConfig,sidebarMode,pointerMode}){
  const root=await mkdtemp(join(parent,'roadmap-practice-'));
  let server,origin,betaSession;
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
    const localVault=()=>{
      const values=new Map();
      return {available:()=>true,has:async(_key,id)=>values.has(id),save:async(_key,id,value)=>{values.set(id,value)},read:async(_key,id)=>values.get(id),remove:async(_key,id)=>values.delete(id)};
    };
    const mailVault=localVault(),modelVault=localVault();
    const examples=await preparePracticeSnapshot(directories.data,{store,key,mailVault,modelVault});
    server=createAppServer({
      profileStore:store,desktopProfileKey:key,betaConfig,configurationEnv:{},
      roadmapTutorial:true,roadmapPractice:{...examples,sidebarMode,pointerMode},
      workbenchOptions:{vault:mailVault,imapReader:roadmapMailReader},
      opportunityDiscoveryOptions:{sources:roadmapSources,fetcher:roadmapOffline,directoryOptions:{enabled:false}},
      discoverySourceOptions:{fetcher:roadmapOffline},publicSourceOptions:{fetcher:roadmapOffline},
      fetchJobSource:roadmapOffline,checkRecruitment:roadmapOffline,
      aiModelOptions:{enabled:true,vault:modelVault,fetchImpl:roadmapOffline},
      agentOptions:{model:roadmapOffline},
      configurationStatus:()=>({configured:true,desktop:true}),
      requestGuard(request,response){
        response.setHeader('Content-Security-Policy',desktopCsp);
        if(!origin||!requestAllowed(request,origin,token))return false;
        if(request.method!=='GET'&&!(request.method==='POST'&&request.url==='/api/beta-access'&&!betaSession))return false;
        if(betaSession)request.headers.cookie=request.headers.cookie.split(';').filter(field=>!field.trim().startsWith('beta_session=')).concat(betaSession).join('; ');
        return true;
      },
    });
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
    origin='http://127.0.0.1:'+server.address().port;
    const response=await fetch(origin+'/api/beta-access',{method:'POST',headers:{'Content-Type':'application/json',Cookie:'desktop_session='+token,Origin:origin},body:JSON.stringify({access_code:betaConfig.accessCode})});
    betaSession=response.headers.get('set-cookie')?.match(/^beta_session=[^;]+/)?.[0];
    await response.arrayBuffer();
    if(!response.ok||!betaSession)throw Error('practice_session_unavailable');
    return {origin,close};
  }catch(error){await close();throw error}
}
