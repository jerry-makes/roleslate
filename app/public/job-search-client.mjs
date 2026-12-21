import {showResultToast} from './ui-surfaces.mjs';
import {requestJson} from '/request-json.mjs';
const $=id=>document.getElementById(id),status=$('search-status');
let key=localStorage.getItem('career-profile-local-key');
if(!key){key=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');localStorage.setItem('career-profile-local-key',key);}
let run=null,busy=false;const selected=new Set();
let localMode=false,consentAvailable=false,consentPlan=null,consentGrant=null,localExecutionStarted=false;
const request=(path,method='GET',body)=>requestJson('/api/profile/'+path,{method,headers:{'x-profile-key':key,...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
const api=(path,method,body)=>request('job-search/'+path,method,body);
const labels={potential_fit:'值得进一步分析',needs_verification:'需要核验',lower_priority:'暂不优先',not_screened:'未初筛',screening_failed:'初筛失败'};
const add=(parent,tag,text)=>{const node=document.createElement(tag);node.textContent=text;parent.append(node);return node;};
async function action(message,work){if(busy)return;busy=true;status.textContent=message;
  const buttons=[...$('search-app').querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
  try{await work();if(status.textContent!==message&&status.textContent)showResultToast(status.textContent);}catch{status.textContent='';showResultToast('未完成，请检查配置或重新搜索后重试。',{error:true});}
  finally{busy=false;buttons.forEach(b=>b.disabled=false);syncConsentControls();}}
function syncConsentControls(){
  $('local-consent-prepare').disabled=busy||!consentAvailable||!run||!$('screen-consent').checked||!!consentPlan||!!consentGrant||localExecutionStarted;
  $('local-consent-confirm').disabled=busy||!consentPlan;
  $('local-consent-revoke').hidden=!consentGrant;
  $('local-consent-revoke').disabled=busy;
  // Resolve a pending native confirmation (including Cancel) before changing its inputs.
  for(const control of [...$('search-form').elements,$('screen-mode'),$('screen-budget'),$('screen-consent')])control.disabled=busy||!!consentPlan||localExecutionStarted;
  const startButton=$('screen-form').querySelector('button');startButton.hidden=localMode;
  startButton.disabled=busy||!run||!$('screen-consent').checked||(localMode&&consentGrant?.status!=='ACTIVE')||localExecutionStarted;
}
function clearConsent(){consentPlan=null;consentGrant=null;localExecutionStarted=false;$('local-consent-plan').hidden=true;$('local-consent-plan').replaceChildren();}
async function invalidateConsent(){
  if(consentGrant){consentGrant.status='INPUT_CHANGED';await consentCall('revoke',{grantId:consentGrant.id});}
  clearConsent();
}
async function consentCall(method,input){
  const result=await globalThis.desktopAPI.consent[method](input);
  if(!result||result.ok===false)throw Error('consent_denied');
  return result;
}
function showConsentPlan(plan){
  const panel=$('local-consent-plan');panel.replaceChildren();panel.hidden=false;
  const currency=plan.quotes[0].currency,amount=value=>`${(Number(BigInt(value))/1e9).toFixed(6)} ${currency}`;
  const estimate=plan.estimatedCostNano??plan.quotes.reduce((n,q)=>n+BigInt(q.estimateNano??q.boundNano??0),0n).toString();
  const reserve=plan.quotes.reduce((n,q)=>n+BigInt(q.reserveNano),0n);
  const risk=reserve-BigInt(estimate);
  const cap=plan.budgets.global.limitNano;
  const fields=[['任务','LIGHTWEIGHT · 用户主动岗位初筛'],['Provider / 模型',`${plan.provider} / ${plan.model}`],['本次费用估算',amount(estimate)],
    ['本机停止目标',amount(cap)],['风险预留',amount(risk.toString())],
    ['请求限制',`最多 ${plan.maxRequests} 次 · 并发 ${plan.concurrency} · 自动重试 ${plan.retries}`],
    ['发送数据','本机经历 / 项目证据与已声明技能；岗位名称、公司、地点、要求和职责摘录、来源链接。不会发送完整简历文件或 API Key。'],
    ['数据去向','DeepSeek Official API；资料离开本机后按服务商政策处理。'],
    ['预算模式',plan.mode==='BOUNDED_RISK'?'有限风险：预留不是服务商扣费上限。':'严格上界：须满足已核验费用上界。'],
    ['单次输出上限',`${plan.requests.map(request=>request.max_output_tokens).join('、')} Token（含推理 Token）`],
    ['确认有效至',new Date(plan.expiresAt).toLocaleString()],
    ['本地留存',`至 ${plan.retention.until}；${plan.retention.rawResponse?'保留':'不保留'}完整响应`]];
  const dl=add(panel,'dl','');for(const [label,value]of fields){add(dl,'dt',label);add(dl,'dd',value);}
  const details=add(panel,'details','');add(details,'summary','查看实际发送内容、Prompt / Schema 与输入版本');
  const pre=add(details,'pre',JSON.stringify({requests:plan.requests,bindings:plan.bindings},null,2));
  pre.style.whiteSpace='pre-wrap';pre.style.overflowWrap='anywhere';pre.style.maxWidth='100%';
}
$('local-consent-prepare').onclick=()=>action('正在核验请求计划…',async()=>{
  try{
    const plan=await consentCall('prepare',{runId:run.runId,mode:$('screen-mode').value,tokenBudget:Number($('screen-budget').value)});consentPlan=plan;showConsentPlan(plan);
    $('local-consent-status').textContent='请核对数据范围和费用估算。继续后会弹出原生确认；确认才开始，不会自动重试。';
  }catch{$('local-consent-status').textContent='请求计划不可用：请核验本机价格、预算及授权配置。未创建授权，未发送请求。';}
});
$('local-consent-confirm').onclick=()=>action('等待原生确认…',async()=>{
  if(!consentPlan)return;
  const challengeId=consentPlan.challengeId;
  try{
    const grant=await consentCall('confirm',{challengeId});consentPlan=null;
    if(grant.status!=='ACTIVE'){clearConsent();$('local-consent-status').textContent='已取消，未创建授权，未发送请求。';return;}
    consentGrant=grant;localExecutionStarted=true;syncConsentControls();$('local-consent-status').textContent='已确认，正在提交本次初筛任务；系统不会自动重试。';
    try{
      const result=await api('screen','POST',{runId:run.runId,mode:$('screen-mode').value,tokenBudget:Number($('screen-budget').value),confirmed:true});
      await follow(result.task);
      $('local-consent-status').textContent='初筛结束。请查看结果、引用事实和待核验项；费用以服务商账单为准。';
    }catch{$('local-consent-status').textContent='执行未完成或状态不明确。请先查看任务状态，不要重复点击；系统不会自动重试。';}
  }catch{clearConsent();$('local-consent-status').textContent='确认未完成或计划已失效，请重新查看计划。未因此发送请求。';}
});
$('local-consent-revoke').onclick=()=>action('正在撤销授权…',async()=>{
  try{await consentCall('revoke',{grantId:consentGrant.id});clearConsent();$('local-consent-status').textContent='已撤销，禁止新的发送；已发送的请求无法撤回。';}
  catch{clearConsent();$('local-consent-status').textContent='无法核验授权状态，已阻止本页继续初筛。';}
});
function render(result){run=result;$('screen-settings').hidden=false;$('search-preview').hidden=false;
  syncConsentControls();const c=run.counts;$('search-counts').textContent=`匹配 ${c.discovered} · 解析 ${c.parsed} · 去重后 ${c.deduplicated} · 筛选后 ${c.filtered} · 重复 ${c.duplicate} · 排除 ${c.excluded} · 解析失败 ${c.parseFailed}`+(c.previewTruncated?` · 有限预览（未展示 ${c.notPreviewed} 个已去重岗位）`:'');
  const costText=c.usage.costUnknown?'费用估算未知':`费用估算 ¥${(Number(BigInt(c.usage.actualCostCnyNano??'0'))/1e9).toFixed(6)}`;
  $('screen-progress').textContent=`已初筛 ${c.screened} · 值得分析 ${c.potential_fit} · 需核验 ${c.needs_verification} · 暂不优先 ${c.lower_priority} · 未初筛 ${c.not_screened} · 失败 ${c.screening_failed} · 实际 Token ${c.usage.actual} · 估算 Token ${c.usage.estimated} · ${costText}（非最终账单）`;
  $('search-source-counts').textContent=`已有岗位池匹配 ${run.sources.find(s=>s.id==='local_pool')?.count??0} · 国内自动来源未接入（0） · 无法核验的筛选字段 ${c.unknownFilters.length}（岗位未因此淘汰）`;
  $('search-import').disabled=!selected.size;if(run.reason)status.textContent=run.reason;
  $('search-results').replaceChildren();
  const visible=run.rows.filter(row=>$('search-group').value==='all'||row.screeningState===$('search-group').value);
  if(!visible.length)add($('search-results'),'p','本分组没有岗位。可查看全部或调整搜索条件。');
  for(const row of visible){const card=add($('search-results'),'article','');card.className='workspace-section';
    card.classList.add('suite-screen-candidate');const label=add(card,'label',''),box=document.createElement('input');box.type='checkbox';box.checked=selected.has(row.jobId);box.onchange=()=>{if(box.checked)selected.add(row.jobId);else selected.delete(row.jobId);$('search-import').disabled=!selected.size;};label.append(box);const identity=add(label,'span','');add(identity,'strong',row.job.title);add(identity,'small',`${row.job.company} · ${row.job.location||'地点未知'} · ${row.job.employmentType||'招聘类型未知'}`);
    add(card,'span',labels[row.screeningState]).className='suite-screen-state';
    const link=add(card,'a','查看岗位');link.className='workbench-text-link';link.href='/opportunities#opportunity='+encodeURIComponent(row.jobId);
    const detail=add(card,'details','');add(detail,'summary','来源与初筛依据');
    if(row.shortReason)add(detail,'p',row.shortReason);
    add(detail,'p','来源：'+(row.job.sourceUrl??'手动录入'));add(detail,'p','岗位原文：'+row.job.normalizedContent);
    add(detail,'p','引用事实：'+row.supportingEvidenceIds.join('、'));add(detail,'p','待核验：'+row.unknowns.join('；'));
  }
}
const list=id=>$(id).value.split(/[,，]/).map(s=>s.trim()).filter(Boolean);
$('search-form').onsubmit=e=>{e.preventDefault();if(consentPlan)return;action('正在搜索岗位…',async()=>{await invalidateConsent();selected.clear();render(await api('search','POST',{keywords:list('search-keywords'),locations:list('search-locations'),employmentTypes:$('search-type').value?[$('search-type').value]:[],publishedWithin:$('search-period').value}));status.textContent='搜索完成，尚未执行 AI 初筛。';});};
async function follow(task){while(['pending','running'].includes(task.status)){await new Promise(done=>setTimeout(done,300));task=(await request('tasks?id='+encodeURIComponent(task.task_id))).task;render(await api('runs/'+run.runId));}
  if(task.status!=='completed')throw new Error('task_failed');render(await api('runs/'+task.result.runId));status.textContent=run.reason??'初筛已完成；所有岗位仍可查看。';}
$('screen-form').onsubmit=e=>{e.preventDefault();action('正在初筛岗位…',async()=>{
  if(!run||!$('screen-consent').checked)return;if(localMode){$('local-consent-status').textContent='请先勾选数据说明、查看请求计划，再通过原生确认开始。';return;}
  if(localMode){
    if(consentGrant?.status!=='ACTIVE'){$('local-consent-status').textContent='请先查看计划并完成原生确认。';return;}
    try{if((await consentCall('inspect',{grantId:consentGrant.id})).status!=='ACTIVE')throw Error('inactive');}
    catch{clearConsent();$('local-consent-status').textContent='授权已失效，请重新查看计划。未发送请求。';return;}
  }
  const result=await api('screen','POST',{runId:run.runId,mode:$('screen-mode').value,tokenBudget:Number($('screen-budget').value),confirmed:$('screen-consent').checked});await follow(result.task);
});};
for(const id of ['screen-mode','screen-budget'])$(id).addEventListener('change',()=>{
  if(localMode)action('正在使旧授权失效…',async()=>{await invalidateConsent();$('local-consent-status').textContent='输入已更改，请重新查看计划并确认。';});
});
$('screen-consent').addEventListener('change',syncConsentControls);
$('search-group').onchange=()=>run&&render(run);
$('search-import').onclick=()=>action('正在确认导入…',async()=>{const result=await api('runs/'+run.runId+'/import','POST',{jobIds:[...selected]});status.textContent=`导入 ${result.imported.length} 个；已有 ${result.existing.length} 个，未重复创建。`;});
async function start(){const auth=await fetch('/api/beta-status');$('search-auth').hidden=auth.ok;$('search-app').hidden=!auth.ok;
  if(auth.ok){const state=await request('tasks?scope=profile');if(state.task?.task_type==='/api/profile/job-search/screen'){
    try{run=await api('runs/'+state.task.input.runId);render(run);if(['pending','running'].includes(state.task.status))await action('正在恢复初筛进度…',()=>follow(state.task));}
    catch{status.textContent='上次临时预览已失效，请重新搜索；有效缓存可复用，不会自动调用模型。';}}
    const config=await api('config');$('screen-routing').textContent=config.available?`当前 Provider：${config.provider} · 模型：${config.model}。跟随 MAIN 不一定省费用，失败不会升级模型。`:'LIGHTWEIGHT 未配置或已禁用，不会执行初筛。';
    if(globalThis.desktopAPI){const state=await desktopAPI.status();$('screen-routing').textContent+=' '+(state.lightweight.strategy==='disabled'?'已禁用。':state.lightweight.strategy==='follow_main'?'当前跟随 MAIN。':'当前使用独立 LIGHTWEIGHT。');
      localMode=state.aiGovernance?.executionKind==='LOCAL_LIVE';consentAvailable=localMode&&state.aiGovernance.consentEntryAvailable===true&&!!desktopAPI.consent;
      $('local-consent').hidden=false;$('local-consent-status').textContent=localMode?'本机 AI 已就绪。勾选数据说明后查看请求与费用；原生确认会开始一次初筛任务。':'当前为 Mock 模式，不会发送真实请求。';
      syncConsentControls();}}}
$('search-auth-form').onsubmit=async e=>{e.preventDefault();try{await requestJson('/api/beta-access',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({access_code:$('search-code').value})});$('search-code').value='';await start();}catch{status.textContent='访问码无效';}};
start().catch(()=>{status.textContent='读取失败，输入已保留。';const retry=document.createElement('button');retry.textContent='重新读取';retry.className='secondary';retry.type='button';retry.onclick=async()=>{retry.disabled=true;try{await start();retry.remove();status.textContent='';}catch{retry.disabled=false;}};status.after(retry);});
