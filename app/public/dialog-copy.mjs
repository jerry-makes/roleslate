// @ts-check
// User-reviewed copy candidates, selected per scene. Only presentation; callers own consent and mutations.
/**
 * @typedef {{title: string, message: string, buttons: string[], kind: 'delete'|'save'|'unsaved'|'fee'}} DialogEntry
 * @typedef {Record<string, unknown> & {context?: ReadonlyArray<readonly [string, unknown]>, analysisWording?: boolean}} DialogValues
 */
/** @type {Record<string, DialogEntry>} */
export const DIALOG_COPY = {
  "P001": {
    "title": "删除对话「{名称}」？",
    "message": "聊天记录无法恢复。已导出的文件仍在原文件夹。",
    "buttons": [
      "取消",
      "删除对话"
    ],
    "kind": "delete"
  },
  "P002": {
    "title": "发送这条问题？",
    "message": "问题及本次查询涉及的求职资料将发给当前 AI，可能计费。资料修改仍需另行确认。",
    "buttons": [
      "暂不发送",
      "确认发送"
    ],
    "kind": "fee"
  },
  "P003": {
    "title": "发送给伴随助理？",
    "message": "当前 AI 将收到问题、对话及工具查询涉及的求职资料，可能计费；资料修改另行确认。",
    "buttons": [
      "暂不发送",
      "确认发送"
    ],
    "kind": "fee"
  },
  "P004": {
    "title": "本次发送范围",
    "message": "费用：调用可能计费。",
    "buttons": [
      "取消",
      "确认发送"
    ],
    "kind": "fee"
  },
  "P005": {
    "title": "删除这个模型？",
    "message": "模型配置无法恢复。共享连接和用量记录会保留，未被其他模型使用的独立密钥会一起删除。",
    "buttons": [
      "取消",
      "删除模型"
    ],
    "kind": "delete"
  },
  "P006": {
    "title": "删除这项推理强度？",
    "message": "如果正在使用这项强度，需要重新选择。其他强度、连接和用量记录会保留。",
    "buttons": [
      "取消",
      "删除强度"
    ],
    "kind": "delete"
  },
  "P007": {
    "title": "放弃连接修改并编辑模型？",
    "message": "已保存的连接会保留，本次未保存的修改会丢失。",
    "buttons": [
      "继续编辑连接",
      "放弃并编辑模型"
    ],
    "kind": "unsaved"
  },
  "P008": {
    "title": "删除服务连接？",
    "message": "连接及本机保存的 API Key 将一并删除。业务资料和用量记录会保留。",
    "buttons": [
      "取消",
      "删除连接"
    ],
    "kind": "delete"
  },
  "P009": {
    "title": "接入已有 AI 配置？",
    "message": "主配置将沿用原密钥。这一步不会测试连接或调用 AI。",
    "buttons": [
      "暂不接入",
      "接入主配置"
    ],
    "kind": "save"
  },
  "P010": {
    "title": "替换当前材料？",
    "message": "将替换本次输入，已保存的简历会保留。",
    "buttons": [
      "保留当前输入",
      "替换文本"
    ],
    "kind": "save"
  },
  "P011": {
    "title": "删除投递事项？",
    "message": "岗位、简历和其他投递进展保留。",
    "buttons": [
      "取消",
      "删除事项"
    ],
    "kind": "delete"
  },
  "P012": {
    "title": "删除这项日程？",
    "message": "这项日程无法恢复。关联岗位、申请记录和随心贴会保留。",
    "buttons": [
      "取消",
      "删除日程"
    ],
    "kind": "delete"
  },
  "P013": {
    "title": "删除这项日程？",
    "message": "这项日程无法恢复。岗位、申请历史和随心贴会保留。",
    "buttons": [
      "取消",
      "删除日程"
    ],
    "kind": "delete"
  },
  "P014": {
    "title": "保存并刷新岗位详情？",
    "message": "其他表单尚未保存的修改会丢失。",
    "buttons": [
      "继续编辑",
      "保存并刷新"
    ],
    "kind": "unsaved"
  },
  "P015": {
    "title": "移出我的岗位？",
    "message": "投递记录、简历、邮件关联和日程都会保留。",
    "buttons": [
      "继续跟进",
      "移出岗位"
    ],
    "kind": "delete"
  },
  "P016": {
    "title": "切换前保存修改？",
    "message": "放弃会丢失这次未保存的修改。",
    "buttons": [
      "继续编辑",
      "保存后切换",
      "放弃并切换"
    ],
    "kind": "unsaved"
  },
  "P017": {
    "title": "保存岗位准备记录？",
    "message": "将按当前职位描述建立准备记录。这一步不会开始分析或投递。",
    "buttons": [
      "暂不保存",
      "保存记录"
    ],
    "kind": "save"
  },
  "P018": {
    "title": "删除这条{对象}？",
    "message": "这条记录无法恢复。岗位和其他关联资料会保留。",
    "buttons": [
      "保留{对象}",
      "删除{对象}"
    ],
    "kind": "delete"
  },
  "P019": {
    "title": "开始分析？",
    "message": "本次材料、岗位描述和补充信息会发给当前 AI，可能计费。材料不会写入「我的经历」。",
    "buttons": [
      "返回",
      "开始分析"
    ],
    "kind": "fee"
  },
  "P020": {
    "title": "删除这份模型密钥？",
    "message": "使用这把密钥的模型需要重新配置。经历、岗位和历史使用记录保留。",
    "buttons": [
      "保留密钥",
      "删除密钥"
    ],
    "kind": "delete"
  },
  "P021": {
    "title": "删除这份模型密钥？",
    "message": "使用这把密钥的模型需要重新配置。经历、岗位和历史使用记录保留。",
    "buttons": [
      "保留密钥",
      "删除密钥"
    ],
    "kind": "delete"
  },
  "P022": {
    "title": "停用并移出这个来源？",
    "message": "可以从已删除来源恢复。已获取的岗位和关联资料会保留。",
    "buttons": [
      "保留来源",
      "移出来源"
    ],
    "kind": "delete"
  },
  "P023": {
    "title": "删除这条{对象}？",
    "message": "这条记录无法恢复。整段经历和其他记录保留。",
    "buttons": [
      "保留{对象}",
      "删除{对象}"
    ],
    "kind": "delete"
  },
  "P024": {
    "title": "移出这段经历？",
    "message": "已引用这段经历的简历、历史版本和投递快照会保留。",
    "buttons": [
      "保留经历",
      "移出经历"
    ],
    "kind": "delete"
  },
  "P025": {
    "title": "撤销这次加入？",
    "message": "只撤销本次新增内容。如果后来改过，会先检查是否冲突。",
    "buttons": [
      "保留资料",
      "撤销此次加入"
    ],
    "kind": "delete"
  },
  "P026": {
    "title": "发送材料进行整理？",
    "message": "本轮材料和补充回答将发给当前 AI，可能计费；写入经历前仍需核对。",
    "buttons": [
      "返回核对",
      "开始整理"
    ],
    "kind": "fee"
  },
  "P027": {
    "title": "放弃便签修改？",
    "message": "便签将恢复到上次保存的内容。",
    "buttons": [
      "继续编辑",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P028": {
    "title": "删除这张便签？",
    "message": "这张便签无法恢复。用它创建的待办会保留。",
    "buttons": [
      "取消",
      "删除便签"
    ],
    "kind": "delete"
  },
  "P029": {
    "title": "删除这次匹配记录？",
    "message": "这次匹配的结果无法恢复。原始岗位和用量记录会保留。",
    "buttons": [
      "取消",
      "删除记录"
    ],
    "kind": "delete"
  },
  "P030": {
    "title": "删除这条机会记录？",
    "message": "这条记录无法恢复。已有的岗位判断和个人经历会保留。",
    "buttons": [
      "取消",
      "删除机会"
    ],
    "kind": "delete"
  },
  "P031": {
    "title": "改为手工粘贴？",
    "message": "切换后，尚未保存的链接核对草稿会丢失。",
    "buttons": [
      "继续核对链接",
      "放弃草稿并切换"
    ],
    "kind": "unsaved"
  },
  "P032": {
    "title": "移除这个轮次？",
    "message": "移除后无法在本页恢复这一轮，已有的历史记录会保留。",
    "buttons": [
      "保留轮次",
      "移除轮次"
    ],
    "kind": "delete"
  },
  "P033": {
    "title": "用补充内容更新判断？",
    "message": "补充信息将发给当前 AI，可能计费。更新完成前保留原判断。",
    "buttons": [
      "返回检查",
      "更新判断"
    ],
    "kind": "fee"
  },
  "P034": {
    "title": "分析当前岗位？",
    "message": "职位描述和相关真实经历将发给当前 AI，可能计费。可能涉及多次调用；价格未知，不设置单次费用上限。",
    "buttons": [
      "返回核对",
      "开始分析"
    ],
    "kind": "fee"
  },
  "P035": {
    "title": "分析当前岗位？",
    "message": "职位描述和相关真实经历将发给当前 AI，可能计费。可能涉及多次调用；价格未知，不设置单次费用上限。",
    "buttons": [
      "返回核对",
      "开始分析"
    ],
    "kind": "fee"
  },
  "P036": {
    "title": "分析当前岗位？",
    "message": "职位描述和相关真实经历将发给当前 AI，可能计费。可能涉及多次调用；价格未知，不设置单次费用上限。",
    "buttons": [
      "返回核对",
      "开始分析"
    ],
    "kind": "fee"
  },
  "P037": {
    "title": "保存所选岗位？",
    "message": "重复岗位会合并，未勾选的岗位会留在原处。",
    "buttons": [
      "返回选择",
      "保存所选岗位"
    ],
    "kind": "save"
  },
  "P038": {
    "title": "更新简历个人资料？",
    "message": "仅替换勾选的字段。未勾选的字段、其他简历和资料来源保留。",
    "buttons": [
      "返回核对",
      "更新所选字段"
    ],
    "kind": "save"
  },
  "P041": {
    "title": "更新所选引用内容？",
    "message": "勾选的内容将替换为资料中的最新版本。",
    "buttons": [
      "返回核对",
      "更新所选内容"
    ],
    "kind": "save"
  },
  "P042": {
    "title": "放弃本轮资料选择？",
    "message": "本次勾选会丢失，简历内容会保留。",
    "buttons": [
      "继续选择",
      "放弃选择"
    ],
    "kind": "unsaved"
  },
  "P043": {
    "title": "清除未确认的初始内容并保存简历？",
    "message": "将清除下列未确认的初始内容。你填写的字段和引用的资料会保留。",
    "buttons": [
      "返回检查",
      "清除并保存"
    ],
    "kind": "save"
  },
  "P044": {
    "title": "先保存当前简历版本？",
    "message": "本次保存不会调用 AI。",
    "buttons": [
      "继续编辑",
      "保存版本"
    ],
    "kind": "save"
  },
  "P045": {
    "title": "将改写放入当前草稿？",
    "message": "将替换选中段落。请核对是否符合真实经历，正式简历仍需另行保存。",
    "buttons": [
      "保留原文",
      "采用到草稿"
    ],
    "kind": "save"
  },
  "P046": {
    "title": "生成新的岗位草稿？",
    "message": "岗位和相关真实经历将发给当前 AI，可能计费。生成的内容放入新草稿，已保存的简历版本保留。",
    "buttons": [
      "暂不生成",
      "生成草稿"
    ],
    "kind": "fee"
  },
  "P047": {
    "title": "先保存经历再整理？",
    "message": "本次修改会写入经历。发送前请核对资料范围。",
    "buttons": [
      "继续编辑",
      "保存并整理"
    ],
    "kind": "save"
  },
  "P048": {
    "title": "用备份替换经历档案？",
    "message": "备份会覆盖现有档案，两份内容不会合并。要保留现有档案，可先导出。",
    "buttons": [
      "保留现状",
      "替换档案"
    ],
    "kind": "save"
  },
  "P049": {
    "title": "用备份替换经历档案？",
    "message": "备份会覆盖现有档案，两份内容不会合并。要保留现有档案，可先导出。",
    "buttons": [
      "暂不恢复",
      "替换并恢复"
    ],
    "kind": "save"
  },
  "P050": {
    "title": "删除这条事实？",
    "message": "这条事实无法恢复，经历会保留。用过它的岗位判断可能需要重新核对。",
    "buttons": [
      "保留事实",
      "删除事实"
    ],
    "kind": "delete"
  },
  "P051": {
    "title": "删除这条事实？",
    "message": "这条事实无法恢复，经历会保留。用过它的岗位判断可能需要重新核对。",
    "buttons": [
      "保留事实",
      "删除事实"
    ],
    "kind": "delete"
  },
  "P052": {
    "title": "移出这段经历？",
    "message": "这段经历及其中的事实会一并移出。已保存的简历版本和投递历史会保留。",
    "buttons": [
      "保留经历",
      "移出经历"
    ],
    "kind": "delete"
  },
  "P053": {
    "title": "移除这项证书或荣誉？",
    "message": "已保存的简历版本会保留。当前资料中的这条记录无法恢复。",
    "buttons": [
      "取消",
      "移除记录"
    ],
    "kind": "delete"
  },
  "P054": {
    "title": "删除这项证书或荣誉？",
    "message": "已保存的简历版本会保留。",
    "buttons": [
      "取消",
      "删除记录"
    ],
    "kind": "delete"
  },
  "P055": {
    "title": "移出这个资料来源？",
    "message": "",
    "buttons": [
      "保留来源",
      "移出来源"
    ],
    "kind": "delete"
  },
  "P056": {
    "title": "清空经历档案？",
    "message": "清空后只能用已有备份恢复。岗位、已保存的简历版本和投递记录会保留。",
    "buttons": [
      "保留档案",
      "清空档案"
    ],
    "kind": "delete"
  },
  "P057": {
    "title": "保存并刷新经历详情？",
    "message": "其他表单尚未保存的修改会丢失。",
    "buttons": [
      "继续编辑",
      "保存并刷新"
    ],
    "kind": "unsaved"
  },
  "P058": {
    "title": "保存到所选经历？",
    "message": "这条事实将用于后续岗位判断和简历引用。",
    "buttons": [
      "重新选择",
      "保存到该经历"
    ],
    "kind": "save"
  },
  "P059": {
    "title": "删除这个岗位工作区？",
    "message": "该岗位、岗位判断和当前简历将一起删除，个人经历会保留。",
    "buttons": [
      "保留岗位",
      "删除岗位工作区"
    ],
    "kind": "delete"
  },
  "P060": {
    "title": "永久删除这段经历？",
    "message": "这段经历及其事实和技能依据将无法恢复，相关岗位判断需要重新核对。",
    "buttons": [
      "保留经历",
      "永久删除"
    ],
    "kind": "delete"
  },
  "P061": {
    "title": "永久删除事实档案？",
    "message": "清空后，经历、事实、技能和当前简历都无法恢复。申请历史、日程、便签和历史简历保留，岗位分析需要重新检查。",
    "buttons": [
      "保留档案",
      "永久删除档案"
    ],
    "kind": "delete"
  },
  "P062": {
    "title": "删除这份简历来源？",
    "message": "从这份来源整理的事实会移出，你手动补充的事实保留。本页不能恢复原来源。",
    "buttons": [
      "保留来源",
      "删除来源"
    ],
    "kind": "delete"
  },
  "P063": {
    "title": "发送原始材料进行整理？",
    "message": "材料将发给当前 AI，可能计费；结果核对前不写入现有经历。",
    "buttons": [
      "返回核对",
      "开始整理"
    ],
    "kind": "fee"
  },
  "P064": {
    "title": "撤销这次新增事实？",
    "message": "其他编辑和历史归档会保留。",
    "buttons": [
      "保留事实",
      "撤销写入"
    ],
    "kind": "delete"
  },
  "P065": {
    "title": "保存当前简历后切换？",
    "message": "保存成功后会打开所选版本。",
    "buttons": [
      "继续编辑",
      "保存后切换"
    ],
    "kind": "save"
  },
  "P066": {
    "title": "放弃选材并核对引用？",
    "message": "尚未加入简历的勾选会丢失，当前简历会保留。",
    "buttons": [
      "继续选材",
      "放弃并核对引用"
    ],
    "kind": "unsaved"
  },
  "P067": {
    "title": "放弃这次选材？",
    "message": "当前简历内容会保留。",
    "buttons": [
      "继续选材",
      "放弃选择"
    ],
    "kind": "unsaved"
  },
  "P068": {
    "title": "移除简历内容？",
    "message": "只从当前简历移除。其他简历和共享资料会保留。",
    "buttons": [
      "保留内容",
      "移除内容"
    ],
    "kind": "delete"
  },
  "P069": {
    "title": "放弃右侧修改并重新分析？",
    "message": "右侧未保存的修改会被替换。发送材料及费用仍需另行确认。",
    "buttons": [
      "返回检查",
      "放弃修改并重新分析"
    ],
    "kind": "unsaved"
  },
  "P070": {
    "title": "恢复右侧原文？",
    "message": "右侧未保存的改写会丢失。母版和已保存的简历会保留。",
    "buttons": [
      "保留改写",
      "恢复原文"
    ],
    "kind": "unsaved"
  },
  "P071": {
    "title": "离开前保存为岗位版？",
    "message": "放弃会丢失右侧未保存的修改，原简历会保留。",
    "buttons": [
      "继续编辑",
      "保存岗位版后离开",
      "放弃并离开"
    ],
    "kind": "unsaved"
  },
  "P072": {
    "title": "{操作}个人头像？",
    "message": "",
    "buttons": [
      "保留原头像",
      "{操作}头像"
    ],
    "kind": "save"
  },
  "P073": {
    "title": "更新已保存的方向？",
    "message": "本次探索结果将替换原结果，原有备注会保留。",
    "buttons": [
      "保留原方向",
      "更新方向"
    ],
    "kind": "save"
  },
  "P074": {
    "title": "移除这个方向？",
    "message": "已保存的岗位和个人经历保留。",
    "buttons": [
      "保留方向",
      "移除方向"
    ],
    "kind": "delete"
  },
  "P075": {
    "title": "放弃岗位草稿并切换方向？",
    "message": "",
    "buttons": [
      "继续填写",
      "放弃草稿并切换"
    ],
    "kind": "unsaved"
  },
  "P076": {
    "title": "清除本次分析？",
    "message": "将清除本次材料输入、岗位描述、补充信息和结果。「我的经历」和已保存的简历保留。",
    "buttons": [
      "保留分析",
      "清除分析"
    ],
    "kind": "delete"
  },
  "P077": {
    "title": "关闭前保留本次输入？",
    "message": "保留后可以在本页接着填写。刷新或离开可能丢失未提交内容。",
    "buttons": [
      "继续填写",
      "关闭并保留",
      "放弃输入"
    ],
    "kind": "unsaved"
  },
  "P078": {
    "title": "关闭并保留来源输入？",
    "message": "可在本页接着填写。刷新或离开可能丢失未提交内容。",
    "buttons": [
      "继续填写",
      "关闭并保留"
    ],
    "kind": "unsaved"
  },
  "P079": {
    "title": "更新本轮安排时间？",
    "message": "岗位进度和关联日程将一起采用邮件中的新时间。",
    "buttons": [
      "保留原时间",
      "更新本轮时间"
    ],
    "kind": "save"
  },
  "P080": {
    "title": "删除这项自动化任务？",
    "message": "任务和运行计划无法恢复。已有运行记录、邮件、岗位和日程会保留。",
    "buttons": [
      "取消",
      "删除任务"
    ],
    "kind": "delete"
  },

  "P082": {
    "title": "清理所有已错过的运行记录？",
    "message": "将清理所有页面和筛选范围中的已错过记录，无法撤销。任务计划和其他状态的记录保留。",
    "buttons": [
      "取消",
      "清理记录"
    ],
    "kind": "delete"
  },
  "P083": {
    "title": "现在运行这个 AI 任务？",
    "message": "使用当前模型汇总岗位，可能产生费用。",
    "buttons": [
      "暂不运行",
      "运行一次"
    ],
    "kind": "fee"
  },
  "P084": {
    "title": "删除这条运行记录？",
    "message": "这条记录无法恢复。任务设置和其他运行记录都会保留。",
    "buttons": [
      "取消",
      "删除记录"
    ],
    "kind": "delete"
  },
  "P085": {
    "title": "保存 AI 配置修改？",
    "message": "",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P086": {
    "title": "保存投递信息与备注？",
    "message": "",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P087": {
    "title": "保存下一步安排？",
    "message": "保存当前行动和时间；放弃只丢弃本次安排编辑。",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P088": {
    "title": "保存投递事项？",
    "message": "保存新建或修改的事项；放弃则保留已有投递进展。",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P089": {
    "title": "保存结束跟进设置？",
    "message": "保存后记录本次结束原因；放弃则不采用本次更改。",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P090": {
    "title": "保存经历册修改？",
    "message": "放弃会恢复上次保存的经历内容。",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P091": {
    "title": "保存待整理草稿？",
    "message": "草稿供下次接着整理。保存草稿不会调用 AI 或加入我的经历。",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P092": {
    "title": "保存简历内经历与教育？",
    "message": "保存到当前简历草稿；放弃恢复窗口打开前内容，共享经历资料不变。",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P093": {
    "title": "保存经历信息？",
    "message": "",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P094": {
    "title": "保存事实记录？",
    "message": "保存当前事实的编辑；放弃保留原记录。",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P095": {
    "title": "保存证书与荣誉？",
    "message": "保存当前证书或荣誉的修改；放弃保留原记录。",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P096": {
    "title": "保存原文来源？",
    "message": "保存本次原文来源修改；放弃保留已存内容。",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P097": {
    "title": "保存待确认整理草稿？",
    "message": "保存后可继续核对。写入我的经历仍需确认。",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P098": {
    "title": "保存整理草稿？",
    "message": "保存草稿后返回导入；不调用 AI、不写入经历。放弃会丢失本轮编辑。",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P099": {
    "title": "保存个人资料？",
    "message": "",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P100": {
    "title": "保存岗位表单？",
    "message": "",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P101": {
    "title": "放弃提取文字修改？",
    "message": "尚未确认的文字会丢失，已保存的简历会保留。",
    "buttons": [
      "继续编辑",
      "放弃并关闭"
    ],
    "kind": "unsaved"
  },
  "P102": {
    "title": "保存日程安排？",
    "message": "",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P103": {
    "title": "保存岗位进度？",
    "message": "",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P104": {
    "title": "保存简历关联？",
    "message": "",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P105": {
    "title": "保存投递记录修改？",
    "message": "",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P106": {
    "title": "保存岗位信息？",
    "message": "",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P107": {
    "title": "保存本轮日程？",
    "message": "",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P108": {
    "title": "保存下一步行动？",
    "message": "",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P109": {
    "title": "保存便签待办？",
    "message": "",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P110": {
    "title": "保存新日程？",
    "message": "",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P111": {
    "title": "放弃岗位原文核对？",
    "message": "尚未确认的岗位描述会丢失。",
    "buttons": [
      "继续编辑",
      "放弃并关闭"
    ],
    "kind": "unsaved"
  },
  "P112": {
    "title": "保存邮件岗位关联？",
    "message": "放弃会保留这封邮件原有的岗位关联。",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P113": {
    "title": "保存邮件安排？",
    "message": "",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P114": {
    "title": "保存经历详情？",
    "message": "",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P115": {
    "title": "保存相关经历补充？",
    "message": "",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P116": {
    "title": "保存个人资料修改？",
    "message": "",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P117": {
    "title": "保存简历来源修改？",
    "message": "",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P118": {
    "title": "保存导入核对内容？",
    "message": "",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P119": {
    "title": "放弃探索条件修改？",
    "message": "将恢复打开窗口时的探索条件。",
    "buttons": [
      "继续编辑",
      "放弃并关闭"
    ],
    "kind": "unsaved"
  },
  "P120": {
    "title": "保存方向备注？",
    "message": "保存会更新方向备注。放弃本次修改后，原有的方向备注保留。",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P121": {
    "title": "放弃岗位验证草稿？",
    "message": "尚未确认的岗位文字会丢失。",
    "buttons": [
      "继续编辑",
      "放弃并关闭"
    ],
    "kind": "unsaved"
  },
  "P122": {
    "title": "保存当前岗位资料？",
    "message": "",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P123": {
    "title": "放弃提取文字修改？",
    "message": "尚未确认的简历文字会丢失。",
    "buttons": [
      "继续核对",
      "放弃并关闭"
    ],
    "kind": "unsaved"
  },
  "P124": {
    "title": "放弃本次邮箱连接设置？",
    "message": "已保存的其他邮箱会保留。",
    "buttons": [
      "继续编辑",
      "放弃并关闭"
    ],
    "kind": "unsaved"
  },
  "P125": {
    "title": "保存任务设置？",
    "message": "",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P126": {
    "title": "保存粘贴邮件内容？",
    "message": "保存后，这封邮件会加入本地记录。",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P127": {
    "title": "覆盖目标简历？",
    "message": "目标简历的内容和样式将被替换。其他简历、历史归档和投递快照会保留。",
    "buttons": [
      "保留原稿",
      "覆盖简历"
    ],
    "kind": "save"
  },
  "P128": {
    "title": "保存当前简历后继续？",
    "message": "放弃会丢失当前简历未保存的修改。",
    "buttons": [
      "继续编辑",
      "保存后继续",
      "放弃并继续"
    ],
    "kind": "unsaved"
  },
  "P129": {
    "title": "删除这份简历？",
    "message": "简历和未保存的修改无法恢复。历史归档和投递快照会保留。",
    "buttons": [
      "取消",
      "删除简历"
    ],
    "kind": "delete"
  },
  "P130": {
    "title": "断开邮箱连接？",
    "message": "将移除本机连接凭据并停止同步。缓存邮件、关联岗位和日程保留。",
    "buttons": [
      "保持连接",
      "断开连接"
    ],
    "kind": "delete"
  },
  "P131": {
    "title": "断开并清除缓存？",
    "message": "将停止同步，并删除本机连接凭据和此邮箱的缓存。原邮箱邮件、关联岗位和日程保留。",
    "buttons": [
      "保持连接",
      "断开并清除"
    ],
    "kind": "delete"
  },
  "P132": {
    "title": "恢复工作台备份？",
    "message": "备份将替换本机资料，两份资料不会合并。请先备份要保留的内容。恢复后会重启，密钥不会导入，部分服务需重新配置。",
    "buttons": [
      "保留现状",
      "替换并恢复"
    ],
    "kind": "save"
  },
  "P133": {
    "title": "确认发送这些分析材料？",
    "message": "所列简历、职位描述和补充信息将发给当前 AI，可能计费；不写入经历档案。",
    "buttons": [
      "返回修改",
      "确认开始分析"
    ],
    "kind": "fee"
  },
  "P134": {
    "title": "确认本次初筛",
    "message": "发送：核对过的请求计划。\n费用：可能计费；预算不是扣费上限。\n撤回：只阻止后续，已发请求无法撤回。",
    "buttons": [
      "取消",
      "开始初筛"
    ],
    "kind": "fee"
  },
  "P135": {
    "title": "认可本次费用估算依据？",
    "message": "先核对价格、规则和方法。本次不发送资料；重启后需重新核验。",
    "buttons": [
      "返回核对",
      "认可本次依据"
    ],
    "kind": "fee"
  },
  "P136": {
    "title": "关闭并保留来源填写？",
    "message": "可在本页接着填写。刷新或离开可能丢失未提交内容。",
    "buttons": [
      "继续填写",
      "关闭并保留"
    ],
    "kind": "unsaved"
  },
  "P137": {
    "title": "保存岗位补充信息？",
    "message": "",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P138": {
    "title": "关闭前保留新岗位输入？",
    "message": "保留后可在本页接着填写。刷新或离开可能丢失未提交内容。",
    "buttons": [
      "继续填写",
      "关闭并保留",
      "放弃输入"
    ],
    "kind": "unsaved"
  },
  "P139": {
    "title": "保存采集设置？",
    "message": "保存采用本次采集设置；放弃恢复进入窗口前的设置。",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P140": {
    "title": "保存新经历？",
    "message": "",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P141": {
    "title": "保存技能与工具？",
    "message": "",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P142": {
    "title": "保存新证书或荣誉？",
    "message": "",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P143": {
    "title": "保存待核对信息？",
    "message": "",
    "buttons": [
      "继续编辑",
      "保存修改",
      "放弃修改"
    ],
    "kind": "unsaved"
  },
  "P145": {
    "title": "放弃新任务的修改？",
    "message": "",
    "buttons": ["继续编辑", "放弃并关闭"],
    "kind": "unsaved"
  },
  "P144": {
    "title": "放弃未提交的补充回答？",
    "message": "这次输入和选择会丢失，已有判断和已保存的资料会保留。发送仍需另行确认。",
    "buttons": [
      "继续填写",
      "放弃并关闭"
    ],
    "kind": "unsaved"
  }
};
/** @param {string} text @param {DialogValues} values */
const fill = (text, values) => text.replace(/\{([^{}]+)\}/g, (_,key) => String(values[key] ?? ''));

/** @overload @param {'P132'} id @param {DialogValues} [values] @returns {DialogEntry} */
/** @overload @param {string | undefined} id @param {DialogValues} [values] @returns {DialogEntry|null} */
/** @param {string | undefined} id @param {DialogValues} values */
export function dialogCopy(id, values = {}) {
  const entry = id === undefined ? undefined : DIALOG_COPY[id];
  if (!entry) return null;
  let {title, message} = entry;
  if (values.analysisWording && id === 'P004') {
    title = '允许 AI 使用哪些资料？';
    message = '调用 AI 可能计费。';
  }
  if (values.analysisWording && id === 'P026') {
    title = '将材料发给 AI 整理？';
    message = '本次材料和回答将发给当前 AI，可能计费。确认保存后才会加入经历。';
  }
  const context = (values.context ?? [])
    .filter(row => row[1] !== undefined && row[1] !== null && row[1] !== '')
    .map(([label, value]) => label + '：' + String(value));
  return {
    ...entry,
    title: fill(title, values),
    buttons: entry.buttons.map(label => fill(label, values)),
    message: [fill(message, values), ...context].filter(Boolean).join('\n\n')
  };
}

/**
 * Map copy to existing actions without changing their identity or adding an operation.
 * @template {{label: string}} Action
 * @param {Action[]} actions
 * @param {string[]} labels
 */
export function labelActions(actions, labels) {
  if (labels.length === actions.length) return actions.map((action,i) => ({...action,label:labels[i]}));
  if (actions.length === 2 && labels.length === 3) {
    return actions.map((action,i) => ({...action,label:labels[i ? 2 : 0]}));
  }
  return actions;
}

/**
 * @typedef {{copyId?: string, copyValues?: DialogValues, title?: string,
 *   confirmLabel?: string, cancelLabel?: string, danger?: boolean}} ConfirmationOptions
 * @param {string} message
 * @param {ConfirmationOptions} options
 */
export function confirmationPrompt(message, options) {
  const deletion = /^(删除|断开|将删除)/.test(message);
  const paid = /发送|AI|模型/.test(message);
  const danger = options.danger ?? (deletion || /放弃|替换|恢复|清除|重置/.test(message));
  const detail = deletion && !/无法|不可|保留本地/.test(message)
    ? message + '\n删除后不能在当前页面恢复。' : message;
  const copy = dialogCopy(options.copyId, options.copyValues);
  return {
    title: copy?.title ?? options.title ?? (deletion ? '确认删除记录？' : paid ? '确认本次 AI 调用' : '确认此操作'),
    message: copy?.message ?? detail,
    actions: [
      {label:copy?.buttons[0] ?? options.cancelLabel ?? '取消', value:false},
      {label:copy?.buttons.at(-1) ?? options.confirmLabel ?? (deletion ? '确认删除' : '确认继续'), value:true, danger, primary:!danger}
    ]
  };
}

/**
 * @param {ReturnType<typeof dialogCopy>} copy
 * @param {string | null | undefined} scope
 * @param {string} message
 */
export function unsavedPrompt(copy, scope, message) {
  const labels = copy?.buttons.length === 3 ? copy.buttons : ['继续编辑','保存修改','放弃修改'];
  return {
    title: copy?.title ?? (scope ? '保存「' + scope + '」的修改？' : '保存本次修改？'),
    message: copy?.message ?? message,
    actions: [
      {label:labels[0], value:'cancel'},
      {label:labels[1], value:'save', primary:true},
      {label:labels[2], value:'discard', danger:true}
    ]
  };
}
