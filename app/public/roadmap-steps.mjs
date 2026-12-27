// @ts-check
/**
 * @typedef {{chapter:string, index:number, visitedBranch?:string}} TourPosition
 * @typedef {{text?:RegExp,spot?:string,before?:string,popover?:boolean,ready?:string,
 *   fallback?:{target:string,description:string}}} DemoOptions
 * @typedef {{label:string,target:string,description:string,prepare?:string,preferred?:string,tab?:string,
 *   node?:string,links?:string[],match?:RegExp,preferFooter?:boolean,final?:boolean,
 *   demo?:DemoOptions & {trigger:string}} & DemoOptions} TourStep
 * @typedef {{name:string,path:string,branch?:string,steps:TourStep[]}} Chapter
 */

/** @param {string} chapter @returns {TourPosition} */
const first=chapter=>({chapter,index:0});

// Only open existing read-only surfaces. No saves, authorizations or requests to a model.
/** @param {string} label
 * @param {string} target
 * @param {string} description
 * @param {Partial<TourStep>} [options]
 * @returns {TourStep} */
const step = (label, target, description, options = {}) => ({label, target, description, ...options});
/** @param {string} label
 * @param {RegExp} match
 * @param {string} node
 * @param {string} description
 * @param {string[]} [links]
 * @returns {TourStep} */
const stage = (label, match, node, description, links = []) =>
  step(label, '.job-stage-flow, .journey-question, .round2-job-stages, .time-job-lists .ui-empty', description, {prepare:'stage',match, node, links});
/** @param {string} label
 * @param {string} tab
 * @param {string} description
 * @param {Partial<TourStep>} [options]
 * @returns {TourStep} */
const jobTab = (label, tab, description, options = {}) =>
  step(label, '.mj-tabs, .mj-panel[data-management-tab="'+tab+'"], .roadmap-tab-sample', description, {prepare:'job-tab',tab,...options});
/** @param {string} label
 * @param {string} target
 * @param {string} description
 * @param {string} trigger
 * @param {Partial<TourStep>} [options]
 * @returns {TourStep} */
const demo = (label,target,description,trigger,options={}) =>
  step(label,target,description,{...options,demo:{trigger,text:options.text,spot:options.spot,before:options.before,popover:options.popover,ready:options.ready,fallback:options.fallback}});

/** @type {Record<string,Chapter>} */
export const chapters = {
  home: {name:'总览', path:'/', steps:[
    step('先准备一段经历，再选岗位', '.overview-intro, .overview-stats', '第一次用，从“备材料”开始。没配 AI 也能手填经历、新增岗位、做简历、记进度。以后回到总览，就能看到要跟进的岗位、日程和邮件。'),
    step('看一份申请走到了哪一步', '.stage-panel', '点阶段可以找到对应的岗位。已经有目标时，也可以点路线图上的“岗位池”，直接看怎么添加。')
  ]},
  profile: {name:'我的经历', path:'/profile', branch:'roles', steps:[
    step('记下你做过的事', '.book-head-actions, .book-home-list', '在“我的经历”点“手动填写”，写清任务、做法和结果，点“保存经历”。做简历时可以直接勾选。还没想好投什么，可去“探索方向”。'),
    demo('用 AI 整理一段描述', 'dialog.book-organizer[open]', '点“AI 整理”，写下原话，再点“开始整理”。按提示补充细节或跳过，核对整理出的要点后再保存。', '[data-book-action="add"]', {preferFooter:true}),
    step('从旧简历导入多段经历', '.book-organizer-page .book-import-upload, .book-organizer-page .book-import-paste', '点“导入资料”，上传 PDF、DOCX、TXT 或粘贴文字。删去无关隐私，再点“开始整理”让 AI 拆分经历。逐段核对，只保存要采用的内容。', {prepare:'import'})
  ]},
  roles: {name:'探索方向', path:'/roles', steps:[
    demo('让 AI 推荐求职方向', '#roles-conditions-dialog[open]', '先保存经历或技能，再点“新的探索”。写下偏好或想试的岗位，点“开始探索”。', '#roles-new-exploration'),
    step('拿招聘要求验证方向', '#roles-document', '在探索笔记里看已有基础和待验证的问题。点“去岗位池找”看真实要求，或用“粘贴岗位验证”填入一份职位描述。')
  ]},
  assistant: {name:'求职助理', path:'/assistant', branch:'ai', steps:[
    step('让 AI 帮你比较岗位', '.agent-chat', '在求职助理里问“对比我收藏的两个岗位，哪段经历最有用？”也能查简历、进度、日程和已同步的招聘邮件。只发送需要处理的资料，调用可能计费。'),
    step('核对资料', '.agent-composer form', '请助理检查重复经历或分析投递进度。修改资料请到对应页面。请助理添加日程时，先核对事项和时间，再点“添加日程”或“取消”。', {preferred:'#agent-feed .agent-confirm:has(button.primary:enabled)'}),
    step('在聊天里起草', '#agent-input', '说明要用哪段经历，请助理在对话中起草回复或总结。核对后自行复制。'),
    step('找回对话和已有文件', '#agent-sessions', '从“会话记录”继续追问，切到“已有文件”查看以前的文档。', {prepare:'history'})
  ]},
  ai: {name:'AI 配置', path:'/api-config', steps:[
    step('找到密钥','.ai-setup .ai-config-current-top > button','先打开「配置教程」，选择服务商，按指引到官方控制台获取 API Key。'),
    step('添加连接','.ai-setup .ai-config-service-list .ai-config-section-head, .ai-setup .ai-config-service-empty .ai-setup-add','点「添加连接」，在浮窗中选择服务商、填写 API Key。可直接保存连接，也可同时选好模型并启用。'),
    step('选择已有连接','.ai-setup .ai-config-service-list, .ai-setup .ai-config-service-empty','添加后，点列表中的连接查看详情。要更新密钥，点「编辑连接」并填写新密钥。'),
    step('选择模型与强度','.ai-setup .ai-config-current','在「当前模型」按服务商选型号和可用强度，点「保存」启用。保存不运行测试。手动测试可能计费。')
  ]},
  pool: {name:'岗位池', path:'/opportunities', branch:'sources', steps:[
    step('找一份值得跟进的岗位', '.pool-update-card, .pool-search', '在“找机会”里点“获取岗位”，按岗位名、公司或城市筛选。没有合适的来源，可去“来源管理”添加。已有招聘信息可以自己添加。'),
    step('自己新增岗位', '#pool-add, .pool-narrow-toggle', '点“新增岗位”，窄窗先展开“筛选与操作”。选“手动填写岗位”或“读取公开链接”，核对名称、职责和要求后再保存。'),
    demo('加入跟进，或先做 AI 岗位分析', '#opportunity-dialog[open]', '核对要求后点“加入我的岗位”，就能准备简历。还在考虑时，点“AI 岗位分析”，可选直接做单次分析，或加入我的岗位并分析。', '#opportunity-list .pool-card-title, #opportunity-list .pool-table-title', {preferFooter:true,spot:'.pool-vacancy-card, .pool-table-row, tr',ready:'#opportunity-detail:not([hidden])',fallback:{target:'#opportunity-list .ui-empty, #opportunity-list',description:'先新增或获取一个岗位。打开详情点“加入我的岗位”即可跟进。点“AI 岗位分析”也能直接做单次分析，或加入我的岗位并分析。'}}),
    demo('控制一次获取多少岗位', '#pool-discovery-panel:popover-open', '从“更多”打开采集设置，查看本次获取上限。要按时更新已有来源，可以去“工具”建自动化任务。', '.pool-collection-settings', {popover:true,before:'.pool-update-more > button',links:['pool-auto']}),
    demo('用 AI 智能匹配筛选在库岗位', '#pool-match-dialog[open]', '先保存经历并选好模型。在“新建匹配”选好范围和条件，点“开始匹配”。回岗位池按匹配度筛选，或到“历史匹配”继续未完成的一轮。', '#pool-ai-match', {node:'matching'})
  ]},
  sources: {name:'来源管理', path:'/crawler', steps:[
    step('先看已有的招聘来源', '.source-ledger-stats, .mixed-source-categories, .source-tools', '检查来源是否启用。已知官网时，在“添加来源”选“填写官网地址”，测试读取后添加。没有网址可以用 AI 搜索。'),
    demo('用 AI 搜索来源和公开岗位', '#source-add-dialog[open]', '选用支持联网搜索的模型。可填公司、城市或岗位，也可留空直接点“搜索”。在“搜索设置”核对上限后开始搜索。', '#source-add-open'),
    step('分清官网和检索到的岗位', '.mixed-source-categories, .source-ledger-stats', '普通招聘来源通过核验后可添加并启用。AI 检索到的公开岗位核对原文后自动入池，到“AI 检索来源”查看更新，遇到待核实项再查原文。')
  ]},
  follow: {name:'我的岗位', path:'/my-jobs', branch:'single', steps:[
    step('选中要准备的岗位', '.managed-job-filters, .time-job-lists', '在“跟进”里按公司或阶段找到岗位，点开查看详情。“已投递”只筛选列表，记录投递要到“岗位进度”。', {prepare:'applied-filter'}),
    jobTab('让 AI 对照岗位和经历', '岗位判断', '打开“岗位分析”，核对职位描述，点“开始岗位分析”。看哪些要求有经历支持、哪些还缺证据。材料变化后可以重新分析。只想试一份材料，可去“单次分析”。'),
    jobTab('补充事实，更新判断', '岗位判断', '在“待核实事项”提交回答，或展开“补充相关经历”，让 AI 更新判断。想复用这段回答，点“添加到我的经历中”，再用 AI 整理并确认保存。', {links:['follow-profile']})
  ]},
  single: {name:'单次分析', path:'/analysis', steps:[
    step('单独分析一份招聘信息', '#analysis-form', '在“工具 → 单次分析”粘贴职位描述，填写材料或点“引用简历”。点“开始分析”，让 AI 对照这次材料和岗位要求。输入的材料不会写入“我的经历”。'),
    step('核对结论和待补的问题', '.analysis-d-head, .analysis-d-tabs', '看“当前判断”，再到“待核实事项”补充或更正事实，让 AI 更新结论。想接着上一次的报告看，打开“分析历史”。')
  ]},
  stages: {name:'准备投递', path:'/my-jobs', branch:'resume', steps:[
    stage('从关注转到准备投递', /^关注/, 'intent', '在“岗位进度”点阶段只会查看详情。决定申请后，在“关注”点“开始准备投递”。想先做通用简历，可去“简历制作”。'),
    stage('勾选要带入的经历', /^准备投递/, 'draft', '点“为这个岗位准备简历”，选“从我的经历带入”。勾选相关经历、教育或技能，点“开始填写”。也能直接填写，或用已保存的简历做一份。')
  ]},
  materials: {name:'岗位简历', path:'/my-jobs', branch:'library', steps:[
    jobTab('保存后再检查关联', '简历', '在编辑页核对内容和预览，首次点“保存”后才关联这个岗位。回到“简历”查看关联结果，也能选择已有简历直接关联。', {node:'draft'}),
    jobTab('用 AI 优化这份岗位简历', '简历', '先在已关联的岗位专用简历里写好经历描述并保存。点“AI 优化 → AI 分析并优化”。勾选要替换的经历或改写建议，预览后点“保存这份岗位简历”。', {node:'optimize'})
  ]},
  resume: {name:'简历制作', path:'/resume', steps:[
    demo('新建通用简历', 'dialog.resume-name-dialog[open]', '起一个好辨认的名称，选空白简历或参考结构。把示例换成自己的经历，检查 A4 预览后保存。', '#resume-new-entry, #resume-empty-create, #resume-empty .ui-empty button'),
    demo('接着编辑已有简历', 'dialog.resume-selector-dialog[open]', '点“选择简历”，按名称或关联岗位找到版本。编辑后记得保存，投递前再用“导出预览”核对分页。', '#resume-versions-entry')
  ]},
  library: {name:'简历管理', path:'/resumes', steps:[
    step('找到要使用的版本', '.rm-heading, .rm-toolbar', '在“简历管理”区分通用简历和岗位定制版。也可从“岗位分析”点“选择简历并优化”，带着目标岗位来挑简历。'),
    step('用 AI 把通用简历改成岗位版', '#rm-cards .rm-card, #rm-drafts .rm-draft-row, #rm-cards', '打开已保存的通用简历，点“优化为岗位版”。选目标岗位，点“AI 分析并优化”。对照原文修改后点“保存岗位版”，原简历会保留。')
  ]},
  submit: {name:'投递与跟进', path:'/my-jobs', steps:[
    stage('实际投递后再记进度', /^已投递/, 'apply', '先去企业指定的渠道投递，再回“准备投递”点“记录已投递”。核对时间和渠道。有对应版本就选，没有可暂不记录版本。到“投递记录”回看。', ['apply-calendar']),
    stage('收到笔试通知', /^笔试/, 'exam', '到招聘邮箱核对笔试入口、截止时间和提交要求。确认参加后，在笔试阶段记录安排。', ['exam-mail']),
    stage('安排下一轮面试', /^面试/, 'exam', '选择面试轮次，记录时间。点“添加日程”写下地点或会议链接，之后从日程查看。', ['exam-calendar']),
    stage('核对录用结果', /^(Offer|录用)/i, 'offer', '收到正式通知后记录 Offer。回看投递记录，核对答复期限，给自己留出确认条件的时间。')
  ]},
  mail: {name:'招聘邮箱', path:'/mailbox', steps:[
    step('把招聘通知放在一起', '.mail-workspace-heading, .mail-workspace-filters', '在“管理邮箱”连接并授权邮箱后同步邮件。也可以点“粘贴邮件”单独导入。同步和筛选都不需要 AI。'),
    step('把邮件和岗位对上', '.mail-reading-layout', '打开通知，关联已有申请或新建岗位，点“安排日程”记下时间。到“我的岗位 → 邮件”回看。也可请助理查询已同步的邮件。')
  ]},
  calendar: {name:'日程', path:'/organizer', branch:'auto', steps:[
    step('看本周还有哪些安排', '.calendar-a-heading, .calendar-a-toolbar, .calendar-a-filter-bar', '按笔试、面试或待办筛选。日期还没定的通知在“时间未定”里找。想定期汇总新增岗位，可去“自动化任务”用 AI 汇总。'),
    demo('把下一步写进日程', '#schedule-edit-dialog[open]', '填好事项、时间和关联岗位，保存后在日历核对。请助理检查遗漏的跟进事项，或对助理说“明天提醒我准备简历”，确认后添加一条日程。改期或取消请在日程里操作。', '.calendar-a-new')
  ]},
  auto: {name:'自动化任务', path:'/automations', steps:[
    demo('定时汇总新增岗位', '#automation-edit-dialog[open]', '点“新建任务”，执行内容选“新增岗位筛选与汇总”。设好条件和时间，汇总方式可选本地汇总，或用当前模型做 AI 汇总。', '.automation-view-head > button'),
    step('使用当前模型汇总', '.automation-view-head, #automation-current-view', 'AI 汇总使用当前模型。模型不可用时，展开任务，点“前往 AI 配置”检查模型和能力。'),
    step('查运行结果和失败原因', '.automation-view-head, #automation-current-view', '在“运行记录”看汇总结果，也可请助理查询。启停、运行或删除任务请到“任务”页签操作。更新岗位池、同步邮箱和检查日程本身不用 AI。', {prepare:'runs'})
  ]},
  end: {name:'结束', path:'/organizer', steps:[
    step('从一份真实岗位开始', '', '先到“备材料”保存经历，再到“找机会”新增或挑选岗位。想重看时，打开对应页面，点右上角的问号。', {final:true})
  ]}
};
/** @type {Record<string,TourStep[]>} */
const emptyResumeSteps={
  resume:[
    demo('创建第一份简历','dialog.resume-name-dialog[open]', '起一个好辨认的名称，选空白简历或参考结构。示例内容要换成自己的经历。','#resume-empty-create'),
    step('用 A4 预览核对版面','#resume-empty .resume-empty-paper', '创建后填写联系方式和经历，预览会同步更新。核对版面后保存，之后可以在简历管理里找回。')
  ],
  library:[
    demo('先保存一份通用简历','dialog.resume-name-dialog[open]', '点“新建简历”，填好经历并保存。之后可在这里选它来优化，也可以从“岗位分析”点“选择简历并优化”。','#rm-cards .rm-empty button,#rm-create'),
    step('用 AI 另存岗位版','#rm-cards', '有了通用简历和目标岗位，打开简历点“优化为岗位版”，选岗位后点“AI 分析并优化”。核对改动并保存岗位版，原简历会保留。')
  ]
};
/** @param {TourPosition} current
 * @param {boolean} empty */
export function resumeTutorialStep(current,empty){
  return (empty?emptyResumeSteps[current.chapter]?.[current.index]:null)??stepOf(current);
}
export const spine = ['home','profile','assistant','pool','follow','stages','materials','submit','mail','calendar','end'];
// Shared routes such as /my-jobs and /organizer start at their page chapter, not a later tutorial-only step.
/** @param {string} path */
export const chapterForPath = path => Object.keys(chapters).find(id=>id!=='end'&&chapters[id].path===path);
/** @param {string} chapter */
export const trailForChapter = chapter => {
  const parent=spine.find(id=>chapters[id].branch===chapter);
  return (parent?[parent,chapter]:[chapter]).map(first);
};
/** @param {string} chapter */
export const previousMainNodes = chapter => spine.slice(0,Math.max(0,spine.indexOf(chapter)))
  .flatMap(id=>chapters[id].steps.map(step=>step.node??id));
/** @param {string} id */
export const entryForNode = id => {
  if(Object.hasOwn(chapters,id)&&id!=='end')return first(id);
  for(const [chapter,{steps}] of Object.entries(chapters)){
    const index=steps.findIndex(step=>step.node===id);
    if(index>=0)return {chapter,index};
  }
  return null;
};
/** @param {TourPosition} position */
export const stepOf = ({chapter,index}) => chapters[chapter]?.steps[index];

/** @param {TourPosition[]} trail
 *  @param {(destination:string)=>boolean} accepts */
export function canResume(trail,accepts) {
  if(!Array.isArray(trail)||!trail.length||!trail.every(s=>stepOf(s)))return false;
  return accepts(chapters[trail[trail.length-1].chapter].path);
}

/** @param {TourPosition[]} trail */
export function advanceTrail(trail){
  const {chapter,index}=trail[trail.length-1],section=chapters[chapter],main=spine.indexOf(chapter);
  if(index+1<section.steps.length)trail.push({chapter,index:index+1});
  else if(main<0){
    while(trail.length&&trail[trail.length-1].chapter===chapter)trail.pop();
  }
  else if(main+1<spine.length)trail.push(first(spine[main+1]));
  else return false;
  return true;
}

/** @param {TourPosition[]} trail @param {TourPosition} step @param {ReadonlySet<string>} branches */
export function visitNode(trail,step,branches){
  const current=trail[trail.length-1];
  if(step.chapter===current.chapter&&step.index===current.index)return false;
  if(branches.has(step.chapter)&&branches.has(current.chapter)&&current.chapter!==step.chapter){
    trail.push(trailForChapter(step.chapter)[0]);
  }
  trail.push(step);
  return true;
}

/** @param {TourPosition[]} trail */
export function enterBranch(trail){
  const dest=chapters[trail[trail.length-1].chapter].branch;
  if(!dest)return false;
  trail.push(first(dest));
  return true;
}

/** @param {TourPosition[]} trail */
export function visitedNodes(trail){
  const visited=new Set(previousMainNodes(trail[0].chapter));
  const links=new Set(/** @type {string[]} */([]));
  for(const item of trail){
    const s=stepOf(item);
    if(!s.final)visited.add(s.node??item.chapter);
    if(item.visitedBranch)visited.add(item.visitedBranch);
    for(const link of s.links??[])links.add(link);
  }
  return {visited,links};
}
