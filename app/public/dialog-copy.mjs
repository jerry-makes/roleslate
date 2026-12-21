// User-reviewed copy candidates, selected per scene. Only presentation; callers own consent and mutations.
// Each choice owns its ordered buttons, even when two prompts use the same actions.
function promptType(kind, ...commonButtons) {
  return (title, message = '', ...specificButtons) => ({
    title, message, buttons: [...commonButtons, ...specificButtons], kind
  });
}

const costNotice = promptType('fee');
const removalNotice = promptType('delete');
const saveNotice = promptType('save');
const unsavedNotice = promptType('unsaved');

const saveEdits = promptType('unsaved', '继续编辑', '保存修改', '放弃修改');
const discardEdits = promptType('unsaved', '继续编辑', '放弃并关闭');
const confirmRemoval = promptType('delete', '取消');
const sendQuestion = promptType('fee', '暂不发送', '确认发送');
const startOrganization = promptType('fee', '返回核对', '开始整理');
const removeNamedObject = promptType('delete', '保留{对象}', '删除{对象}');
const removeExperience = promptType('delete', '保留经历', '移出经历');
const removeSource = promptType('delete', '保留来源', '移出来源');
const saveAndRefresh = promptType('unsaved', '继续编辑', '保存并刷新');
const keepInput = promptType('unsaved', '继续填写', '关闭并保留');
const keepOrDiscardInput = promptType('unsaved', '继续填写', '关闭并保留', '放弃输入');

function confirmKeyRemoval() {
  return removalNotice(
    "删除这份模型密钥？",
    "使用这把密钥的模型需要重新配置。经历、岗位和历史使用记录保留。",
    "保留密钥",
    "删除密钥"
  );
}

function confirmCurrentAnalysis() {
  return costNotice(
    "分析当前岗位？",
    "职位描述和相关真实经历将发给当前 AI，可能计费。可能涉及多次调用；价格未知，不设置单次费用上限。",
    "返回核对",
    "开始分析"
  );
}

function confirmFactDeletion() {
  return removalNotice(
    "删除这条事实？",
    "这条事实无法恢复，经历会保留。用过它的岗位判断可能需要重新核对。",
    "保留事实",
    "删除事实"
  );
}

export const DIALOG_COPY = {
  "P001": confirmRemoval(
    "删除对话「{名称}」？",
    "聊天记录无法恢复。已导出的文件仍在原文件夹。",
    "删除对话"
  ),
  "P002": sendQuestion(
    "发送这条问题？",
    "问题及本次查询涉及的求职资料将发给当前 AI，可能计费。资料修改仍需另行确认。"
  ),
  "P003": sendQuestion(
    "发送给伴随助理？",
    "当前 AI 将收到问题、对话及工具查询涉及的求职资料，可能计费；资料修改另行确认。"
  ),
  "P004": costNotice(
    "本次发送范围",
    "费用：调用可能计费。",
    "取消",
    "确认发送"
  ),
  "P005": confirmRemoval(
    "删除这个模型？",
    "模型配置无法恢复。共享连接和用量记录会保留，未被其他模型使用的独立密钥会一起删除。",
    "删除模型"
  ),
  "P006": confirmRemoval(
    "删除这项推理强度？",
    "如果正在使用这项强度，需要重新选择。其他强度、连接和用量记录会保留。",
    "删除强度"
  ),
  "P007": unsavedNotice(
    "放弃连接修改并编辑模型？",
    "已保存的连接会保留，本次未保存的修改会丢失。",
    "继续编辑连接",
    "放弃并编辑模型"
  ),
  "P008": confirmRemoval(
    "删除服务连接？",
    "连接及本机保存的 API Key 将一并删除。业务资料和用量记录会保留。",
    "删除连接"
  ),
  "P009": saveNotice(
    "接入已有 AI 配置？",
    "主配置将沿用原密钥。这一步不会测试连接或调用 AI。",
    "暂不接入",
    "接入主配置"
  ),
  "P010": saveNotice(
    "替换当前材料？",
    "将替换本次输入，已保存的简历会保留。",
    "保留当前输入",
    "替换文本"
  ),
  "P011": confirmRemoval(
    "删除投递事项？",
    "岗位、简历和其他投递进展保留。",
    "删除事项"
  ),
  "P012": confirmRemoval(
    "删除这项日程？",
    "这项日程无法恢复。关联岗位、申请记录和随心贴会保留。",
    "删除日程"
  ),
  "P013": confirmRemoval(
    "删除这项日程？",
    "这项日程无法恢复。岗位、申请历史和随心贴会保留。",
    "删除日程"
  ),
  "P014": saveAndRefresh(
    "保存并刷新岗位详情？",
    "其他表单尚未保存的修改会丢失。"
  ),
  "P015": removalNotice(
    "移出我的岗位？",
    "投递记录、简历、邮件关联和日程都会保留。",
    "继续跟进",
    "移出岗位"
  ),
  "P016": unsavedNotice(
    "切换前保存修改？",
    "放弃会丢失这次未保存的修改。",
    "继续编辑",
    "保存后切换",
    "放弃并切换"
  ),
  "P017": saveNotice(
    "保存岗位准备记录？",
    "将按当前职位描述建立准备记录。这一步不会开始分析或投递。",
    "暂不保存",
    "保存记录"
  ),
  "P018": removeNamedObject(
    "删除这条{对象}？",
    "这条记录无法恢复。岗位和其他关联资料会保留。"
  ),
  "P019": costNotice(
    "开始分析？",
    "本次材料、岗位描述和补充信息会发给当前 AI，可能计费。材料不会写入「我的经历」。",
    "返回",
    "开始分析"
  ),
  "P020": confirmKeyRemoval(),
  "P021": confirmKeyRemoval(),
  "P022": removeSource(
    "停用并移出这个来源？",
    "可以从已删除来源恢复。已获取的岗位和关联资料会保留。"
  ),
  "P023": removeNamedObject(
    "删除这条{对象}？",
    "这条记录无法恢复。整段经历和其他记录保留。"
  ),
  "P024": removeExperience(
    "移出这段经历？",
    "已引用这段经历的简历、历史版本和投递快照会保留。"
  ),
  "P025": removalNotice(
    "撤销这次加入？",
    "只撤销本次新增内容。如果后来改过，会先检查是否冲突。",
    "保留资料",
    "撤销此次加入"
  ),
  "P026": startOrganization(
    "发送材料进行整理？",
    "本轮材料和补充回答将发给当前 AI，可能计费；写入经历前仍需核对。"
  ),
  "P027": unsavedNotice(
    "放弃便签修改？",
    "便签将恢复到上次保存的内容。",
    "继续编辑",
    "放弃修改"
  ),
  "P028": confirmRemoval(
    "删除这张便签？",
    "这张便签无法恢复。用它创建的待办会保留。",
    "删除便签"
  ),
  "P029": confirmRemoval(
    "删除这次匹配记录？",
    "这次匹配的结果无法恢复。原始岗位和用量记录会保留。",
    "删除记录"
  ),
  "P030": confirmRemoval(
    "删除这条机会记录？",
    "这条记录无法恢复。已有的岗位判断和个人经历会保留。",
    "删除机会"
  ),
  "P031": unsavedNotice(
    "改为手工粘贴？",
    "切换后，尚未保存的链接核对草稿会丢失。",
    "继续核对链接",
    "放弃草稿并切换"
  ),
  "P032": removalNotice(
    "移除这个轮次？",
    "移除后无法在本页恢复这一轮，已有的历史记录会保留。",
    "保留轮次",
    "移除轮次"
  ),
  "P033": costNotice(
    "用补充内容更新判断？",
    "补充信息将发给当前 AI，可能计费。更新完成前保留原判断。",
    "返回检查",
    "更新判断"
  ),
  "P034": confirmCurrentAnalysis(),
  "P035": confirmCurrentAnalysis(),
  "P036": confirmCurrentAnalysis(),
  "P037": saveNotice(
    "保存所选岗位？",
    "重复岗位会合并，未勾选的岗位会留在原处。",
    "返回选择",
    "保存所选岗位"
  ),
  "P038": saveNotice(
    "更新简历个人资料？",
    "仅替换勾选的字段。未勾选的字段、其他简历和资料来源保留。",
    "返回核对",
    "更新所选字段"
  ),
  "P041": saveNotice(
    "更新所选引用内容？",
    "勾选的内容将替换为资料中的最新版本。",
    "返回核对",
    "更新所选内容"
  ),
  "P042": unsavedNotice(
    "放弃本轮资料选择？",
    "本次勾选会丢失，简历内容会保留。",
    "继续选择",
    "放弃选择"
  ),
  "P043": saveNotice(
    "清除未确认的初始内容并保存简历？",
    "将清除下列未确认的初始内容。你填写的字段和引用的资料会保留。",
    "返回检查",
    "清除并保存"
  ),
  "P044": saveNotice(
    "先保存当前简历版本？",
    "本次保存不会调用 AI。",
    "继续编辑",
    "保存版本"
  ),
  "P045": saveNotice(
    "将改写放入当前草稿？",
    "将替换选中段落。请核对是否符合真实经历，正式简历仍需另行保存。",
    "保留原文",
    "采用到草稿"
  ),
  "P046": costNotice(
    "生成新的岗位草稿？",
    "岗位和相关真实经历将发给当前 AI，可能计费。生成的内容放入新草稿，已保存的简历版本保留。",
    "暂不生成",
    "生成草稿"
  ),
  "P047": saveNotice(
    "先保存经历再整理？",
    "本次修改会写入经历。发送前请核对资料范围。",
    "继续编辑",
    "保存并整理"
  ),
  "P048": saveNotice(
    "用备份替换经历档案？",
    "备份会覆盖现有档案，两份内容不会合并。要保留现有档案，可先导出。",
    "保留现状",
    "替换档案"
  ),
  "P049": saveNotice(
    "用备份替换经历档案？",
    "备份会覆盖现有档案，两份内容不会合并。要保留现有档案，可先导出。",
    "暂不恢复",
    "替换并恢复"
  ),
  "P050": confirmFactDeletion(),
  "P051": confirmFactDeletion(),
  "P052": removeExperience(
    "移出这段经历？",
    "这段经历及其中的事实会一并移出。已保存的简历版本和投递历史会保留。"
  ),
  "P053": confirmRemoval(
    "移除这项证书或荣誉？",
    "已保存的简历版本会保留。当前资料中的这条记录无法恢复。",
    "移除记录"
  ),
  "P054": confirmRemoval(
    "删除这项证书或荣誉？",
    "已保存的简历版本会保留。",
    "删除记录"
  ),
  "P055": removeSource(
    "移出这个资料来源？",
    ""
  ),
  "P056": removalNotice(
    "清空经历档案？",
    "清空后只能用已有备份恢复。岗位、已保存的简历版本和投递记录会保留。",
    "保留档案",
    "清空档案"
  ),
  "P057": saveAndRefresh(
    "保存并刷新经历详情？",
    "其他表单尚未保存的修改会丢失。"
  ),
  "P058": saveNotice(
    "保存到所选经历？",
    "这条事实将用于后续岗位判断和简历引用。",
    "重新选择",
    "保存到该经历"
  ),
  "P059": removalNotice(
    "删除这个岗位工作区？",
    "该岗位、岗位判断和当前简历将一起删除，个人经历会保留。",
    "保留岗位",
    "删除岗位工作区"
  ),
  "P060": removalNotice(
    "永久删除这段经历？",
    "这段经历及其事实和技能依据将无法恢复，相关岗位判断需要重新核对。",
    "保留经历",
    "永久删除"
  ),
  "P061": removalNotice(
    "永久删除事实档案？",
    "清空后，经历、事实、技能和当前简历都无法恢复。申请历史、日程、便签和历史简历保留，岗位分析需要重新检查。",
    "保留档案",
    "永久删除档案"
  ),
  "P062": removalNotice(
    "删除这份简历来源？",
    "从这份来源整理的事实会移出，你手动补充的事实保留。本页不能恢复原来源。",
    "保留来源",
    "删除来源"
  ),
  "P063": startOrganization(
    "发送原始材料进行整理？",
    "材料将发给当前 AI，可能计费；结果核对前不写入现有经历。"
  ),
  "P064": removalNotice(
    "撤销这次新增事实？",
    "其他编辑和历史归档会保留。",
    "保留事实",
    "撤销写入"
  ),
  "P065": saveNotice(
    "保存当前简历后切换？",
    "保存成功后会打开所选版本。",
    "继续编辑",
    "保存后切换"
  ),
  "P066": unsavedNotice(
    "放弃选材并核对引用？",
    "尚未加入简历的勾选会丢失，当前简历会保留。",
    "继续选材",
    "放弃并核对引用"
  ),
  "P067": unsavedNotice(
    "放弃这次选材？",
    "当前简历内容会保留。",
    "继续选材",
    "放弃选择"
  ),
  "P068": removalNotice(
    "移除简历内容？",
    "只从当前简历移除。其他简历和共享资料会保留。",
    "保留内容",
    "移除内容"
  ),
  "P069": unsavedNotice(
    "放弃右侧修改并重新分析？",
    "右侧未保存的修改会被替换。发送材料及费用仍需另行确认。",
    "返回检查",
    "放弃修改并重新分析"
  ),
  "P070": unsavedNotice(
    "恢复右侧原文？",
    "右侧未保存的改写会丢失。母版和已保存的简历会保留。",
    "保留改写",
    "恢复原文"
  ),
  "P071": unsavedNotice(
    "离开前保存为岗位版？",
    "放弃会丢失右侧未保存的修改，原简历会保留。",
    "继续编辑",
    "保存岗位版后离开",
    "放弃并离开"
  ),
  "P072": saveNotice(
    "{操作}个人头像？",
    "",
    "保留原头像",
    "{操作}头像"
  ),
  "P073": saveNotice(
    "更新已保存的方向？",
    "本次探索结果将替换原结果，原有备注会保留。",
    "保留原方向",
    "更新方向"
  ),
  "P074": removalNotice(
    "移除这个方向？",
    "已保存的岗位和个人经历保留。",
    "保留方向",
    "移除方向"
  ),
  "P075": unsavedNotice(
    "放弃岗位草稿并切换方向？",
    "",
    "继续填写",
    "放弃草稿并切换"
  ),
  "P076": removalNotice(
    "清除本次分析？",
    "将清除本次材料输入、岗位描述、补充信息和结果。「我的经历」和已保存的简历保留。",
    "保留分析",
    "清除分析"
  ),
  "P077": keepOrDiscardInput(
    "关闭前保留本次输入？",
    "保留后可以在本页接着填写。刷新或离开可能丢失未提交内容。"
  ),
  "P078": keepInput(
    "关闭并保留来源输入？",
    "可在本页接着填写。刷新或离开可能丢失未提交内容。"
  ),
  "P079": saveNotice(
    "更新本轮安排时间？",
    "岗位进度和关联日程将一起采用邮件中的新时间。",
    "保留原时间",
    "更新本轮时间"
  ),
  "P080": confirmRemoval(
    "删除这项自动化任务？",
    "任务和运行计划无法恢复。已有运行记录、邮件、岗位和日程会保留。",
    "删除任务"
  ),
  "P082": confirmRemoval(
    "清理所有已错过的运行记录？",
    "将清理所有页面和筛选范围中的已错过记录，无法撤销。任务计划和其他状态的记录保留。",
    "清理记录"
  ),
  "P083": costNotice(
    "现在运行这个 AI 任务？",
    "使用当前模型汇总岗位，可能产生费用。",
    "暂不运行",
    "运行一次"
  ),
  "P084": confirmRemoval(
    "删除这条运行记录？",
    "这条记录无法恢复。任务设置和其他运行记录都会保留。",
    "删除记录"
  ),
  "P085": saveEdits("保存 AI 配置修改？"),
  "P086": saveEdits("保存投递信息与备注？"),
  "P087": saveEdits(
    "保存下一步安排？",
    "保存当前行动和时间；放弃只丢弃本次安排编辑。"
  ),
  "P088": saveEdits(
    "保存投递事项？",
    "保存新建或修改的事项；放弃则保留已有投递进展。"
  ),
  "P089": saveEdits(
    "保存结束跟进设置？",
    "保存后记录本次结束原因；放弃则不采用本次更改。"
  ),
  "P090": saveEdits(
    "保存经历册修改？",
    "放弃会恢复上次保存的经历内容。"
  ),
  "P091": saveEdits(
    "保存待整理草稿？",
    "草稿供下次接着整理。保存草稿不会调用 AI 或加入我的经历。"
  ),
  "P092": saveEdits(
    "保存简历内经历与教育？",
    "保存到当前简历草稿；放弃恢复窗口打开前内容，共享经历资料不变。"
  ),
  "P093": saveEdits("保存经历信息？"),
  "P094": saveEdits(
    "保存事实记录？",
    "保存当前事实的编辑；放弃保留原记录。"
  ),
  "P095": saveEdits(
    "保存证书与荣誉？",
    "保存当前证书或荣誉的修改；放弃保留原记录。"
  ),
  "P096": saveEdits(
    "保存原文来源？",
    "保存本次原文来源修改；放弃保留已存内容。"
  ),
  "P097": saveEdits(
    "保存待确认整理草稿？",
    "保存后可继续核对。写入我的经历仍需确认。"
  ),
  "P098": saveEdits(
    "保存整理草稿？",
    "保存草稿后返回导入；不调用 AI、不写入经历。放弃会丢失本轮编辑。"
  ),
  "P099": saveEdits("保存个人资料？"),
  "P100": saveEdits("保存岗位表单？"),
  "P101": discardEdits(
    "放弃提取文字修改？",
    "尚未确认的文字会丢失，已保存的简历会保留。"
  ),
  "P102": saveEdits("保存日程安排？"),
  "P103": saveEdits("保存岗位进度？"),
  "P104": saveEdits("保存简历关联？"),
  "P105": saveEdits("保存投递记录修改？"),
  "P106": saveEdits("保存岗位信息？"),
  "P107": saveEdits("保存本轮日程？"),
  "P108": saveEdits("保存下一步行动？"),
  "P109": saveEdits("保存便签待办？"),
  "P110": saveEdits("保存新日程？"),
  "P111": discardEdits(
    "放弃岗位原文核对？",
    "尚未确认的岗位描述会丢失。"
  ),
  "P112": saveEdits(
    "保存邮件岗位关联？",
    "放弃会保留这封邮件原有的岗位关联。"
  ),
  "P113": saveEdits("保存邮件安排？"),
  "P114": saveEdits("保存经历详情？"),
  "P115": saveEdits("保存相关经历补充？"),
  "P116": saveEdits("保存个人资料修改？"),
  "P117": saveEdits("保存简历来源修改？"),
  "P118": saveEdits("保存导入核对内容？"),
  "P119": discardEdits(
    "放弃探索条件修改？",
    "将恢复打开窗口时的探索条件。"
  ),
  "P120": saveEdits(
    "保存方向备注？",
    "保存会更新方向备注。放弃本次修改后，原有的方向备注保留。"
  ),
  "P121": discardEdits(
    "放弃岗位验证草稿？",
    "尚未确认的岗位文字会丢失。"
  ),
  "P122": saveEdits("保存当前岗位资料？"),
  "P123": unsavedNotice(
    "放弃提取文字修改？",
    "尚未确认的简历文字会丢失。",
    "继续核对",
    "放弃并关闭"
  ),
  "P124": discardEdits(
    "放弃本次邮箱连接设置？",
    "已保存的其他邮箱会保留。"
  ),
  "P125": saveEdits("保存任务设置？"),
  "P126": saveEdits(
    "保存粘贴邮件内容？",
    "保存后，这封邮件会加入本地记录。"
  ),
  "P127": saveNotice(
    "覆盖目标简历？",
    "目标简历的内容和样式将被替换。其他简历、历史归档和投递快照会保留。",
    "保留原稿",
    "覆盖简历"
  ),
  "P128": unsavedNotice(
    "保存当前简历后继续？",
    "放弃会丢失当前简历未保存的修改。",
    "继续编辑",
    "保存后继续",
    "放弃并继续"
  ),
  "P129": confirmRemoval(
    "删除这份简历？",
    "简历和未保存的修改无法恢复。历史归档和投递快照会保留。",
    "删除简历"
  ),
  "P130": removalNotice(
    "断开邮箱连接？",
    "将移除本机连接凭据并停止同步。缓存邮件、关联岗位和日程保留。",
    "保持连接",
    "断开连接"
  ),
  "P131": removalNotice(
    "断开并清除缓存？",
    "将停止同步，并删除本机连接凭据和此邮箱的缓存。原邮箱邮件、关联岗位和日程保留。",
    "保持连接",
    "断开并清除"
  ),
  "P132": saveNotice(
    "恢复工作台备份？",
    "备份将替换本机资料，两份资料不会合并。请先备份要保留的内容。恢复后会重启，密钥不会导入，部分服务需重新配置。",
    "保留现状",
    "替换并恢复"
  ),
  "P133": costNotice(
    "确认发送这些分析材料？",
    "所列简历、职位描述和补充信息将发给当前 AI，可能计费；不写入经历档案。",
    "返回修改",
    "确认开始分析"
  ),
  "P134": costNotice(
    "确认本次初筛",
    "发送：核对过的请求计划。\n费用：可能计费；预算不是扣费上限。\n撤回：只阻止后续，已发请求无法撤回。",
    "取消",
    "开始初筛"
  ),
  "P135": costNotice(
    "认可本次费用估算依据？",
    "先核对价格、规则和方法。本次不发送资料；重启后需重新核验。",
    "返回核对",
    "认可本次依据"
  ),
  "P136": keepInput(
    "关闭并保留来源填写？",
    "可在本页接着填写。刷新或离开可能丢失未提交内容。"
  ),
  "P137": saveEdits("保存岗位补充信息？"),
  "P138": keepOrDiscardInput(
    "关闭前保留新岗位输入？",
    "保留后可在本页接着填写。刷新或离开可能丢失未提交内容。"
  ),
  "P139": saveEdits(
    "保存采集设置？",
    "保存采用本次采集设置；放弃恢复进入窗口前的设置。"
  ),
  "P140": saveEdits("保存新经历？"),
  "P141": saveEdits("保存技能与工具？"),
  "P142": saveEdits("保存新证书或荣誉？"),
  "P143": saveEdits("保存待核对信息？"),
  "P145": discardEdits("放弃新任务的修改？"),
  "P144": unsavedNotice(
    "放弃未提交的补充回答？",
    "这次输入和选择会丢失，已有判断和已保存的资料会保留。发送仍需另行确认。",
    "继续填写",
    "放弃并关闭"
  )
};
const fill=(text,values)=>text.replace(/\{([^{}]+)\}/g,(_,key)=>String(values[key]??''));
export function dialogCopy(id,values={}){let c=DIALOG_COPY[id];if(!c)return null;

 if(values.analysisWording && id==='P004')c={...c,title:"允许 AI 使用哪些资料？",message:"调用 AI 可能计费。"};
 if(values.analysisWording && id==='P026')c={...c,title:"将材料发给 AI 整理？",message:"本次材料和回答将发给当前 AI，可能计费。确认保存后才会加入经历。"};
 const context=(values.context??[]).filter(row=>row[1]!==undefined&&row[1]!==null&&row[1]!=='').map(([label,value])=>label+'：'+String(value));return {...c,title:fill(c.title,values),buttons:c.buttons.map(label=>fill(label,values)),message:[fill(c.message,values),...context].filter(Boolean).join('\n\n')};}
