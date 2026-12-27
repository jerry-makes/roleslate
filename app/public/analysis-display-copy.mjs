// @ts-check
// Apply approved wording only to presentation fields. Source quotations and stored answers bypass this map.
const labels = new Map(Object.entries({
  "已有事实满足要求": "符合这项要求",
  "已确认不满足要求": "不符合这项要求",
  "目前还无法确认": "还不能确定",
  "直接证据较充分": "有直接相关经历",
  "已有部分相关经历": "有部分经历支持",
  "已确认存在差距": "已确认有差距",
  "还缺关键信息": "信息待补充",
  "足以判断": "信息已够用",
  "目前没有发现会直接影响你申请的硬性门槛": "暂未发现不符合的申请条件",
  "还有申请资格信息需要确认": "有申请条件待确认",
  "部分核心要求仍无法确认": "部分主要要求还不能确定",
  "暂无高或中重要性的核心要求需要核对": "暂时没有需要核对的主要要求",
  "明确差距超过当前决策层要求的一半": "目前有差距的主要要求超过一半",
  "先补关键信息": "先确认关键信息",
  "当前核心匹配偏弱，可降低投递优先级": "与主要要求还有差距，可以先看其他岗位",
  "建议继续投入": "可以继续准备投递",
  "申请资格阻断依据": "不符合哪些申请条件",
  "影响当前判断的核心差距": "主要差距",
  "申请资格门槛": "申请条件",
  "核心匹配": "主要要求匹配情况",
  "已有支持的核心要求": "有经历支持的主要要求",
  "其他待确认的核心要求": "其他待确认要求",
  "先核实并处理当前资格阻断": "先核对不符合的申请条件",
  "查看阻断依据": "查看对应条件",
  "降低这次申请的投入优先级，并核对主要差距": "先核对差距，再决定是否投递",
  "如有相关的新事实，可以补充后更新判断": "有新的相关经历，可以补充",
  "如已核实时长，可以更正之前的回答": "核实时长后可更正回答",
  "根据现有信息决定是否继续投入；如愿意，可查看判断依据": "可以查看依据，再决定是否投递",
  "强化已有的相关项目证据": "把相关项目经历写得更具体",
  "查看已有经历的简历呈现建议": "查看简历建议",
  "核对这次申请的关键判断依据": "查看判断依据",
  "查看怎么强化": "查看建议",
  "已有事实满足要求。": "符合这项要求。",
  "你提供的事实已满足这项明确申请门槛。": "已有材料能确认你符合这项申请条件。",
  "你提供的事实明确表明目前不满足这项申请门槛。": "已有材料确认你目前不符合这项申请条件。",
  "当前简历和补充信息还无法确认这项要求。": "现有材料还不能确认这一项。",
  "你提供的经历直接支持这项岗位要求。": "这段经历能证明你做过相关工作。",
  "你的经历覆盖了这项要求的一部分，但暂未覆盖全部工作内容。": "这段经历能说明其中一部分。",
  "你提供的事实明确表明目前未满足这项要求，因此当前确认存在差距。": "你提供的信息确认了这项差距。",
  "加分项，不参与核心判断": "加分项",
  "这项加分要求不参与核心判断。": "这一项只作参考。",
  "除上述经历外，你还做过这项要求中的哪些相关工作？": "你还做过哪些相关工作？",
  "累计时长只根据你的固定选项回答判断，不从简历时间线推算。": "累计时长以你确认的答案为准。",
  "现有事实仍不足以确认部分要求；本轮没有更多必须回答的问题。": "部分要求还不能确定，本次没有其他问题。",
  "你暂时无法确认部分会影响判断的事实，因此目前还不能把这次申请判断得更确定。本轮没有更多必须回答的问题。": "部分信息暂时无法确认，本次没有其他问题。",
  "你已经完成本轮所有关键补充。现有信息仍不足以确认部分核心要求，但目前没有更多必须回答的问题。你可以根据现有判断决定是否继续投入，也可以自愿补充或更正事实。": "问题都已回答。部分要求仍待确认，有新经历时可以补充。",
  "仍有部分信息无法确认": "部分信息仍待确认",
  "当前仍缺关键信息": "还有关键信息待确认",
  "本轮判断已完成": "本次判断已完成",
  "我明确完全没有相关经历": "我没有相关经历",
  "明确完全没有相关经历": "没有相关经历",
  "暂时无法确认": "暂不确定",
  "本次 AI 操作已取消，输入仍保留。": "已取消，输入已保留。",
  "请先配置 AI；当前输入仍保留。": "请先配置 AI，当前输入已保留。",
  "整段确认": "核对并保存",
  "未发现可整理的经历 可返回补充原文": "没有可整理的经历，可以返回补充材料。",
  "描述你参与的事情 实际做过的工作及结果": "写下你参与的事、做过的工作和结果",
  "来源信息不完整 请重新打开岗位分析后整理": "来源信息不全，请重新打开岗位分析后整理。",
  "原岗位回答已变化 请重新打开分析后整理": "原回答已改，请重新打开岗位分析后整理。",
  "所选内容已存在 无需重复保存": "这些内容已保存。",
  "操作未完成 当前材料与修改已保留": "操作未完成，材料和修改已保留。",
  "资料已在其他窗口更新 请重新核对后保存": "其他窗口更新了资料，请重新核对后保存。",
  "已有同名经历 请选择补充到该经历": "已有同名经历，请选择补充到那段经历。",
  "已有资料与整理结果不同 请保留已有值再确认": "资料内容有冲突，请保留已有值后再确认。",
  "AI 未返回可核对的整理结果 请重试": "AI 没有返回可核对的结果，请重试。",
  "岗位分析原始回答": "岗位分析中的回答"
}));

/** @typedef {{gates?: string[], question?: string}} LanguageContext */
/** @overload @param {string} value @param {LanguageContext} [context] @returns {string} */
/** @overload @param {string|undefined} value @param {LanguageContext} [context] @returns {string|undefined} */
/** @param {string|undefined} value @param {LanguageContext} [context] */
export function analysisText(value, context) {
  if (value === '存在明确申请资格阻断' || value === '存在明确不满足的申请门槛') {
    const gates = context?.gates ?? [];
    if (value === '存在明确申请资格阻断') {
      const count = gates.length === 1 ? '一项' : gates.length ? gates.length + ' 项' : '部分';
      return '不符合' + count + '申请条件';
    }
    return gates.length ? '未满足：' + gates.join('、') : '已有材料确认不符合申请条件';
  }
  if (value === '关键核心要求仍需补充' || value === '关键核心要求仍需澄清') {
    return context?.question ? '还需补充：' + context.question : '部分主要要求还不能确定';
  }
  return labels.get(/** @type {string} */(value)) ?? value;
}

/** @param {string} [value] */
export function analysisQuestion(value) {
  const fallback = /^关于「(.+)」，你有哪些可以补充的实际经历？$/u.exec(value ?? '');
  return fallback ? '你在「' + fallback[1] + '」方面做过什么？' : analysisText(value);
}

/**
 * @param {{pendingEvidence?:unknown[], navigation?:{pendingFollowUpId?:string},
 *   followUps?:{id:string,answerState?:string,question?:string}[],
 *   details?:{title:string, classification:string, status:string}[]}} model
 */
export function analysisContext(model, canAnswer = true) {
  const questions = canAnswer && !model.pendingEvidence?.length ? model.followUps ?? [] : [];
  const question = questions.find(item => item.id === model.navigation?.pendingFollowUpId && item.answerState !== 'pending')
    ?? questions.find(item => item.answerState !== 'pending');
  return {
    question: analysisQuestion(question?.question),
    gates: (model.details ?? []).filter(item => item.classification === 'gate' && item.status === 'not_met').map(item => item.title).filter(Boolean)
  };
}
