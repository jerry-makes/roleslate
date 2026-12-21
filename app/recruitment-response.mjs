// Interpret only explicit notices on an unsuccessful public response. A
// navigation link to sign in or a hidden login form is not proof of a gate.
const paused=/^(?:本|该)?(?:企业|公司|单位)?(?:已|暂时)?(?:暂停|停止)招聘(?:$|[，。！,\s!])/;
const login=/^(?:请先登录|请登录后|登录已失效|未登录|用户登录|login required|sign in\b|login\b)/i;
const limited=/^(?:安全验证|访问受限|请完成验证|访问验证|验证码)/;
export function rejectRecruitmentResponse({code,message,html}={}){
 const state=String(code??''),note=typeof message==='string'?message.trim():'';
 if(state==='429'||/请求过于频繁|访问过于频繁|too many requests/i.test(note))throw Error('source_rate_limited');
 if(state==='401'||login.test(note))throw Error('source_sign_in_required');
 if(state==='403'||limited.test(note))throw Error('source_access_required');
 if(/^5\d\d$/.test(state)||/^(?:服务暂不可用|系统繁忙|系统维护中)/.test(note))throw Error('source_fetch_failed');
 if(paused.test(note))throw Error('source_recruitment_paused');
 if(typeof html==='string'){
  const head=html.slice(0,32000).replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
  for(const [,title] of head.matchAll(/<(?:title|h1)\b[^>]*>\s*([^<]{1,180})/gi)){
   if(paused.test(title))throw Error('source_recruitment_paused');
   if(login.test(title))throw Error('source_sign_in_required');
   if(limited.test(title))throw Error('source_access_required');
  }
  if(/<noscript\b[^>]*>[^<]{0,160}(?:启用|开启|enable)\s*javascript/i.test(head))throw Error('source_script_required');
 }
 throw Error('discovery_source_structure_changed');
}
