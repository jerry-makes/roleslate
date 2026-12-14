// The browser keeps authentication. This worker never requests cookies/debugger/history.
const wait=ms=>new Promise(r=>setTimeout(r,ms));let configuration,managedTab=null,lastCommand=null,readerProtocol=1,paginationDiagnosticsVersion=1,paginationTrace=null;const pageStates=new Map();
const safeURL=value=>{try{const u=new URL(value);return u.origin==='https://www.zhipin.com'&&/^\/(?:$|web\/user\/?$|web\/geek\/(?:jobs?|index)\/?$|job_detail\/[A-Za-z0-9_-]+\.html$)/.test(u.pathname)?u.origin+u.pathname:null;}catch{return null;}};
const riskyURL=value=>{try{const u=new URL(value);return /captcha|security|\/verify/i.test(u.hostname+u.pathname);}catch{return false;}};
const configure=async()=>{const c=await fetch(chrome.runtime.getURL('config.json')+'?t='+Date.now(),{cache:'no-store'}).then(r=>r.json());if(c.extensionId!==chrome.runtime.id||!/^http:\/\/127\.0\.0\.1:\d+$/.test(c.origin)||!/^[a-f0-9-]{36}$/.test(c.channelId)||!/^[a-f0-9]{64}$/.test(c.token))throw Error('invalid configuration');if(configuration?.channelId!==c.channelId){managedTab=null;lastCommand=null;pageStates.clear();readerProtocol=1;paginationDiagnosticsVersion=1;}configuration=c;return c;};
async function api(op,body){if(op==='heartbeat'&&readerProtocol>=2)body={...body,readerVersion:2};const c=configuration;if(!c)throw Error('source_browser_bridge_unavailable');const r=await fetch(c.origin+'/bridge/'+c.channelId+'/'+op,{method:body===undefined?'GET':'POST',credentials:'omit',headers:{'x-workbench-bridge':c.token,'x-extension-id':chrome.runtime.id,...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});if(!r.ok)throw Error('source_browser_bridge_unavailable');const value=await r.json();if(op==='heartbeat'){readerProtocol=value.readerProtocol===2?2:1;paginationDiagnosticsVersion=value.paginationDiagnosticsVersion===2?2:1;cancelled.clear();for(const id of value.cancelled??[])if(typeof id==='string')cancelled.add(id);}return value;}
async function getManaged(){if(managedTab!==null){const tab=await chrome.tabs.get(managedTab).catch(()=>null);if(tab)return tab;managedTab=null;}const tabs=(await chrome.tabs.query({url:['https://www.zhipin.com/*']})).filter(t=>safeURL(t.url));if(tabs.length!==1)throw Error('source_login_window_closed');managedTab=tabs[0].id;return tabs[0];}
chrome.runtime.onMessage.addListener((m,sender)=>{if(sender.id!==chrome.runtime.id||m?.type!=='workbench-page'||!sender.tab||!safeURL(sender.url)||m.url!==safeURL(sender.url))return;pageStates.set(sender.tab.id,{verification:m.verification===true,rateLimited:m.rateLimited===true});if(managedTab===null)managedTab=sender.tab.id;if(sender.tab.id===managedTab&&configuration)void api('heartbeat',{available:true,url:m.url,verification:m.verification===true,rateLimited:m.rateLimited===true,closed:false}).catch(()=>{});});
chrome.tabs.onRemoved.addListener(id=>{pageStates.delete(id);if(id!==managedTab)return;managedTab=null;if(configuration)void api('heartbeat',{available:false,url:null,verification:false,rateLimited:false,closed:true}).catch(()=>{});});
let activeCommand=null;const cancelled=new Set();
const checkCancelled=()=>{if(activeCommand&&cancelled.has(activeCommand))throw Error('source_browser_bridge_unavailable');};
async function read(tabId,kind,args={}){checkCancelled();const tab=await chrome.tabs.get(tabId);if(!safeURL(tab.url))throw Error(riskyURL(tab.url)?'source_verification_required':'source_access_required');const result=await chrome.tabs.sendMessage(tabId,{type:'workbench-read',kind,args}).catch(()=>null);checkCancelled();if(!result)throw Error('source_timeout');if(!result.ok)throw Error(result.error);return result.value;}
async function navigate(tabId,url){checkCancelled();if(!safeURL(url))throw Error('source_access_required');await chrome.tabs.update(tabId,{url});const until=Date.now()+18000;while(Date.now()<until){checkCancelled();const tab=await chrome.tabs.get(tabId).catch(()=>null);if(!tab)throw Error('source_login_window_closed');if(riskyURL(tab.url))throw Error('source_verification_required');if(tab.status==='complete'&&safeURL(tab.url)){await wait(250);checkCancelled();return;}await wait(200);}throw Error('source_timeout');}
async function listed(tabId,previous=[]){
 const until=Date.now()+13000;let last,terminalSince=null;
 while(Date.now()<until){
  last=await read(tabId,'readList');if(last.loaded&&(!previous.length||last.items.some(j=>!previous.includes(j.sourceUrl))))return last;
  const terminal=last.loaded&&last.hasMore===false&&last.items.length&&last.items.every(j=>previous.includes(j.sourceUrl));
  if(terminal){terminalSince??=Date.now();if(Date.now()-terminalSince>=500)return last;}else terminalSince=null;
  await wait(250);
 }
 const diagnostics=last?.diagnostics,error=typeof bossListReadFailure==='function'?bossListReadFailure(previous.length,diagnostics):previous.length?'source_pagination_unconfirmed':'source_structure_changed';throw Object.assign(Error(error),diagnostics?{readDiagnostics:diagnostics}:{});
}
async function execute(command){const {kind,args={}}=command,tab=await getManaged();
 if(!safeURL(tab.url))throw Error(riskyURL(tab.url)?'source_verification_required':'source_access_required');
 if(kind==='readLogin')return read(tab.id,'readLogin');
 if(kind==='closeLogin'){if(/^https:\/\/www\.zhipin\.com\/web\/user\//.test(tab.url??''))await chrome.tabs.remove(tab.id);managedTab=null;return{ok:true};}
 if(kind==='search'){
  if(Object.keys(args).some(k=>!['direction','city'].includes(k))||typeof args.direction!=='string'||args.direction.length>200||typeof args.city!=='string'||args.city.length>100)throw Error('source_access_required');if(!(await read(tab.id,'navigationGuard')).safe)throw Error('source_browser_in_use');const url=new URL('https://www.zhipin.com/web/geek/jobs');if(args.direction)url.searchParams.set('query',args.direction);await navigate(tab.id,url.href);
  let code;if(args.city){const value=await read(tab.id,'city',{name:args.city});if(!/^\d{9}$/.test(value.code??''))throw Error('source_city_unconfirmed');code=value.code;url.searchParams.set('city',code);await navigate(tab.id,url.href);}const value=await listed(tab.id),current=new URL((await chrome.tabs.get(tab.id)).url);if(code&&value.city!==code)throw Error('source_city_unconfirmed');if((current.searchParams.get('query')??'')!==args.direction)throw Error('source_structure_changed');return value;
 }
 if(kind==='nextList'){
  if(Object.keys(args).some(k=>k!=='previous')||!Array.isArray(args.previous)||args.previous.length>1000||args.previous.some(v=>!safeURL(v)||!v.includes('/job_detail/')))throw Error('source_access_required');
  if(!(await read(tab.id,'navigationGuard')).safe)throw Error('source_browser_in_use');
  const before=new URL(tab.url),started=Date.now();let advance;
  const trace=async()=>{
   const value={action:advance?.action??'legacy',previousCount:args.previous.length};
   if(paginationDiagnosticsVersion>=2){if(advance?.version===1)value.navigation=advance;value.waitMs=Math.min(55000,Date.now()-started);try{const after=await read(tab.id,'readListState');if(after?.version===1)value.after=after;}catch(e){if(['source_verification_required','source_rate_limited','source_login_required','source_login_window_closed','source_browser_window_closed','source_browser_connection_lost'].includes(e.message))throw e;}}
   return value;
  };
  const confirm=value=>{const current=new URL(value);if(!safeURL(current.href)||!/^\/web\/geek\/jobs?\/?$/.test(current.pathname))throw Error('source_structure_changed');if((current.searchParams.get('city')??'')!==(before.searchParams.get('city')??''))throw Error('source_city_unconfirmed');if((current.searchParams.get('query')??'')!==(before.searchParams.get('query')??''))throw Error('source_structure_changed');};
  try{
   try{advance=await read(tab.id,'scrollList');}catch(e){const state=await chrome.tabs.get(tab.id);if(e.message!=='source_timeout'||state.status!=='loading')throw e;advance={action:'button'};}
   const until=Date.now()+18000;for(;;){checkCancelled();const current=await chrome.tabs.get(tab.id);if(riskyURL(current.url))throw Error('source_verification_required');if(current.status==='complete')break;if(Date.now()>=until)throw Error('source_timeout');await wait(200);}
   const value=await listed(tab.id,args.previous);confirm((await chrome.tabs.get(tab.id)).url);paginationTrace=await trace();return value;
  }catch(e){e.paginationDiagnostics=await trace();throw e;}
 }
 if(kind==='detail'){
  if(Object.keys(args).join()!=='url'||!/^https:\/\/www\.zhipin\.com\/job_detail\/[A-Za-z0-9_-]+\.html$/.test(args.url))throw Error('source_access_required');checkCancelled();const detail=await chrome.tabs.create({url:'about:blank',active:false});
  let last;try{await navigate(detail.id,args.url);const until=Date.now()+18000;while(Date.now()<until){checkCancelled();const t=await chrome.tabs.get(detail.id);if(riskyURL(t.url))throw Error('source_verification_required');if(t.status==='complete'&&safeURL(t.url)===args.url){const value=await read(detail.id,'readDetail');last=value;if(value.title&&value.company&&value.description)return value;}await wait(250);}throw Object.assign(Error('source_incomplete_details'),{detailDiagnostics:{hasTitle:!!last?.title,hasCompany:!!last?.company,hasDescription:!!last?.description}});}
  finally{const t=await chrome.tabs.get(detail.id).catch(()=>null);if(t&&!t.active&&safeURL(t.url)===args.url)await chrome.tabs.remove(detail.id).catch(()=>{});}
 }
 throw Error('source_access_required');
}
async function poll(){for(;;){try{await configure();try{const tab=await getManaged(),url=safeURL(tab.url),last=pageStates.get(tab.id);await api('heartbeat',{available:!!url,url,verification:!!last?.verification||riskyURL(tab.url),rateLimited:!!last?.rateLimited,closed:false});}catch{await api('heartbeat',{available:false,url:null,verification:false,rateLimited:false,closed:true});}const {command}=await api('command');if(command&&command.id!==lastCommand){lastCommand=command.id;activeCommand=command.id;paginationTrace=null;try{checkCancelled();const value=await execute(command);checkCancelled();await api('reply',{id:command.id,ok:true,value,...(paginationDiagnosticsVersion>=2&&paginationTrace?{paginationDiagnostics:paginationTrace}:{})});}catch(e){await api('reply',{id:command.id,ok:false,error:e.message,...(e.readDiagnostics?{diagnostics:e.readDiagnostics}:{}),...(readerProtocol>=2&&e.detailDiagnostics?{detailDiagnostics:e.detailDiagnostics}:{}),...(readerProtocol>=2&&e.paginationDiagnostics?{paginationDiagnostics:e.paginationDiagnostics}:{})}).catch(()=>{});}finally{activeCommand=null;}}}catch{}await wait(700);}}
void poll();
