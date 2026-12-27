// @ts-check
/** @typedef {{target:string, title:string, page?:string, interactive?:boolean, clickCue?:boolean,
 *   example?:string, optional?:boolean, allowDisabled?:boolean, actionGroup?:string,
 *   firstExperience?:boolean, pane?:'edit'|'preview', openNext?:string}} Step
 */
/** @param {string} target @param {string} title @param {boolean} [interactive] */
const hint = (target, title, interactive = false) => ({target, title, interactive});
/** @param {string} target @param {string} title */
const action = (target, title) => ({...hint(target, title, true), clickCue:true});
/** @param {string} target @param {string} title @param {string} example */
const sample = (target, title, example) => ({target, title, example});
/** @param {string} name @param {string} page @param {Step[]} steps */
const section = (name, page, steps) => ({name, page, steps:steps.map(step => ({page, ...step}))});

const emptyAnchor = '#resume-empty h2';
/** @param {string} title @param {string} demo */
const emptyLesson = (title, demo) => ({page:'/resume', target:emptyAnchor, title, demo});
export const emptyResumeIntro={page:'/resume',...hint('#resume-empty-create','从「新建简历」开始，可选空白简历或参考结构')};
export const emptyResumeLessons = [
  emptyLesson('先填一个想申请的岗位', 'role'),
  emptyLesson('选一段项目经历，放进这份示例简历', 'reference'),
  emptyLesson('在预览里看看刚选的岗位和经历', 'preview'),
  emptyLesson('试着保存这份示例', 'save'),
  emptyLesson('打开导出预览，看看打印前的内容', 'export')
];

export const resumeLibraryTours = {
  empty: [hint('#rm-cards .rm-empty button,#rm-create','从「新建简历」创建第一份简历')],
  detail: [
    hint('.rm-title-row h1','在这里核对这份简历的内容和适用岗位'),
    hint('.rm-detail-tabs','在修改历史里核对旧版本，需要时可恢复为一份新简历'),
    {...hint('.rm-optimize-call button','想投具体岗位时，从这份母版开始优化'),allowDisabled:true,optional:true}
  ],
  optimization: [
    hint('.ro-picker','选好简历和目标岗位，再用 AI 优化经历的表述'),
    hint('.ro-result header','对照母版检查改写的内容，需要时可以恢复原文'),
    {...hint('.ro-footer button.primary','核对后保存为岗位版，原来的母版会保留'),allowDisabled:true}
  ]
};

export const emptyJobPoolIntro={page:'/opportunities',...hint('#pool-empty-fetch','获取第一批岗位'),allowDisabled:true};

export const topics = {
  home: section('首页','/',[
    hint('.overview-intro h2','在首页查看岗位进展、近期日程和招聘邮件'),
    action('[data-home-filter="all"]','切回全部岗位，就能一起看各阶段的进展'),
    sample('.overview-jobs','打开正在跟进的岗位，查看最近的进展','home'),
    hint('#career-home-upcoming h3','在近期日程里查看面试和截止时间'),
    hint('.overview-intro a','有求职问题时，可以从这里问助理')
  ]),
  jobs: section('岗位池','/opportunities',[
    hint('#pool-q','输入岗位名或公司名，还可以按城市缩小范围',true),
    {...sample('#opportunity-list .ui-empty h2,#opportunity-list .pool-card-title,#opportunity-list tbody tr:not([hidden])','打开岗位看招聘要求，感兴趣的可以收藏','jobs'),actionGroup:'#opportunity-list .pool-table-row .pool-table-actions'},
    action('[data-pool-metric="company"]','想看一家公司的其他岗位，可以按公司找'),
    {...hint('#opportunity-list','勾选两到四个岗位，并排比较招聘条件'),allowDisabled:true},
    {...hint('#pool-ai-match','想知道哪些岗位更适合你，可以用自己的经历做 AI 匹配'),optional:true},
    hint('#discovery-refresh','想看新岗位时，从已启用的来源获取更新'),
    {page:'/crawler',...hint('#source-search','在来源管理里查找提供这些岗位的网站',true)}
  ]),
  sources: section('来源管理','/crawler',[
    hint('#source-search','输入网站或公司名称，找出想管理的招聘来源',true),
    hint('#source-add-open','添加招聘官网时，可以填网址，也可以用 AI 搜索'),
    sample('#discovery-list tr[data-source-id]:not([hidden]) h3,#discovery-list .ui-empty h2','打开来源详情，查看上次同步的结果','sources'),
    hint('.source-ledger-stats','同步出错时，选「需要处理」查找对应的来源')
  ]),
  roles: section('探索方向','/roles',[
    hint('#roles-search','输入方向名称，可以找回以前的探索笔记',true),
    hint('#roles-new-exploration','写下想尝试的工作，再核对这次探索会用到哪些资料'),
    sample('#roles-document h2,#roles-document h3','看看哪些经历支持这个方向，还需要补什么','roles'),
    {...hint('#roles-document .roles-result-actions a[href^="/opportunities"]','对方向感兴趣，可以去岗位池看相关招聘要求'),optional:true},
    {...action('#roles-saved-filter','打开已保存记录，接着看你留下的方向'),optional:true}
  ]),
  profile: section('我的经历','/profile',[
    {...hint('[data-book-action="manual"]','先用「手动填写」记录一段经历，再探索方向或做岗位匹配'),firstExperience:true},
    hint('#book-search','用经历名称或单位名称找一段经历',true),
    hint('[data-book-action="basics"]','在基本资料里填写联系方式和求职意向'),
    hint('[data-book-action="import"]','已有简历或笔记时，可以导入资料，核对整理结果后保存为经历'),
    hint('[data-book-module="archive"]','想找原文或恢复删掉的经历，打开档案')
  ]),
  archive: section('档案','/profile',[
    hint('[data-book-module="archive"]','在档案里找回导入的资料和整理记录'),
    hint('[data-book-action="sources"],.book-full-sources','打开原始资料，核对当时导入的原文'),
    {...hint('[data-book-action="recycle"]','在经历回收站里选中要恢复的那段经历'),optional:true}
  ]),
  resume: section('简历制作','/resume',[
    hint('#resume-versions-entry','选一份已有简历，接着上次的内容改'),
    hint('#resume-new-entry','第一次制作时，从空白简历或参考结构开始'),
    {...hint('[data-module="basics"] .resume-basic-layout .resume-fields input','填好基本资料和求职意向，让招聘方知道你想应聘什么岗位'),pane:'edit'},
    {...hint('.resume-module-reference','从「我的经历」选材料放进简历，引用后的文字还可以改'),pane:'edit'},
    {...hint('.resume-template[aria-pressed="true"]','选好模板，再按需要调整布局和字体'),pane:'edit'},
    {...hint('#resume-preview-scroll','在 A4 预览里核对内容和分页'),pane:'preview'},
    {...hint('#preparation-save','保存当前版本，以后还能在修改历史里找到'),allowDisabled:true,optional:true},
    {...hint('#preparation-print','核对导出预览后，可以打印或保存为 PDF'),allowDisabled:true,optional:true}
  ]),
  preparation: section('岗位简历','/preparation',[
    hint('.resume-editor-header h1,main .ui-empty h2','为正在跟进的岗位单独准备一份简历'),
    {...hint('main .ui-empty a[href="/my-jobs"],#current-job-context summary','先选这份简历要投的岗位'),optional:true},
    {...hint('#resume-controls','挑出与岗位要求有关的经历，改成这份简历要用的表述'),optional:true},
    {...hint('#preparation-save','保存岗位版本，以后可以核对投递时用的是哪一份'),allowDisabled:true,optional:true}
  ]),
  resumes: section('简历管理','/resumes',[
    hint('#rm-search','按名称、求职方向或关联岗位找简历',true),
    sample('#rm-cards h2,#rm-cards h3','打开简历，查看内容和以前保存的版本','resumes'),
    hint('#rm-create','新建通用简历，之后可以按目标岗位分别准备')
  ]),
  follow: section('我的岗位','/my-jobs',[
    hint('input[placeholder="搜索岗位或公司"]','输入岗位名或公司名，找回正在跟进的机会',true),
    sample('.time-job-lists .ui-empty h2,.time-job-lists .time-job-copy h3,.mj-identity h2','打开岗位，查看投递、笔试或面试进展','follow'),
    hint('[aria-label="岗位进度分类"]','选一个阶段，集中看这一阶段的岗位'),
    {...hint('.mj-tabs','在岗位里可以核对简历、分析结果和投递记录'),optional:true}
  ]),
  calendar: section('日程','/organizer',[
    hint('.calendar-a-view-tools','用月历按天看安排，时间还没定的也可以单独查看',true),
    sample('.calendar-a-detail h3,.calendar-a-month-tools h3','选一天，查看当天的安排和关联岗位','calendar'),
    hint('.calendar-a-new,.calendar-a button.primary','把面试、笔试或待办记进日程')
  ]),
  mail: section('招聘邮箱','/mailbox',[
    hint('input[aria-label="搜索招聘邮件"]','用主题、发件人或岗位名称找来信',true),
    sample('#recruitment-messages .ui-empty h2,#recruitment-messages [data-mail-id]','打开来信核对招聘信息，可以关联岗位或把约定时间记进日程','mail'),
    hint('[data-tour-anchor="mail-accounts"]','要从邮箱收信，先在「管理邮箱」里连接账户'),
    {...hint('[data-mail-sync]','同步已连接的邮箱，再从列表里查看新来信'),allowDisabled:true}
  ]),
  assistant: section('求职助理','/assistant',[
    hint('#agent-input','写下想解决的求职问题，例如请助理根据你的经历准备面试问答'),
    sample('#agent-feed .agent-welcome h2,#agent-feed .agent-message,#agent-feed article','看完回复可以继续追问，也可以请助理在聊天里起草总结','assistant'),
    {...action('#agent-history-toggle','打开会话记录，可以接着聊，也能找到已有文件'),openNext:'#agent-sessions input[aria-label="搜索对话"]'},
    {...hint('#agent-sessions input[aria-label="搜索对话"]','用关键词找回以前的对话',true),optional:true},
    hint('#agent-new','想单独聊另一个问题时，新建一段对话')
  ]),
  automations: section('自动化任务','/automations',[
    hint('#automation-view-tab-tasks','把需要反复做的事设为任务，例如检查快到期的日程',true),
    hint('.automation-view-head > button','新建任务时，选好要做的事和运行时间'),
    sample('#automation-current-view .ui-empty h2,#automation-current-view tbody tr,#automation-current-view article','在任务列表里查看运行计划，也可以暂停任务','automations'),
    action('#automation-view-tab-history','打开运行记录，看任务做了什么，失败时查看原因')
  ]),
  analysis: section('单次分析','/analysis',[
    hint('#analysis-tab-materials','把招聘要求和自己的经历放在一起，看看这个岗位是否适合你',true),
    sample('#jd','把招聘信息里的职责和要求贴在这里','analysis'),
    hint('#resume','贴上相关经历，或直接引用一份简历作为分析材料'),
    {...hint('#analyze','核对材料后开始分析，查看哪些岗位要求有经历可以证明'),allowDisabled:true},
    {...hint('.analysis-material-actions > button:not(#clear)','想接着上次的分析，可以从分析历史打开报告'),optional:true},
    {...hint('#analysis-tab-questions','有了分析结果，到待核实事项里看还缺哪些信息',true),allowDisabled:true}
  ]),
  ai: section('AI 服务配置','/api-config',[
    hint('.ai-setup .ai-config-current-top > button','找到密钥'),
    hint('.ai-setup .ai-config-service-list .ai-config-section-head','添加连接'),
    hint('.ai-setup .ai-config-service-list','选择已有连接'),
    hint('.ai-setup .ai-config-current','选择模型与强度'),
    action('#ai-config-tab-usage','在用量记录里查看每次调用的模型和用量')
  ]),
  settings: section('设置','/settings',[
    {...hint('#settings-tab-appearance','在主题与外观里选择深浅模式和喜欢的颜色'),optional:true},
    {...hint('#settings-tab-generated-files','在这里查看导出文件的默认保存位置'),optional:true},
    {...hint('#settings-tab-backup,#settings-backup .settings-panel-head','导出完整备份，恢复时先选文件并核对要替换的资料'),optional:true},
    {...hint('#settings-tab-help','在「关于」查看更新和资料存储说明'),optional:true},
    {...hint('#settings-back-overview','回到设置总览可以选择其他设置'),optional:true}
  ])
};

// Only deliberate module visits can start the short guide. The archive
// shares the profile route but requires the archive query string.
/** @type {(keyof typeof topics)[]} */
const entryTopics=['home','roles','jobs','sources','profile','archive','resume','resumes',
  'follow','mail','calendar','automations','analysis'];
const moduleLandings=new Map(entryTopics.map(id=>[
  topics[id].page+(id==='archive'?'?view=archive':''), id
]));

/** @param {Pick<URL,'origin'|'hash'|'pathname'|'search'>} url @param {string} origin */
export function moduleLanding(url,origin){
  return url.origin===origin && !url.hash && moduleLandings.get(url.pathname+url.search);
}

export const topicForPath = Object.fromEntries(Object.entries(topics).filter(([id])=>id!=='archive').map(([id,t])=>[t.page,id]));
/** @param {string} id */
export const seenSection = id => id==='profile'?'profile-home':id==='preparation'?'resume':id;
/** @param {unknown} ids @param {Set<string>} seen */
export function restoreSeenSections(ids,seen) {
  if(!Array.isArray(ids))return;
  for(const id of ids){
    // Older releases stored a single "profile" flag for both modules.
    if(id==='profile'){seen.add('profile-home');seen.add('archive');}
    else if(id==='profile-home'||Object.hasOwn(topics,id))seen.add(seenSection(id));
  }
}
