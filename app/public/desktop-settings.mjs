import {showReadPlaceholder} from './read-state.mjs';
import {watchActionFeedback} from './action-feedback.mjs';
import {showResultToast} from './ui-surfaces.mjs';
import {confirmAction} from './ui-surfaces.mjs';
import { commonApiGuide, providerGuideRegistry } from './provider-guides.mjs';
const add = (parent, tag, text, className) => { const node = document.createElement(tag); node.textContent = text ?? ''; if (className) node.className = className; parent.append(node); return node; };
const button = (parent, text, action, className = 'secondary') => { const node = add(parent, 'button', text, className); node.type = 'button'; node.onclick = action; return node; };
const card = (parent, title) => { const node = add(parent, 'section', '', 'workspace-section'); add(node, 'h2', title); return node; };
export const connectionLabel = value => ({ valid: '最近任务成功', configured: '密钥已保存，尚未联网验证', untested: '尚未联网验证', unsupported: '此配置在当前应用不可用，请重新选择', authentication: '认证失败', model: '模型不可用', provider: '服务商暂时不可用', network: '网络连接失败', structure: '响应格式不兼容', storage: '配置保存失败', not_configured: '尚未配置' }[value] ?? '连接需要检查');
export const setupGuides = providerGuideRegistry;
export const lightweightLabel = slot => slot?.strategy === 'disabled' ? '不允许后台 AI 处理' : slot?.strategy === 'independent' ? `${slot.providerName ?? '轻量模型'} · ${{standard:'标准',basic:'基础',strong:'强'}[slot.strength] ?? '单独配置'}` : '跟随主要模型';
function guide(parent, definition) {
  const details = add(parent, 'details', '', 'provider-setup-guide'); add(details, 'summary', `查看 ${definition.name} 配置教程`);
  add(details, 'p', '服务商界面可能随时间更新，请以页面中的功能名称为准。', 'hint');
  const steps = add(details, 'ol');
  for (const [title, text] of setupGuides[definition.guide_id ?? definition.setup_guide_id] ?? []) { const item = add(steps, 'li'); add(item, 'h3', title); add(item, 'p', text); }
  // No invented screenshots: PO can supply genuine redacted images later.
  const slots = add(details, 'details'); add(slots, 'summary', '截图示例（待补充）');
  for (const title of ['API keys 与创建入口', '余额与充值入口']) add(slots, 'p', `${title}：暂未提供可安全使用的真实截图。`, 'hint');
  for (const [title, url] of [['打开 API keys ↗', definition.api_key_url], ['打开余额与充值 ↗', definition.billing_url]]) { const link = add(details, 'a', title, 'secondary-link'); link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer'; }
}
export async function renderDesktopSettings(root, api = window.desktopAPI) {
  root.replaceChildren(); let status = await api.status(), busy = false, replacing = !status.configured;
  const summary = card(root, 'AI 配置状态'); summary.classList.add('ai-config-status');
  const badge = add(summary, 'strong', '', 'config-badge'); const facts = add(summary, 'dl', '', 'config-facts');
  const statusDetails=add(summary,'details');add(statusDetails,'summary','配置状态详情');statusDetails.append(facts);
  const feedback = add(root, 'p', '', 'status'); feedback.setAttribute('role', 'status');watchActionFeedback(feedback);
  const layout = add(root, 'div', '', 'settings-grid');
  const advanced=add(root,'details','','workspace-section');add(advanced,'summary','高级设置：模型与用量');
  const model = card(layout, '主要模型'); add(model, 'p', '用于岗位判断、方向探索和简历准备。', 'hint'); const providerLabel = add(model, 'label', '模型厂商', 'form-field');
  const provider = add(providerLabel, 'select'); provider.id = 'desktop-provider';
  for (const item of status.providers) { const option = add(provider, 'option', item.name); option.value = item.id; }
  provider.value = status.providers.some(item => item.id === status.provider) ? status.provider : status.providers[0].id;
  const strengthLabel = add(advanced, 'label', '当前模型档位', 'form-field'); const strength = add(strengthLabel, 'select'); strength.id = 'desktop-strength';
  add(advanced, 'p', '当前接入：DeepSeek deepseek-flash。此版本尚未提供其他 Provider 或模型。', 'hint');
  const credential = card(layout, 'API Key');
  const saved = add(credential, 'p', 'API Key 已安全保存', 'credential-saved');
  const replace = button(credential, '更换 API Key', () => { replacing = true; show(); key.focus(); });
  const inputGroup = add(credential, 'div', '', 'credential-edit'); const keyLabel = add(inputGroup, 'label', '新的 API Key', 'form-field');
  const field = add(keyLabel, 'div', '', 'credential-field'); const key = add(field, 'input', '', 'credential-input');
  key.type = 'password'; key.autocomplete = 'off'; key.spellcheck = false; key.id = 'desktop-key';
  const reveal = button(field, '显示', () => { key.type = key.type === 'password' ? 'text' : 'password'; reveal.textContent = key.type === 'password' ? '显示' : '隐藏'; reveal.setAttribute('aria-pressed', String(key.type === 'text')); }, 'secondary credential-reveal'); reveal.setAttribute('aria-label', '显示或隐藏密钥'); reveal.setAttribute('aria-pressed', 'false');
  const cancel = button(inputGroup, '暂不更换', () => { key.value = ''; replacing = false; show(); });
  const actions = add(credential, 'div', '', 'actions credential-actions'); actions.append(replace);
  const test = button(actions, '检查本机配置', () => run('test', () => api.test()));
  const save = button(actions, '保存配置', () => run('save', async () => { const result = await api.save(draft()); if (result.ok) { key.value = ''; key.type = 'password'; reveal.textContent = '显示'; reveal.setAttribute('aria-pressed', 'false'); replacing = false; } return result; }), '');
  save.id = 'desktop-save'; test.id = 'desktop-test';
  const dangerZone = add(credential, 'div', '', 'credential-danger-zone');
  const remove = button(dangerZone, '删除密钥', async () => { const shared = status.lightweight?.strategy !== 'disabled' && status.lightweight?.provider === status.provider; if (await confirmAction(`删除此密钥后，主要模型${shared ? '和轻量模型' : ''}将无法使用。已有经历与岗位不会删除。`,{copyId:"P020",copyValues:{context:[['影响范围',shared?'主要模型和轻量模型':'主要模型']]}})) run('delete', async () => { const result = await api.delete(); if (result.ok) replacing = true; return result; }); }, 'danger');
  const light = card(advanced, '轻量模型（可选）');
  add(light, 'p', '仅用于未来低风险后台辅助处理，不替代主要模型进行核心判断。', 'hint');
  const lightStatus = add(light, 'p', '', 'status');
  const strategyLabel = add(light, 'label', '处理方式', 'form-field'); const strategy = add(strategyLabel, 'select'); strategy.id = 'desktop-light-strategy';
  for (const [value, text] of [['follow_main', '跟随主要模型（推荐）'], ['independent', '单独配置轻量模型'], ['disabled', '不允许后台 AI 处理']]) { const option = add(strategy, 'option', text); option.value = value; }
  strategy.value = status.lightweight?.strategy ?? 'follow_main';
  const independent = add(light, 'div', '', 'lightweight-independent');
  const lp = add(add(independent, 'label', '轻量模型厂商', 'form-field'), 'select'); lp.id = 'desktop-light-provider';
  for (const item of status.providers.filter(item => item.supports_lightweight_slot)) { const option = add(lp, 'option', item.name); option.value = item.id; }
  lp.value = status.providers.some(item => item.id === status.lightweight?.provider) ? status.lightweight.provider : status.providers[0].id;
  const ls = add(add(independent, 'label', '轻量模型强度', 'form-field'), 'select'); ls.id = 'desktop-light-strength';
  const lk = add(add(independent, 'label', 'API Key（已有同厂商密钥时留空复用）', 'form-field'), 'input'); lk.type = 'password'; lk.autocomplete = 'off'; lk.id = 'desktop-light-key';
  const lightNotice = add(independent, 'p', '', 'hint');
  const configure = button(light, '保存轻量配置', () => run('configure', async () => {
    const result = strategy.value === 'independent' && lk.value ? await api.save({slot:'LIGHTWEIGHT',provider:lp.value,strength:ls.value,key:lk.value}) : await api.configure({slot:'LIGHTWEIGHT',strategy:strategy.value,...(strategy.value === 'independent' ? {provider:lp.value,strength:ls.value} : {})});
    if (result.ok) lk.value = ''; return result;
  }), ''); configure.id = 'desktop-light-save';
  const lightDanger = add(light, 'div', '', 'credential-danger-zone');
  const lightDelete = button(lightDanger, '删除轻量厂商密钥', async () => { const affected = status.lightweight.provider === status.provider ? '主要模型和轻量模型' : '轻量模型'; if (await confirmAction(`删除此密钥后，${affected}将无法运行。已有经历与岗位不会删除。`,{copyId:"P021",copyValues:{context:[['影响范围',affected]]}})) run('lightDelete', () => api.delete({provider:status.lightweight.provider})); }, 'danger');
  const refreshLight = () => {
    independent.hidden = strategy.value !== 'independent'; ls.replaceChildren();
    const entry = status.providers.find(item => item.id === lp.value);
    for (const [value,text] of [['basic','基础'],['standard','标准 · 推荐'],['strong','强']]) { const option = add(ls,'option',entry?.presets[value] ? text : `${text} · 当前厂商暂无此档位`); option.value=value; option.disabled=!entry?.presets[value]; }
    ls.value = entry?.defaultStrength ?? 'standard';
    lightNotice.textContent = lp.value === status.provider ? '与主要模型共享同一厂商密钥。' : '此厂商需要独立密钥。';
  }; strategy.onchange = refreshLight; lp.onchange = refreshLight; refreshLight(); ls.value = status.lightweight?.strength ?? 'standard';
  const help = card(root, '还没有 API Key？'); help.classList.add('provider-help');
  const common = add(help, 'details'); add(common, 'summary', '了解 API、费用与隐私'); for (const [title,text] of commonApiGuide) { add(common,'h3',title); add(common,'p',text); }
  const definition = () => status.providers.find(item => item.id === provider.value);
  const providerHelp = add(help, 'div');
  const updatePresets = () => { strength.replaceChildren(); for (const [value, title] of [['basic', '基础'], ['standard', '标准 · 推荐'], ['strong', '强']]) { const option = add(strength, 'option', definition().presets[value] ? title : `${title} · 当前厂商暂无此档位`); option.value = value; option.disabled = !definition().presets[value]; } strength.value = definition().defaultStrength; providerHelp.replaceChildren(); guide(providerHelp, definition()); const link = add(providerHelp, 'a', `打开 ${definition().name} 控制台 ↗`, 'secondary-link'); link.href = definition().docs; link.target = '_blank'; link.rel = 'noopener noreferrer'; };
  const show = () => {
    badge.textContent = status.configured ? '已配置' : '尚未配置'; facts.replaceChildren();
    for (const [label, value] of [['当前 AI 服务', status.providers.find(item => item.id === status.provider)?.name ?? status.provider], ['API Key', status.configured ? '已安全保存' : '尚未添加'], ['连接状态', connectionLabel(status.connection)]]) { const row = add(facts, 'div'); add(row, 'dt', label); add(row, 'dd', value); }
    saved.hidden = !status.configured; replace.hidden = !status.configured || replacing; inputGroup.hidden = !replacing; cancel.hidden = !status.configured;
    save.hidden = !replacing; remove.hidden = !status.configured; dangerZone.hidden = !status.configured;
    lightDelete.hidden = status.lightweight?.strategy !== 'independent' || !status.lightweight?.configured;
    lightDanger.hidden = lightDelete.hidden;
    lightStatus.textContent = status.lightweight?.strategy === 'disabled' ? '后台 AI 处理已关闭' : status.lightweight?.configured ? '密钥已安全配置' : '尚未配置密钥';
    if (!status.encryptionAvailable) feedback.textContent = '当前系统无法安全保存 API Key。';
  };
  const run = async (kind, action) => {
    if (busy) return; busy = true; const target = { save, test, delete: remove, configure, lightDelete }[kind]; const original = target.textContent;
    target.textContent = { save: '正在保存…', test: '正在检查…', delete: '正在删除…', configure:'正在保存…', lightDelete:'正在删除…' }[kind]; feedback.textContent = target.textContent; feedback.classList.add('processing-feedback'); root.setAttribute('aria-busy', 'true');
    for (const control of root.querySelectorAll('button,input,select')) control.disabled = true;
    try { const result = await action(); if (result.status) status = result.status; show(); feedback.textContent = result.ok ? { save: '配置已安全保存；尚未发送请求', test: result.category === 'configured' ? '本机密钥已保存；未联网测试' : '请先保存 API Key；未发送请求', delete: '密钥已删除', configure:'轻量配置已保存', lightDelete:'密钥已删除' }[kind] : result.error ?? connectionLabel(result.category); showResultToast(feedback.textContent,{error:!result.ok});feedback.textContent=''; }
    catch { feedback.textContent='';showResultToast('本机操作失败，请重试。',{error:true}); }
    finally { busy = false; target.textContent = original; feedback.classList.remove('processing-feedback'); root.removeAttribute('aria-busy'); for (const control of root.querySelectorAll('button,input,select')) control.disabled = false; }
  };
  const draft = () => ({ provider: provider.value, strength: strength.value, key: key.value });
  provider.onchange = updatePresets; updatePresets(); strength.value = status.strength; show();
  add(advanced,'p','当前模型档位由服务商的已接入配置决定。基础与强档位尚不可用；后台处理失败不会自动改用主要模型。','hint');
  const tabs=add(root,'nav','','round2-config-tabs'),panels=add(root,'div','','round2-config-panels');
  const quick=card(root,'三步完成配置');quick.classList.add('config-quick-guide');const quickSteps=add(quick,'ol');for(const [title,text]of [['1. 登录开放平台','使用自己的DeepSeek账户，普通聊天会员不等于API额度。'],['2. 创建API Key','在服务商控制台创建密钥，勿放入截图、聊天或公开文件。'],['3. 保存并开始使用','在本页安全保存。主动AI请求前核对资料范围和费用。']]){const step=add(quickSteps,'li');add(step,'h3',title);add(step,'p',text);}const consoleLink=add(quick,'a','打开 DeepSeek 控制台 ↗','secondary-link');consoleLink.href=definition().docs;consoleLink.target='_blank';consoleLink.rel='noopener noreferrer';
  model.append(summary);const extraModel=add(model,'details','','config-model-extra');add(extraModel,'summary','其他模型档位');extraModel.append(strengthLabel);model.querySelector('h2').textContent='AI服务';summary.querySelector('h2').remove();summary.classList.replace('ai-config-status','config-current-status');summary.classList.remove('workspace-section');const connectionTop=add(root,'div','','config-connection-top');root.insertBefore(connectionTop,tabs);connectionTop.append(badge);const integrated=add(summary,'span','已接入服务：'+definition().name+' · '+(status.model??'模型由当前配置决定'));summary.prepend(integrated);const modelField=add(model,'label','当前模型','form-field'),modelPreview=add(modelField,'input');modelPreview.value=status.model??definition().presets[strength.value]?.model??'当前模型由已接入配置决定';modelPreview.readOnly=true;modelPreview.setAttribute('aria-label','当前模型');model.insertBefore(modelField,extraModel);
  const groups=[['主要模型与密钥',[layout,quick,light]],['AI 账户与用量',[]],['配置帮助',[help]]];
  const planned=card(help,'其他服务商 · 尚未接入');for(const name of ['OpenAI','Anthropic','通义千问','智谱']){const d=add(planned,'details');add(d,'summary',name+' · 规划中');add(d,'p','当前版本不支持此服务商，不能在本应用中填写或使用其Key。接入后再按官方API平台教程配置；普通聊天会员不等于API额度。');}
  let usageLoaded=false;for(const [name,nodes]of groups){const panel=add(panels,'section');panel.dataset.configPanel=name;for(const n of nodes)panel.append(n);const tab=button(tabs,name,async()=>{for(const p of panels.children)p.hidden=p!==panel;for(const b of tabs.children)b.setAttribute('aria-pressed',String(b===tab));if(name==='AI 账户与用量'&&!usageLoaded){usageLoaded=true;await renderRecordedUsage(panel);}});panel.hidden=name!=='主要模型与密钥';tab.setAttribute('aria-pressed',String(!panel.hidden));}
  advanced.hidden=true;
}
export async function renderRecordedUsage(root){
 const balance=card(root,'官方账户余额');add(balance,'p','余额查询暂不支持');add(balance,'p','可在服务商官方控制台查看。');
 const section=card(root,'实际 Token 消耗'),state=add(section,'p','');state.role='status';showReadPlaceholder(state,'正在读取本机记录…');
 try{
  const response=await fetch('/api/profile/job-search/usage?timeZone='+encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone),{headers:{'x-profile-key':localStorage.getItem('career-profile-local-key')??''}});if(!response.ok)throw Error();const data=await response.json();state.textContent=data.coverage;
  const grid=add(section,'div','','usage-summary-grid');for(const [key,label]of [['today','今日'],['history','历史']]){const row=data[key],panel=add(grid,'section');add(panel,'h3',label);add(panel,'strong',row.tokens===null?'未知':`${row.tokens} Token（已知小计）`);add(panel,'p',`${row.knownRecords} 条有用量记录`);if(row.unknownUsageRecords)add(panel,'p',`${row.unknownUsageRecords} 条用量未知或不完整，未计入未知部分。`);}
  const details=add(section,'details');add(details,'summary','最近用量记录');if(!data.records.length)add(details,'p','暂无可核实用量。');for(const r of data.records){const entry=add(details,'p',`${new Date(r.time).toLocaleString()} · ${r.kind} · ${r.tokens===null?'未知':r.tokens+' Token'}${r.usageIncomplete?' · 用量不完整':''}`);if(r.model)add(entry,'span',' · '+[r.provider,r.model].filter(Boolean).join(' / '));if(r.inputTokens!==null||r.outputTokens!==null)add(entry,'span',` · 输入 ${r.inputTokens??'未知'} / 输出 ${r.outputTokens??'未知'}`);}
 }catch{state.textContent='无法读取用量记录，请重试。';button(section,'重试',()=>{balance.remove();section.remove();void renderRecordedUsage(root);});}
}
export async function renderDesktopDiagnostics(root, api = window.desktopAPI) {
  const section = card(root, '桌面诊断'); const state = add(section, 'p', '', 'status'); state.setAttribute('role', 'status');
  const facts = add(section, 'dl', '', 'config-facts'); const actions = add(section, 'div', '', 'actions');
  const details = add(section, 'details'); add(details, 'summary', '查看技术详情'); const output = add(details, 'pre');
  const refresh = async () => { const data = await api.diagnostics(); facts.replaceChildren(); for (const [label, value] of [['应用状态', data.localServer === 'running' ? 'RoleSlate 求职工作台运行正常' : '本地服务需要检查'], ['应用版本', data.version], ['系统', data.os === 'win32' ? 'Windows' : '其他系统'], ['主要模型', `${data.provider === 'deepseek' ? 'DeepSeek' : '未配置'} · ${data.model ?? '未配置'}`], ['轻量模型', lightweightLabel(data.lightweight)], ['API Key', data.configured ? '已安全配置' : '尚未配置'], ['连接状态', connectionLabel(data.connection)], ['本地服务', data.localServer === 'running' ? '正常运行' : '未运行']]) { const row = add(facts, 'div'); add(row, 'dt', label); add(row, 'dd', value); } output.textContent = JSON.stringify(data, null, 2); };
  for (const [label, action] of [['检查本机 AI 配置', async () => { const result = await api.test(); await refresh(); return result; }], ['复制诊断信息', () => api.copyDiagnostics()], ['导出诊断信息', () => api.exportDiagnostics()]]) button(actions, label, async () => { if (section.getAttribute('aria-busy') === 'true') return; section.setAttribute('aria-busy', 'true'); actions.querySelectorAll('button').forEach(node => node.disabled = true); state.textContent = '正在处理…'; try { const result = await action(); state.textContent = result.category === 'configured' ? '本机密钥已保存；未联网测试' : result.canceled ? '已取消导出' : result.ok ? (label==='复制诊断信息'?'诊断信息已复制':label==='导出诊断信息'?'诊断信息已导出':'检查完成') : result.error ?? connectionLabel(result.category);showResultToast(state.textContent,{error:!result.ok&&!result.canceled});state.textContent=''; } catch { state.textContent='';showResultToast('诊断操作失败，请重试。',{error:true}); } finally { section.removeAttribute('aria-busy'); actions.querySelectorAll('button').forEach(node => node.disabled = false); } });
  try { await refresh(); } catch { state.textContent = '无法读取桌面状态，请重试。'; }
}
