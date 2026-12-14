import {showReadPlaceholder} from './read-state.mjs';
import {showResultToast} from './ui-surfaces.mjs';
import {confirmAction} from './ui-surfaces.mjs';
import { requestJson } from "/request-json.mjs";
import {createDrawer,drawerFormAction} from '/workbench-drawer.mjs';
const $ = (id) => document.getElementById(id);
let key = localStorage.getItem("career-profile-local-key");
if (!key) {
  key = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  localStorage.setItem("career-profile-local-key", key);
}
const api = (route, input) => requestJson(`/api/profile/discovery${route}`, { method: input === undefined ? "GET" : "POST",
  headers: { "x-profile-key": key, ...(input === undefined ? {} : { "content-type": "application/json" }) },
  ...(input === undefined ? {} : { body: JSON.stringify(input) }) });
let state = { saved: [], latest: null }, source = { configured: false }, busy = false, previewId = null;
let roleId = new URL(location.href).searchParams.get("role");
const previewDrawer=createDrawer('核对真实岗位描述',()=>{},$('jobs-status'),{unsavedCopyId:"P111",centered:true,contextTools:true,saveOnClose:false,preserveScroll:true,canClose:()=>!busy});previewDrawer.dialog.id='jobs-preview-dialog';previewDrawer.dialog.classList.add('suite-dialog');
function openPreview(){previewDrawer.open($('jobs-preview'));drawerFormAction(previewDrawer,$('jobs-confirm-form'),$('jobs-confirm-form').querySelector('button'));$('jobs-preview-close').hidden=true;}
const node = (tag, text) => { const item = document.createElement(tag); if (text != null) item.textContent = text; return item; };
function button(text, work) { const item = node("button", text); item.type = "button"; item.className = "secondary"; item.onclick = work; return item; }
function openWorkspace(id) { localStorage.setItem("career-workspace-id", id); location.href = `/workspace?job=${encodeURIComponent(id)}`; }
async function action(work, label = "正在保存…", reading = false) {
  if (busy) return;
  busy = true; if(reading)showReadPlaceholder($("jobs-status"),label);else $("jobs-status").textContent=label; render();
  try { await work(); $("jobs-status").textContent = "";showResultToast("已完成"); }
  catch (error) { $("jobs-status").textContent = ({ search_source_not_configured: "当前未配置在线岗位搜索来源，请使用链接或粘贴 JD。",
    search_source_failed: "搜索来源暂时不可用，上次结果与已保存岗位仍保留，请重试。",
    search_source_timeout: "搜索来源响应超时，上次结果与已保存岗位仍保留，请重试。",
    beta_rate_limit: "已达到本时间窗口的请求上限，请稍后重试。", invalid_source_url: "请使用公开的 HTTP 或 HTTPS 岗位链接。",
    jd_confirmation_required: "请先检查并确认非空的岗位描述。", beta_access_required: "测试访问已失效，请重新进入。" })[error.message] ?? "操作未完成，输入和已保存岗位仍保留，请重试。";showResultToast($("jobs-status").textContent,{error:true});$("jobs-status").textContent=""; }
  finally { busy = false; render(); }
}
function preview(result) {
  state = result.discovery; previewId = result.opportunity.id;
  $("jobs-jd").value = result.opportunity.raw_job_text ?? "";
  $("jobs-title").value = result.opportunity.title ?? ""; $("jobs-company").value = result.opportunity.company ?? "";
  $("jobs-preview-source").textContent = result.opportunity.source_url;
  $("jobs-preview-notice").textContent = result.fallback ? "网页无法直接读取，请粘贴完整 JD。" : "检查网页提取内容，修改后确认。";
  $("jobs-preview").hidden = false;openPreview(); $("jobs-jd").focus();
}
function card(item, saved) {
  const article = node("article"); article.className = "evidence-card"; article.dataset.opportunityId = item.id;
  article.append(node("h3", item.title || "岗位名称未提供"), node("p", `${item.company || "公司未知"} · ${item.location || "地点未知"}`));
  article.append(node("p", `来源：${item.source_name} · 发布时间：${item.published_at || "未知"}`));
  if (item.employment_type) article.append(node("p", item.employment_type));
  if (item.source_snippet) article.append(node("p", item.source_snippet));
  const details = node("details"); details.append(node("summary", "来源详情"), node("p", `发现于：${new Date(item.discovered_at).toLocaleString()}`));
  if (item.published_at_source) details.append(node("p", `发布时间来源：${item.published_at_source}`));
  if ((item.source_refs?.length ?? 0) > 1) details.append(node("p", `同时发现于：${[...new Set(item.source_refs.map(ref => ref.name))].join('、')}`));
  if (item.role_direction_name) details.append(node("p", `探索方向：${item.role_direction_name}`));
  const link = node("a", "打开原始岗位页面"); link.className="workbench-text-link"; link.href = item.source_url; link.target = "_blank"; link.rel = "noopener noreferrer"; details.append(link); article.append(details);
  const actions = node("div"); actions.className = "actions";
  actions.append(button(item.converted_workspace_id ? "打开岗位工作台" : "拿来验证", () => item.converted_workspace_id ? openWorkspace(item.converted_workspace_id) :
    action(async () => preview(await api("/preview", { id: item.id })), "正在读取岗位描述…", true)));
  const save = button(saved ? "删除已保存机会" : item.saved ? "已保存" : "保存岗位机会", async () => {
    if (saved && !await confirmAction("删除这个已保存机会？不会删除已有岗位判断或你的经历。",{copyId:"P030"})) return;
    action(async () => { state = (await api(saved ? "/delete" : "/save", { id: item.id })).discovery; });
  }); save.disabled = !saved && item.saved; actions.append(save); article.append(actions); return article;
}
function render() {
  const rows = state.latest?.results ?? [];
  for (const [id, field] of [["jobs-filter-region", "location"], ["jobs-filter-source", "source_name"], ["jobs-filter-type", "employment_type"]]) {
    const value = $(id).value, values = [...new Set(rows.flatMap((row) => field === 'source_name' ? [row.source_name,...(row.source_refs??[]).map(ref=>ref.name)] : [row[field]]).filter(Boolean))];
    $(id).replaceChildren(new Option("全部", ""), ...values.map((text) => new Option(text, text))); $(id).value = values.includes(value) ? value : "";
  }
  $("jobs-type-filter").hidden = !rows.some((row) => row.employment_type);
  const visible = rows.filter((row) => (!$("jobs-filter-region").value || row.location === $("jobs-filter-region").value) &&
    (!$("jobs-filter-source").value || row.source_name === $("jobs-filter-source").value || row.source_refs?.some(ref=>ref.name === $("jobs-filter-source").value)) && (!$("jobs-filter-type").value || row.employment_type === $("jobs-filter-type").value));
  $("jobs-count").textContent = `已发现 ${visible.length} 个岗位`;
  $("jobs-saved-heading").textContent = `已保存岗位机会 · ${state.saved.length}`;
  $("jobs-source-status").textContent = (state.latest?.source_statuses ?? []).map((row) => `${row.name}：${row.status === "success" ? `${row.count}${row.cached ? "（缓存）" : ""}` : row.status === "unsupported" ? "待配置" : row.status === 'manual_required' ? '请手工导入' : "暂不可用"}`).join(" · ");
  $("jobs-source").textContent = source.configured ? `本地来源：${source.name} · 结果不代表适合程度` : "当前未配置在线岗位搜索来源。可使用公开链接或直接粘贴 JD。";
  $("jobs-results-context").textContent = state.latest ? `${state.latest.query || "导入链接"}${state.latest.location ? ` · ${state.latest.location}` : ""}` : "";
  for (const [id, items, saved] of [["jobs-results", visible, false], ["jobs-saved", state.saved, true]]) {
    $(id).replaceChildren(); if (!items.length) emptyState($(id),{title:saved?'还没有保存岗位机会':state.latest?'没有找到符合条件的岗位':'还没有查找结果',description:'可以前往岗位池浏览已有机会，或手动保存一份具体岗位原文。',icon:'job',primary:{label:'查看岗位池',href:'/opportunities'},secondary:{label:'直接粘贴 JD',onClick:()=>$('jobs-paste').click()}});
    for (const item of items) $(id).append(card(item, saved));
  }
  for (const item of document.querySelectorAll("#jobs-app button")) item.disabled = busy || item.textContent === "已保存";
  $("jobs-search-button").disabled = busy || !source.configured;
  $("jobs-refresh").disabled = busy || !source.configured;
  $("jobs-more").hidden = !state.latest?.has_more;
  $("jobs-app").setAttribute("aria-busy", String(busy));
}
async function load() {
  const result = await api(""); state = result.discovery; source = result.source;
  if (roleId) {
    const roles = await requestJson("/api/profile/roles", { headers: { "x-profile-key": key } });
    const direction = [...roles.roles.saved, ...(roles.roles.latest?.directions ?? [])].find((item) => item.id === roleId);
    if (direction) { $("jobs-query").value = direction.name; $("jobs-direction").hidden = false;
      $("jobs-direction").textContent = `来自方向：${direction.name}${direction.stale ? "（经历已变化，方向待更新；仍可查找岗位）" : ""}`; }
    else roleId = null;
  } else if (state.latest) { $("jobs-query").value = state.latest.query; $("jobs-location").value = state.latest.location; }
  $("jobs-app").hidden = false; $("jobs-beta").hidden = true; render();
}
$("jobs-search").onsubmit = (event) => { event.preventDefault(); action(async () => {
  state = (await api("/search", { query: $("jobs-query").value, location: $("jobs-location").value, role_direction_id: roleId })).discovery;
}, "正在查找岗位…"); };
for (const id of ["jobs-filter-region", "jobs-filter-source", "jobs-filter-type"]) $(id).onchange = render;
$("jobs-refresh").onclick = () => action(async () => { state = (await api("/search", { query: $("jobs-query").value,
  location: $("jobs-location").value, role_direction_id: roleId, refresh: true })).discovery; }, "正在刷新岗位…");
$("jobs-more").onclick = () => action(async () => { state = (await api("/search", { query: state.latest.query,
  location: state.latest.location, role_direction_id: roleId, page: (state.latest.page ?? 1) + 1 })).discovery; }, "正在加载更多…", true);
$("jobs-url-form").onsubmit = (event) => { event.preventDefault(); action(async () => preview(await api("/url", { url: $("jobs-url").value, role_direction_id: roleId })), "正在读取岗位描述…"); };
$("jobs-paste").onclick = async () => {if(previewId&&$('jobs-jd').value&&!await confirmAction('放弃上次链接核对草稿，改为手工粘贴？',{copyId:"P031"}))return;if(previewId){$('jobs-jd').value='';$('jobs-title').value='';$('jobs-company').value='';}previewId = null; $("jobs-preview-source").textContent = "手工粘贴";
  $("jobs-preview-notice").textContent = "检查岗位描述后确认。"; $("jobs-preview").hidden = false;openPreview(); $("jobs-jd").focus(); };
$("jobs-preview-close").onclick = () => previewDrawer.requestClose();
$("jobs-confirm-form").onsubmit = (event) => { event.preventDefault(); action(async () => {
  const { workspace } = await api("/convert", { id: previewId, jd_text: $("jobs-jd").value, title: $("jobs-title").value, company: $("jobs-company").value, confirmed: true }); openWorkspace(workspace.id);
}, "正在建立岗位工作台…"); };
$("jobs-beta-form").onsubmit = async (event) => { event.preventDefault(); const button = $("jobs-beta-form").querySelector("button"); if (button.disabled) return; button.disabled = true;
  try { await requestJson("/api/beta-access", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ access_code: $("jobs-code").value }) });
    $("jobs-code").value = ""; await load(); } catch { $("jobs-status").textContent = "访问码不正确或操作未完成，请重试。"; } finally { button.disabled = false; } };
try { await load(); } catch (error) { if (error.message === "beta_access_required") $("jobs-beta").hidden = false;
  else {$("jobs-status").textContent = "岗位机会暂时无法读取，已保存数据未改变。";const retry=button('重新读取',async()=>{retry.disabled=true;try{await load();retry.remove();$('jobs-status').textContent='';}catch{retry.disabled=false;}});$('jobs-status').after(retry);} }
import {emptyState} from './ui-surfaces.mjs';
