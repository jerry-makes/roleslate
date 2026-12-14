import {setTimeout as delay} from 'node:timers/promises';
import {resolveSourceTarget} from './job-source.mjs';
import {readPlatformDOMContent} from './job-platform-content.mjs';
import {JOB_PLATFORMS,platformJobIdentity,parse51jobPublicResponse} from './job-platforms.mjs';
const riskURL=url=>/captcha|security|verify|\/intercept\//i.test(url.hostname+url.pathname);
const owns=(host,domain)=>host===domain||host.endsWith('.'+domain);
const verificationTitle=value=>/^(?:Security Verification|安全验证|请稍候|访问受限|验证中心|Verify you are human)(?:\s*[-—|·]\s*.*)?$/i.test(String(value).trim());
export function platformVerificationHTML(value){
 const html=String(value??''),title=html.match(/<title\b[^>]*>([^<]*)<\/title>/i)?.[1]??'';
 // Some 200 challenge documents have no title. Stop before their script executes.
 return verificationTitle(title)||!/<h1\b/i.test(html)&&/\bacw_sc__v2\b|\baliyun_waf\b|(?:src|action)\s*=\s*["'][^"']*(?:\/captcha(?:[/?"']|$)|\/intercept\/)/i.test(html);
}
export function platformRequestAllowed(config,value,method,type,{login=false,body=''}={}){
 let url;try{url=new URL(value);}catch{return false;}if(url.protocol!=='https:'||url.username||url.password)return false;
 if(login)return ['GET','POST','OPTIONS'].includes(method)&&(type!=='document'||owns(url.hostname,config.domain));
 if(type==='document')return method==='GET'&&owns(url.hostname,config.domain)&&!riskURL(url)&&!/(?:login|passport|resume|apply|chat|message)/i.test(url.pathname);
 if(['image','font','media'].includes(type))return false;
 if(config.id==='51job'&&url.hostname==='oauth.51job.com'&&url.pathname==='/ajax/get_token.php'&&method==='POST'&&!body)return true;
 if(method!=='GET')return false;
 if(['script','stylesheet'].includes(type))return !riskURL(url);
 return owns(url.hostname,config.domain)&&!riskURL(url)&&!/(?:resume|apply|deliver|friend\/add|chat|message|logout|delete)/i.test(url.pathname);
}
export function createJobPlatformBrowser(id,{launch,resolve=resolveSourceTarget,readyMs=10000,pageSize=10}={}){
 const config=JOB_PLATFORMS[id];if(!config)throw Error('invalid_discovery_source');
 const start=async(headless,storageState,{signal,beforeBrowserRequest=()=>{}}={})=>{
  let browser;try{browser=await (launch??(async options=>{const {chromium}=await import('playwright-core');return chromium.launch({channel:'msedge',...options});}))({headless});}catch{throw Error('source_browser_unavailable');}
  const abort=()=>void browser.close().catch(()=>{});
  try{
  const context=await browser.newContext({...(storageState?{storageState}:{}),serviceWorkers:'block',acceptDownloads:false,viewport:{width:1280,height:900}});let blocked=null;
  signal?.addEventListener('abort',abort,{once:true});const hosts=new Map();
  await context.route('**/*',async route=>{const req=route.request();try{
   signal?.throwIfAborted();const url=new URL(req.url());if(headless&&req.resourceType()==='document'&&riskURL(url))blocked='source_verification_required';
   if(!platformRequestAllowed(config,req.url(),req.method(),req.resourceType(),{login:!headless,body:req.postData()??''}))return route.abort();
   if(!hosts.has(url.hostname))hosts.set(url.hostname,resolve(url.href));await hosts.get(url.hostname);if(headless)beforeBrowserRequest();
   if(headless&&(req.resourceType()==='document'||id==='51job'&&url.pathname==='/api/job/search-pc')){
    let target=url,response;for(let redirects=0;redirects<4;redirects++){
     response=await route.fetch({url:target.href,maxRedirects:0,timeout:15000});
     if(response.status()<300||response.status()>=400)break;
     const next=new URL(response.headers().location??target.href,target);await response.dispose();
     if(riskURL(next)){blocked='source_verification_required';return route.abort();}
     if(/login|passport/i.test(next.hostname+next.pathname)){blocked='source_login_required';return route.abort();}
     if(!owns(next.hostname,config.domain)||next.protocol!=='https:'||next.pathname.replace(/\/$/,'')!==url.pathname.replace(/\/$/,'')){blocked='source_access_required';return route.abort();}
     beforeBrowserRequest();target=next;if(redirects===3){blocked='source_access_required';return route.abort();}
    }
    if([401,403,429].includes(response.status())){blocked=response.status()===429?'source_rate_limited':response.status()===401?'source_login_required':'source_access_required';await response.dispose();return route.abort();}
    if(/text\/html/i.test(response.headers()['content-type']??'')){const html=await response.text();if(platformVerificationHTML(html)){blocked='source_verification_required';await response.dispose();return route.abort();}}
    await route.fulfill({response});await response.dispose();
   }else await route.continue();
  }catch(error){if(/budget/.test(error.message))blocked=error.message;await route.abort().catch(()=>{});}});
  const page=await context.newPage();page.setDefaultTimeout(readyMs);
  const check=async target=>{signal?.throwIfAborted();if(blocked)throw Error(blocked);if(riskURL(new URL(target.url())))throw Error('source_verification_required');const state=await target.evaluate(()=>{
   const visible=node=>node.getClientRects().length&&getComputedStyle(node).visibility!=='hidden';if(/^(?:Security Verification|安全验证|请稍候|访问受限)(?:\s*[-—|·]\s*.*)?$/i.test(document.title.trim()))return 'source_verification_required';
   if([...document.querySelectorAll('[class*="captcha"],iframe[src*="captcha"],iframe[src*="verify"]')].some(visible))return 'source_verification_required';
   if([...document.querySelectorAll('button,a,p,div')].some(node=>visible(node)&&/^(?:登录查看完整内容|登录后查看|请先登录|请登录后查看)$/.test(node.innerText?.trim()??'')))return 'source_login_required';return null;
  });if(state)throw Error(state);};
  const navigate=async(target,url)=>{try{await target.goto(url,{waitUntil:'domcontentloaded',timeout:20000});}catch{signal?.throwIfAborted();if(blocked)throw Error(blocked);throw Error('source_network_failed');}await check(target);};
  return {page,context,check,navigate,snapshot:async()=>({cookies:(await context.cookies()).filter(cookie=>owns(String(cookie.domain).replace(/^\./,''),config.domain)),origins:[]}),async close(){signal?.removeEventListener('abort',abort);await browser.close().catch(()=>{});}};
  }catch(error){signal?.removeEventListener('abort',abort);await browser.close().catch(()=>{});throw error;}
 };
 return {
  async openLogin(){const h=await start(false);try{await h.page.goto(config.sourceUrl,{waitUntil:'domcontentloaded',timeout:20000});}catch{await h.close();throw Error('source_browser_unavailable');}return {close:h.close,isClosed:()=>h.page.isClosed(),async verify(){if(h.page.isClosed())throw Error('source_login_window_closed');await h.check(h.page);const authenticated=await h.page.evaluate(()=>{const visible=node=>node?.getClientRects().length>0;return [...document.querySelectorAll('a,button')].some(node=>/^(?:退出登录|退出账号|安全退出|退出)$/.test(node.textContent?.trim()??'')&&visible(node))||[...document.querySelectorAll('.user-name,.account-name,.header-user-name,.login-user')].some(node=>visible(node)&&node.textContent?.trim());});if(!authenticated)throw Error('source_login_incomplete');const state=await h.snapshot();if(!state.cookies.length)throw Error('source_login_incomplete');return state;}};},
  async openCollection(storageState,options={}){
   const h=await start(true,storageState,options),signal=options.signal,apiDetails=new Map();let scopeKey=null;
   const readList=()=>h.page.evaluate(config=>{
    const rows=[];for(const link of document.querySelectorAll('a[href]')){if(!link.getClientRects().length)continue;const card=link.closest(config.card);if(!card)continue;const text=node=>(node?.innerText??'').trim();const title=link.getAttribute('title')||text(link.querySelector('.job-name,.job-title,.title'))||text(link);if(title.length>200)continue;rows.push({url:link.href,title,company:text(card.querySelector(config.company)),location:text(card.querySelector(config.location)),salary:text(card.querySelector('.salary,.job-salary,.sal'))});}return rows;
   },config);
   return {close:h.close,snapshot:h.snapshot,
    async search(scope,pageNumber,{previousIDs}={}){
     signal?.throwIfAborted();await delay(options.intervalMs??0,undefined,{signal});const key=JSON.stringify(scope);
     if(scopeKey!==key){scopeKey=key;const url=new URL(config.sourceUrl);if(scope.direction)url.searchParams.set(id==='liepin'?'key':id==='51job'?'keyword':'kw',scope.direction);await h.navigate(h.page,url.href);}
     if(id==='51job'){
      await h.check(h.page);let result;try{result=await h.page.evaluate(async({direction,pageNumber,pageSize})=>{const url=new URL('/api/job/search-pc',location.origin);for(const [name,value]of Object.entries({api_key:'51job',timestamp:String(Date.now()),keyword:direction,searchType:'2',pageNum:String(pageNumber),pageSize:String(pageSize),sortType:'0',source:'1',scene:'7'}))url.searchParams.set(name,value);const response=await fetch(url);if(response.status!==200||!response.headers.get('content-type')?.includes('json'))return {denied:true};return {body:await response.json()};},{direction:scope.direction,pageNumber,pageSize});}catch{await h.check(h.page);throw Error('source_network_failed');}
      await h.check(h.page);if(result.denied)throw Error('source_access_required');const parsed=parse51jobPublicResponse(result.body,{page:pageNumber,pageSize});for(const item of parsed.items)apiDetails.set(item.externalId,item);return parsed;
     }
     else if(pageNumber>1){const next=h.page.locator('a[aria-label="下一页"],button[aria-label="下一页"],.pagination-next:not(.disabled),.el-pagination .btn-next:not([disabled])').first();if(!await next.count())throw Error('source_pagination_unconfirmed');await next.click();}
     const until=Date.now()+readyMs;while(Date.now()<until){await h.check(h.page);const raw=await readList(),items=[],seen=new Set();for(const row of raw)try{const identity=platformJobIdentity(id,row.url);if(!seen.has(identity.externalId)&&row.title){seen.add(identity.externalId);items.push({...row,...identity});}}catch{}
      if(items.length&&(!previousIDs||items.some(row=>!previousIDs.has(row.externalId))))return {items,loaded:true,hasMore:null};await delay(100,undefined,{signal});
     }throw Error('source_structure_changed');
    },
    async detail(listed){
     if(id==='51job'&&apiDetails.has(listed.externalId))return {...apiDetails.get(listed.externalId)};
     await delay(options.intervalMs??0,undefined,{signal});const page=await h.context.newPage();try{await h.navigate(page,listed.sourceUrl);const identity=platformJobIdentity(id,page.url());if(identity.externalId!==listed.externalId)throw Error('source_identity_mismatch');
      const until=Date.now()+readyMs;while(Date.now()<until){await h.check(page);const detail=await page.evaluate(config=>{
       const text=selector=>(document.querySelector(selector)?.innerText??'').trim();let structured=null;
       for(const script of document.querySelectorAll('script[type="application/ld+json"]'))try{const data=JSON.parse(script.textContent),all=Array.isArray(data)?data:data['@graph']??[data],jobs=all.filter(row=>row?.['@type']==='JobPosting');if(jobs.length===1)structured=jobs[0];}catch{}
       return {declaredURL:typeof structured?.url==='string'?new URL(structured.url,location.href).href:'',title:structured?.title||text(config.title),company:structured?.hiringOrganization?.name||text(config.company),description:structured?.description||'',requirements:typeof structured?.qualifications==='string'?structured.qualifications:'',location:structured?.jobLocation?.address?.addressLocality||text(config.location),salary:text('.salary,.job-salary,.sal'),education:'',experience:'',employmentType:''};
      },config);if(!detail.description)detail.description=await page.evaluate(readPlatformDOMContent,config.description);if(detail.title&&detail.company&&detail.description)return {...detail,...identity};await delay(100,undefined,{signal});}throw Error('source_incomplete_details');
     }finally{await page.close().catch(()=>{});}
    }
   };
  }
 };
}
