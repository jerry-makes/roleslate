// Ordinary fresh Edge public pages only: no imported cookies, token replay, stealth or challenge solving.
import {plainText,sourceURL,sourceDate,resolveSourceTarget} from './job-source.mjs';
import {hotjobDate} from './hotjob-adapter.mjs';
import catalog from './recruitment-sources.json' with {type:'json'};
export const BROWSER_ATS_LIMITS=Object.freeze({pages:15,details:400,runMs:150000,intervalMs:800});
export const BROWSER_ATS_SOURCES=Object.freeze(catalog.browserCompanies.map(row=>{const info=identifyBrowserAts(row.url);return {...info,id:info.adapterId+':'+info.board,name:row.name,sourceType:'html',category:'企业官方招聘',limits:BROWSER_ATS_LIMITS,coverage:'公开网页分批读取，无需招聘平台账号'};}));
export function identifyBrowserAts(value){const url=sourceURL(value);if(url.protocol!=='https:'||url.search)throw Error('discovery_source_unsupported');
 const moka=url.hostname==='app.mokahr.com'&&url.pathname.match(/^\/(campus|social)-recruitment\/([\w-]+)\/(\d+)\/?$/);
 if(moka&&['','#/jobs'].includes(url.hash))return {adapterId:'moka_public',board:moka.slice(1).join('-'),sourceUrl:url.origin+url.pathname.replace(/\/$/,'')+'#/jobs'};
 if((/^[-a-z\d]+\.jobs\.feishu\.cn$/.test(url.hostname)||/^[-a-z\d]+\.jobs\.f\.mioffice\.cn$/.test(url.hostname)||url.hostname==='jobs.bytedance.com')&&/^\/[\w-]+\/position\/?$/.test(url.pathname)&&!url.hash)
  return {adapterId:'feishu_public',board:url.hostname.replaceAll('.','-')+'-'+url.pathname.split('/')[1],sourceUrl:url.origin+url.pathname.replace(/\/$/,'')};
 throw Error('discovery_source_unsupported');
}
const mokaPosts=['/api/outer/ats-apply/website/jobs/v2','/api/outer/ats-apply/website/job','/api/outer/ats-jc-apply/website/feature-switches','/api/outer/ats-apply/privacy-policy/get','/api/outer/ats-apply/website/jobs/departments/flat','/api/outer/ats-apply/website/jobs/departments/structure','/api/outer/ats-apply/website/listCountryCallingCodes','/api/outer/ats-apply/store/filters','/api/outer/ats-apply/website/jobs/recent','/api/outer/ats-apply/website/group-by-job'];
export function browserRequestAllowed(value,method,type,entry){let url;try{url=sourceURL(value);}catch{return false;}
 if(url.protocol!=='https:'||['image','media','font'].includes(type))return false;
 const host=new URL(entry.sourceUrl).hostname,same=url.hostname===host;
 if(method==='POST')return same&&(entry.adapterId==='moka_public'?mokaPosts.includes(url.pathname):['/api/v1/csrf/token','/api/v1/search/job/posts'].includes(url.pathname));
 if(method!=='GET')return false;
 if(same)return !/\/(?:apply|submit|login|passport|account)(?:\/|$)/i.test(url.pathname);
 return ['script','stylesheet'].includes(type)&&(/(?:^|\.)(?:mokahr\.com|feishucdn\.com|bytescm\.com|ibytedapm\.com)$/.test(url.hostname)||['cstaticdun-v6.126.net','verify.snssdk.com'].includes(url.hostname));
}
export function feishuJob(row,source,company){if(!/^\d{10,30}$/.test(String(row.id))||typeof row.title!=='string'||!company)throw Error('discovery_source_structure_changed');
 const duties=plainText(row.description),requirements=plainText(row.requirement),description=duties||(!requirements?'来源未提供职位描述。':'');
 const places=[row.city_info,...(Array.isArray(row.city_list)?row.city_list:[])].filter(Boolean).map(v=>v.name??v.zh_name??'').filter(Boolean);
 return {title:row.title,company,location:[...new Set(places)].join('、'),salary:null,education:null,experience:null,
  employmentType:[row.recruit_type?.parent?.name,row.recruit_type?.name].filter(Boolean).join(' · '),description,requirements,rawContent:[description,requirements].filter(Boolean).join('\n\n'),
  sourceName:source.name,sourceUrl:source.sourceUrl+'/'+row.id+'/detail',externalId:String(row.id),publishedAt:Number.isSafeInteger(row.publish_time)&&row.publish_time>0?new Date(row.publish_time).toISOString():sourceDate(row.publish_time),recruitmentStatus:'unknown',detailState:duties&&requirements?'detail_complete':'detail_incomplete'};
}
export function mokaLocation(tags){const value=tags.at(-1)?.trim()??'';
 // Moka's shared info slots also contain departments; only the last, explicit place is a location.
 return value.length<=100&&(/(?:省|市|自治区|自治州|特别行政区)(?:[、·\s]|$)/.test(value)||/^(?:北京|上海|天津|重庆|广州|深圳|杭州|南京|成都|武汉|西安|苏州|全国|海外)$/.test(value))?value:'';
}
export function mokaDetailText(body,title,description){const name=body.match(/职位信息[\s\S]*?(?:职位名称[：:\s]+)+([^\n]+)/)?.[1]?.trim(),start=body.indexOf('职位描述'),end=body.indexOf('职位信息',start+4),identity=v=>String(v??'').normalize('NFKC').replace(/\s+/g,'');
 if(identity(name)!==identity(title)||start<0||end<0)throw Object.assign(Error('discovery_source_identity_mismatch'),{actualTitle:name});
 const text=description?.trim()??body.slice(start+4,end).trim();if(!text||text.length>50000)throw Error('discovery_incomplete_jd');return text;
}
export function createBrowserAtsAdapter(adapterId,{limits=BROWSER_ATS_LIMITS,launch}={}){return {adapterId,fixtureOnly:false,sourceType:'html',parser:'HTML',limits,
 canHandle:url=>{try{return identifyBrowserAts(url).adapterId===adapterId;}catch{return false;}},validateSource:url=>{if(identifyBrowserAts(url).adapterId!==adapterId)throw Error('invalid_discovery_source');},normalizeCandidate:row=>row,
 async discover(source,{fetch,signal,cursor,onBatch,probe=false,beforeBrowserRequest=()=>{}}={}){
  const entry=identifyBrowserAts(source.sourceUrl),{chromium}=await import('playwright-core');
  if(fetch){try{const robots=await fetch(new URL(source.sourceUrl).origin+'/robots.txt');
 if(!/<html|<!doctype/i.test(robots.text)&&/User-agent:\s*\*/i.test(robots.text))for(const match of robots.text.matchAll(/^Disallow:\s*(\/[^\s]*)/gmi))if(match[1]==='/'||new URL(source.sourceUrl).pathname.startsWith(match[1]))throw Error('source_policy_restricted');
   }catch(error){if(error.httpStatus!==404)throw error;}}
  signal?.throwIfAborted();
  let browser;try{browser=await (launch??(()=>chromium.launch({channel:'msedge',headless:true})))();}catch{throw Error('source_browser_unavailable');}
  const siteControl=new AbortController(),own=AbortSignal.any([AbortSignal.timeout(limits.runMs),siteControl.signal,...(signal?[signal]:[])]),abort=()=>{void browser.close().catch(()=>{});};own.addEventListener('abort',abort,{once:true});
  const items=[],seen=new Set(),fingerprints=new Set(),stats={pages:0,listed:0,details:0,roles:0,failed:0,requests:0,hasMore:true,pagination:'partial',nextCursor:null,browserStarted:true};let stage='context';
  let pageNumber=cursor?.board===entry.board&&Number.isInteger(cursor.page)&&cursor.page>0&&cursor.page<10000?cursor.page:1,flushed=0;
  let offset=cursor?.board===entry.board&&Number.isInteger(cursor.offset)&&cursor.offset>=0&&cursor.offset<=100?cursor.offset:0;
  const flush=async()=>{stats.roles=items.length;stats.nextCursor=stats.hasMore?{board:entry.board,page:pageNumber,offset}:null;if(onBatch){await onBatch({items:items.slice(flushed),diagnostics:structuredClone(stats)});flushed=items.length;}};
  try{own.throwIfAborted();const context=await browser.newContext({serviceWorkers:'block',acceptDownloads:false}),hosts=new Map();
   const origin=new URL(source.sourceUrl).origin;
   context.on('response',response=>{
    if(!own.aborted&&response.status()===429&&new URL(response.url()).origin===origin){
     stats.retryAfter=response.headers()['retry-after'];
     siteControl.abort(Error('source_rate_limited'));
    }
   });
   await context.route('**/*',async route=>{try{const request=route.request();if(own.aborted||!browserRequestAllowed(request.url(),request.method(),request.resourceType(),entry))return await route.abort();
    const url=new URL(request.url());if(!hosts.has(url.hostname))hosts.set(url.hostname,resolveSourceTarget(url.href));await hosts.get(url.hostname);
    own.throwIfAborted();stats.requests++;await beforeBrowserRequest(url.href);own.throwIfAborted();await route.continue();
   }catch{await route.abort().catch(()=>{});}});
   const page=await context.newPage();page.setDefaultTimeout(15000);let captured=null,detailPage=null;
   page.on('response',response=>{if(response.url().startsWith(new URL(source.sourceUrl).origin+'/api/v1/search/job/posts')&&response.status()===200)void response.json().then(v=>{if(v.code===0&&Array.isArray(v.data?.job_post_list))captured=v.data;}).catch(()=>{});});
   const target=new URL(source.sourceUrl);if(pageNumber>1){if(adapterId==='moka_public')target.hash='/jobs?page='+pageNumber+'&pageSize=30';else{target.searchParams.set('current',String(pageNumber));target.searchParams.set('limit','10');}}
   stage='navigation';await page.goto(target.href,{waitUntil:'domcontentloaded'});
   if(!page.url().startsWith(new URL(source.sourceUrl).origin+new URL(source.sourceUrl).pathname))throw Error('discovery_source_identity_mismatch');
   while(stats.pages<(probe?1:limits.pages)&&items.length<(probe?1:limits.details)){
    own.throwIfAborted();stage='listing';let rows,company,next;
    if(adapterId==='moka_public'){
     await page.locator('[class^="jobs-"] a[href*="#/job/"], [class*=" jobs-"] a[href*="#/job/"]').first().waitFor();
     company=(await page.title()).replace(/\s*[-|·]\s*(?:校园招聘|社会招聘|招聘官网).*$/,'').trim();
     rows=await page.locator('[class^="jobs-"] a[href*="#/job/"], [class*=" jobs-"] a[href*="#/job/"]').evaluateAll(links=>links.map(a=>{const text=selector=>a.querySelector(selector)?.textContent.trim()??'';return {url:a.href,title:text('[class^="title-"], [class*=" title-"]'),body:text('[class^="job-description-"], [class*=" job-description-"]'),date:text('[class^="published-at-"], [class*=" published-at-"]'),tags:[...a.querySelectorAll('.no-adaptive-tooltip')].map(v=>v.textContent.trim())};}));
     next=page.locator('button[class*="Pagination-forward"]').first();
    }else{
     await page.locator('a[href*="/position/"][href$="/detail"]').first().waitFor();
     for(let wait=0;wait<30&&!captured;wait++)await page.waitForTimeout(100);
     if(!captured)throw Error('discovery_source_structure_changed');rows=captured.job_post_list;stats.sourceTotal=captured.count;
     const info=JSON.parse(await page.locator('#js-websiteInfo').textContent());company=info.tenant_info?.tenant_name;next=page.locator('.atsx-pagination-next').first();
    }
    stats.companyName=company;const ids=rows.map(r=>String(r.id??r.url));const fingerprint=JSON.stringify(ids);if(fingerprints.has(fingerprint)&&rows.length)throw Error('discovery_repeated_page');fingerprints.add(fingerprint);stats.pages++;stats.listed+=rows.length;
    stage='detail';for(;offset<rows.length;offset++){if(items.length>=(probe?1:limits.details))break;const row=rows[offset],id=String(row.id??row.url);if(seen.has(id))continue;seen.add(id);
     try{let job;if(adapterId==='feishu_public')job=feishuJob(row,source,company);else{
       const url=new URL(row.url);if(url.origin!==new URL(source.sourceUrl).origin||!/^#\/job\/[\w-]+$/.test(url.hash)||!row.title)throw Error('discovery_incomplete_jd');
       if(/人才(?:储备)?库|简历库|简历投递池|通用投递/.test(row.title))continue;
       let body=row.body;
       if(!body){try{detailPage??=await context.newPage();detailPage.setDefaultTimeout(15000);
         await Promise.all([detailPage.waitForResponse(r=>r.url()===url.origin+'/api/outer/ats-apply/website/job'&&r.request().method()==='POST'&&r.status()===200),detailPage.goto(url.href,{waitUntil:'domcontentloaded'})]);
         await detailPage.waitForFunction(title=>{const identity=v=>String(v??'').normalize('NFKC').replace(/\s+/g,'');return identity(document.body.innerText.match(/职位信息[\s\S]*?(?:职位名称[：:\s]+)+([^\n]+)/)?.[1])===identity(title)&&[...document.querySelectorAll('[class^="job-description-"], [class*=" job-description-"]')].some(v=>v.innerText.trim().length>10);},row.title);
         if(detailPage.url()!==url.href)throw Error('discovery_source_identity_mismatch');
         const description=await detailPage.locator('[class^="job-description-"], [class*=" job-description-"]').evaluateAll(nodes=>nodes.map(v=>v.innerText.trim()).sort((a,b)=>b.length-a.length)[0]);
         body=mokaDetailText(await detailPage.locator('body').innerText(),row.title,description);stats.detailsHydrated=(stats.detailsHydrated??0)+1;
        }catch(error){if(own.aborted)throw error;stats.failed++;stats.failureReason=/^(source_|discovery_)/.test(error.message)?error.message:'discovery_detail_unavailable';}}
       body||='职位列表未提供完整描述，详情暂未补全，请查看原始岗位链接。';
       const marker=/任职要求|任职资格|岗位要求|希望你是/.exec(body);job={title:row.title,company,location:mokaLocation(row.tags),employmentType:row.tags.filter(t=>/全职|实习|兼职/.test(t)).join(' · ')+(source.sourceUrl.includes('/campus-')?' · 校园招聘':' · 社会招聘'),description:marker?body.slice(0,marker.index):body,requirements:marker?body.slice(marker.index):'',rawContent:body,sourceName:source.name,sourceUrl:url.href,externalId:url.hash.slice(6),publishedAt:hotjobDate(row.date.replace(/^发布(?:于|时间)?[：:]?\s*/,'')),recruitmentStatus:'unknown',detailState:marker?'detail_complete':'detail_incomplete'};
      }items.push(job);stats.details++;if(items.length-flushed>=10){offset++;await flush();offset--;}}catch(error){if(own.aborted)throw error;stats.failed++;}
    }
    if(offset<rows.length){await flush();break;}
    stage='pagination';const disabled=!await next.count()||await next.getAttribute('aria-disabled')==='true'||/disabled/.test(await next.getAttribute('class')??'')||await next.getAttribute('disabled')!==null;
    if(disabled){stats.hasMore=false;stats.pagination='complete';await flush();break;}
    pageNumber++;offset=0;await flush();if(probe||items.length>=limits.details||stats.pages>=limits.pages)break;
    captured=null;await page.waitForTimeout(limits.intervalMs);await next.click();
    await page.waitForFunction(first=>{const links=[...document.querySelectorAll('a[href*="/position/"][href$="/detail"], [class^="jobs-"] a[href*="#/job/"], [class*=" jobs-"] a[href*="#/job/"]')];return links.length&&links[0].href!==first;},adapterId==='moka_public'?rows[0]?.url:source.sourceUrl+'/'+rows[0]?.id+'/detail');
   }
   own.throwIfAborted();
  }catch(error){if(signal?.aborted)throw error;stats.failed++;stats.failureStage=stage;stats.failureReason=own.aborted?(siteControl.signal.reason?.message??'source_timeout'):/^(source_|discovery_)/.test(error.message)?error.message:error.name==='TimeoutError'?'source_timeout':'source_page_unavailable';}
  finally{own.removeEventListener('abort',abort);await browser.close().catch(()=>{});}
  await flush();return {items,diagnostics:stats};
 }};}
