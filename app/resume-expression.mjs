// @ts-check
/**
 * @typedef {{id:string;title?:string;evidence:{id:string;text:string}[]}} Experience
 * @typedef {{experience_id:string;bullets:{text:string;evidence_ids:string[]}[]}} Expression
 * @typedef {{experience:Experience;mode:string;goal:string;requirements:unknown}} ExpressionInput
 * @typedef {{stage:'F';input:ExpressionInput;prompt:string;schema:object;
 *   validateResult:(value:Expression)=>string[]}} ExpressionRequest
 */
import { readFileSync } from "node:fs";

export const resumeExpressionPrompt = readFileSync(new URL("./contracts/resume-expression-v1.md", import.meta.url), "utf8");
export const resumeExpressionSchema = JSON.parse(readFileSync(new URL("./contracts/resume-expression-v1.schema.json", import.meta.url), "utf8"));

/** @param {string} text */
const numbers = (text) => [...text.matchAll(/\d+(?:\.\d+)?\s*[%％]?/g)].map((m) => m[0].replace(/\s+/g, ""));
const strongerTerms = ["独立负责", "主导", "精通", "熟练", "提升", "降低", "优化", "独立完成"];
const gapTerms = ["还没有", "尚未", "不足", "缺乏", "不会", "不熟悉"];

// Structural/source and literal escalation checks are not a semantic verifier.
// Faithful expression remains the responsibility of this separate semantic action.
/** @param {Expression} value @param {Pick<ExpressionInput,"experience"|"mode">} input */
export function validateResumeExpression(value, input) {
  const errors = [];
  if (value?.experience_id !== input.experience.id || !Array.isArray(value.bullets) || !value.bullets.length) {
    return ["Expression must belong to the supplied Experience"];
  }
  const facts = new Map(input.experience.evidence.map((fact) => [fact.id, fact.text]));
  if (input.mode === "rewrite" && value.bullets.length !== 1) errors.push("Rewrite must return exactly one bullet");
  const used = new Set();
  for (const bullet of value.bullets) {
    if (typeof bullet.text !== "string" || !bullet.text.trim() || !Array.isArray(bullet.evidence_ids) || !bullet.evidence_ids.length ||
        new Set(bullet.evidence_ids).size !== bullet.evidence_ids.length ||
        bullet.evidence_ids.some((id) => !facts.has(id) || used.has(id))) {
      errors.push("Unknown, repeated or cross-Experience Evidence"); continue;
    }
    bullet.evidence_ids.forEach((id) => used.add(id));
    const source = bullet.evidence_ids.map((id) => facts.get(id)).join("；");
    if (gapTerms.some((term) => bullet.text.includes(term))) errors.push("Formal expression cannot contain gap descriptions");
    if (numbers(bullet.text).some((n) => !numbers(source).includes(n)) ||
        strongerTerms.some((term) => bullet.text.includes(term) && !source.includes(term))) {
      errors.push("Expression introduces unsupported literal metric or strength");
    }
  }
  if (used.size !== facts.size) errors.push("Selected Evidence omitted from expression");
  return errors;
}

/** @template R @param {(request:ExpressionRequest)=>Promise<R>} execute @param {Experience} experience @param {unknown} requirements @param {string} [goal] @param {string} [mode] */
export async function expressResumeExperience(execute, experience, requirements, goal = "restate", mode = "generate") {
  const input = { experience, requirements, goal, mode };
  return execute({ stage: "F", input, prompt: resumeExpressionPrompt, schema: resumeExpressionSchema,
    validateResult: (value) => validateResumeExpression(value, input) });
}
