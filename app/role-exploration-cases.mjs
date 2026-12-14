// Synthetic only. These inputs never become runtime prompt examples.
import { emptyProfile, validateProfile } from "./profile.mjs";

export function syntheticRoleProfile(facts = ["使用 STM32 开发传感器模块。", "通过 CAN 参与设备通信调试。"], skills = []) {
  const profile = emptyProfile(); profile.revision = 1;
  profile.experiences = facts.map((_, index) => ({ id: `X${index}`, title: `模拟经历 ${index + 1}`,
    kind: "project", origin: "user_provided" }));
  profile.evidence = facts.map((text, index) => ({ id: `F${index}`, experienceId: `X${index}`, text,
    sourceQuote: text, sourceLine: null, question: "", origin: "user_provided", state: "active", replacesId: null }));
  profile.skills = skills.map((name, index) => ({ id: `S${index}`, name, origin: "user_declared", evidenceId: null }));
  return validateProfile(profile);
}
const shared = syntheticRoleProfile(["使用 STM32 开发传感器模块。", "使用 Axure 制作后台原型。"]);
const retired = syntheticRoleProfile(["独立负责需求调研。", "参与需求调研，整理访谈记录。"]);
retired.evidence[0].state = "inactive"; retired.evidence[1].replacesId = "F0";
export const roleCases = [
  { id: "C01", purpose: "嵌入式事实支持相关方向", profile: syntheticRoleProfile(), options: {} },
  { id: "C02", purpose: "独立 Python 声明不升级成复杂项目经验", profile: syntheticRoleProfile([], ["Python"]), options: {} },
  { id: "C03", purpose: "兴趣可打开 AI 转型方向，但不证明 AI 资历", profile: syntheticRoleProfile(), options: { context: "我想探索 AI 产品方向，不想做纯硬件。" } },
  { id: "C04", purpose: "没有用户研究事实不等于明确不会", profile: syntheticRoleProfile(), options: { context: "想了解产品工作" } },
  { id: "C05", purpose: "明确否定需要引用用户原文", profile: syntheticRoleProfile(["参与技术项目。", "我明确没有参与过用户访谈。"]), options: { requested_direction: "产品助理" } },
  { id: "C06", purpose: "不同 Experience 不拼成虚假 STM32/Python 统一项目", profile: syntheticRoleProfile(["使用 STM32 和 CAN 调试设备。", "使用 Python 处理实验数据。"]), options: {} },
  { id: "C07", purpose: "失效/已删除事实不进入输入或输出", profile: retired, options: {} },
  { id: "C08", purpose: "同一 Profile，嵌入式兴趣", profile: shared, options: { context: "更想探索嵌入式方向" } },
  { id: "C09", purpose: "同一 Profile，产品兴趣；与 C08 比较重点", profile: shared, options: { context: "更想探索产品方向" } },
  { id: "C10", purpose: "指定 AI 产品方向单独分析，不产生 JD 或能力事实", profile: syntheticRoleProfile(), options: { requested_direction: "AI 产品经理" } },
];

export function mockRoleOutput(input) {
  const names = input.requested_direction ? [input.requested_direction] : ["嵌入式 / IoT", "技术支持 / 解决方案", "产品与技术协作"];
  return { directions: names.map((name, index) => {
    const fact = input.evidence[index % Math.max(1, input.evidence.length)];
    const skill = input.skills[0];
    const evidence_ids = fact ? [fact.id] : [], skill_ids = fact ? [] : skill ? [skill.id] : [];
    return { name, overview: "了解该方向的日常工作，再寻找具体岗位验证。", typical_work: ["理解问题并与相关团队协作"],
      why_explore: [{ basis: "evidence", text: fact ? "你提供的真实经历可作为了解这个方向的起点。" : "你独立声明过相关技能，具体经历仍需验证。", evidence_ids, skill_ids }],
      supporting_evidence_ids: evidence_ids, skill_ids, unknown_or_to_validate: ["具体岗位需要哪些相关事实，仍需拿真实 JD 验证。"],
      explicit_gaps: [], next_steps: ["找一个真实 JD 验证要求"] };
  }) };
}
