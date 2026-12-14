import {setTimeout as delay} from 'node:timers/promises';
import {resolveSourceTarget} from './job-source.mjs';
import {readPlatformDOMContent} from './job-platform-content.mjs';
import {BOSS_SOURCE,BOSS_LOGIN_URL,bossIdentity,bossSearchURL,parseBossListResponse,parseBossDetailResponse} from './boss-source.mjs';

const jobLists=new Set(['/wapi/zpgeek/search/joblist.json','/wapi/zpgeek/pc/recommend/job/list.json']);
const jobDetails=new Set(['/wapi/zpgeek/job/detail.json','/wapi/zpgeek/job/detail','/wapi/zpgeek/job/card.json']);
const searchBootstrap=new Set(['/wapi/zpgeek/pc/all/filter/conditions.json']);
const site=host=>host==='zhipin.com'||host.endsWith('.zhipin.com');
const assets=host=>site(host)||host==='bosszhipin.com'||host.endsWith('.bosszhipin.com');
export function bossRequestAllowed(value,method,type,{login=false}={}){
 let url;try{url=new URL(value);}catch{return false;}
 if(url.protocol!=='https:'||url.username||url.password)return false;
 if(login)return ['GET','POST','OPTIONS'].includes(method)&&(type!=='document'||site(url.hostname));
 if(!assets(url.hostname))return false;
 if(['xhr','fetch'].includes(type))return url.hostname==='www.zhipin.com'&&((['GET','POST'].includes(method)&&(jobLists.has(url.pathname)||jobDetails.has(url.pathname)))||(method==='GET'&&searchBootstrap.has(url.pathname)));
 if(method!=='GET')return false;
 if(type==='document')return url.hostname==='www.zhipin.com'&&(/^\/job_detail\/[A-Za-z0-9_-]+\.html$/.test(url.pathname)||/^\/web\/geek\/jobs?\/?$/.test(url.pathname));
 return ['script','stylesheet','other'].includes(type)&&!/(?:captcha|\/verify|\/security)/i.test(url.pathname);
}
export async function bossPageState(page){
 const url=new URL(page.url());if(url.hostname!=='www.zhipin.com')return 'source_access_required';
 if(/\/passport\/.*security|captcha|\/verify|security-check/i.test(url.pathname))return 'source_verification_required';
 if(/\/web\/user\/|\/login(?:\/|$)/i.test(url.pathname))return 'source_login_required';
 return page.evaluate(()=>{
  const visible=node=>!!node&&node.getClientRects().length>0&&getComputedStyle(node).visibility!=='hidden';
  const text=(document.body?.innerText??'').slice(0,16000),hasJobs=!!document.querySelector('a[href*="/job_detail/"],.job-sec-text,.job-description');
  if([...document.querySelectorAll('.geetest_panel,.captcha,[class*="security-check"],iframe[src*="captcha"],iframe[src*="verify"]')].some(visible))return 'source_verification_required';
  if(!hasJobs&&/安全验证|完成验证|请稍候/.test(text))return 'source_verification_required';
  if(/访问过于频繁|请求过于频繁|访问频率过高/.test(text))return 'source_rate_limited';
  if(!hasJobs&&/账号异常|账号受限|访问被拒绝/.test(text))return 'source_access_required';
  if([...document.querySelectorAll('.login-dialog,.sign-form,[class*="login-wrap"]')].some(visible))return 'source_login_required';
  return null;
 });
}
const cleanState=cookies=>({cookies:cookies.filter(cookie=>site(String(cookie.domain??'').replace(/^\./,''))),origins:[]});
// Observe a native warning from the official login script; do not intercept or
// alter the site's check. Raw messages, console arguments and scopes are unused.
export function bossLoginEnvironmentRejection(entry){
 if(entry?.source!=='javascript'||!['warning','error'].includes(entry.level))return null;
 return entry.stackTrace?.callFrames?.some(frame=>{
  if(frame.functionName!=='onDevToolOpen')return false;
  try{const url=new URL(frame.url);return url.protocol==='https:'&&url.hostname==='static.zhipin.com'&&url.pathname.startsWith('/zhipin-sign/');}catch{return false;}
 })?'source_login_environment_rejected':null;
}
// Stop an automatic main-document loop; never retry or bypass a platform challenge.
export function createBossLoginNavigationGuard({now=Date.now}={}){
 const visits=[];return value=>{const url=new URL(value),time=now();while(visits.length&&time-visits[0].time>12000)visits.shift();const key=url.origin+url.pathname;visits.push({key,time});return visits.filter(v=>v.key===key).length>5||visits.length>12?'source_login_redirect_loop':null;};
}
export function createBossBrowserDriver({launch,resolve=resolveSourceTarget,readyMs=12000}={}){
 const start=async(headless,storageState,{signal,beforeBrowserRequest=()=>{}}={})=>{
  signal?.throwIfAborted();let browser;
  try{browser=await (launch??(async options=>{const {chromium}=await import('playwright-core');return chromium.launch({channel:'msedge',...options});}))({headless});}catch{throw Error('source_browser_unavailable');}
  let context,blocked=null;const abort=()=>{void browser.close().catch(()=>{});};signal?.addEventListener('abort',abort,{once:true});
  try{
   context=await browser.newContext({...(storageState?{storageState}:{}),serviceWorkers:'block',acceptDownloads:false,viewport:{width:1280,height:900}});
   const hosts=new Map(),loginNavigation=createBossLoginNavigationGuard();
   await context.route('**/*',async route=>{
    try{
     const request=route.request(),url=new URL(request.url());signal?.throwIfAborted();
     if(!headless&&request.resourceType()==='document'&&!request.frame().parentFrame()){
      blocked=blocked??loginNavigation(request.url());if(blocked)return await route.abort();
     }
     if(headless&&/\/passport\/.*security|captcha|\/verify|security-check/i.test(url.pathname)&&request.resourceType()==='document')blocked='source_verification_required';
     if(!bossRequestAllowed(request.url(),request.method(),request.resourceType(),{login:!headless}))return await route.abort();
     if(!hosts.has(url.hostname))hosts.set(url.hostname,resolve(url.href));await hosts.get(url.hostname);
     if(headless)beforeBrowserRequest();signal?.throwIfAborted();
     if(headless&&request.resourceType()==='document'){
      // A browser can follow a redirected document without another route callback.
      // Inspect the first response without following any redirect or challenge.
      const response=await route.fetch({maxRedirects:0,timeout:15000}),status=response.status();
      if(status>=300&&status<400){const location=new URL(response.headers().location??request.url(),request.url());blocked=/\/passport\/.*security|captcha|\/verify/i.test(location.pathname)?'source_verification_required':/\/web\/user\/|\/login/i.test(location.pathname)?'source_login_required':'source_access_required';await response.dispose?.();return await route.abort();}
      if([401,403,429].includes(status)){blocked=status===429?'source_rate_limited':status===401?'source_login_required':'source_access_required';await response.dispose?.();return await route.abort();}
      if(/text\/html/i.test(response.headers()['content-type']??'')){const html=await response.text();if(/<title>[^<]*(?:请稍候|安全验证|访问受限)/i.test(html)){blocked='source_verification_required';await response.dispose?.();return await route.abort();}}
      await route.fulfill({response});await response.dispose?.();
     }else await route.continue();
    }catch(error){if(/budget/.test(error.message))blocked=error.message;await route.abort().catch(()=>{});}
   });
   context.on('page',page=>{
    page.on('download',download=>void download.cancel());
    if(!headless&&typeof context.newCDPSession==='function')void context.newCDPSession(page).then(async session=>{
     session.on('Log.entryAdded',({entry})=>{blocked??=bossLoginEnvironmentRejection(entry);});
     await session.send('Log.enable');
    }).catch(()=>{});
   });
   const page=await context.newPage();page.setDefaultTimeout(readyMs);
   return {browser,context,page,get blocked(){return blocked;},check(){signal?.throwIfAborted();if(blocked)throw Error(blocked);},async close(){signal?.removeEventListener('abort',abort);await browser.close().catch(()=>{});},async snapshot(){return cleanState(await context.cookies('https://www.zhipin.com'));}};
  }catch(error){signal?.removeEventListener('abort',abort);await browser.close().catch(()=>{});throw error;}
 };
 return {
  async openLogin(){
   const handle=await start(false);try{await handle.page.goto(BOSS_LOGIN_URL,{waitUntil:'domcontentloaded',timeout:20000});}catch{const failure=handle.blocked??'source_login_navigation_failed';await handle.close();throw Error(failure);}
   const failure=()=>handle.blocked??(/^about:/.test(handle.page.url())?'source_login_blank_page':/^(?:chrome-error|edge-error):/.test(handle.page.url())?'source_login_navigation_failed':null);
   if(failure()){const reason=failure();await handle.close();throw Error(reason);}
   return {...handle,failure,isClosed:()=>handle.page.isClosed(),async verify(){if(handle.page.isClosed())throw Error('source_login_window_closed');if(failure())throw Error(failure());const url=new URL(handle.page.url());if(/\/passport\/.*security|captcha|\/verify/i.test(url.pathname))throw Error('source_verification_required');if(url.origin!=='https://www.zhipin.com'||!/^\/web\/geek\/jobs?\/?$/.test(url.pathname))throw Error('source_login_incomplete');const risk=await bossPageState(handle.page);if(risk)throw Error(risk);const cookies=await handle.context.cookies('https://www.zhipin.com');if(!cookies.some(cookie=>['wt2','zp_at','bst'].includes(cookie.name)))throw Error('source_login_incomplete');return handle.snapshot();}};
  },
  async openCollection(storageState,options={}){
   const handle=await start(true,storageState,options),{page,context}=handle,signal=options.signal;
   let listCapture=null,detailCapture=null,expected=null,responseError=null,scopeKey=null,listPending=null,listEpoch=0,expectedCity=null;
   const check=async(target=page)=>{handle.check();if(responseError)throw responseError;const state=await bossPageState(target);if(state)throw Error(state);};
   const navigate=async(target,url)=>{try{await target.goto(url,{waitUntil:'domcontentloaded'});}catch{handle.check();signal?.throwIfAborted();throw Error('source_network_failed');}};
   page.on('response',response=>{
    let url;try{url=new URL(response.url());}catch{return;}
    if(url.origin!=='https://www.zhipin.com'||!jobLists.has(url.pathname))return;
    const active=scopeKey,epoch=listEpoch;if(expectedCity&&url.searchParams.has('city')&&url.searchParams.get('city')!==expectedCity)return;
    const pending=response.json().then(body=>{if(active!==scopeKey||epoch!==listEpoch)return;try{listCapture=parseBossListResponse(body);}catch(error){responseError=error;}}).catch(()=>{});listPending=pending;void pending.finally(()=>{if(listPending===pending)listPending=null;});
   });
   const readDOMList=()=>page.evaluate(()=>{
    const visible=node=>node?.getClientRects().length>0,text=node=>(node?.innerText??'').trim();const rows=[];
    for(const link of document.querySelectorAll('a[href*="/job_detail/"]')){
     if(!visible(link))continue;const card=link.closest('.job-card-wrapper,.job-card-body,.job-primary,li');if(!card)continue;
     const title=text(card.querySelector('.job-name,.job-title'))||text(link.querySelector('.job-name,.job-title'));
     const company=text(card.querySelector('.company-name,.company-text .name'));
     if(!title||!company)continue;
     rows.push({url:link.href,title,company,location:text(card.querySelector('.job-area,.job-area-wrapper')),salary:text(card.querySelector('.salary,.red')),education:'',experience:'',employmentType:''});
    }
    return rows;
   });
   async function waitList(previousIDs){
    const started=Date.now(),until=started+readyMs;while(Date.now()<until){await check();if(listPending)await listPending;handle.check();if(responseError)throw responseError;if(listCapture&&(!previousIDs||listCapture.items.some(item=>!previousIDs.has(item.externalId))))return listCapture;
     const raw=await readDOMList(),items=[];for(const row of raw)try{items.push({...row,...bossIdentity(row.url)});}catch{}
     if(items.length&&Date.now()-started>=Math.min(500,readyMs/2)&&(!previousIDs||items.some(item=>!previousIDs.has(item.externalId))))return {items,loaded:true,hasMore:null};
     if(listCapture&&listCapture.items.length===0)return listCapture;
     await delay(100,undefined,{signal});
    }throw Error(previousIDs?'source_pagination_unconfirmed':'source_structure_changed');
   }
   async function selectCity(city){
    if(!city)return;
    const wanted=city.replace(/市$/,'');
    const readLink=()=>page.evaluate(wanted=>{for(const link of document.querySelectorAll('a[href*="city="]'))if((link.innerText??'').trim().replace(/市$/,'')===wanted){const url=new URL(link.href);if(url.origin===location.origin&&/^\d{9}$/.test(url.searchParams.get('city')??''))return url.searchParams.get('city');}return null;},wanted);
    let code=await readLink();
    if(!code){const trigger=page.locator('.city-label,.city-select,.city-switch').filter({visible:true}).first();if(await trigger.count())await trigger.click();
     code=await readLink();
     if(!code){const picked=await page.evaluate(wanted=>{const roots=document.querySelectorAll('.city-box,.city-dialog,.city-panel,.city-list,.city-wrapper');for(const root of roots)for(const node of root.querySelectorAll('a,button,span'))if(node.getClientRects().length&&(node.textContent??'').trim().replace(/市$/,'')===wanted){node.click();return true;}return false;},wanted);if(picked){await page.waitForFunction(()=>/^\d{9}$/.test(new URL(location.href).searchParams.get('city')??''),undefined,{timeout:4000}).catch(()=>{});code=new URL(page.url()).searchParams.get('city');}}
    }
    if(!code||!/^\d{9}$/.test(code))throw Error('source_city_unconfirmed');
    const target=new URL(page.url());target.searchParams.set('city',code);expectedCity=code;listEpoch++;listPending=null;listCapture=null;responseError=null;await navigate(page,target.href);await check();
    if(new URL(page.url()).searchParams.get('city')!==code)throw Error('source_city_unconfirmed');
   }
   return {snapshot:handle.snapshot,close:handle.close,
    async search(scope,pageNumber,{previousIDs}={}){
     await delay(options.intervalMs??0,undefined,{signal});
     const key=JSON.stringify(scope);
     if(scopeKey!==key){scopeKey=key;expectedCity=null;listEpoch++;listPending=null;listCapture=null;responseError=null;await navigate(page,bossSearchURL(scope.direction));await check();await selectCity(scope.city);}
     else if(pageNumber>1){listCapture=null;await page.evaluate(()=>{const box=document.querySelector('.job-list-box,.job-list-container,.search-job-result');(box??document.scrollingElement).scrollTop=(box??document.scrollingElement).scrollHeight;window.scrollTo(0,document.body.scrollHeight);});}
     const capture=await waitList(pageNumber>1?previousIDs:null);return capture;
    },
    async detail(listed){
     await delay(options.intervalMs??0,undefined,{signal});handle.check();expected=listed;detailCapture=null;responseError=null;
     const detailPage=await context.newPage();detailPage.setDefaultTimeout(readyMs);
     detailPage.on('response',response=>{let url;try{url=new URL(response.url());}catch{return;}if(url.origin!=='https://www.zhipin.com'||!jobDetails.has(url.pathname))return;const row=expected;void response.json().then(body=>{if(row!==expected)return;try{detailCapture=parseBossDetailResponse(body,row);}catch(error){if(error.message!=='source_structure_changed')responseError=error;}}).catch(()=>{});});
     try{
      await navigate(detailPage,listed.sourceUrl);await check(detailPage);if(bossIdentity(detailPage.url()).externalId!==listed.externalId)throw Error('source_identity_mismatch');
      const until=Date.now()+readyMs;while(Date.now()<until){await check(detailPage);if(detailCapture?.title&&detailCapture.company&&detailCapture.description)return detailCapture;
       const raw=await detailPage.evaluate(()=>{const text=selector=>(document.querySelector(selector)?.innerText??'').trim();return {title:text('.job-banner .name h1,.job-name h1,.job-title h1'),company:text('.sider-company .company-info a,.company-info .company-name,.company-name'),salary:text('.job-banner .salary'),location:'',education:'',experience:'',employmentType:''};});
       raw.description=await detailPage.evaluate(readPlatformDOMContent,'.job-sec-text,.job-description');
       const merged={...raw,...bossIdentity(detailPage.url())};if(detailCapture)for(const [key,value]of Object.entries(detailCapture))if(value)merged[key]=value;
       if(merged.title&&merged.company&&merged.description)return merged;await delay(100,undefined,{signal});
      }throw Error('source_incomplete_details');
     }finally{expected=null;await detailPage.close().catch(()=>{});}
    }
   };
  }
 };
}
