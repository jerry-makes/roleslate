// @ts-check
export const TASK_ACTIONS = new Set(["/api/profile/import", "/api/profile/organization/extract", "/api/profile/replace-resume",
  "/api/profile/analyze", "/api/profile/answer", "/api/profile/refresh", "/api/profile/proactive",
  "/api/profile/preparation/generate", "/api/profile/preparation/rewrite", "/api/profile/roles/explore"]);

/** @param {string} action */
export function taskLabel(action) {
  if (action === "/api/profile/roles/explore") return "正在探索方向…";
  if (["/api/profile/import","/api/profile/organization/extract"].includes(action)) return "正在整理经历…";
  if (action === "/api/profile/replace-resume") return "正在更换简历…";
  if (action === "/api/profile/analyze") return "正在分析岗位…";
  if (action.startsWith("/api/profile/preparation/")) return "正在生成简历…";
  return "正在更新岗位判断…";
}
