import {DomUtils,parseDocument} from 'htmlparser2';
import {canonicalURL,plainText,readPublicPage,resolveSourceTarget} from './job-source.mjs';
import {requiresAccess} from './public-notice.mjs';

const BLOCK=/\/(?:log[-_]?in|sign[-_]?in|oauth|passport|account|captcha|challenge|submit|application|apply)(?:[/?._-]|$)/i;
const SCRIPT=/^(?:application|text)\/(?:javascript|ecmascript)$/;
const DATA=/^(?:(?:application|text)\/(?:[a-z0-9.-]+\+)?json|text\/plain)$/;
export function robotsAllows(text,url){
  const path=url.pathname+url.search,groups=[];let agents=[],rules=[];
  function push(){if(agents.length)groups.push({agents,rules});agents=[];rules=[];}
  for(const line of String(text).split(/\r?\n/)){
    const m=line.split('#',1)[0].match(/^\s*(user-agent|allow|disallow)\s*:\s*(.*?)\s*$/i);if(!m)continue;
    const [,key,value]=m;
    if(key.toLowerCase()==='user-agent'){if(rules.length)push();agents.push(value.toLowerCase());}
    else if(agents.length)rules.push({allow:key.toLowerCase()==='allow',value});
  }
  push();
  const specific=groups.filter(g=>g.agents.some(a=>a==='careerworkbench'||a==='publicjobreader'));
  const selected=specific.length?specific:groups.filter(g=>g.agents.includes('*'));
  const matched=selected.flatMap(g=>g.rules).filter(({value})=>{
    if(!value||value.length>300)return false;
    const end=value.endsWith('$'),prefix=end?value.slice(0,-1):value;
    const parts=prefix.split('*');
    if(parts.length===1)return end?path===prefix:path.startsWith(prefix);
    if(!path.startsWith(parts[0]))return false;
    let cursor=parts[0].length,limit=path.length;
    if(end){const last=parts.pop();if(!path.endsWith(last))return false;limit-=last.length;}
    for(const part of parts.slice(1)){const at=path.indexOf(part,cursor);if(at<0||at+part.length>limit)return false;cursor=at+part.length;}
    return cursor<=limit;
  }).sort((a,b)=>b.value.length-a.value.length||Number(b.allow)-Number(a.allow));
  return matched[0]?.allow??true;
}
export function declaredAssetOrigins(raw,entry){
  const result=new Set();
  for(const node of DomUtils.findAll(n=>n.name==='script'||n.name==='link',parseDocument(raw).children)){
    const a=node.attribs??{},value=node.name==='script'?a.src:/^(?:stylesheet|modulepreload|preload)$/i.test(a.rel??'')&&(!a.as||['script','style'].includes(a.as))?a.href:null;
    if(!value)continue;
    try{const u=new URL(value,entry);if(u.protocol==='https:'&&!u.username&&!u.password&&!u.port)result.add(u.origin);}catch{}
  }
  return result;
}
export function renderRequestAllowed({url,method,type,isMain},entry,assets){
  let target;try{target=new URL(url);}catch{return false;}
  if(method!=='GET'||target.protocol!=='https:'||target.port||target.username||target.password||BLOCK.test(target.pathname))return false;
  if(type==='document')return isMain&&canonicalURL(target.href)===canonicalURL(entry.href);
  if(['xhr','fetch'].includes(type))return target.origin===entry.origin;
  return ['script','stylesheet'].includes(type)&&(target.origin===entry.origin||assets.has(target.origin));
}
export function createPublicJobRenderer({launch,resolve=resolveSourceTarget,read=readPublicPage,runMs=10000,requestMs=5000}={}){
  return async (root,{signal,extract})=>{
    const entry=new URL(root.url);
    if(entry.protocol!=='https:'||entry.username||entry.password||entry.port||BLOCK.test(entry.pathname)||requiresAccess(root.text))return null;
    const own=AbortSignal.any([AbortSignal.timeout(runMs),...(signal?[signal]:[])]);
    const dns=new Map(),pinned=async url=>{
      const u=new URL(url);own.throwIfAborted();
      if(!dns.has(u.origin))dns.set(u.origin,resolve(u.origin+'/'));
      const target=await dns.get(u.origin);own.throwIfAborted();return {...target,url:u};
    };
    const http=async (url,maxBytes)=>read(await pinned(url),{signal:AbortSignal.any([own,AbortSignal.timeout(requestMs)]),maxBytes,publicJson:true,resource:true});
    const policies=new Map();
    const policyFor=origin=>{
      if(!policies.has(origin))policies.set(origin,(async()=>{
        let url=origin+'/robots.txt';
        for(let hop=0;hop<=2;hop++){
          const r=await http(url,128000);
          if(r.status===404||r.status===410)return '';
          if(r.status>=300&&r.status<400&&r.location){
            const target=new URL(r.location,url);
            if(target.origin!==origin||target.username||target.password||BLOCK.test(target.pathname))return null;
            url=target.href;continue;
          }
          return r.status===200&&!/<(?:html|!doctype)\b/i.test(r.text)?r.text:null;
        }
        return null;
      })().catch(()=>null));
      return policies.get(origin);
    };
    const allowed=async url=>{const u=new URL(url),robots=await policyFor(u.origin);return robots!==null&&robotsAllows(robots,u);};
    let browser;const stop=()=>{if(browser)void browser.close().catch(()=>{});};
    try{
      if(!await allowed(entry.href)){signal?.throwIfAborted();if(own.aborted)return null;throw Error('source_policy_restricted');}
      const args=['--proxy-server=http://127.0.0.1:9','--proxy-bypass-list=<-loopback>','--disable-quic','--force-webrtc-ip-handling-policy=disable_non_proxied_udp'];
      const start=launch??(async options=>(await import('playwright-core')).chromium.launch({...options,channel:'msedge'}));
      try{browser=await start({headless:true,timeout:Math.min(runMs,6000),args});}catch{throw Error('source_browser_unavailable');}
      own.addEventListener('abort',stop,{once:true});own.throwIfAborted();
      const context=await browser.newContext({serviceWorkers:'block',acceptDownloads:false});
      await context.routeWebSocket('**/*',socket=>socket.close());
      const page=await context.newPage(),assets=declaredAssetOrigins(root.text,entry);
      let requests=0,bytes=0,limited=false;
      await context.route('**/*',async route=>{
        try{
          const q=route.request(),url=q.url(),type=q.resourceType();
          if(own.aborted||requests>=36||bytes>=8*1024*1024||
             !renderRequestAllowed({url,type,method:q.method(),isMain:type==='document'&&q.frame()===page.mainFrame()},entry,assets))return await route.abort();
          if(type==='document')return await route.fulfill({status:200,contentType:root.type+'; charset=utf-8',body:root.text});
          requests++;
          if(!await allowed(url))return await route.abort();
          const r=await http(url,2*1024*1024);
          if(r.status!==200){if(new URL(url).origin===entry.origin&&['xhr','fetch'].includes(type)&&[401,403,429].includes(r.status))limited=true;return await route.abort();}
          if(type==='script'&&!SCRIPT.test(r.type)||type==='stylesheet'&&r.type!=='text/css'||['xhr','fetch'].includes(type)&&!DATA.test(r.type))return await route.abort();
          bytes+=Buffer.byteLength(r.text);
          if(bytes>8*1024*1024)return await route.abort();
          return await route.fulfill({status:200,contentType:r.type+'; charset=utf-8',body:r.text});
        }catch{await route.abort().catch(()=>{});}
      });
      await page.goto(entry.href,{waitUntil:'domcontentloaded',timeout:Math.min(runMs,5500)});
      for(let i=0;i<12&&!own.aborted;i++){
        if(new URL(page.url()).href!==entry.href)return null;
        const display=await page.evaluate(()=>{
          const root=document.documentElement,all=root?.querySelectorAll('*');
          if(!root||all.length>10000)return {text:'',html:''};
          const copy=root.cloneNode(true),nodes=copy.querySelectorAll('*');
          for(let n=0;n<all.length;n++){
            if(all[n].matches('script,style,meta,link,head,title'))continue;
            const style=getComputedStyle(all[n]);
            if(style.display==='none'||style.visibility==='hidden'||style.visibility==='collapse')nodes[n].setAttribute('hidden','');
          }
          return {text:document.body?.innerText?.slice(0,1500)??'',html:copy.outerHTML};
        });
        const raw=display.html;
        if(raw.length>2*1024*1024||Buffer.byteLength(raw)>2*1024*1024)return null;
        if(limited||requiresAccess(raw)||/^(?:please (?:sign in|log in)|access denied|verify you are human|\u8bf7\u5148\u767b\u5f55|\u8bbf\u95ee\u53d7\u9650|\u5b89\u5168\u9a8c\u8bc1)(?:\s|$)/i.test(display.text.trim()))throw Error('source_access_required');
        // The browser can supply DOM evidence, but can't promote a candidate on its own.
        const pageResult={...root,text:raw};
        const hit=extract(pageResult);
        if(hit)return {page:pageResult,hit};
        await page.waitForTimeout(275);
      }
      return null;
    }catch(error){
      signal?.throwIfAborted();
      if(/^source_(?:access_required|policy_restricted|identity_conflict|job_closed|browser_unavailable)$/.test(error.message))throw error;
      return null;
    }finally{own.removeEventListener('abort',stop);if(browser)await browser.close().catch(()=>{});}
  };
}
