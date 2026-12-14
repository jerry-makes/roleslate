// Self-contained for the isolated extension world. No credentials, page script
// execution or account data are returned. Company-profile links are semantic
// evidence; a recruiter's name is never used as a company fallback.
export function readBossListDOM(){
 const visible=n=>!!n&&n.getClientRects().length>0&&getComputedStyle(n).visibility!=='hidden',clean=n=>(n?.innerText??'').replace(/\s+/g,' ').trim(),visibleNodes=(root,selector)=>[...root.querySelectorAll(selector)].filter(visible);
 const jobURL=value=>{try{const u=new URL(value,location.href);return u.origin==='https://www.zhipin.com'&&/^\/job_detail\/[A-Za-z0-9_-]+\.html$/.test(u.pathname)?u.origin+u.pathname:null;}catch{return null;}};
 const roots=['.job-list-box','.job-list-container','.search-job-result'].flatMap(s=>visibleNodes(document,s)),root=roots.find(n=>n.querySelector('a[href*="/job_detail/"]'))??roots[0]??document;
 const links=visibleNodes(root,'a[href*="/job_detail/"]'),rows=[],seen=new Set(),diagnostics={jobLinks:links.length,uniqueJobs:new Set(links.map(a=>jobURL(a.href)).filter(Boolean)).size,candidates:0,missingTitle:0,missingCompany:0,ambiguousCards:0,hasListRoot:root!==document,empty:false,loading:false,loadFailed:false,readyState:document.readyState};
 const identities=card=>{const nodes=[...(card.matches('a[href*="/job_detail/"]')?[card]:[]),...visibleNodes(card,'a[href*="/job_detail/"]')];return new Set(nodes.map(a=>jobURL(a.href)).filter(Boolean));};
 function companyName(card){
  const companies=new Map();for(const link of visibleNodes(card,'a[href*="/gongsi/"]'))try{const u=new URL(link.href,location.href),name=clean(link);if(u.origin==='https://www.zhipin.com'&&/^\/gongsi\/[A-Za-z0-9_-]+(?:\.html)?\/?$/.test(u.pathname)&&name){const key=u.origin+u.pathname;companies.set(key,[...(companies.get(key)??[]),name]);}}catch{}
  if(companies.size>1)return {name:'',ambiguous:true};if(companies.size===1){const names=[...new Set([...companies.values()][0])];return {name:names.length===1?names[0]:'',ambiguous:names.length!==1};}
  for(const selector of ['.company-name','.company-text .name']){const names=[...new Set(visibleNodes(card,selector).map(clean).filter(Boolean))];if(names.length===1)return {name:names[0],ambiguous:false};if(names.length>1)return {name:'',ambiguous:true};}
  return {name:'',ambiguous:false};
 }
 for(const link of links){const sourceUrl=jobURL(link.href);if(!sourceUrl||seen.has(sourceUrl))continue;const cards=[...new Set(['.job-card-box','.job-card-wrapper','.job-primary','li','.job-card-body'].map(s=>link.closest(s)).filter(Boolean))];let candidate=null,missingTitle=false,missingCompany=false;
  for(const card of cards){const ids=identities(card);if(ids.size!==1||!ids.has(sourceUrl)){diagnostics.ambiguousCards++;continue;}diagnostics.candidates++;
   const titleNode=link.matches('.job-name')?link:visibleNodes(card,'.job-name').find(n=>!n.matches('a')||jobURL(n.href)===sourceUrl)??visibleNodes(card,'.job-title')[0],title=clean(titleNode),evidence=companyName(card),company=evidence.name;missingTitle||=!title;missingCompany||=!company;if(evidence.ambiguous){diagnostics.ambiguousCards++;break;}if(!title)continue;
   candidate={sourceUrl,title:title.slice(0,200),company:company.slice(0,200),location:clean(visibleNodes(card,'.job-area')[0]??visibleNodes(card,'.job-area-wrapper')[0]).slice(0,200),salary:clean(visibleNodes(card,'.salary')[0]??visibleNodes(card,'.red')[0]).slice(0,200),education:'',experience:'',employmentType:''};break;
  }
  if(missingTitle&&!candidate)diagnostics.missingTitle++;if(missingCompany&&!candidate?.company)diagnostics.missingCompany++;if(!candidate)continue;seen.add(sourceUrl);rows.push(candidate);if(rows.length>100)throw Error('source_structure_changed');
 }
 const emptyNodes=visibleNodes(root,'.job-list-empty,.search-empty,.empty-result,.no-result,[class*="empty"]');diagnostics.empty=root!==document&&!links.length&&emptyNodes.some(n=>/暂无(?:相关|符合)?(?:职位|岗位)|没有找到|没有相关职位/.test(clean(n)));
 diagnostics.loading=visibleNodes(root,'.loading,.loading-mask,.job-list-loading,[aria-busy="true"]').length>0;
 diagnostics.loadFailed=visibleNodes(root,'.network-error,.error-page,.load-error').some(n=>/网络|加载|请求|失败|重试/.test(clean(n)));
 const next=visibleNodes(document,'a[aria-label="下一页"],button[aria-label="下一页"],.pagination-next,.options-pages a.next,.ui-pagination-next').find(n=>root!==document&&root.contains(n)||!!n.closest('.pagination,.options-pages,.pagination-wrapper,.page-container,nav[aria-label*="分页"]')),disabled=!!next&&(next.disabled||next.getAttribute('aria-disabled')==='true'||!!next.closest('.disabled,.is-disabled')),end=!diagnostics.loading&&(disabled||!next&&root!==document&&visibleNodes(root,'p,div,span').some(n=>!n.closest('.job-card-box,.job-card-wrapper,.job-primary,li')&&/^(?:没有更多(?:职位|岗位)?了?|已加载全部(?:职位|岗位)?|已经到底了?)[。.!！]?$/.test(clean(n)))),city=new URL(location.href).searchParams.get('city');
 return{items:rows,loaded:(rows.length>0||diagnostics.empty)&&!diagnostics.loading&&!diagnostics.loadFailed,hasMore:diagnostics.empty||end?false:next?true:null,city:/^\d{9}$/.test(city??'')?city:null,diagnostics,readerVersion:2};
}

// Use a visible list navigation control before scrolling its actual scroll
// parent. Never click arbitrary links or treat unchanged identities as success.
export async function advanceBossListDOM({readOnly=false}={}){
 const visible=n=>!!n&&n.getClientRects().length>0&&getComputedStyle(n).visibility!=='hidden',roots=[...document.querySelectorAll('.job-list-box,.job-list-container,.search-job-result')].filter(visible),root=roots.find(n=>n.querySelector('a[href*="/job_detail/"]'))??roots[0];
 const bounded=n=>Math.max(0,Math.min(10000000,Math.round(Number(n)||0))),disabled=n=>!!n&&(n.disabled||n.getAttribute('aria-disabled')==='true'||!!n.closest('.disabled,.is-disabled'));
 if(!root)return{version:1,action:readOnly?'inspect':'unavailable',root:'none',container:'none',beforeTop:0,afterTop:0,clientHeight:0,scrollHeight:0,moved:false,nudged:false,nextState:'none',moreState:'none',endEvidence:'none',visibleJobs:0};
 const scoped=n=>root.contains(n)||!!n.closest('.pagination,.options-pages,.pagination-wrapper,.page-container,nav[aria-label*="分页"]');
 const next=[...document.querySelectorAll('a[aria-label="下一页"],button[aria-label="下一页"],.pagination-next,.options-pages a.next,.ui-pagination-next')].find(n=>visible(n)&&scoped(n));
 const more=[...root.querySelectorAll('.load-more,.loadmore,[data-action="load-more"]')].find(n=>visible(n)&&/^(?:加载更多|更多职位|更多岗位)$/.test((n.innerText??'').trim()));const control=next??more;
 let box=null,container='none';for(let n=root;n&&n!==document.body&&n!==document.documentElement;n=n.parentElement)if(/auto|scroll|overlay/.test(getComputedStyle(n).overflowY)&&n.scrollHeight>n.clientHeight+2){box=n;container=n===root?'list':'ancestor';break;}
 if(!box&&document.scrollingElement?.scrollHeight>document.scrollingElement?.clientHeight+2){box=document.scrollingElement;container='document';}
 const endMessage=[...root.querySelectorAll('p,div,span')].some(n=>visible(n)&&!n.closest('.job-card-box,.job-card-wrapper,.job-primary,li')&&/^(?:没有更多(?:职位|岗位)?了?|已加载全部(?:职位|岗位)?|已经到底了?)[。.!！]?$/.test((n.innerText??'').trim())),jobs=new Set();for(const a of root.querySelectorAll('a[href*="/job_detail/"]'))if(visible(a))try{const u=new URL(a.href,location.href);if(u.origin===location.origin&&/^\/job_detail\/[A-Za-z0-9_-]+\.html$/.test(u.pathname))jobs.add(u.pathname);}catch{}
 const out={version:1,action:'inspect',root:root.matches('.job-list-box')?'list_box':root.matches('.job-list-container')?'list_container':'search_result',container,beforeTop:bounded(box?.scrollTop),afterTop:bounded(box?.scrollTop),clientHeight:bounded(box?.clientHeight),scrollHeight:bounded(box?.scrollHeight),moved:false,nudged:false,nextState:next?disabled(next)?'disabled':'enabled':'none',moreState:more?disabled(more)?'disabled':'enabled':'none',endEvidence:disabled(next)?'disabled_next':!next&&endMessage?'end_message':'none',visibleJobs:Math.min(100000,jobs.size)};
 if(readOnly)return out;if(out.endEvidence!=='none')return{...out,action:'end'};
 if(control){if(disabled(control))return{...out,action:'unavailable'};if(control.matches('a')){try{const u=new URL(control.href,location.href);if(u.origin!==location.origin||!/^\/web\/geek\/jobs?\/?$/.test(u.pathname))return{...out,action:'unavailable'};}catch{return{...out,action:'unavailable'};}}control.click();return{...out,action:'button'};}
 if(!box)return{...out,action:'unavailable'};
 // At the same bottom position, assigning scrollTop again emits no scroll.
 // One small move away and back on separate frames permits normal lazy loading.
 const frame=()=>new Promise(resolve=>{let done=false;const finish=()=>{if(done)return;done=true;clearTimeout(timer);resolve();};const timer=setTimeout(finish,120);requestAnimationFrame(finish);});
 const before=box.scrollTop,max=()=>Math.max(0,box.scrollHeight-box.clientHeight),target=()=>container==='document'?Math.min(max(),Math.max(box.scrollTop,root.getBoundingClientRect().bottom+box.scrollTop-box.clientHeight+24)):max();
 if(Math.abs(target()-before)<=1&&before>0){box.scrollTop=Math.max(0,before-Math.min(80,Math.max(1,box.clientHeight*.15)));out.moved=box.scrollTop!==before;out.nudged=out.moved;await frame();}
 const start=box.scrollTop;box.scrollTop=Math.max(out.nudged?before:0,target());out.moved||=box.scrollTop!==start;await frame();return{...out,action:'scroll',afterTop:bounded(box.scrollTop),scrollHeight:bounded(box.scrollHeight),clientHeight:bounded(box.clientHeight)};
}

export function validBossNavigationDiagnostics(value){
 const enums={action:['inspect','button','scroll','end','unavailable'],root:['none','list_box','list_container','search_result'],container:['none','list','ancestor','document'],nextState:['none','enabled','disabled'],moreState:['none','enabled','disabled'],endEvidence:['none','disabled_next','end_message']},numbers=['beforeTop','afterTop','clientHeight','scrollHeight','visibleJobs'],flags=['moved','nudged'],keys=['version',...Object.keys(enums),...numbers,...flags];
 return !!value&&typeof value==='object'&&!Array.isArray(value)&&value.version===1&&Object.keys(value).length===keys.length&&Object.keys(value).every(k=>keys.includes(k))&&Object.entries(enums).every(([key,values])=>values.includes(value[key]))&&numbers.every(k=>Number.isSafeInteger(value[k])&&value[k]>=0&&value[k]<=(k==='visibleJobs'?100000:10000000))&&flags.every(k=>typeof value[k]==='boolean');
}
export function validBossPaginationDiagnostics(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['action','previousCount','navigation','after','waitMs'].includes(k))||!['button','scroll','end','unavailable','legacy'].includes(value.action)||!Number.isInteger(value.previousCount)||value.previousCount<0||value.previousCount>1000)return false;
 return ['navigation','after'].every(k=>value[k]===undefined||validBossNavigationDiagnostics(value[k]))&&(value.navigation===undefined||value.navigation.action===value.action&&value.navigation.action!=='inspect')&&(value.after===undefined||value.after.action==='inspect')&&(value.waitMs===undefined||Number.isSafeInteger(value.waitMs)&&value.waitMs>=0&&value.waitMs<=55000);
}

export function validBossListDiagnostics(value){
 if(!value||typeof value!=='object'||Array.isArray(value))return false;const counts=['jobLinks','candidates','missingTitle','missingCompany','ambiguousCards'],flags=['hasListRoot','empty','loading','loadFailed'],keys=[...counts,...flags,'readyState'];
 const unique=value.uniqueJobs;return Object.keys(value).length===keys.length+(unique===undefined?0:1)&&Object.keys(value).every(k=>keys.includes(k)||k==='uniqueJobs')&&counts.every(k=>Number.isSafeInteger(value[k])&&value[k]>=0&&value[k]<=100000)&&(unique===undefined||Number.isSafeInteger(unique)&&unique>=0&&unique<=100000)&&flags.every(k=>typeof value[k]==='boolean')&&['loading','interactive','complete'].includes(value.readyState);
}

export function bossListReadFailure(previousCount,diagnostics){
 if(previousCount>0)return 'source_pagination_unconfirmed';
 if(diagnostics?.loadFailed===true)return 'source_list_load_failed';
 if(diagnostics?.jobLinks===0)return 'source_list_not_ready';
 if(diagnostics?.missingTitle>0||diagnostics?.missingCompany>0)return 'source_list_fields_missing';
 return 'source_structure_changed';
}
