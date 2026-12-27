// @ts-check
const status = /** @type {HTMLParagraphElement} */ (document.getElementById("print-status"));
const key = localStorage.getItem("career-profile-local-key");
const workspaceId = new URLSearchParams(location.search).get("job");
const back=document.createElement('a');back.textContent=workspaceId?'返回此岗位简历':'选择岗位';back.href=workspaceId?'/preparation?job='+encodeURIComponent(workspaceId):'/my-jobs';status.after(back);
if (!key) status.textContent = "未找到本机档案，请返回申请准备页。";
else if(!workspaceId)status.textContent='未指定岗位。请从对应岗位简历打开已保存的打印版本。';
else {
  try {
    const response = await fetch("/api/profile/preparation/print",
      { headers: { "x-profile-key": key, ...(workspaceId ? { "x-job-workspace-id": workspaceId } : {}) } });
    if (!response.ok) throw new Error("print_unavailable");
    const html = (await response.text()).replace('</head>','<style>@media screen{body{margin:0;max-width:100vw}#resume-output{max-width:100%;overflow:auto}.resume-output-actions a{display:inline-block;margin-right:16px;color:#315db8}}</style></head>').replace('<div class="resume-output-actions">','<div class="resume-output-actions"><a href="/preparation?job='+encodeURIComponent(workspaceId)+'">返回岗位简历</a>');
    document.open();
    document.write(html);
    document.close();
  } catch {
    status.textContent = "打印版未能打开。请返回申请准备页检查当前版本。";
  }
}
