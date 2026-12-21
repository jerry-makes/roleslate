// A sample probe is an explicit user check. Never interleave it with a
// collector on the same public host, even when the feed IDs differ.
export function createSourceReadGate(){
 const hosts=new Map();
 function host(key,source){
  const name=source.adapterId==='moka_website_api'?'api.mokahr.com':new URL(source.sourceUrl).hostname;
  return key+'|'+name.toLowerCase().replace(/\.$/,'');
 }
 function reserve(id){
  const {promise,resolve}=Promise.withResolvers();
  hosts.set(id,promise);
  return ()=>{if(hosts.get(id)===promise)hosts.delete(id);resolve();};
 }
 return {
  async probe(key,source,work){
   const id=host(key,source);
   if(hosts.has(id))throw Error('discovery_source_busy');
   const release=reserve(id);
   try{return await work();}finally{release();}
  },
  async enter(key,source,signal){
   const id=host(key,source);
   while(hosts.has(id)){
    signal.throwIfAborted();
    const {promise,reject}=Promise.withResolvers();
    const abort=()=>reject(signal.reason);
    signal.addEventListener('abort',abort,{once:true});
    try{await Promise.race([hosts.get(id),promise]);}
    finally{signal.removeEventListener('abort',abort);}
   }
   signal.throwIfAborted();
   return reserve(id);
  },
 };
}
