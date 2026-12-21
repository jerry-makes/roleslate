import {showReadPlaceholder} from './read-state.mjs';
import {detachedElement as node,showResultToast} from './ui-surfaces.mjs';
import {openExperienceOrganizer} from './experience-organizer.mjs';
import {isReusableAnalysisAnswer} from './analysis-organization-origin.mjs';
const takeFeedbackTrigger=installFeedbackTriggers(document);
import {confirmAction} from './ui-surfaces.mjs';
import {renderAnalysisRisk} from './analysis-risk-view.mjs';
import { extractPdfText } from "/pdf.mjs";
import {emptyState} from './ui-surfaces.mjs';
import { createDrawer } from '/workbench-drawer.mjs';
import { togglePanel } from '/panel-motion.mjs';
import { evidenceSourcePresentation } from '/evidence-source.mjs';
import { TASK_ACTIONS, taskLabel } from "/task-actions.mjs";
import { waitForTask } from "/task-client.mjs";
import { requestJson } from "/request-json.mjs";
import { processingFeedback,installFeedbackTriggers } from "/processing-feedback.mjs";
import { PROFILE_ARCHIVE_BYTES, profileArchiveText, personalInformationError, educationConfirmation, studyModeText, experienceFields, provinceCities } from "/profile-fields.mjs";

const $ = (id) => document.getElementById(id);
const personalPage = location.pathname === '/personal-profile';
const suitePage = ['/profile','/personal-profile'].includes(location.pathname);
let profileSuite;
const keyName = "career-profile-local-key";
let key = localStorage.getItem(keyName);
if (!key) {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  key = btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  localStorage.setItem(keyName, key);
}
let profile = null, workspace = null, jobContext = null, stale = false, selectedExperience = null, showAll = false;
let actionBusy = false;
let drawerMode = 'closed', drawerOrigin = 'profile', allExperiencesScrollTop = 0;
const experienceDrawer = createDrawer('经历详情', () => {
  const id = selectedExperience, origin = drawerOrigin;
  selectedExperience = null; showAll = false; drawerMode = 'closed'; renderProfile();
  if(profileSuite?.focusEducation(id))return;
  const card = [...$('profile-experiences').querySelectorAll('[data-experience-id]')].find(item => item.dataset.experienceId === id);
  (origin === 'profile' && card ? (suitePage?card:card.querySelector('button')) : ($('profile-add-experience-open')??$('profile-show-all'))).focus({preventScroll:true});
}, $('profile-status'),{unsavedCopyId:"P114", footerClose: false, ...(suitePage?{saveOnClose:false,preserveScroll:true,canClose:()=>!actionBusy}:{}) });
if(suitePage){experienceDrawer.dialog.classList.add('suite-data-dialog','suite-wide-drawer');experienceDrawer.dialog.id='suite-experience-detail';}
const allExperiencesPanel = document.createElement('section');
const allExperiencesDrawer = experienceDrawer;
const addDrawerExperience = button('新增经历', () => { allExperiencesDrawer.dialog.addEventListener('close', () => { if(profileSuite){profileSuite.addExperience();return;}const form = $('profile-add-experience'); form.open = true; form.querySelector('summary').focus(); setTimeout(() => { form.scrollIntoView({block:'center'}); form.querySelector('input').focus({preventScroll:true}); }, 260); }, {once:true}); allExperiencesDrawer.requestClose(); });
const backToAll = button('← 全部经历', () => { selectedExperience = null; showAll = true; renderProfile(); });
backToAll.classList.add('drawer-back');
experienceDrawer.header.append(backToAll, addDrawerExperience);
const supplementDrawer = createDrawer('补充相关经历', () => {}, $('profile-job-status'),{unsavedCopyId:"P115"});
let loadedWorkspaceId = null, savedJob = null;
let applicationsPresent = false;
let workspaceId = new URLSearchParams(location.search).get("job") ?? (location.pathname==='/workspace'?null:localStorage.getItem("career-workspace-id"));
if (workspaceId) localStorage.setItem("career-workspace-id", workspaceId);
const workspacePaths = new Set(["/api/profile", "/api/profile/edit", "/api/profile/restore", "/api/profile/delete-resume", "/api/profile/analyze", "/api/profile/refresh", "/api/profile/answer", "/api/profile/skip", "/api/profile/proactive", "/api/profile/save-followup", "/api/profile/tasks"]);
let retryTask = null;
const dismissedArchiveEvidenceIds = new Set(JSON.parse(sessionStorage.getItem("dismissed-profile-archive-ids") ?? "[]"));

function button(label, onClick, className = "secondary") {
  const item = node("button", label, className);
  item.type = "button";
  item.addEventListener("click", onClick);
  return item;
}
function message(text, target = "profile-status", error = false) { const n=$(target);if(["正在读取资料…","正在读取简历…","正在读取新简历…","正在读取照片…","正在读取…"].includes(text))showReadPlaceholder(n,text);else n.textContent=text;if(text&&(error||!/^(正在|等待)|未保存|请选择|可先/.test(text))){n.classList.add("visually-hidden");showResultToast(text,{error:error||/失败|无法|未完成|未保存|重试|无效/.test(text),persistent:error||/失败|无法|未完成|未保存|重试|无效/.test(text)});}else n.classList.remove("visually-hidden"); }
function notifyOlderAnalysis() { localStorage.setItem("career-profile-evidence-change", crypto.randomUUID()); }
const errorCopy = {
  invalid_experience_dates: "开始时间不能晚于结束时间，填写内容已保留",
  profile_revision_conflict: "档案已在其他页面更新，请重新加载",
  profile_has_no_active_evidence: "请先补充一条可用的真实事实",
  no_active_evidence: "当前没有可用于重新判断的事实，请先补充真实经历",
  extraction_unavailable: "经历整理未完成，请保留原文并重试",
  resume_ai_configuration_required: "AI 配置阶段失败：请到“AI服务配置”检查服务和密钥；原文已保留",
  resume_ai_auth_failed: "AI 认证失败：请检查服务商密钥和账户权限；原文已保留",
  resume_ai_network_failed: "连接 AI 服务失败：请检查网络后重试；原文已保留",
  resume_ai_timeout: "AI 响应超时：原文已保留，请稍后重试",
  resume_ai_service_failed: "AI 服务返回错误：请检查账户状态或稍后重试；原文已保留",
  resume_output_empty: "AI 已结束生成，但正文为空。原文已保留，请重试。",
  resume_output_limit: "AI 输出达到长度上限。原文已保留，请缩短材料后重试。",
  resume_output_incomplete: "AI 未返回完整正文。原文已保留，请重试或分段录入。",
  resume_structure_invalid: "AI 返回的经历格式或原文引用未通过校验：原文已保留，可重试或手动录入",
  resume_save_failed: "AI 已整理完成，但本机保存失败；原文和整理结果已保留，点击“重试保存”不会再次调用 AI",
  delete_or_export_existing_profile_first: "档案已有经历，请使用“导入简历 / 更换简历”，不会覆盖手动经历",
  profile_workflow_unavailable: "档案处理失败：原文仍保留，请重试或使用手动录入",
  no_extractable_text: "PDF 中没有可提取的文字，请重新选择文本型 PDF，或手动粘贴原文",
  pdf_extraction_failed: "PDF 文字提取失败，请重新选择文件或手动粘贴原文",
  confirmed_resume_required: "请检查并勾选确认简历原文，再提交整理",
  governance_capability_disabled: "当前启动模式不支持这项 AI 操作，请从正常桌面入口启动；原文已保留",
  analysis_unavailable: "岗位分析未完成，输入仍保留",
  update_unavailable: "新事实尚未应用，旧判断已保留",
  superseded_request: "这次操作已被较新的修改取代",
  beta_access_required: "测试访问已失效，请重新进入",
  beta_rate_limit: "已达到本时间窗口的调用上限",
  task_interrupted: "应用已重启，上次操作未完成，请重试",
  task_timeout: "这次操作等待超时，原有完整结果已保留，请重试",
  task_execution_failed: "操作未完成，原有完整结果已保留，请重试",
  task_in_progress: "已有操作正在处理，请等待完成",
  workspace_jd_conflict: "这份岗位描述与已保存岗位不同，请检查并重新确认",
  workspace_has_application: "这个岗位存在申请记录，请先在申请进展中删除申请记录，再删除岗位工作区。",
};
async function api(path, data, scope = workspaceId) {
  if (data !== undefined && TASK_ACTIONS.has(path)) {
    if (["/api/profile/import", "/api/profile/replace-resume"].includes(path)) scope = null;
    const { task } = await api("/api/profile/tasks", { action: path, input: data }, scope);
    $("profile-task-retry").hidden = true;
    try {
      const result = await waitForTask(task, (route, body) => api(route, body, scope));
      const latest = await api("/api/profile", undefined, scope).catch(() => null);
      return { ...result, profile: latest?.profile ?? result.profile, ...(latest?.job ? {
        workspace: latest.job.workspace, context: latest.job.context, stale: latest.job.stale,
      } : {}) };
    }
    catch (error) {
      if (error.task) { retryTask = error.task; $("profile-task-retry").hidden = false;
        $("profile-task-retry").textContent = error.message === 'resume_save_failed' ? '重试保存' : path === "/api/profile/import" ? "重新整理" : "重试未完成的操作"; }
      throw error;
    }
  }
  return requestJson(path, { method: data === undefined ? "GET" : "POST",
    headers: { "x-profile-key": key, ...(scope && workspacePaths.has(path.split('?')[0]) ? { "x-job-workspace-id": scope } : {}), ...(data === undefined ? {} : { "content-type": "application/json" }) },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
}
async function edit(operation, data) {
  const anchor = [...document.querySelectorAll("article[data-experience-id]")]
    .find(item => item.dataset.experienceId === selectedExperience);
  const previousTop = anchor?.getBoundingClientRect().top;
  const result = await api("/api/profile/edit", { expected_revision: profile.revision, operation, data });
  profile = result.profile;
  stale = result.jobNeedsUpdate;
  if(operation==='add_fact')$('profile-add-fact-form').reset();
  if(operation==='add_skill')$('profile-skill-form').reset();
  if(suitePage&&operation==='set_personal_information')$('profile-personal-information').querySelector('form')?.removeAttribute('data-dirty');
  profileSuite?.committed(operation,profile);
  if (["add_fact", "move_fact", "correct_fact", "delete_fact", "confirm_fact", "delete_experience"].includes(operation)) notifyOlderAnalysis();
  render();
  const replacement = [...document.querySelectorAll("article[data-experience-id]")]
    .find(item => item.dataset.experienceId === selectedExperience);
  if (anchor && replacement) window.scrollBy(0, replacement.getBoundingClientRect().top - previousTop);
  message(operation === "defer_fact" ? "已记录，稍后可以继续处理。" :
    operation === "delete_fact" ? "错误事实已删除。" :
      operation === "delete_experience" ? "经历已删除。" : "已保存到我的经历。");
}
async function action(callback, target = "profile-status", pending = "正在保存…", failure = null) {
  if (actionBusy) return;
  if(suitePage&&experienceDrawer.dialog.open&&experienceDrawer.hasChangesOutside(document.activeElement?.closest('form'))&&!await confirmAction('这项操作会刷新经历详情，其他未保存修改将放弃。继续？',{copyId:"P057"}))return;
  actionBusy = true;
  message(pending, target);
  const finishFeedback = processingFeedback(document,$(target),pending,{trigger:takeFeedbackTrigger()});
  let success = false;
  try { await callback(); success = true; if ($(target).textContent === pending) message("操作已完成。", target); }
  catch (error) {
    if (error.body?.workspace) { workspace = error.body.workspace; renderWorkspace(); }
    message(failure ?? (errorCopy[error.message] ? errorCopy[error.message]+"。" : target === "profile-experience-status" ? "经历未保存，填写内容已保留，请重试。" :
      `${errorCopy[error.message] ?? (/\p{Script=Han}/u.test(error.message) ?
        error.message : "操作未完成，请检查当前内容后重试")}。`), target, true);
    profileSuite?.error($(target).textContent);
  } finally {
    finishFeedback();
    actionBusy = false;
    document.dispatchEvent(new CustomEvent('profile-action-finished', { detail: { success } }));
  }
}
function dismissArchive(id) {
  dismissedArchiveEvidenceIds.add(id);
  sessionStorage.setItem("dismissed-profile-archive-ids", JSON.stringify([...dismissedArchiveEvidenceIds]));
  renderWorkspace();
}
function ownershipFields(form) {
  const select = node("select"); select.required = true;
  select.setAttribute("aria-label", "选择事实所属经历");
  select.append(new Option("请选择所属经历", ""));
  for (const item of profile.experiences) select.append(new Option(`${item.title} · ${item.kind === "education" ? "教育" : "经历"}`, item.id));
  select.append(new Option("新建经历", "new"));
  const fields = node("div"); fields.hidden = true;
  const title = node("input"); title.placeholder = "新经历名称"; title.setAttribute("aria-label", "新经历名称");
  const kind = node("select"); kind.setAttribute("aria-label", "新经历类型");
  kind.append(new Option("请选择类型", ""));
  for (const [value, label] of [["project", "项目"], ["work", "工作"], ["internship", "实习"], ["education", "教育"], ["organization", "组织"], ["campus", "校园"], ["competition", "竞赛"], ["other", "其他"]]) kind.append(new Option(label, value));
  fields.append(title, kind);
  const metadata = node("div"), inputs = {};
  for (const name of ["institution", "role", "major", "degree", "courses", "start", "end", "location"]) {
    const input = node("input"), row = node("label"); if (["start", "end"].includes(name)) input.type = "month"; row.append(input);
    inputs[name] = { input, row }; metadata.append(row);
  }
  const refreshMetadata = () => {
    const visible = new Map(experienceFields(kind.value));
    for (const [name, { input, row }] of Object.entries(inputs)) {
      row.hidden = !visible.has(name);
      if (!row.hidden) {
        if (row.firstChild === input) row.prepend(document.createTextNode(visible.get(name)));
        else row.firstChild.textContent = visible.get(name);
        input.setAttribute("aria-label", `新经历${visible.get(name)}`);
      }
    }
  };
  fields.append(metadata); kind.onchange = refreshMetadata; refreshMetadata();
  select.onchange = () => { fields.hidden = select.value !== "new"; title.required = kind.required = !fields.hidden; };
  form.append(node("label", "事实所属经历"), select, fields);
  return async () => {
    const name = select.value === "new" ? title.value.trim() : profile.experiences.find((item) => item.id === select.value)?.title;
    if (!name) throw new Error("请选择事实所属经历");
    if (!await confirmAction(`将保存到：${name}。确认这条事实属于该经历？`,{copyId:"P058",copyValues:{context:[['所属经历',name]]}})) throw new Error("操作未提交");
    return select.value === "new" ? { newExperience: { title: title.value, kind: kind.value,
      details: Object.fromEntries(Object.entries(inputs).map(([name, { input }]) => [name, input.value])) } } : { experienceId: select.value };
  };
}
function factCard(item) {
  const card = node("article", null, "profile-fact");
  const state = item.origin === "resume" ? "来自简历" : item.origin === "needs_confirmation" ?
    item.disposition === "unknown" ? "暂时无法确认" : item.deferred ? "稍后处理" : "需要确认" :
      "用户补充或更正";
  card.append(node("p", state, "reason-context-label"), node("p", item.text));
  const sourceInfo = evidenceSourcePresentation(item, profile.experiences);
  const sourcePanel = node('section', null, 'fact-source-panel');
  sourcePanel.append(node('h4', '来源详情'), node('strong', '当前事实'), node('p', item.text),
    node('strong', '来源类型'), node('p', sourceInfo.sourceType));
  if (sourceInfo.rawText) sourcePanel.append(node('strong', '原始内容'), node('blockquote', sourceInfo.rawText));
  if (sourceInfo.experienceTitle) sourcePanel.append(node('strong', '所属经历'), node('p', sourceInfo.experienceTitle));
  const revealPanel = (label, panel, actions) => {
    panel.hidden = true; panel.id = `fact-panel-${crypto.randomUUID()}`;
    const control = button(label, () => togglePanel(panel, control), 'secondary');
    control.setAttribute('aria-controls', panel.id); control.setAttribute('aria-expanded', 'false');
    actions.append(control); card.append(panel); return control;
  };
  const revealSource = (actions) => {
    const control = revealPanel('查看来源', sourcePanel, actions);
    sourcePanel.append(button('收起', () => togglePanel(sourcePanel, control, false), 'secondary'));
  };
  if (item.state === "pending") {
    const actions = node('div', null, 'fact-actions'); card.append(actions); revealSource(actions);
    card.append(node("p", item.question || "请核实这项经历的实际情况。"));
    const input = node("textarea"); input.rows = 3;
    input.placeholder = "只写你实际做过的部分";
    input.setAttribute("aria-label", "核实或修改这条事实");
    card.append(input, button("保存我核实的事实", () => action(() => edit("confirm_fact", {
      evidenceId: item.id, text: input.value })), ""),
    button("暂时无法确认", () => action(() => edit("defer_fact", {
      evidenceId: item.id, disposition: "unknown" }))),
    button("稍后处理", () => action(() => edit("defer_fact", {
      evidenceId: item.id, disposition: "later" }))));
  } else {
    const actions = node('div', null, 'fact-actions'); card.append(actions);
    const reveal = (label, panel) => revealPanel(label, panel, actions);
    revealSource(actions);
    const editor = node(suitePage?"form":"div", null, 'fact-editor');
    if(suitePage)editor.onsubmit=event=>event.preventDefault();
    const input = node("textarea"); input.value = item.text; input.rows = 3;
    input.setAttribute("aria-label", "更正事实内容");
    editor.append(input, button("保存更正", () => action(() => edit("correct_fact", {
      experienceId: item.experienceId, text: input.value, replacesId: item.id })), ""));
    editor.append(button('取消', () => togglePanel(editor, actions.querySelectorAll('button')[1], false)));
    reveal('更正', editor);
    const move = node("div", null, 'fact-editor fact-move'); move.append(node('h4', '移动到其他经历'));
    const form = node("form"), target = ownershipFields(form);
    const submit = node("button", "移动事实"); submit.type = "submit"; form.append(submit);
    form.onsubmit = (event) => { event.preventDefault(); action(async () => edit("move_fact", { evidenceId: item.id, ...(await target()) })); };
    form.append(button('取消', () => togglePanel(move, [...actions.querySelectorAll('button')].find(control => control.textContent === '移动'), false)));
    move.append(form); reveal('移动', move);
    actions.append(button('删除错误事实', async () => { if (await confirmAction('删除这条事实？当前岗位判断可能需要更新。',{copyId:"P051"})) action(() => edit('delete_fact', { evidenceId: item.id })); }, 'secondary danger'));
    const review = node("article", null, 'resume-use-row');
    const reviewState = item.resumeReviewState ?? (item.origin === "resume" ? "eligible" : "needs_review");
    review.append(node("strong", item.text), node("p", {
      eligible: "可用于简历", excluded: "不用于简历", needs_review: "待你审核，暂不用于简历",
    }[reviewState]));
    for (const [value, label] of [["eligible", "可用于简历"], ["excluded", "不用于简历"]]) {
      const control = button(label, () => action(() => edit("review_resume_fact", {
        evidenceId: item.id, resumeReviewState: value,
      })));
      control.disabled = reviewState === value; review.append(control);
    }
    $("experience-resume-controls").append(review);
  }
  return card;
}
function renderProfile() {
  const detailScrollTop = drawerMode === 'experience_detail' ? experienceDrawer.body.scrollTop : 0;
  experienceDrawer.release();
  backToAll.hidden = true; addDrawerExperience.hidden = true;
  if (!selectedExperience && !showAll) { experienceDrawer.close(); drawerMode = 'closed'; }
  const hasProfile = profile && (profile.resumeText || profile.experiences.length);
  $("profile-import").hidden = suitePage || personalPage || !!hasProfile;
  $("profile-dashboard").hidden = personalPage || !suitePage&&!hasProfile;
  $("profile-job").hidden = personalPage || !hasProfile && !workspaceId;
  if (!hasProfile&&(!suitePage||!profile)) {
    selectedExperience = null; showAll = false; experienceDrawer.close(); drawerMode = 'closed';
    for (const id of ["profile-experiences", "profile-pending", "profile-facts", "profile-skills",
      "profile-reasons", "profile-other-unresolved", "profile-followup-list", "profile-applied-answers"]) {
      $(id).replaceChildren();
    }
    $("profile-count").textContent = "";
    $("profile-current-resume").textContent = "";
    $("profile-detail").hidden = true;
    return;
  }
  $("profile-current-resume").textContent = profile.resumeText || "当前没有简历来源。";
  $("profile-delete-resume").hidden = !profile.resumeText;
  $("profile-replace-resume").textContent = profile.resumeText ? "更换简历" : "导入简历";
  const active = profile.evidence.filter((item) => item.state === "active");
  const pending = profile.evidence.filter((item) => item.state === "pending" && !item.deferred);
  const detail = $("profile-detail");
  // Detach the single detail panel before replacing the cards that may contain it.
  $("profile-experiences").after(detail);
  const experiences = $("profile-experiences"); experiences.replaceChildren();
  const visible = suitePage&&!personalPage ? profileSuite.filter(profile) : profile.experiences.slice(-3);
  const summary = $("profile-summary-grid"); summary.replaceChildren();
  for (const [label, count] of (suitePage?[["段经历",profile.experiences.length],["项可用事实",active.length],["待确认",pending.length],["项技能声明",profile.skills.length]]:[["全部经历", profile.experiences.length], ["项目经历", profile.experiences.filter(item => item.kind === "project").length], ["校园与组织", profile.experiences.filter(item => ["campus", "organization"].includes(item.kind)).length], ["需要确认", pending.length]])) {
    const tile = node("div", null, "summary-tile");
    tile.append(node("span", label), node("strong", String(count)), node("small", label === "需要确认" ? "按需核实" : "已保存档案")); summary.append(tile);
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 24 24'); icon.setAttribute('aria-hidden', 'true'); icon.classList.add('overview-icon');
    const paths = ['M3 4h18v4H3z M5 8v12h14V8 M9 12h6', 'M3 7h7l2 2h9v11H3z M3 7V4h7l2 3', 'M8 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M2 21v-3a6 6 0 0 1 12 0v3 M16 5a4 4 0 0 1 0 8 M17 16a5 5 0 0 1 5 5', 'M12 3 2 21h20z M12 9v5 M12 17v1'];
    const path = document.createElementNS(icon.namespaceURI, 'path'); path.setAttribute('d', paths[summary.children.length - 1]); icon.append(path); tile.append(icon);
  }
  $("profile-count").textContent = `${profile.experiences.length} 段经历` +
    (profile.experiences.length > 3 ? ` · 当前显示 ${visible.length} 段` : "") +
    ` · ${pending.length} 项需要确认`;
  renderExperienceList(experiences, visible, 'profile');
  $("profile-show-all").hidden = !suitePage&&profile.experiences.length <= 3;
  $("profile-show-all").textContent = "查看全部经历";
  const pendingBox = $("profile-pending"); pendingBox.replaceChildren();
  if (!pending.length) pendingBox.append(node("p", "当前没有必须处理的内容。"));
  for (const item of pending) {
    const experience = profile.experiences.find((entry) => entry.id === item.experienceId);
    const card = node("div", null, "profile-summary");
    card.append(node("strong", experience?.title ?? "经历"), node("p", item.question || item.text));
    card.append(button("查看并处理", () => { drawerOrigin = 'profile'; selectedExperience = item.experienceId; showAll = false; renderProfile(); })); pendingBox.append(card);
  }
  renderExperienceDetail(detail, detailScrollTop, active, pending);
}

function renderExperienceList(experiences, visible, origin) {
  if(suitePage&&!visible.length){const query=document.querySelector('.suite-fact-filters input')?.value;emptyState(experiences,{title:!profile.experiences.length?'从一段真实经历开始':query?'没有符合条件的经历':'本类别还没有经历',description:query?'调整关键词或清除筛选，已保存的经历不会删除。':'手动添加经历，或导入原文后核对事实与来源。',icon:'profile',primary:query?{label:'清除筛选',onClick:()=>{const input=document.querySelector('.suite-fact-filters input');input.value='';input.dispatchEvent(new Event('input'));document.querySelector('.suite-facts-tab')?.click();}}:{label:'新增经历',onClick:()=>$('profile-add-experience-open').click()},secondary:query?undefined:{label:'导入原文',onClick:()=>[...document.querySelectorAll('.page-tools>button')].find(b=>b.textContent==='粘贴简历')?.click()}});}
  const groupNames = {education:'教育',work:'工作与实习',internship:'工作与实习',project:'项目',campus:'校园与其他',organization:'校园与其他',competition:'校园与其他',other:'校园与其他'};
  for (const group of ['教育','工作与实习','项目','校园与其他']) {
  const grouped = visible.filter(item => (groupNames[item.kind] ?? '校园与其他') === group);
  if (grouped.length&&!suitePage) experiences.append(node('h3', group, 'experience-group-heading'));
  for (const experience of grouped) {
    const related = profile.evidence.filter((item) => item.experienceId === experience.id);
    const card = node("article", null, "profile-summary");
    card.dataset.kind = experience.kind;if(suitePage){card.tabIndex=0;card.setAttribute('role','button');}
    const kindLabel = {education:"教育",work:"工作",internship:"实习",project:"项目",organization:"组织",campus:"校园",competition:"竞赛",other:"其他"}[experience.kind] ?? "其他";
    if(suitePage){
      const identity=node('div',kindLabel,'suite-kind'),body=node('div',null,'suite-experience-copy'),actions=node('div',null,'suite-experience-actions');
      body.append(node('h3',experience.title),node('p',[experience.resumeDetails?.institution,experience.resumeDetails?.role,[experience.resumeDetails?.start,experience.resumeDetails?.end].filter(Boolean).join(' — ')].filter(Boolean).join(' · ')));
      body.append(node('p',related.find(f=>f.state==='active')?.text??'尚未补充真实事实','suite-first-fact'));
      actions.append(node('span',related.filter(f=>f.state==='active'&&(f.resumeReviewState??(f.origin==='resume'?'eligible':'needs_review'))==='eligible').length+' 项简历可用','suite-badge'));
      if(related.some(f=>f.state==='pending'&&!f.deferred))actions.append(node('span','待确认','suite-badge suite-warning'));
      card.append(identity,body,actions);
    }else card.append(node("h3", experience.title), node("p", [kindLabel, experience.resumeDetails?.start, experience.resumeDetails?.end].filter(Boolean).join(" · ")), node("p",
      `${related.filter((item) => item.state === "active").length} 项可用事实 · ` +
      `${related.filter((item) => item.state === "active" && item.origin === "resume").length} 项来自简历 · ` +
      `${related.filter((item) => item.state === "active" && (item.resumeReviewState ?? (item.origin === "resume" ? "eligible" : "needs_review")) === "eligible").length} 项简历可用 · ` +
      `${related.filter((item) => item.state === "pending").length} 项需要确认`));
    card.dataset.experienceId = experience.id;
    (suitePage?card.querySelector('.suite-experience-actions'):card).append(button("查看经历", () => {
      drawerOrigin = origin;
      if (drawerOrigin === 'all_experiences') allExperiencesScrollTop = experienceDrawer.body.scrollTop;
      selectedExperience = experience.id; showAll = false; renderProfile();
    }));
    experiences.append(card);
  }
  }
}

function renderExperienceDetail(detail, detailScrollTop, active, pending) {
  const experience = profile.experiences.find((item) => item.id === selectedExperience);
  detail.hidden = true;
  if (experience) {
    $("profile-detail-title").textContent = experience.title;
    const metadata = $("profile-experience-metadata"); metadata.replaceChildren();
    const form = node("form", null, "experience-metadata-grid");
    const title = node("input"); title.value = experience.title; title.required = true; title.setAttribute("aria-label", "编辑经历名称");
    const kind = node("select"); kind.setAttribute("aria-label", "修改经历类型");
    for (const [value, label] of [["education", "教育"], ["work", "工作"], ["internship", "实习"], ["project", "项目"], ["organization", "组织"], ["campus", "校园"], ["competition", "竞赛"], ["other", "其他"]]) kind.append(new Option(label, value));
    kind.value = experience.kind;
    const titleRow = node('label', '经历名称'), kindRow = node('label', '类型'); titleRow.append(title); kindRow.append(kind); form.append(titleRow, kindRow);
    const fields = {};
    const fieldRows = {};
    for (const [name, label] of [["institution", "组织"], ["role", "角色"], ["start", "开始时间"], ["end", "结束时间"], ["major", "专业"], ["degree", "学历"], ["courses", "相关课程（可选填）"], ["location", "地点（可选填）"]]) {
      const input = node("input");
      const existing = experience.resumeDetails?.[name] ?? "";
      // Legacy free-text dates remain untouched until the user edits them.
      if (["start", "end"].includes(name) && (!existing || /^\d{4}-\d{2}$/.test(existing))) input.type = 'month';
      if (["start","end","expectedGraduation"].includes(name)) input.dataset.calendarKind="month";
      input.value = existing; input.setAttribute("aria-label", label); fields[name] = input;
      const row = node("label", label); row.append(input); fieldRows[name] = row; form.append(row);
    }
    const showFields = () => {
      const visible = new Map(experienceFields(kind.value));
      for (const [name, row] of Object.entries(fieldRows)) {
        row.hidden = !visible.has(name);
        if (!row.hidden) { row.firstChild.textContent = visible.get(name); fields[name].setAttribute("aria-label", visible.get(name)); }
      }
    };
    kind.onchange = showFields; showFields();
    const save = node("button", "保存经历信息"); save.type = "submit"; form.append(save);
    form.addEventListener("submit", (event) => { event.preventDefault(); action(() => edit("edit_experience", {
      experienceId: experience.id, title: title.value, kind: kind.value,
      details: Object.fromEntries(Object.entries(fields).map(([name, input]) => [name, input.value])) })); });
    const details = node("details"); details.open = true; details.append(node("summary", "基本资料"), form); metadata.append(details);
    const facts = $("profile-facts"); facts.replaceChildren();
    $("experience-resume-controls").replaceChildren();
    for (const item of profile.evidence.filter((fact) => fact.experienceId === experience.id &&
      fact.state !== "inactive")) facts.append(factCard(item));
    experienceDrawer.open(detail, experience.title, ({project:'项目',internship:'实习',work:'工作',education:'教育',organization:'组织',campus:'校园',competition:'竞赛',other:'其他'})[experience.kind] ?? '经历');
    backToAll.hidden = drawerOrigin !== 'all_experiences';
    experienceDrawer.body.scrollTop = drawerMode === 'experience_detail' ? detailScrollTop : 0;
    drawerMode = 'experience_detail';
  }
  const skills = $("profile-skills"); skills.replaceChildren();
  const skillEvidence = $("profile-skill-evidence");
  skillEvidence.replaceChildren(new Option("独立声明", ""));
  for (const item of active) skillEvidence.append(new Option(item.text.slice(0, 64), item.id));
  for (const item of profile.skills) skills.append(node("li", `${item.name} · ` +
    (item.supportLost ? "原支持事实已删除，需核实" : !item.evidenceId ? "独立声明" :
      active.some((fact) => fact.id === item.evidenceId) ?
      "有经历支持" : "关联事实已失效，需核实")));
  $("profile-add-fact-form").hidden = !experience;
  $("profile-exceptions").hidden = !pending.length;
  if (!active.length) message("可先补充一条真实经历，再分析新岗位。", "profile-job-status");
  if (showAll && !selectedExperience) {
    allExperiencesPanel.replaceChildren();
    const allList = node('div'); allList.id = 'profile-all-experiences';
    renderExperienceList(allList, profile.experiences, 'all_experiences');
    allExperiencesPanel.append(allList);
    allExperiencesDrawer.open(allExperiencesPanel, '全部经历', `${profile.experiences.length} 段经历`);
    addDrawerExperience.hidden = false;
    allExperiencesDrawer.body.scrollTop = drawerMode === 'experience_detail' ? allExperiencesScrollTop : 0;
    drawerMode = 'all_experiences'; drawerOrigin = 'profile';
  }
}
function renderResumeInformation(force=false) {
  const box = $("profile-personal-information");
  if(force||!suitePage||box.querySelector('form')?.dataset.dirty!=='true'){
  box.replaceChildren();
  const form = node("form"), fields = {};
  if(suitePage)form.oninput=()=>{form.dataset.dirty='true';$('profile-personal-status').textContent='未保存';};
  for (const [name, label] of [["name", "姓名"], ["phone", "手机"], ["email", "邮箱"], ["targetRole", "求职方向"]]) {
    const input = node("input"); input.value = profile.personalInformation?.[name] ?? "";
    input.setAttribute("aria-label", label); fields[name] = input; form.append(node("label", label), input);
  }
  const province = node("select");
  province.setAttribute("aria-label", "省份 / 地区（可选填）");
  province.append(new Option("选择省份 / 地区（可选填）", ""));
  for (const name of Object.keys(provinceCities)) province.append(new Option(name, name));
  const city = node('select'); city.setAttribute('aria-label', '城市（可选填）');
  const locationValue = node('input'); locationValue.type = 'hidden'; locationValue.value = profile.personalInformation?.location ?? ''; fields.location = locationValue;
  const populateCities = () => {
    city.replaceChildren(new Option('选择城市（可选填）', ''));
    for (const name of provinceCities[province.value] ?? []) city.append(new Option(name, name));
    city.disabled = !province.value;
  };
  const [savedProvince,savedCity,...extraLocation] = locationValue.value.split(' · ');
  const knownLocation = !extraLocation.length && Object.hasOwn(provinceCities,savedProvince) && (!savedCity || provinceCities[savedProvince].includes(savedCity));
  if(knownLocation)province.value=savedProvince;
  populateCities();
  if(knownLocation)city.value=savedCity??'';
  // Keep unknown legacy text intact rather than guessing its geography.
  if (locationValue.value && !knownLocation) {
    province.append(new Option(`当前：${locationValue.value}`, '__existing'));
    province.value = '__existing';
  }
  province.onchange = () => { populateCities(); locationValue.value = province.value === '__existing' ? profile.personalInformation.location : province.value; };
  city.onchange = () => { locationValue.value = [province.value, city.value].filter(Boolean).join(' · '); };
  const locationRow = node('div', null, 'location-select-grid');
  const provinceLabel = node('label', '省份 / 地区（可选填）'), cityLabel = node('label', '城市（可选填）');
  provinceLabel.append(province); cityLabel.append(city); locationRow.append(provinceLabel, cityLabel, locationValue); form.append(locationRow);
  const gender = node("select"); gender.setAttribute("aria-label", "性别（可选填）");
  for (const [value, label] of [["", "不展示"], ["男", "男"], ["女", "女"], ["不便透露", "不便透露"]]) gender.append(new Option(label, value));
  const oldGender = profile.personalInformation?.gender ?? "";
  if (oldGender && !Array.from(gender.options).some(item => item.value === oldGender)) gender.append(new Option(oldGender, oldGender));
  gender.value = oldGender; fields.gender = gender;
  const month = node("input"); month.type = "month"; month.value = profile.personalInformation?.birthMonth ?? "";
  month.setAttribute("aria-label", "出生年月（可选填）"); fields.birthMonth = month;
  form.append(node("label", "性别（可选填）"), gender, node("label", "出生年月（可选填）"), month);
  // Keep a year-only legacy value as a year, never invent a birthday.
  if (profile.personalInformation?.birthYear && !profile.personalInformation?.birthMonth) {
    const year = node("input"); year.value = profile.personalInformation.birthYear;
    year.setAttribute("aria-label", "已有出生年（可选填）"); fields.birthYear = year;
    form.append(node("label", "已有出生年（可选填）"), year);
  }
  let photo = profile.personalInformation?.photo ?? "";
  const photoInput = node("input"); photoInput.type = "file"; photoInput.accept = "image/jpeg,image/png";
  photoInput.setAttribute("aria-label", "简历照片（可选填）");
  const preview = node("img"); preview.alt = "简历照片"; preview.width = 90; preview.hidden = !photo; if (photo) preview.src = photo;
  photoInput.addEventListener("change", () => action(async () => {
    const file = photoInput.files[0]; if (!file) return;
    if (!["image/png", "image/jpeg"].includes(file.type) || file.size > 200000) throw new Error("请选择小于 200 KB 的 JPEG 或 PNG 照片");
    photo = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file); });
    preview.src = photo; preview.hidden = false;if(suitePage){form.dataset.dirty='true';$('profile-personal-status').textContent='照片未保存';}message("照片已选择，请保存个人信息。");
  }, "profile-status", "正在读取照片…"));
  const save = node("button", "保存个人信息"); save.type = "submit";
  const photoArea = node('section', null, 'photo-controls');
  const photoLabel = node('label', '上传 / 更换照片', 'photo-upload secondary'); photoLabel.append(photoInput);
  photoArea.append(node('h4', '照片（可选填，200 KB 以内）'), preview, photoLabel, button("移除照片", () => { photo = ""; preview.removeAttribute('src'); preview.hidden = true; photoInput.value = '';if(suitePage){form.dataset.dirty='true';$('profile-personal-status').textContent='未保存';} }, 'secondary danger'));
  const removePhoto=photoArea.querySelector('button');removePhoto.hidden=!photo;const photoVisibility=new MutationObserver(()=>removePhoto.hidden=!preview.getAttribute('src'));photoVisibility.observe(preview,{attributes:true,attributeFilter:['src']});
  form.append(photoArea, save);
  form.addEventListener("submit", (event) => { event.preventDefault(); action(async () => {
    const data = { ...Object.fromEntries(Object.entries(fields).map(([name, input]) => [name, input.value])), photo };
    const error = personalInformationError(data);
    if (error) throw new Error(error);
    await edit("set_personal_information", data);
    message("已保存", "profile-personal-status");
  }, "profile-personal-status", "正在保存…"); }); box.append(form);
  }
  const certificates = $("profile-certificates"); certificates.replaceChildren();
  for (const item of profile.certificates ?? []) {
    const card = node("article", null, "profile-summary"); card.dataset.certificateId=item.id; card.append(node("strong", item.name), node("p", [item.date, item.issuer].filter(Boolean).join(" · ")),
      button("删除证书", async () => { if (await confirmAction(`删除「${item.name}」？`,{copyId:"P054",copyValues:{context:[['记录',item.name]]}})) action(() => edit("delete_certificate", { certificateId: item.id })); }, "profile-delete-action"));if(item.description)card.append(node('p',item.description));certificates.append(card);
  }
  const add = node("form"), values = {};
  for (const [name, label] of [["name", "证书 / 荣誉名称"], ["date", "获得时间（可选填）"], ["issuer", "颁发机构（可选填）"], ["description", "说明（可选填）"]]) {
    const input = node("input"); input.setAttribute("aria-label", label); input.required = name === "name"; if(name==="date")input.dataset.calendarKind="date"; values[name] = input; add.append(node("label", label), input);
  }
  const submit = node("button", "新增证书或荣誉"); submit.type = "submit"; add.append(submit);
  add.addEventListener("submit", (event) => { event.preventDefault(); action(() => edit("add_certificate", Object.fromEntries(Object.entries(values).map(([name, input]) => [name, input.value])))); }); certificates.append(add);
}
function appendEducationContext(form, education, select) {
  select.setAttribute("aria-label", "选择需要确认的本科教育");
  for (const context of education) select.append(new Option(context.known, context.id));
  if (!education.length) return;
  const known = node("p", education[0].known);
  form.append(node("p", "已记录的教育信息"));
  if (education.length > 1) {
    form.append(select);
    select.addEventListener("change", () => { known.textContent = education.find((item) => item.id === select.value).known; });
  }
  form.append(known);
}
function appendProactiveAction(card, item) {
  if (stale || workspace.pendingEvidence?.length ||
      !["core", "gate"].includes(item.classification) || item.gateType === "minimum_duration") return;
  const form = node("form", null, "profile-proactive"); form.hidden = true;
  form.dataset.requirementId = item.id;
  const education = educationConfirmation(profile, item);
  const educationSelect = node("select"); appendEducationContext(form, education, educationSelect);
  if (education.length) form.append(node("h5", "这段本科教育是否为全日制？"));
  else {
    const support = item.evidence.filter((link) => link.relation_to_requirement === "supports");
    if (support.length) form.append(node("h5", "已有信息"), node("blockquote", support.map((link) => link.source_quote).join("；")));
    form.append(node("h5", item.status === "partial_support" ? "还需要确认" :
      item.status === "uncertain" ? "需要确认" : "补充内容"),
      node("p", item.supplementQuestion));
  }
  const choice = node("select"); choice.setAttribute("aria-label", "选择补充方式");
  const choices = education.length ? [["yes", "是，全日制"], ["no", "否"], ["unknown", "暂时无法确认"]] :
    [["facts", "有，我可以补充"], ["none", "明确没有"], ["unknown", "暂时无法确认"]];
  choice.required = true; choice.append(new Option("请选择", ""));
  for (const [value, label] of choices) choice.append(new Option(label, value));
  const input = node("textarea"); input.rows = 3; input.required = true;
  input.hidden = true; input.required = false;
  choice.addEventListener("change", () => { input.hidden = choice.value !== "facts"; input.required = choice.value === "facts"; });
  input.placeholder = "请写你实际做过的相关部分。";
  input.setAttribute("aria-label", `补充${item.title}的真实经历`);
  const submit = node("button", "更新当前判断"); submit.type = "submit";
  form.append(choice, input, submit);
  form.addEventListener("submit", (event) => { event.preventDefault(); action(async () => {
    const informativeEducation = education.length && ["yes", "no"].includes(choice.value);
    // A negative answer to the missing-aspect question must not deny already-supported work.
    const scopedNegative = !education.length && choice.value === "none";
    const result = await api("/api/profile/proactive", { requirement_id: item.id,
      choice: informativeEducation || scopedNegative ? "facts" : choice.value,
      evidence_purpose: scopedNegative || informativeEducation && choice.value === "no" ? "negative" : "factual",
      raw_text: informativeEducation ? studyModeText(profile, educationSelect.value, choice.value) :
        scopedNegative ? `对于补充问题「${item.supplementQuestion}」，我明确没有相关经历。` :
        choice.value === "facts" ? input.value : "" });
    workspace = result.workspace; renderWorkspace();
    if (informativeEducation && !await rememberEducation(educationSelect.value, choice.value)) return;
    message(result.unresolved ? "已记录你暂时无法确认，当前判断未改变。" :
      "已根据新事实更新岗位判断。", "profile-job-status");
  }, "profile-job-status", "正在更新岗位判断…"); });
  const toggle = button("补充相关经历", () => {
    supplementDrawer.open(form, item.title); choice.focus();
  });
  form.openDrawer = () => { supplementDrawer.open(form, item.title); choice.focus(); };
  card.append(toggle, form);
}
async function rememberEducation(experienceId, choice) {
  try { await edit("set_education_mode", { experienceId, choice }); return true; }
  catch { message("当前岗位判断已更新，但学习形式未保存到我的经历。可修改回答后重试。", "profile-job-status"); return false; }
}
function renderWorkspace() {
  supplementDrawer.close();
  $("profile-prepare-link").href = workspaceId ? `/preparation?job=${encodeURIComponent(workspaceId)}` : "/preparation";
  $("profile-job-result").hidden = !workspace;
  if (!workspace) return;
  $("profile-current-job").hidden = !jobContext?.jdText;
  $("profile-current-jd").textContent = jobContext?.jdText ?? "";
  const needsInfo = workspace.advice === "先补关键信息" && !stale;
  $("profile-primary-action").hidden = !needsInfo;
  $("profile-primary-action").textContent = workspace.navigation.pendingFollowUpId || workspace.navigation.supplementIds.length ?
    "补充关键信息" : workspace.navigation.durationCorrectionId ? "确认累计时长" : "查看判断依据";
  $("profile-prepare-link").classList.toggle("secondary-link", needsInfo);
  $("profile-job-stale").hidden = !stale;
  $("profile-advice").textContent = `${stale ? "原判断：" : ""}${workspace.presentationHeader ?? workspace.advice}`;
  $("profile-eligibility").textContent = workspace.eligibilityText;
  $("profile-sufficiency").textContent = workspace.sufficiencyText;
  $("profile-next-action").textContent = workspace.actions?.[0]?.text ?? "查看判断依据";
  const reasons = $("profile-reasons"); reasons.replaceChildren();
  for (const item of workspace.reasons ?? []) {
    const card = node("article", null, "profile-summary"); card.dataset.requirementId = item.id;
    card.append(node("strong", item.contextLabel), node("p", item.title), node("p", item.statusText));
    const detail = node("details"); detail.append(node("summary", "查看判断依据"),
      node("p", `岗位原文：${item.jdQuote}`),
      node("p", item.evidence.length ? `候选事实：${item.evidence.map((link) => link.source_quote).join("；")}` :
        "目前没有直接事实"), node("p", item.presentationExplanation));
    card.append(detail);
    appendProactiveAction(item.decisionRelevant ? card : detail, item);
    reasons.append(card);
  }
  const extra = $("profile-other-unresolved"); extra.replaceChildren();
  const shown = new Set((workspace.reasons ?? []).map((item) => item.id));
  const other = (workspace.details ?? []).filter((item) => !shown.has(item.id) &&
    ["uncertain", "partial_support"].includes(item.status) &&
    ["core", "gate"].includes(item.classification) && item.gateType !== "minimum_duration");
  if (other.length) {
    const disclosure = node("details"); disclosure.append(node("summary", "其他可补充的要求"));
    for (const item of other) {
      const card = node("article", null, "profile-summary"); card.dataset.requirementId = item.id;
      card.append(node("strong", item.title), node("p", item.statusText));
      appendProactiveAction(card, item); disclosure.append(card);
    }
    extra.append(disclosure);
  }
  const followUps = $("profile-followup-list"); followUps.replaceChildren();
  $("profile-followups").hidden = stale || !(workspace.followUps?.length || workspace.handledFollowUps?.length || workspace.pendingEvidence?.length);
  if (workspace.pendingEvidence?.length) {
    const pending = node("div", null, "notice");
    pending.append(node("p", "新事实尚未应用；当前仍显示上一次完整判断。"),
      button("重新尝试应用", () => action(async () => {
        const item = workspace.pendingEvidence[0];
        const result = await api(item.proactive ? "/api/profile/proactive" : "/api/profile/answer",
          item.proactive ? { retry_pending: true, requirement_id: item.relatedRequirementIds[0],
            raw_text: item.rawText } : { retry_pending: true });
        workspace = result.workspace; renderWorkspace();
        message("新事实已应用，岗位判断已更新。", "profile-job-status");
      }, "profile-job-status", "正在重试应用…")));
    followUps.append(pending);
  }
  for (const item of [...(workspace.followUps ?? []), ...(workspace.handledFollowUps ?? [])]) {
    if (workspace.pendingEvidence?.length) continue;
    const form = node("form", null, "profile-followup");
    form.dataset.followUpId = item.id;
    const requirement = item.requirement_ids.length === 1 ? workspace.details.find((entry) => entry.id === item.requirement_ids[0]) : null;
    const education = item.kind === "ordinary" ? educationConfirmation(profile, requirement) : [];
    const educationSelect = node("select"); appendEducationContext(form, education, educationSelect);
    form.append(node("h5", education.length ? "这段本科教育是否为全日制？" : item.question));
    const choices = education.length ? [["yes", "是，全日制"], ["no", "否"], ["unknown", "暂时无法确认"]] : item.kind === "minimum_duration" ?
      [["yes", "是"], ["no", "否"], ["unknown", "不确定"]] :
      [["facts", "我可以补充相关事实"], ["none", "我明确完全没有相关经历"],
        ["unknown", "暂时没有更多信息"]];
    const select = node("select"); select.required = true;
    select.append(new Option("请选择", ""));
    for (const [value, label] of choices) select.append(new Option(label, value));
    select.setAttribute("aria-label", "选择回答方式"); form.append(select);
    const detail = node("textarea"); detail.rows = 3; detail.hidden = true;
    detail.placeholder = "写下项目、你的职责、所用方法和结果";
    detail.setAttribute("aria-label", "补充实际做过的事实");
    select.addEventListener("change", () => { detail.hidden = select.value !== "facts"; });
    form.append(detail, button("稍后再说", () => action(async () => {
      const result = await api("/api/profile/skip", { follow_up_id: item.id });
      workspace = result.workspace; renderWorkspace();
      message("本轮问题已跳过，当前判断未改变。", "profile-job-status");
    }, "profile-job-status", "正在记录选择…")));
    const submit = node("button", "提交回答"); submit.type = "submit"; form.append(submit);
    form.addEventListener("submit", (event) => { event.preventDefault(); action(async () => {
      if (select.value === "facts" && !detail.value.trim()) throw new Error("请填写真实经历");
      const informativeEducation = education.length && ["yes", "no"].includes(select.value);
      const result = await api("/api/profile/answer", { follow_up_id: item.id,
        choice: informativeEducation ? "facts" : select.value,
        evidence_purpose: informativeEducation && select.value === "no" ? "negative" : "factual",
        raw_text: informativeEducation ? studyModeText(profile, educationSelect.value, select.value) : detail.value });
      workspace = result.workspace; renderWorkspace();
      // The Job answer commits first. A separate Profile save enables cross-Job reuse.
      if (informativeEducation && !await rememberEducation(educationSelect.value, select.value)) return;
      message("已更新当前岗位判断。", "profile-job-status");
    }, "profile-job-status", "正在更新岗位判断…"); });
    if (item.answerState === "applied" || item.answerState === "skipped") {
      const edit = node("details"); edit.append(node("summary", "修改之前的回答（可选）"), form); followUps.append(edit);
    } else {
      const owner = [...document.querySelectorAll("article[data-requirement-id]")]
        .find(card => card.dataset.requirementId === item.requirement_ids?.[0]);
      if (owner) owner.append(form);
      else { const context = node("article", null, "profile-summary");
        context.append(node("h4", workspace.details.find(req => req.id === item.requirement_ids?.[0])?.title ?? "当前关键要求"), form);
        $("profile-reasons").append(context); }
    }
  }
  $("profile-followups").hidden = stale || !followUps.children.length;
  const archive = $("profile-applied-answers"); archive.replaceChildren();
  const answers = (workspace.appliedEvidence ?? []).filter(item=>isReusableAnalysisAnswer(item,profile)&&!dismissedArchiveEvidenceIds.has(item.id));
  $("profile-save-answer").hidden = !answers.length;
  for (const answer of answers) {
    const card=node('section',null,'profile-summary');card.append(node('blockquote',answer.rawText));
    card.append(button('整理后加入我的经历',()=>openExperienceOrganizer({sourceText:answer.rawText,origin:{label:'岗位分析补充',workspaceId:workspaceId??null,evidenceId:answer.id},onSaved:async()=>{dismissArchive(answer.id);await load();message('整理后的经历已保存。','profile-job-status');}})),button('暂不保存',()=>{dismissArchive(answer.id);renderWorkspace();}));archive.append(card);
  }
}
function render() {
  renderProfile(); renderWorkspace();
  if (profile && (personalPage || suitePage)) {
    renderResumeInformation();
    $("profile-current-resume").textContent = profile.resumeText || "当前没有简历来源。";
    $("profile-delete-resume").hidden = !profile.resumeText;
    $("profile-replace-resume").textContent = profile.resumeText ? "更换简历" : "导入简历";
  }
  profileSuite?.render(profile);
}
async function load() {
  const auth = await fetch("/api/beta-status");
  $("profile-beta").hidden = auth.ok; $("profile-app").hidden = !auth.ok;
  if (!auth.ok) return;
  // The follow-up workspace owns its own scoped data. The legacy editor,
  // its workspace switcher and its application cards are hidden on this route.
  if (location.pathname==='/my-jobs' && $('tracked-opportunities')) return;
  let result;
  try { result = await api("/api/profile"); }
  catch (error) {
    if (error.message !== "job_workspace_not_found") throw error;
    workspaceId = null; localStorage.removeItem("career-workspace-id");
    // Keep a failed workspace deep-link identifiable; recovery must not masquerade as another page/job.
    if(!['/workspace','/my-jobs'].includes(location.pathname))history.replaceState(null, "", personalPage ? "/personal-profile" : "/profile");
    result = await api("/api/profile"); message("这份岗位已删除，可以选择其他岗位。");
  }
  profile = result.profile;
  workspace = result.job?.workspace ?? null; stale = !!result.job?.stale;
  jobContext = result.job?.context ?? null;
  const active=result.activeWorkspace;
  savedJob=active?{id:active.id,title:active.title,company:active.company,jdText:active.confirmed_job_text??active.jdText}:null;
  if (result.activeWorkspace) {
    workspaceId = result.activeWorkspace.id;
    localStorage.setItem("career-workspace-id", workspaceId);
    $("profile-job-heading").textContent = result.activeWorkspace.title;
    $("profile-job-title").value = result.activeWorkspace.title;
    $("profile-job-company").value = result.activeWorkspace.company;
    if (loadedWorkspaceId !== result.activeWorkspace.id || !$("profile-jd").value)
      $("profile-jd").value = result.activeWorkspace.confirmed_job_text ?? result.activeWorkspace.jdText;
    loadedWorkspaceId = result.activeWorkspace.id;
  }
  if (jobContext?.jdText && !$("profile-jd").value.trim()) $("profile-jd").value = jobContext.jdText;
  render();
  if(location.pathname==='/workspace'){document.getElementById('profile-analysis-risk')?.remove();const risk=renderAnalysisRisk($('profile-job-result').parentElement,result.riskReview,result.activeWorkspace?.confirmed_job_text??jobContext?.jdText);if(risk){risk.id='profile-analysis-risk';$('profile-job-result').before(risk);}}
  const [{workspaces:jobs},tracking]=await Promise.all([api("/api/profile/workspaces"),api('/api/profile/applications')]);
  applicationsPresent=tracking.items.length>0;
  const application=tracking.items.find(a=>a.job_workspace_id===workspaceId);
  $('profile-application').hidden=!workspaceId;$('profile-application-start').hidden=!!application;$('profile-application-link').hidden=!application;
  $('profile-application-summary').textContent=application ? [({preparing:'准备申请',applied:'已投递',assessment:'笔试 / 测评',interview:'面试中',offer:'Offer',closed:'已结束'})[application.status],application.next_action].filter(Boolean).join(' · ') : '你还没有开始跟进这次申请。';
  if(application)$('profile-application-link').href='/my-jobs?panel=records&application='+encodeURIComponent(application.id);
  const switcher = $("profile-switch-job"); switcher.replaceChildren();
  const jobLabel = (job) => [job.company, job.title || "未命名岗位"].filter(Boolean).join(" · ");
  for (const job of jobs) switcher.append(new Option(jobLabel(job), job.id));
  if (workspaceId) switcher.value = workspaceId;
  const list = $("profile-workspaces"); list.replaceChildren();
  for (const job of jobs) {
    const card = node("article", null, "profile-summary");
    const link = node("a", jobLabel(job)); link.className="workbench-text-link"; link.href = `/workspace?job=${encodeURIComponent(job.id)}`;
      const resumeLabel = { reviewed: "已保存", draft: "草稿", needs_check: "需要检查" }[job.resumeStatus] ?? "尚未生成";
      const tracked = tracking.items.find(item => item.job_workspace_id === job.id);
      const applicationLabel = { preparing: "准备申请", applied: "已投递", assessment: "笔试 / 测评", interview: "面试中", offer: "Offer", closed: "已结束" }[tracked?.status] ?? "尚未开始";
      const updated = new Date(job.updated_at);
      card.append(link, node("p", [job.company, job.needsUpdate ? "判断需要更新" : job.advice, `简历：${resumeLabel}`, `申请：${applicationLabel}`, Number.isNaN(updated.getTime()) ? null : `更新：${updated.toLocaleDateString('zh-CN')}`].filter(Boolean).join(" · ")),
      button("删除岗位", async () => { if (await confirmAction(`删除「${job.title}」及这份岗位的判断和简历？不会删除我的经历。`,{copyId:"P059",copyValues:{context:[['岗位',job.title]]}})) action(async () => {
        await api("/api/profile/delete-workspace", { workspace_id: job.id });
        if (workspaceId === job.id) { workspaceId = null; workspace = null; jobContext = null; history.replaceState(null, "", "/profile"); localStorage.removeItem("career-workspace-id"); }
        await load();
      }); }, "profile-delete-action")); list.append(card);
  }
  document.dispatchEvent(new CustomEvent('workspace-view-updated',{detail:{workspaceId:result.activeWorkspace?.id??null,analyzed:!!workspace,profileSummary:{experiences:profile?.experiences?.length??0,facts:profile?.evidence?.filter(f=>f.state==='active').length??0,excerpts:profile?.evidence?.filter(f=>f.state==='active').slice(0,3).map(f=>f.text)??[]}}}));
}
$("profile-switch-job").addEventListener("change", () => {
  // One navigation-only restoration, not a persistent per-Job scroll history.
  sessionStorage.setItem("career-workspace-scroll", JSON.stringify({ id: $("profile-switch-job").value, y: scrollY }));
  location.assign(`${location.pathname === '/workspace' ? '/workspace' : '/profile'}?job=${encodeURIComponent($("profile-switch-job").value)}`);
});
$('profile-application-start').onclick=()=>{if(!workspaceId)return;action(async()=>{
  await api('/api/profile/applications/start',{job_workspace_id:workspaceId});
  await load(); message('申请已开始。','profile-job-status');
},'profile-job-status','正在创建申请…');};
async function recoverTask() {
  // My jobs has its own workspace-scoped analysis recovery. A global Profile
  // import task belongs to its original editor, not the follow-up workbench.
  if(location.pathname==='/my-jobs')return;
  let scope = ['/profile','/personal-profile'].includes(location.pathname) ? null : workspaceId;
  let { task } = await api("/api/profile/tasks?scope=profile", undefined, scope);
  if (scope && !["pending", "running"].includes(task?.status)) {
    const globalTask = (await api("/api/profile/tasks?scope=profile", undefined, null)).task;
    if (["pending", "running"].includes(globalTask?.status)) { task = globalTask; scope = null; }
  }
  if (!task) return;
  if (task.error === 'resume_save_failed' && profile?.revision > task.result?.expectedRevision &&
      profile?.resumeText === task.result?.pendingProfile?.resumeText) return;
  if (task.task_type === "/api/profile/import" && !profile?.resumeText) {
    $("profile-resume").value = task.input.resume_text ?? "";
    $("profile-confirm-source").checked = true;
  }
  if (task.task_type === '/api/profile/replace-resume' && task.status !== 'completed') {
    $('profile-replace-text').value = task.input.resume_text ?? '';
    $('profile-confirm-replacement').checked = true;
  }
  if (task.task_type === "/api/profile/analyze") $("profile-jd").value = task.input.jd_text ?? "";
  if (["pending", "running"].includes(task.status)) {
    profileSuite?.recover(task);
    await action(async () => { await waitForTask(task, (route, body) => api(route, body, scope), (text) => message(text));profileSuite?.committed(task.task_type==='/api/profile/import'?'import':'replace_resume'); await load();
      message("操作已完成。"); }, "profile-status", taskLabel(task.task_type));
    const latest = (await api("/api/profile/tasks?scope=profile", undefined, scope)).task;
    if (["failed", "interrupted"].includes(latest?.status)) {
      retryTask = latest; $("profile-task-retry").hidden = false;
    }
  } else if (["failed", "interrupted"].includes(task.status)) {
    retryTask = task; $("profile-task-retry").hidden = false;
    $("profile-task-retry").textContent = task.error === 'resume_save_failed' ? '重试保存' : task.task_type === "/api/profile/import" ? "重新整理" : "重试未完成的操作";
    message((errorCopy[task.error] ?? "操作未完成，原有完整结果已保留，请重试") + "。");
    profileSuite?.recover(task);
  }
}
$("profile-task-retry").addEventListener("click", () => {
  if (!retryTask) return;
  const task = retryTask;
  action(async () => {
    if (task.error === 'resume_save_failed' && task.result?.pendingProfile) {
      await api('/api/profile/restore', {expected_revision: task.result.expectedRevision, profile: task.result.pendingProfile}, null);
      retryTask = null; $('profile-task-retry').hidden = true;
    } else await api(task.task_type, task.input);
    profileSuite?.committed(task.task_type==='/api/profile/import'?'import':'replace_resume');
    await load(); message("经历已保存。"); },
    "profile-status", taskLabel(task.task_type));
});
$("profile-beta-form").addEventListener("submit", (event) => { event.preventDefault(); action(async () => {
  const response = await fetch("/api/beta-access", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ access_code: $("profile-beta-code").value }) });
  if (!response.ok) throw new Error("访问码无效");
  $("profile-beta-code").value = ""; await load();
  if(location.pathname==='/my-jobs'&&!$('profile-app').hidden)document.dispatchEvent(new Event('workspace-view-updated'));
}, "profile-beta-status", "正在验证访问…").then(() => {
  if (!$("profile-app").hidden) recoverTask().catch(() => message("暂时无法读取处理状态，请刷新后重试。"));
}); });
$("profile-pdf").addEventListener("change", () => action(async () => {
  const file = $("profile-pdf").files[0]; if (!file) return;
  const pdfjs = await import("/pdfjs/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.mjs";
  try { $("profile-resume").value = await extractPdfText(await file.arrayBuffer(), pdfjs); }
  catch (error) { throw new Error(error.message === 'no_extractable_text' ? error.message : 'pdf_extraction_failed'); }
  $("profile-confirm-source").checked = false;
  message("已提取文字。请检查并确认后再整理。");
}, "profile-status", "正在读取简历…"));
$("profile-import-submit").addEventListener("click", () => action(async () => {
  const text = $("profile-resume").value;
  if (!text.trim() || !$("profile-confirm-source").checked) throw new Error("请检查并确认简历原文");
  const result = await api("/api/profile/import", { resume_text: text, source_reviewed:true }); profile = result.profile;
  profileSuite?.committed('import');
  notifyOlderAnalysis();
  render(); message("经历已保存。只需处理需要确认的内容，也可以直接分析新岗位。");
}, "profile-status", "正在分析简历…"));
$("profile-start-manual").addEventListener("click", () => action(async () => {
  const title = $("profile-manual-title").value.trim();
  if (!title) throw new Error("请先填写经历名称");
  const result = await api("/api/profile/edit", { expected_revision: profile.revision,
    operation: "add_experience", data: { title, kind: "other" } });
  profile = result.profile; drawerOrigin = 'profile'; selectedExperience = profile.experiences.at(-1).id;
  profileSuite?.committed('import');
  render(); message("已建立档案。请先添加真实事实，再分析新岗位。");
}));
$("profile-show-all").addEventListener("click", () => { selectedExperience = null; showAll = !showAll; renderProfile(); });
$("profile-close-detail").addEventListener("click", () => experienceDrawer.requestClose());
$("profile-delete-experience").addEventListener("click", async () => {
  const experience = profile?.experiences.find((item) => item.id === selectedExperience);
  if (!experience || !await confirmAction(`删除「${experience.title}」？这段经历及其中保存的事实会从档案中移除；关联的技能支持也会移除。相关岗位判断可能需要更新。此操作无法撤销。`,{copyId:"P060",copyValues:{context:[['经历',experience.title]]}})) return;
  action(async () => {
    await edit("delete_experience", { experienceId: experience.id });
    selectedExperience = null;
    renderProfile();
  }, "profile-detail-status", "正在删除经历…", "经历未删除，原有内容已保留，请重试。");
});
$("profile-experience-form").addEventListener("submit", (event) => { event.preventDefault(); action(async () => {
  await edit("add_experience", { title: $("profile-experience-title").value,
    kind: $("profile-experience-kind").value,details:Object.fromEntries([...$("profile-experience-form").querySelectorAll('[data-experience-detail]')].filter(input=>!input.disabled&&input.value.trim()).map(input=>[input.dataset.experienceDetail,input.value.trim()])) });
  $("profile-experience-form").reset();
  drawerOrigin = 'profile'; selectedExperience = profile.experiences.at(-1).id;
  showAll = true;
  renderProfile();
  message("经历已保存。", "profile-experience-status");
  if(!suitePage)$("profile-detail").scrollIntoView({ block: "start" });
}, "profile-experience-status", "正在保存经历…"); });
$("profile-add-fact-form").addEventListener("submit", (event) => { event.preventDefault(); action(async () => {
  await edit("add_fact", { experienceId: selectedExperience, text: $("profile-new-fact").value });
}); });
$("profile-skill-form").addEventListener("submit", (event) => { event.preventDefault(); action(async () => {
  await edit("add_skill", { name: $("profile-skill-name").value,
    evidenceId: $("profile-skill-evidence").value || null });
}); });
$("profile-job-form").addEventListener("submit", (event) => { event.preventDefault(); action(async () => {
  const input={title:$('profile-job-title').value,company:$('profile-job-company').value,jdText:$('profile-jd').value};
  const changed=!workspaceId||savedJob?.id!==workspaceId||Object.keys(input).some(k=>input[k]!==savedJob[k]);
  if(changed&&!await confirmAction(workspaceId?'保存更改后的岗位信息？':'将这个岗位保存到我的岗位？',{title:'保存岗位',confirmLabel:'保存并分析',danger:false}))return;
  if (!workspaceId) {
    const created = await api("/api/profile/workspaces",input);
    workspaceId = created.workspace.id; localStorage.setItem("career-workspace-id", workspaceId);
    history.replaceState(null, "", `${['/workspace','/my-jobs'].includes(location.pathname) ? '/workspace' : '/profile'}?job=${encodeURIComponent(workspaceId)}`);
  }
  if(changed){
    await api("/api/profile/workspaces/edit",{workspace_id:workspaceId,...input,confirmed:true});
    savedJob={id:workspaceId,...input};
  }
  const result=await api("/api/profile/analyze",{jd_text:input.jdText});
  workspace = result.workspace; stale = false; jobContext = result.context ?? { jdText: $("profile-jd").value }; renderWorkspace();
  await load();
  message("岗位判断已更新。", "profile-job-status");
}, "profile-job-status", "正在分析岗位…"); });
$("profile-job-save-metadata").onclick = () => action(async () => {
  if (!workspaceId) throw new Error("请先填写岗位描述并创建岗位");
  const editedJD=location.pathname==='/workspace'&&document.getElementById('workspace-jd-dialog')?.open&&$("profile-jd").value!==$("profile-job-editor").dataset.openedJD;
  if(editedJD&&!document.getElementById('workspace-jd-reviewed')?.checked)throw new Error('请先核对当前职位描述');
  await api("/api/profile/workspaces/edit", { workspace_id: workspaceId, title: $("profile-job-title").value, company: $("profile-job-company").value,...(editedJD?{jdText:$("profile-jd").value,confirmed:true}:{}) });
  await load(); message("岗位信息已保存。", "profile-job-status");
}, "profile-job-status", "正在保存岗位信息…");
$("profile-job-editor").querySelector('summary').addEventListener("click", () => {
  if (location.pathname !== '/my-jobs' || $("profile-job-editor").open) return;
  workspaceId = null; workspace = null; jobContext = null; stale = false;
  history.replaceState(null, "", "/my-jobs"); localStorage.removeItem("career-workspace-id");
  $("profile-job-form").reset(); $("profile-job-heading").textContent = "判断新岗位"; renderWorkspace();
  $("profile-job-title").value = ""; $("profile-job-company").value = "";
  $("profile-job").hidden = false; $("profile-job-editor").hidden = false;
  $("profile-job-editor").removeAttribute('data-has-result');
  requestAnimationFrame(() => $("profile-jd").focus({preventScroll:true}));
});
$("profile-job-refresh").addEventListener("click", () => action(async () => {
  const result = await api("/api/profile/refresh", {}); workspace = result.workspace; stale = result.stale;
  renderWorkspace(); message("当前岗位判断已更新。", "profile-job-status");
}, "profile-job-status", "正在更新岗位判断…"));
$("profile-primary-action").addEventListener("click", () => {
  const navigation = workspace.navigation;
  const questionId = navigation.pendingFollowUpId ?? navigation.durationCorrectionId;
  const target = workspace.pendingEvidence?.length ? $("profile-followup-list") : questionId ?
    [...document.querySelectorAll(".profile-followup")].find((item) => item.dataset.followUpId === questionId) :
    [...document.querySelectorAll(".profile-proactive")].find((item) => item.dataset.requirementId === navigation.supplementIds[0]) ??
    $("profile-reasons");
  if (!target) return;
  for (let parent = target.parentElement; parent; parent = parent.parentElement)
    if (parent.tagName === "DETAILS") parent.open = true;
  if (target.classList.contains("profile-proactive")) {
    target.openDrawer();
    target.closest("article")?.querySelector("details")?.setAttribute("open", "");
  }
  if (target.id === "profile-reasons") target.querySelector("details")?.setAttribute("open", "");
  target.tabIndex = -1;
  const control = target.querySelector("select, textarea:not([hidden]), button") ?? target;
  control.focus({ preventScroll: true }); target.scrollIntoView({ block: "center" });
  target.classList.remove("supplement-focus"); void target.offsetWidth;
  target.classList.add("supplement-focus");
});
$("profile-export").addEventListener("click", () => action(async () => {
  const value = await api("/api/profile/export");
  const url = URL.createObjectURL(new Blob([profileArchiveText(value)], { type: "application/json" }));
  const link = node("a"); link.href = url; link.download = "career-profile.json"; link.click();
  URL.revokeObjectURL(url);
}, "profile-status", "正在导出档案…"));
$("profile-restore").addEventListener("change", () => action(async () => {
  const file = $("profile-restore").files[0]; if (!file) return;
  if(file.size>PROFILE_ARCHIVE_BYTES)throw Error('档案文件过大。');
  const source=JSON.parse(await file.text());
  const input={expected_revision:profile.revision,profile:source.profile??source};
  await api("/api/profile/restore",{...input,validateOnly:true});
  if (!await confirmAction("恢复会替换当前档案。请先导出备份。继续？",{copyId:"P049"})) return;
  const result=await api("/api/profile/restore",input); profile = result.profile; stale = result.jobNeedsUpdate;
  if(suitePage){$('profile-personal-information').querySelector('form')?.removeAttribute('data-dirty');$('profile-restore').value='';}
  notifyOlderAnalysis();
  render(); message("档案已恢复。");
}, "profile-status", "正在恢复档案…"));
$("profile-delete").addEventListener("click", async () => {
  if (!await confirmAction('删除求职事实档案？经历、事实、技能和当前简历会删除。申请历史、日程、随心贴及已保存的历史简历另行保留；岗位分析需重新检查。此操作无法撤销。',{copyId:"P061"})) return;
  action(async () => {
    await api("/api/profile/delete", {}); profile = null; workspace = null; jobContext = null; stale = false;
    workspaceId = null; localStorage.removeItem("career-workspace-id"); history.replaceState(null, "", personalPage ? "/personal-profile" : "/profile");
    notifyOlderAnalysis();
    $("profile-resume").value = ""; $("profile-jd").value = "";
    $("profile-replace-text").value = ""; $("profile-restore").value = "";
    $("profile-experience-form").reset(); $("profile-experience-status").textContent = "";
    if (suitePage) await load(); else render();
    message("整个档案已删除。");
  }, "profile-status", "正在删除档案…", "档案未删除，原有内容已保留，请重试。");
});

$("profile-replace-pdf").addEventListener("change", () => action(async () => {
  const file = $("profile-replace-pdf").files[0]; if (!file) return;
  const pdfjs = await import("/pdfjs/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.mjs";
  try { $("profile-replace-text").value = await extractPdfText(await file.arrayBuffer(), pdfjs); }
  catch (error) { throw new Error(error.message === 'no_extractable_text' ? error.message : 'pdf_extraction_failed'); }
  $("profile-confirm-replacement").checked = false;
  message("已提取新简历文字，请检查并确认。");
}, "profile-status", "正在读取新简历…"));
$("profile-replace-resume").addEventListener("click", () => action(async () => {
  const text = $("profile-replace-text").value;
  if (!text.trim() || !$("profile-confirm-replacement").checked) throw new Error("请检查并确认新简历原文");
  const result = await api("/api/profile/replace-resume", { expected_revision: profile.revision,
    resume_text: text, source_reviewed:true });
  profile = result.profile; stale = result.jobNeedsUpdate;
  selectedExperience = null;
  profileSuite?.committed('replace_resume');
  $("profile-replace-text").value = ""; $("profile-replace-pdf").value = "";
  $("profile-confirm-replacement").checked = false;
  notifyOlderAnalysis(); await load();
  message("新简历已保存。受影响的岗位判断需要更新。");
}, "profile-status", "正在更换简历…"));
$("profile-delete-resume").addEventListener("click", async () => {
  if (!await confirmAction("删除这份简历后，由它整理的事实会从档案中移除；你后来自己补充的事实会保留。继续？",{copyId:"P062"})) return;
  action(async () => {
    const result = await api("/api/profile/delete-resume", { expected_revision: profile.revision });
    profile = result.profile; stale = result.jobNeedsUpdate;
    selectedExperience = null; notifyOlderAnalysis(); await load();
    message("简历来源已删除。受影响的岗位判断需要更新。");
  }, "profile-status", "正在删除简历…");
});
if(suitePage){
  const {installProfileSuite}=await import('/profile-suite.mjs');
  profileSuite=installProfileSuite({personal:personalPage,isBusy:()=>actionBusy,saveSkills:names=>action(()=>edit('set_skills',{names}),'profile-status','正在保存技能…'),
    refresh:()=>renderProfile(),openExperience:id=>{drawerOrigin='profile';selectedExperience=id;showAll=false;renderProfile();},
    resetPersonal:()=>{renderResumeInformation(true);profileSuite.render(profile);message('已取消修改','profile-personal-status');}});
  const retry=button('重新读取',()=>action(async()=>{await load();retry.hidden=true;},'profile-status','正在读取…'));
  retry.id='profile-suite-retry';retry.hidden=true;$('profile-status').after(retry);
  message('正在读取资料…');
}
load().then(async () => {
  if(suitePage&&$('profile-status').textContent==='正在读取资料…')message('');
  const restore = sessionStorage.getItem("career-workspace-scroll");
  sessionStorage.removeItem("career-workspace-scroll");
  if (restore) {
    try { const saved = JSON.parse(restore); if (saved.id === workspaceId && Number.isFinite(saved.y)) scrollTo(0, saved.y); } catch { /* no restoration for invalid transient state */ }
  }
  if (!$("profile-app").hidden) await recoverTask();
})
  .catch(() => { message("暂时无法读取处理状态，请刷新后重试。");if(suitePage)$('profile-suite-retry').hidden=false; });

document.addEventListener('profile-organization-applied',()=>void load());
