// Local permission applies only to the exact built-in public board, not to other paths or hosts.
export function activateLicensedPublicBoard(source,licensed,authorizations){
 if(!licensed||source.id!==licensed.id||source.adapterId!==licensed.adapterId||
    source.sourceUrl!==licensed.sourceUrl||source.policyUrl!==licensed.policyUrl||
    authorizations?.[source.id]!==source.sourceUrl)return source;
 return {...source,policyUrl:undefined,authorizedPublicRead:true,manualOnly:true,
  coverage:'读取已授权的公开岗位列表与详情'};
}

export async function authorizedBoardReader(source,fetch){
 const origin=new URL(source.sourceUrl).origin;
 const read=async(url,options={})=>{
  const boundaries=next=>{
   if(next.origin===origin&&next.href!==url&&/(?:^|\/)(?:login|signin|sso)(?:[/.]|$)/i.test(next.pathname))throw Error('source_access_required');
   if(next.href!==url||next.origin!==origin)throw Error('discovery_source_identity_mismatch');
  };
  boundaries(new URL(url));
  const response=await fetch(url,{...options,beforeRead:next=>{boundaries(next);return options.beforeRead?.(next);}});
  boundaries(new URL(response.url));
  if(response.type!=='application/json'&&(
   /(?:cf-chl-|challenge-platform)/i.test(response.text)||
   /<(?:title|h1)\b[^>]*>\s*(?:登录|用户登录|请先登录|登录后查看|访问受限|访问验证|安全验证|验证码|sign in|access denied)\s*<\//i.test(response.text)
  ))throw Error('source_access_required');
  return response;
 };
 if(!source.authorizedPublicRead)return fetch;
 let robots,disallowed=[];
 try{
  robots=await read(origin+'/robots.txt');
  if(/<html|<!doctype/i.test(robots.text)){
   // NCSS returns this specific missing-file page with HTTP 200.
   if(source.id!=='ncss-jobs'||!/<title>\s*404 Not Found \(没有找到访问的页面\)\s*<\/title>/i.test(robots.text))throw Error('source_rules_unverified');
  }else{
   let applies=false,rulesStarted=false;
   for(const line of robots.text.split(/\r?\n/)){
    const [,key,value]=line.replace(/#.*$/,'').match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/)??[];
    if(!key)continue;
    if(key.toLowerCase()==='user-agent'){
     applies=(!rulesStarted&&applies)||value==='*'||/^CareerWorkbench$/i.test(value);
     rulesStarted=false;continue;
    }
    rulesStarted=true;
    if(!applies)continue;
    if(key.toLowerCase()==='disallow'&&value.startsWith('/'))disallowed.push(value);
    if(key.toLowerCase()==='crawl-delay'&&(!/^\d+(?:\.\d+)?$/.test(value)||Number(value)*1000>source.limits.intervalMs))
     throw Error('source_policy_restricted');
   }
  }
 }catch(e){if(e.httpStatus!==404)throw Object.assign(e,{discoveryStage:'policy'});}
 return (url,options)=>{
  const target=new URL(url),path=target.pathname+target.search;
  if(disallowed.some(rule=>{
   const [prefix]=rule.split('*');return rule.endsWith('$')&&!rule.includes('*')?path===prefix.slice(0,-1):path.startsWith(prefix.replace(/\$$/,''));
  }))throw Object.assign(Error('source_policy_restricted'),{discoveryStage:'policy'});
  return read(url,options);
 };
}
