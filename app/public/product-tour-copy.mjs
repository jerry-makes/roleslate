// @ts-check
// Shared tutorial presentation. Use the original lesson identity even if the spotlight moves to a whole region.
/** @typedef {[title:string,description:string,emptyDescription?:string]} Copy */
/** @type {Record<string,Record<string,Copy>>} */
const copy = {
  home: {
    ".overview-intro h2": ["首页总览","在一页看岗位进展、近期日程和招聘邮件。"],
    "[data-home-filter=\"all\"]": ["岗位进展分布","按阶段查看跟进数量。点「全部」恢复完整列表。"],
    ".overview-jobs": ["跟进快照","这里汇总正在跟进的岗位及当前阶段。打开一条记录可看详情。"],
    "#career-home-upcoming h3": ["近期日程","按时间查看最近的面试、笔试和待办。更多安排在「全部日程」。"],
    ".overview-intro a": ["求职助理入口","从「进入会话中心」打开独立对话页。想留在首页时，使用右上角的「打开侧栏助理」。"]
  },
  jobs: {
    "#pool-q": ["搜索与筛选","用岗位名或公司名搜索，再按地点或招聘类型缩小范围。"],
    "#opportunity-list .ui-empty h2,#opportunity-list .pool-card-title,#opportunity-list tbody tr:not([hidden])": ["岗位列表","先看岗位名称、公司和地点；打开详情看招聘要求，感兴趣的岗位可收藏。","这里会列出符合条件的岗位。还没有记录时，可以先从岗位池更新或新增岗位。"],
    "[data-pool-metric=\"company\"]": ["岗位池更新","这里汇总全部岗位、近期新增、即将截止的岗位及招聘公告。点「公司数量」可按公司查看岗位。"],
    "#pool-compare": ["比较岗位","在列表勾选 2 至 4 个岗位，再用「比较岗位」并排看招聘条件。"],
    "#pool-ai-match": ["AI 智能匹配","先在「我的经历」保存经历，并配置可用的 AI 模型。选择岗位范围、城市和关键词后开始匹配。打开「历史匹配」可查看结果或继续未完成的匹配。"],
    "#pool-empty-fetch": ["获取第一批岗位","岗位池还没有岗位。关闭教程后，点「获取岗位」从已启用的招聘来源读取；已有链接或岗位信息，也可以用「新增岗位」。"],
    "#discovery-refresh": ["获取最新岗位","这个面板既能看更新摘要，也能发起更新。用「获取岗位」读取已启用的来源。"],
    "#source-search": ["在来源管理查找网站","按来源名称或网址找到提供岗位的网站，检查它的同步状态。"]
  },
  sources: {
    "#source-search": ["查找招聘来源","用名称或网址找到要管理的招聘来源。"],
    "#source-add-open": ["添加招聘来源","用「添加来源」填写招聘官网地址，或用 AI 搜索可用入口。"],
    "#discovery-list tr[data-source-id]:not([hidden]) h3,#discovery-list .ui-empty h2": ["来源记录","每行对应一个招聘来源，列出同步状态。打开详情可以查看上次读取的结果。","同步记录会跟着来源显示。添加招聘入口后，可在这里查看它的更新状态。"],
    ".source-ledger-stats": ["来源状态筛选","这里统计启用、停用和需要处理的来源。选「需要处理」可集中查看失败或受限的来源。"]
  },
  roles: {
    "#roles-search": ["方向探索工具栏","搜索已有探索记录，或从「新的探索」开始；也可以打开「我的经历」补充资料。"],
    "#roles-new-exploration": ["发起一次探索","先在「我的经历」保存一段实际经历，再用「新的探索」说说想尝试的工作。"],
    "#roles-document h2,#roles-document h3": ["方向报告","报告会把方向概况、已有经历和仍需验证的问题放在一起，方便你决定下一步。","当你完成探索并选中一个方向，这里会显示它的概况、相关经历和待验证的问题。"],
    "#roles-document .roles-result-actions a[href^=\"/opportunities\"]": ["查看相关岗位","打开岗位池，用真实招聘要求对照这个方向。"],
    "#roles-saved-filter": ["全部与已保存","「全部记录」保留探索结果；点「已保存」只看主动留下的方向。"]
  },
  profile: {
    "#book-search": ["筛选经历","可按名称或单位搜索，也可切换工作与实习、项目、教育等类型。"],
    "[data-book-action=\"basics\"]": ["经历页面操作","页首放着基本资料和经历操作。「基本资料」里可以填写联系方式与求职意向。"],
    "[data-book-action=\"add\"]": ["先填经历，再探索方向或做岗位匹配","先在「我的经历」保存一段真实经历，写清你做了什么、有何结果。探索方向用它判断你适合什么，AI 智能匹配用它对照岗位要求。只浏览岗位不用先填。"],
    "[data-book-action=\"import\"]": ["导入已有材料","已有简历或笔记时，可以导入；核对整理结果后再保存为经历。"],
    "[data-book-module=\"archive\"]": ["经历与档案","「经历」用于编辑记录，「档案」用于找回原始资料、整理记录和删除的经历。"]
  },
  archive: {
    "[data-book-module=\"archive\"]": ["档案导航","在「经历」和「档案」之间切换。档案里能查到原始资料和整理记录。"],
    "[data-book-action=\"sources\"],.book-full-sources": ["原始资料","从这里查找导入的材料，打开原文核对经历的来源。"],
    "[data-book-action=\"recycle\"]": ["恢复已删除的经历","打开经历回收站，选择要恢复的记录。"]
  },
  resume: {
    "#resume-versions-entry": ["继续编辑已有简历","打开简历列表，选一份已有简历继续编辑。"],
    "#resume-new-entry": ["开始制作简历","可新建空白简历，也可以先选参考结构。"],
    "[data-module=\"basics\"] .resume-basic-layout .resume-fields input": ["基本资料与求职意向","在这组字段填写联系方式和期望岗位，让招聘方知道你想申请什么。"],
    ".resume-module-reference": ["简历经历模块","从「我的经历」选取材料放进当前模块。引用后可以按这份简历的需要修改。"],
    ".resume-template[aria-pressed=\"true\"]": ["模板与排版","选模板后，还能单独调整布局、颜色、字体和间距。"],
    "#resume-preview-scroll": ["A4 预览","这里显示导出时的版式。检查段落、页边和分页，再保存或导出。"],
    "#preparation-save": ["保存当前版本","保存后可在修改历史里找回这一版。"],
    "#preparation-print": ["导出简历","打开导出预览，确认没有截断，再打印或保存为 PDF。"],
    "demo:role": ["示例：填写目标岗位","在教程卡片里改写「期望岗位」，下一步继续用这份示例。"],
    "demo:reference": ["示例：引用项目经历","勾选「引用：校园活动复盘」，把这段经历加入示例简历。"],
    "demo:preview": ["示例：核对预览","查看示例里的岗位名称和经历，确认刚才的选择已体现在预览中。"],
    "demo:save": ["示例：体验保存","点「保存示例」体验保存；这一步不会新建实际简历。"],
    "demo:export": ["示例：查看导出","展开「导出预览」，看看这份示例会带上哪些内容。"]
  },
  preparation: {
    ".resume-editor-header h1,main .ui-empty h2": ["岗位简历工作区","为当前跟进的岗位准备一份单独的简历。","先到「我的岗位」选择一个目标，再为它准备简历。"],
    "main .ui-empty a[href=\"/my-jobs\"],#current-job-context summary": ["核对目标岗位","先确认这份简历对应的岗位，再有针对性地挑选经历。","从「我的岗位」选一个正在跟进的机会，再回来准备简历。"],
    "#resume-controls": ["编辑岗位简历","在这里选择模块、整理素材，把与目标岗位最相关的经历放进去。"],
    "#preparation-save": ["保存岗位版本","把这次修改保存到当前岗位的简历，之后可核对投递时使用的内容。"]
  },
  resumes: {
    "#rm-search": ["简历工具栏","可按名称、求职方向或关联岗位找简历，也可以在这里新建一份。"],
    "#rm-cards h2,#rm-cards h3": ["简历卡片","先认清简历名称和类型，再打开详情看正文、修改历史与优化记录。","创建简历后，卡片会显示名称与类型，打开就能查看正文和历史版本。"],
    "#rm-create": ["新建通用简历","先整理一份通用母版，以后可针对不同岗位另存版本。"],
    ".rm-title-row h1": ["简历名称与版本","在这里确认当前打开的是通用母版还是岗位版，以及正在查看的版本。"],
    ".rm-detail-tabs": ["简历详情页签","可切换正文、修改历史和优化记录。需要旧稿时，从修改历史恢复一份新简历。"],
    ".rm-optimize-call button": ["按岗位优化","以当前简历为母版，选定目标岗位后另做一份岗位版。"],
    ".ro-picker": ["选择简历与目标岗位","先确定作为母版的简历和要投的岗位，再用 AI 调整相关经历的表述。"],
    ".ro-result header": ["核对优化结果","对照母版阅读改写内容；如果不合适，可以恢复原文。"],
    ".ro-footer button.primary": ["保存为岗位版","确认内容后另存为岗位版，原母版会保留。"]
  },
  follow: {
    "input[placeholder=\"搜索岗位或公司\"]": ["查找跟进中的岗位","用岗位名或公司名查找记录，再按投递进度缩小范围。"],
    ".time-job-lists .ui-empty h2,.time-job-lists .time-job-copy h3,.mj-identity h2": ["岗位进度记录","每条记录对应一个跟进中的岗位。详情里可以查看投递、笔试和面试进展。","把想跟进的机会加入「我的岗位」后，就能在这里记录投递、笔试和面试。"],
    "[aria-label=\"岗位进度分类\"]": ["按进度查看岗位","选一个进度分类，只看该阶段的岗位。"],
    ".mj-tabs": ["岗位详情页签","在同一岗位内切换查看简历、分析结果和投递记录。"]
  },
  calendar: {
    ".calendar-a-view-tools": ["日程视图","「月历」按日期看日程，「全部安排」看列表，「时间未定」只列出还没定时间的事项。"],
    ".calendar-a-detail h3,.calendar-a-month-tools h3": ["日程详情","选中日期后，这里列出当天的安排、时间和关联岗位。"],
    ".calendar-a-new,.calendar-a button.primary": ["新建日程","把面试、笔试或待办记下来，需要时可以关联岗位。"]
  },
  mail: {
    "input[aria-label=\"搜索招聘邮件\"]": ["搜索招聘邮件","输入主题、发件人或岗位名称，在当前邮箱和分类中查找来信。"],
    "#recruitment-messages .ui-empty h2,#recruitment-messages [data-mail-id]": ["邮件列表","打开一封来信核对招聘信息。招聘邮件可关联岗位，也可把约定时间记进日程。","同步或粘贴邮件后，可以在这里打开来信，查看日期和招聘信息。"],
    "[data-tour-anchor=\"mail-accounts\"]": ["连接招聘邮箱","在「管理邮箱」添加账号，就能在工作台收取邮件。"],
    "[data-mail-sync]": ["同步邮件","选一个已连接的邮箱同步，新来信会显示在列表中。"]
  },
  assistant: {
    "#agent-input": ["助理输入区","在这里输入并发送求职问题。比如：请根据我的项目经历准备面试问答。"],
    "#agent-feed .agent-welcome h2,#agent-feed .agent-message,#agent-feed article": ["对话与回复","这里显示问题和回答。可以接着追问，也可以请助理在聊天里起草总结。"],
    "#agent-history-toggle": ["打开会话记录","用这个按钮打开会话记录，也能在侧栏找到已有文件。"],
    "#agent-sessions input[aria-label=\"搜索对话\"]": ["会话记录面板","这里集中放着对话记录和已有文件。用搜索框按关键词找回以前的对话。"],
    "#agent-new": ["新建对话","想换一个求职话题时，另开一段对话。"]
  },
  automations: {
    "#automation-view-tab-tasks": ["自动化任务面板","这里集中管理重复任务和运行计划，例如定期检查即将到期的日程。"],
    ".automation-view-head > button": ["新建自动化任务","选择要执行的事项、筛选条件和运行时间。"],
    "#automation-current-view .ui-empty h2,#automation-current-view tbody tr,#automation-current-view article": ["任务列表","每条任务有自己的运行计划和状态；不需要继续执行时，可以暂停。","添加任务后，能在这里查看运行计划和状态，也可以暂停任务。"],
    "#automation-view-tab-history": ["任务与运行记录","「任务」看运行计划；「运行记录」看每次结果和失败原因。"]
  },
  analysis: {
    "#analysis-tab-materials": ["分析工作区","先在材料页填招聘要求和个人经历，出结果后再查看判断和待核实事项。"],
    "#jd": ["岗位材料","把招聘信息中的职责和任职要求放在一起。具体的要求更方便逐条核对。"],
    "#resume": ["个人材料","可以贴上相关经历，也可以引用已有简历；保留和目标岗位有关的内容。"],
    "#analyze": ["开始分析","核对两份材料后开始分析，查看哪些要求有经历支持、哪些还缺证据。"],
    ".analysis-material-actions > button:not(#clear)": ["材料操作区","这里处理本次材料和分析；想查看此前的报告，使用「分析历史」。"],
    "#analysis-tab-questions": ["待核实事项","分析完成后切到「待核实事项」，查看哪些信息还需要补充或确认。"]
  },
  ai: {
    ".ai-setup .ai-config-current-top > button": ["找到密钥","先打开「配置教程」，选择服务商，按指引到官方控制台获取 API Key。"],
    ".ai-setup .ai-config-service-list .ai-config-section-head": ["添加连接","点「添加连接」，在浮窗中选择服务商、填写 API Key。可直接保存连接，也可同时选好模型并启用。"],
    ".ai-setup .ai-config-service-list": ["选择已有连接","点列表中的连接查看详情。要更新密钥，点「编辑连接」并填写新密钥。"],
    ".ai-setup .ai-config-current": ["选择模型与强度","选择当前连接的模型和可用强度，点「保存」启用。保存不运行测试。手动测试可能计费，使用个人资料须另行授权。"],
    "#ai-config-tab-usage": ["查看调用用量","用配置页签切换内容。点「用量记录」查看每次调用使用的模型和用量。"]
  },
  settings: {
    "#settings-tab-appearance": ["主题与外观","在这组设置里切换深浅模式、调整主题色和界面显示。"],
    "#settings-tab-generated-files": ["生成文件的位置","在文件与数据设置中，可查看或更改导出文件的默认保存位置。"],
    "#settings-tab-backup,#settings-backup .settings-panel-head": ["备份与恢复","导出备份可保留工作台资料。恢复时先选择备份文件，再核对将替换什么。"],
    "#settings-tab-help": ["关于","检查更新，查看更新日志和资料隐私说明。"],
    "#settings-back-overview": ["返回设置总览","从当前分组回到总览，再选择其他设置。"]
  }
};

/**
 * @param {string} topic
 * @param {Pick<import('./product-tour-sections.mjs').Step,'target'> & {demo?:string}} lesson
 * @param {{empty?:boolean,monthToolbar?:boolean}} [options]
 */
export function productTourCopy(topic, lesson, {empty = false, monthToolbar = false} = {}) {
  if (topic === "calendar" && monthToolbar && lesson.target.includes(".calendar-a-month-tools")) {
    return {title:"月份导航", description:"切换月份查看安排，或回到今天。选中日期后，可查看当天的日程。"};
  }
  const text = copy[topic]?.[lesson.demo ? 'demo:'+lesson.demo : lesson.target];
  if (!text) return null;
  const [title, description, emptyDescription] = text;
  return {title, description: empty && emptyDescription ? emptyDescription : description};
}
