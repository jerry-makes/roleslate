// @ts-check
// Choose an explicit presentation region for every lesson.
// Null preserves a single control when the lesson teaches that specific action.
/** @type {Readonly<Record<string,string|null>>} */
export const lessonRegions = Object.freeze({
  ".overview-intro h2": ".overview-intro",
  "[data-home-filter=\"all\"]": ".stage-panel",
  ".overview-jobs": ".overview-jobs",
  "#career-home-upcoming h3": "#career-home-upcoming",
  ".overview-intro a": null,
  "#pool-q": ".pool-search",
  "#opportunity-list .pool-table-row .pool-table-actions": ".pool-vacancy-card,tr,.ui-empty",
  "[data-pool-metric=\"company\"]": ".pool-update-card",
  "#pool-compare": ".pool-results-heading",
  "#pool-ai-match": ".pool-matching-panel",
  "#pool-empty-fetch": ".ui-empty",
  "#discovery-refresh": ".pool-update-card",
  "#source-search": ".source-tools",
  "#source-add-open": null,
  "#discovery-list tr[data-source-id]:not([hidden]) h3,#discovery-list .ui-empty h2": "tr,.ui-empty",
  ".source-ledger-stats": ".source-ledger-stats",
  "#roles-search": ".roles-scope-bar",
  "#roles-new-exploration": null,
  "#roles-document h2,#roles-document h3": "#roles-document",
  "#roles-document .roles-result-actions a[href^=\"/opportunities\"]": null,
  "#roles-saved-filter": ".roles-record-filters",
  "#book-search": ".book-list-controls",
  "[data-book-action=\"basics\"]": ".book-head",
  "[data-book-action=\"add\"]": null,
  "[data-book-action=\"import\"]": null,
  "[data-book-module=\"archive\"]": ".book-nav",
  "[data-book-action=\"sources\"],.book-full-sources": ".book-full-sources,.book-head,.book-archive-layout",
  "[data-book-action=\"recycle\"]": null,
  "#resume-versions-entry": null,
  "#resume-new-entry": null,
  "[data-module=\"basics\"] .resume-basic-layout .resume-fields input": "[data-module=basics]",
  ".resume-module-reference": ".resume-module",
  ".resume-template[aria-pressed=\"true\"]": ".resume-style-panel,#resume-templates",
  "#resume-preview-scroll": ".resume-preview-workspace",
  "#preparation-save": null,
  "#preparation-print": null,
  ".resume-editor-header h1,main .ui-empty h2": ".resume-editor-header,.ui-empty",
  "main .ui-empty a[href=\"/my-jobs\"],#current-job-context summary": ".ui-empty,#current-job-context",
  "#resume-controls": "#resume-controls",
  "#rm-search": ".rm-toolbar",
  "#rm-cards h2,#rm-cards h3": ".rm-card,.ui-empty",
  "#rm-create": null,
  "input[placeholder=\"搜索岗位或公司\"]": ".time-tools,.time-search",
  ".time-job-lists .ui-empty h2,.time-job-lists .time-job-copy h3,.mj-identity h2": ".career-job,.ui-empty,.mj-identity",
  "[aria-label=\"岗位进度分类\"]": "[aria-label=\"岗位进度分类\"]",
  ".mj-tabs": ".mj-tabs",
  ".calendar-a-view-tools": ".calendar-a-view-tools",
  ".calendar-a-detail h3,.calendar-a-month-tools h3": ".calendar-a-detail,.calendar-a-month-tools",
  ".calendar-a-new,.calendar-a button.primary": null,
  "input[aria-label=\"搜索招聘邮件\"]": ".mail-search,header",
  "#recruitment-messages .ui-empty h2,#recruitment-messages [data-mail-id]": ".mail-list-row,.ui-empty",
  "[data-tour-anchor=\"mail-accounts\"]": null,
  "[data-mail-sync]": null,
  "#agent-input": ".agent-composer",
  "#agent-feed .agent-welcome h2,#agent-feed .agent-message,#agent-feed article": ".agent-welcome,.agent-message,article",
  "#agent-history-toggle": null,
  "#agent-sessions input[aria-label=\"搜索对话\"]": ".agent-sessions-content",
  "#agent-new": null,
  "#automation-view-tab-tasks": ".automation-view-head",
  ".automation-view-head > button": null,
  "#automation-current-view .ui-empty h2,#automation-current-view tbody tr,#automation-current-view article": "tr,article,.ui-empty",
  "#automation-view-tab-history": ".automation-tabs",
  "#analysis-tab-materials": ".analysis-workspace-tabs,[role=tablist]",
  "#jd": ".analysis-d-material,.input-card",
  "#resume": ".analysis-d-material,.input-card",
  "#analyze": null,
  ".analysis-material-actions > button:not(#clear)": ".analysis-material-actions",
  "#analysis-tab-questions": ".analysis-workspace-tabs,[role=tablist]",
  "#ai-config-tab-connections": "[role=tablist]",
  ".ai-config-service-list .ai-config-section-head h2": ".ai-config-service-list",
  ".ai-config-current .ai-config-pair .v3-select-trigger": ".ai-config-pair",
  "#ai-config-tab-usage": "[role=tablist]",
  "#settings-tab-appearance": ".settings-panel",
  "#settings-tab-generated-files": ".settings-panel",
  "#settings-tab-backup,#settings-backup .settings-panel-head": ".settings-panel",
  "#settings-tab-help": ".settings-panel",
  "#settings-back-overview": null,
  ".rm-title-row h1": ".rm-title-row",
  ".rm-detail-tabs": ".rm-detail-tabs",
  ".rm-optimize-call button": ".rm-optimize-call",
  ".ro-picker": ".ro-picker",
  ".ro-result header": ".ro-result",
  ".ro-footer button.primary": null,
  "#resume-empty h2": "#resume-empty",
  "#opportunity-list .ui-empty h2,#opportunity-list .pool-card-title,#opportunity-list tbody tr:not([hidden])": ".pool-vacancy-card,tr,.ui-empty"
});

/**
 * @param {Element|null|undefined} anchor
 * @param {Pick<import('./product-tour-sections.mjs').Step,'target'>} lesson
 */
export function featureRegion(anchor,lesson){
  if(!anchor)return anchor;
  const selector=lessonRegions[lesson.target];
  if(!selector)return anchor;
  const target=anchor.closest(selector);
  if(!target||!target.checkVisibility())return anchor;
  const box=target.getBoundingClientRect();
  return box.width&&box.height?target:anchor;
}
