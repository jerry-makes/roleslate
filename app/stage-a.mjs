// @ts-check
/**
 * @import {Requirement,Extraction,StageResult} from './analysis-contract.ts'
 * @typedef {{jobTitle?:string}} JobContext
 */
import { readFileSync } from "node:fs";
import { createSemanticExecutor } from "./semantic.mjs";

export const stageAPrompt = readFileSync(new URL("./contracts/stage-a-v1.md", import.meta.url), "utf8");
export const stageASchema = JSON.parse(readFileSync(new URL("./contracts/stage-a.schema.json", import.meta.url), "utf8"));

/** @param {Extraction} value */
export function validateStageAFields(value) {
  const errors = [];
  for (const item of value.requirements) {
    if (item.classification === "core") {
      if (!["high", "medium", "low"].includes(item.importance) || !item.importance_signals.length) errors.push("Core importance fields invalid");
      if (item.gate_type !== "not_applicable" || item.metric !== "" || item.threshold_months !== 0) errors.push("Core contains Gate fields");
    } else {
      if (item.importance !== "not_applicable" || item.importance_signals.length) errors.push("Non-Core importance fields invalid");
      if (item.classification === "bonus" && item.gate_type !== "not_applicable") errors.push("Bonus has Gate type");
      if (item.classification === "gate" && !["minimum_duration", "other"].includes(item.gate_type)) errors.push("Gate type missing");
      if (item.gate_type === "minimum_duration") {
        if (!item.metric.trim() || item.threshold_months <= 0) errors.push("Minimum-duration Gate fields invalid");
      } else if (item.metric !== "" || item.threshold_months !== 0) errors.push("Non-duration fields invalid");
    }
  }
  return errors;
}

// A quotation can be traceable and still just be a label. Normalize exact
// duplicates; do not merge near synonyms or requirements with distinct clauses.
const section=/^(?:岗位职责|工作职责|工作内容|主要工作|主要职责|核心职责|职位职责|职责|任职要求|基本要求|岗位要求|职位要求|招聘要求|资格要求|任职资格|任职条件|资格条件|应聘条件|职责要求|职责描述|岗位名称|职位名称|要求|加分项|优先条件|优先考虑|其他要求|岗位介绍|职位介绍|岗位描述|职位描述|公司介绍|团队介绍|job description|job responsibilities|responsibilities|what you will do|requirements|qualifications|min(?:imum)? qualifications|preferred qualifications|nice to have)$/iu;
const meta=/^(?:岗位名称|岗位标题|职位名称|职位标题|招聘岗位|招聘职位|job title|position title)\s*[:：]\s*([^\n]+)$/iu;
/** @param {unknown} s */
const canonical=s=>String(s??'').normalize('NFKC').trim()
 .replace(/^\s*(?:[-*•·▪●]+\s*|\(?\d+\s*[.)、）]\s*|[一二三四五六七八九十]+[、.．]\s*)/u,'')
 .replace(/(?<=\p{Script=Han})\s+(?=\p{Script=Han})/gu,'')
 .replace(/\s+/gu,' ').replace(/[。.!！？!?：:；;、]+$/u,'').trim().toLowerCase();
/** @param {unknown} s */
function quoteText(s){
 return String(s??'').split(/\r?\n/u).map(line=>{
  const str=line.trim(), colon=str.search(/[:：]/u);
  return colon>=0&&section.test(canonical(str.slice(0,colon)))?str.slice(colon+1).trim():str;
 }).filter(Boolean).join('\n');
}
/** @param {Requirement[] | null | undefined} rows @param {string} jdText @param {JobContext} [options] */
export function distinctJobRequirements(rows,jdText,{jobTitle}={}){
 if(!Array.isArray(rows))return [];
 const lines=String(jdText??'').split(/\r?\n/u).map(line=>line.trim()).filter(Boolean);
 const first=canonical(lines[0]),next=canonical(lines[1]?.split(/[:：]/u)[0]);
 const plainTitle=first.length<=52&&section.test(next)&&!/(?:负责|具备|要求|持有|具有|优先|必须)/u.test(first)&&
  /(?:实习生|专员|工程师|分析师|设计师|助理|经理|顾问|总监|主管|客服|教练|代表|编辑)$/u.test(first)?first:'';
 const titles=new Set([jobTitle,plainTitle,...lines.flatMap(line=>line.match(meta)?.[1]??[])].map(canonical).filter(Boolean));
 const seen=new Set();
 const clean=rows.filter(row=>{
  const title=canonical(row?.requirement), quote=canonical(quoteText(row?.jd_source_quote));
  if(!title||!quote||section.test(title)||section.test(quote)||titles.has(title)||titles.has(quote)||
    meta.test(row.requirement.trim())||meta.test(row.jd_source_quote.trim()))return false;
  const key=JSON.stringify([title,quote]);
  if(seen.has(key))return false;
  seen.add(key);return true;
 });
 return clean.length===rows.length?rows:clean;
}
/** @returns {(jdText:string, context?:JobContext) => StageResult<{requirements:Requirement[]}>} */
export function createStageAAnalyzer(execute = createSemanticExecutor()) {
  return async (jdText, context={}) => {
    /** @param {unknown} value */
    const check=value=>[
      ...validateStageAFields(/** @type {Extraction} */ (value)),
      ...(distinctJobRequirements(/** @type {Extraction} */ (value).requirements,jdText,context).length?[]:['JD contains no actionable requirements; ignore headings and job titles'])
    ];
    const result=await execute({stage:"A",input:{jd_text:jdText},prompt:stageAPrompt,schema:stageASchema,validateResult:check});
    return result.ok?{...result,value:{.../** @type {Extraction} */ (result.value),requirements:distinctJobRequirements(/** @type {Extraction} */ (result.value).requirements,jdText,context)}}:result;
  };
}
