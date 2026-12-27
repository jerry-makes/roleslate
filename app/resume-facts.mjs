// @ts-check
/**
 * @typedef {(request:{stage:'X';input:{resume_text:string};prompt:string;schema:object;
 *   validateResult:(value:unknown)=>string[]})=>Promise<{ok:boolean;value?:unknown}>} Extractor
 */
import { readFileSync } from "node:fs";
import { createSemanticExecutor } from "./semantic.mjs";
import { profileFromExtraction } from "./profile.mjs";

export const resumeFactsPrompt = readFileSync(new URL("./contracts/resume-facts-v1.md", import.meta.url), "utf8");
export const resumeFactsSchema = JSON.parse(readFileSync(new URL("./contracts/resume-facts-v1.schema.json", import.meta.url), "utf8"));

/** @param {Extractor} [execute] */
export function createResumeExtractor(execute = createSemanticExecutor()) {
  /** @param {string} confirmedResumeText */
  return async (confirmedResumeText) => {
    if (typeof confirmedResumeText !== "string" || !confirmedResumeText.trim()) {
      throw new Error("confirmed_resume_required");
    }
    const result = await execute({ stage: "X", input: { resume_text: confirmedResumeText },
      prompt: resumeFactsPrompt, schema: resumeFactsSchema,
      validateResult: (value) => {
        try { profileFromExtraction(confirmedResumeText, value); return []; }
        catch { return ["Extracted facts do not have valid source and state"]; }
      } });
    if (!result.ok) return result;
    return { ...result, value: profileFromExtraction(confirmedResumeText, result.value) };
  };
}
