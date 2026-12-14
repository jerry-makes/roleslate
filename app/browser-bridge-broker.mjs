import http from 'node:http';
import {randomBytes,randomUUID,timingSafeEqual} from 'node:crypto';
import {validBossListDiagnostics,validBossPaginationDiagnostics} from './boss-dom-list.mjs';

const same=(a,b)=>typeof a==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const allowedError=new Set(['source_login_required','source_login_incomplete','source_verification_required','source_rate_limited','source_access_required','source_structure_changed','source_list_not_ready','source_list_load_failed','source_list_fields_missing','source_city_unconfirmed','source_pagination_unconfirmed','source_incomplete_details','source_identity_mismatch','source_login_window_closed','source_timeout','source_browser_bridge_unavailable','source_browser_in_use','source_browser_window_closed','source_browser_connection_lost']);
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const publicJob=value=>{try{const u=new URL(value);return u.origin==='https://www.zhipin.com'&&!u.search&&!u.hash&&/^\/job_detail\/[A-Za-z0-9_-]+\.html$/.test(u.pathname);}catch{return false;}};
const fields=['sourceUrl','title','company','location','salary','education','experience','employmentType'];
function validReply(kind,value){
 if(!plain(value)||value.readerVersion!==undefined&&value.readerVersion!==2)return false;
 if(kind==='closeLogin')return Object.keys(value).join()==='ok'&&value.ok===true;
 const meta=['url','verification','rateLimited','readerVersion'];
 if(kind==='readLogin')return Object.keys(value).every(k=>[...meta,'loginForm','authenticated'].includes(k))&&typeof value.authenticated==='boolean'&&typeof value.loginForm==='boolean';
 const validJob=(row,detail=false)=>plain(row)&&Object.keys(row).every(k=>[...fields,...(detail?[...meta,'description','requirements']:[])].includes(k))&&publicJob(row.sourceUrl)&&fields.filter(k=>k!=='sourceUrl').every(k=>typeof row[k]==='string'&&row[k].length<=200)&&(!detail||['description','requirements'].every(k=>typeof row[k]==='string'&&row[k].length<=50000));
 if(kind==='detail')return validJob(value,true);
 return Object.keys(value).every(k=>[...meta,'items','loaded','hasMore','city','diagnostics'].includes(k))&&Array.isArray(value.items)&&value.items.length<=100&&value.items.every(row=>validJob(row))&&typeof value.loaded==='boolean'&&[true,false,null].includes(value.hasMore)&&(value.city===null||/^\d{9}$/.test(value.city??''))&&(value.diagnostics===undefined||validBossListDiagnostics(value.diagnostics));
}
export function createBrowserBridgeBroker({extensionId,now=Date.now,timeoutMs=20000,heartbeatMs=12000,monitorMs=500,logEvent=()=>{}}={}){
 if(!/^[a-p]{32}$/.test(extensionId))throw Error('invalid_browser_bridge');
 const channels=new Map();let server,starting,port;
 const audit=(row,state)=>{if(row.auditState===state)return;row.auditState=state;try{logEvent({event:'boss_bridge_state',stage:'browser_bridge',state,requestId:row.id});}catch{}};
 const logList=(row,d,accepted)=>{try{for(const metric of ['jobLinks','uniqueJobs','candidates','missingTitle','missingCompany','ambiguousCards'])if(Number.isInteger(d[metric]))logEvent({event:'boss_list_dom_diagnostic',stage:metric,attempt:d[metric],requestId:row.id});if(Number.isInteger(accepted))logEvent({event:'boss_list_dom_diagnostic',stage:'accepted',attempt:accepted,requestId:row.id});logEvent({event:'boss_list_dom_diagnostic',stage:'document',state:d.readyState,requestId:row.id});logEvent({event:'boss_list_dom_diagnostic',stage:'list',state:d.loadFailed?'load_failed':d.loading?'loading':d.empty?'empty':d.hasListRoot?'list_root':'no_list_root',requestId:row.id});}catch{}};
 const logPagination=(row,d)=>{try{logEvent({event:'boss_page_advance',stage:'nextList',state:d.action,attempt:d.previousCount,requestId:row.id});if(d.waitMs!==undefined)logEvent({event:'boss_list_navigation',stage:'waitMs',attempt:d.waitMs,requestId:row.id});for(const part of ['navigation','after'])if(d[part])for(const [key,value]of Object.entries(d[part])){if(key==='version')continue;logEvent({event:'boss_list_navigation',stage:part+'_'+key,...(typeof value==='number'?{attempt:value}:{state:typeof value==='boolean'?value?'yes':'no':value}),requestId:row.id});}}catch{}};
 const send=(res,status,value,origin)=>{res.writeHead(status,{'content-type':'application/json;charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff',...(origin?{'access-control-allow-origin':origin}:{})});res.end(JSON.stringify(value));};
 const listen=()=>starting??=(async()=>{server=http.createServer(async(req,res)=>{
  try{
   const origin=req.headers.origin,expectedOrigin='chrome-extension://'+extensionId;
   if(req.headers.host!=='127.0.0.1:'+port||origin&&origin!==expectedOrigin)return send(res,403,{error:'bridge_forbidden'});
   const match=/^\/bridge\/([a-f0-9-]{36})\/(heartbeat|command|reply)$/.exec(req.url??'');if(!match)return send(res,404,{error:'not_found'});
   if(req.method==='OPTIONS'){if(origin!==expectedOrigin)return send(res,403,{error:'bridge_forbidden'});res.writeHead(204,{'access-control-allow-origin':expectedOrigin,'access-control-allow-methods':'GET,POST','access-control-allow-headers':'content-type,x-workbench-bridge,x-extension-id','access-control-max-age':'60'});return res.end();}
   const row=channels.get(match[1]);if(!row||!same(req.headers['x-workbench-bridge'],row.token)||req.headers['x-extension-id']!==extensionId)return send(res,403,{error:'bridge_forbidden'});
   if(now()-row.createdAt>24*3600000)return send(res,410,{error:'bridge_expired'});
   const op=match[2];if(op==='command'&&req.method==='GET'){
    row.lastSeen=now();const command=row.queue.shift();if(command)command.delivered=true;return send(res,200,{command:command?{id:command.id,kind:command.kind,args:command.args}:null},origin);
   }
   if(req.method!=='POST'||!['heartbeat','reply'].includes(op))return send(res,405,{error:'method_not_allowed'});
   let raw='',bytes=0;for await(const part of req){bytes+=part.length;if(bytes>768000){req.destroy();return;}raw+=part;}let body;try{body=JSON.parse(raw);}catch{return send(res,400,{error:'invalid_bridge_message'});}
   if(!body||typeof body!=='object'||Array.isArray(body))return send(res,400,{error:'invalid_bridge_message'});
   row.lastSeen=now();
   if(op==='heartbeat'){
    if(Object.keys(body).some(k=>!['available','url','verification','rateLimited','closed','readerVersion'].includes(k))||typeof body.available!=='boolean'||typeof body.verification!=='boolean'||typeof body.closed!=='boolean'||body.readerVersion!==undefined&&body.readerVersion!==2)return send(res,400,{error:'invalid_bridge_message'});
    if(body.available){let u;try{u=new URL(body.url);}catch{return send(res,400,{error:'invalid_bridge_message'});}if(u.origin!=='https://www.zhipin.com'||u.username||u.password||u.search||u.hash||!/^\/(?:$|web\/user\/?$|web\/geek\/(?:jobs?|index)\/?$|job_detail\/[A-Za-z0-9_-]+\.html$)/.test(u.pathname))return send(res,400,{error:'invalid_bridge_message'});}
    if(row.readerVersion!==(body.readerVersion??1)){row.readerVersion=body.readerVersion??1;try{logEvent({event:'boss_connector_protocol',stage:'worker',attempt:row.readerVersion,requestId:row.id});}catch{}}row.everAvailable||=body.available&&!body.closed;row.state={available:body.available,url:body.available?body.url:null,verification:body.verification,rateLimited:body.rateLimited===true,closed:body.closed};audit(row,body.verification?'verification_required':body.rateLimited?'rate_limited':body.closed?(row.everAvailable?'window_closed':'waiting_page'):body.available?'connected':'waiting_page');if(body.closed||body.verification||body.rateLimited)cancel(row,Error(body.verification?'source_verification_required':body.rateLimited?'source_rate_limited':'source_browser_window_closed'));return send(res,200,{ok:true,cancelled:[...row.cancelled],readerProtocol:2,paginationDiagnosticsVersion:2},origin);
   }
   if(Object.keys(body).some(k=>!['id','ok','value','error','diagnostics','detailDiagnostics','paginationDiagnostics'].includes(k))||typeof body.ok!=='boolean')return send(res,400,{error:'invalid_bridge_message'});
   const command=row.pending.get(body.id);if(!command||!command.delivered)return send(res,409,{error:'bridge_command_expired'});
   if(body.diagnostics!==undefined&&(body.ok||!['search','nextList'].includes(command.kind)||!validBossListDiagnostics(body.diagnostics)))return send(res,400,{error:'invalid_bridge_message'});
   if(body.detailDiagnostics!==undefined&&(body.ok||command.kind!=='detail'||!plain(body.detailDiagnostics)||Object.keys(body.detailDiagnostics).sort().join()!=='hasCompany,hasDescription,hasTitle'||Object.values(body.detailDiagnostics).some(v=>typeof v!=='boolean')))return send(res,400,{error:'invalid_bridge_message'});
    if(body.paginationDiagnostics!==undefined&&(command.kind!=='nextList'||!validBossPaginationDiagnostics(body.paginationDiagnostics)))return send(res,400,{error:'invalid_bridge_message'});
   if(body.ok&&!validReply(command.kind,body.value))return send(res,400,{error:'invalid_bridge_message'});
   if(body.paginationDiagnostics)logPagination(row,body.paginationDiagnostics);row.pending.delete(body.id);clearTimeout(command.timer);command.signal?.removeEventListener('abort',command.abort);
   if(body.ok){const d=body.value.diagnostics;if(d&&(d.missingCompany>0||d.missingTitle>0||Number.isInteger(d.uniqueJobs)&&d.uniqueJobs>body.value.items.length))logList(row,d,body.value.items.length);command.resolve(body.value);}else{const error=allowedError.has(body.error)?body.error:'source_browser_bridge_unavailable';try{logEvent({event:'boss_bridge_command_failed',stage:command.kind,errorCategory:error,requestId:row.id});if(body.diagnostics)logList(row,body.diagnostics);}catch{}if(body.detailDiagnostics)try{for(const field of ['hasTitle','hasCompany','hasDescription'])logEvent({event:'boss_detail_dom_diagnostic',stage:field,state:body.detailDiagnostics[field]?'present':'missing',requestId:row.id});}catch{}command.reject(Object.assign(Error(error),body.diagnostics?{readDiagnostics:body.diagnostics}:{}));}
   send(res,200,{ok:true},origin);
  }catch{if(!res.headersSent)send(res,400,{error:'invalid_bridge_message'});else res.end();}
 });await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});port=server.address().port;return port;})();
 const markCancelled=(row,command)=>{if(command.delivered){row.cancelled.add(command.id);if(row.cancelled.size>64)row.cancelled.delete(row.cancelled.values().next().value);}};
 const cancel=(row,error)=>{for(const command of row.pending.values()){markCancelled(row,command);clearTimeout(command.timer);command.signal?.removeEventListener('abort',command.abort);command.reject(error);}row.pending.clear();row.queue=[];};
 const monitor=setInterval(()=>{for(const row of channels.values())if(row.pending.size&&row.lastSeen&&now()-row.lastSeen>=heartbeatMs){audit(row,'connection_lost');cancel(row,Error('source_browser_connection_lost'));}},monitorMs);monitor.unref?.();
 return{
  async create(){await listen();const id=randomUUID(),row={id,token:randomBytes(32).toString('hex'),createdAt:now(),lastSeen:0,state:null,everAvailable:false,pending:new Map(),queue:[],cancelled:new Set()};channels.set(id,row);audit(row,'waiting_extension');return{id,config:{origin:'http://127.0.0.1:'+port,channelId:id,token:row.token,extensionId}};},
  state(id){const row=channels.get(id);return row?{lastSeen:row.lastSeen,state:row.state,readerVersion:row.readerVersion??1,everAvailable:row.everAvailable,alive:!!row.lastSeen&&now()-row.lastSeen<heartbeatMs}:null;},
  command(id,kind,args={},options={}){
   const row=channels.get(id);if(!row)return Promise.reject(Error('source_login_required'));
   if(!['readLogin','search','nextList','detail','closeLogin'].includes(kind))return Promise.reject(Error('invalid_browser_bridge_command'));
   options.signal?.throwIfAborted();return new Promise((resolve,reject)=>{
    const command={id:randomUUID(),kind,args,resolve,reject,signal:options.signal,delivered:false};command.abort=()=>{markCancelled(row,command);row.pending.delete(command.id);row.queue=row.queue.filter(c=>c!==command);clearTimeout(command.timer);reject(options.signal.reason);};
    command.timer=setTimeout(()=>{markCancelled(row,command);row.pending.delete(command.id);row.queue=row.queue.filter(c=>c!==command);command.signal?.removeEventListener('abort',command.abort);try{logEvent({event:'boss_bridge_command_timeout',stage:kind,requestId:row.id});}catch{}reject(Error('source_browser_bridge_unavailable'));},options.timeoutMs??timeoutMs);command.timer.unref?.();options.signal?.addEventListener('abort',command.abort,{once:true});row.pending.set(command.id,command);row.queue.push(command);
   });
  },
  cancel(id,error=Error('source_login_required')){const row=channels.get(id);if(row)cancel(row,error);},
  remove(id){const row=channels.get(id);if(row){cancel(row,Error('source_login_required'));channels.delete(id);}},
  async close(){clearInterval(monitor);for(const row of channels.values())cancel(row,Error('source_login_required'));channels.clear();server?.closeAllConnections();await new Promise(r=>server?server.close(()=>r()):r());}
 };
}
