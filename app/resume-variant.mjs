import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createSemanticExecutor } from "./semantic.mjs";
import { activeEvidenceSources, validateProfile } from "./profile.mjs";
import { expressResumeExperience } from "./resume-expression.mjs";
import { resumePersonalInformation, TARGET_ROLE_LIMIT } from './public/profile-fields.mjs';

export const resumeVariantPrompt = readFileSync(new URL("./contracts/resume-variant-v1.md", import.meta.url), "utf8");
export const resumeVariantSchema = JSON.parse(readFileSync(
  new URL("./contracts/resume-variant-v1.schema.json", import.meta.url), "utf8"));

const own = (array, id) => array.find((item) => item.id === id);
const distinct = (ids) => new Set(ids).size === ids.length;
const clean = (text) => typeof text === "string" ? text.trim() : "";

export function availableResumeFacts(profile) {
  validateProfile(profile);
  const active = new Map(activeEvidenceSources(profile).map((item) => [item.id,item.raw_text]));
  return profile.experiences.map((experience) => ({ id: experience.id, title: experience.title,
    kind: experience.kind, evidence: profile.evidence.filter((item) =>
      item.experienceId === experience.id && active.has(item.id) &&
      (item.resumeReviewState ?? (item.origin === "resume" ? "eligible" : "needs_review")) === "eligible").map((item) =>
      ({ id: item.id, text: active.get(item.id),
         source: item.origin,...(item.category?{category:item.category}:{}) })).sort((a,b)=>experience.documentEvidenceIds?(experience.documentEvidenceIds.indexOf(a.id)<0?Infinity:experience.documentEvidenceIds.indexOf(a.id))-(experience.documentEvidenceIds.indexOf(b.id)<0?Infinity:experience.documentEvidenceIds.indexOf(b.id)):0) })).filter((item) => item.evidence.length);
}

export function eligibleResumeSkills(profile, experiences) {
  const active = new Set(experiences.flatMap(item => item.evidence.map(fact => fact.id)));
  return profile.skills.filter(item => !item.supportLost && (!item.evidenceId || active.has(item.evidenceId)));
}

export function resumeVariantSnapshotId(profile) {
  const facts = availableResumeFacts(profile);
  const skills = eligibleResumeSkills(profile, facts);
  return createHash("sha256").update(JSON.stringify({ facts, skills })).digest("hex");
}

export function generationInput(profile, requirements, { mode = "generate", allowedEvidenceIds = null,
  requiredExperienceIds = null } = {}) {
  const allowed = allowedEvidenceIds && new Set(allowedEvidenceIds);
  const all = availableResumeFacts(profile);
  if (requiredExperienceIds && (!Array.isArray(requiredExperienceIds) ||
      !requiredExperienceIds.length || !distinct(requiredExperienceIds) ||
      requiredExperienceIds.some((id) => !all.some((item) => item.id === id)))) {
    throw new Error("invalid_variant_selection");
  }
  const selected = requiredExperienceIds ? requiredExperienceIds.map((id) => own(all, id)) : all;
  const experiences = selected.map((item) => ({ ...item,
    evidence: allowed ? item.evidence.filter((fact) => allowed.has(fact.id)) : item.evidence }))
    .filter((item) => item.evidence.length);
  if (!experiences.length || !Array.isArray(requirements)) throw new Error("no_active_evidence");
  const skills = mode === "rewrite" ? [] : eligibleResumeSkills(profile, experiences).map((item) => ({ id: item.id,
    name: item.name, evidence_id: item.evidenceId ?? "" }));
  return { mode, ...(requiredExperienceIds ? { requested_experience_ids: requiredExperienceIds } : {}),
    requirements: requirements.map((item) => ({ id: item.requirement_id,
    text: item.requirement, type: item.classification, importance: item.importance })),
  experiences, skills };
}

export function validateResumeSelection(selection, input) {
  const errors = [];
  const entries = selection?.experience_selections;
  if (!Array.isArray(entries) || !entries.length) return ["No selected Experience"];
  if (!distinct(entries.map((item) => item.experience_id))) errors.push("Duplicate Experience");
  if (input.requested_experience_ids && (entries.length !== input.requested_experience_ids.length ||
      entries.some((item) => !input.requested_experience_ids.includes(item.experience_id)))) {
    errors.push("User-selected Experiences omitted or replaced");
  }
  for (const entry of entries) {
    const experience = input.experiences.find((item) => item.id === entry.experience_id);
    if (!experience || !Array.isArray(entry.bullet_groups) || !entry.bullet_groups.length) {
      errors.push("Unknown or empty Experience"); continue;
    }
    const valid = new Set(experience.evidence.map((item) => item.id));
    const selected = entry.bullet_groups.flatMap((item) => item.evidence_ids ?? []);
    if (!selected.length || !distinct(selected) || selected.some((id) => !valid.has(id))) {
      errors.push("Unknown, repeated, stale or cross-Experience Evidence");
    }
  }
  if (!Array.isArray(selection.skill_ids) || !distinct(selection.skill_ids) ||
      selection.skill_ids.some((id) => !input.skills.some((item) => item.id === id))) {
    errors.push("Unknown or repeated Skill");
  }
  return errors;
}

export function createResumeVariantGenerator(execute = createSemanticExecutor()) {
  return async (profile, requirements, options = {}) => {
    const input = generationInput(profile, requirements, options);
    const result = await execute({ stage: "R", input, prompt: resumeVariantPrompt,
      schema: resumeVariantSchema, validateResult: (value) => validateResumeSelection(value, input) });
    if (!result.ok) return result;
    const expressions = [];
    for (const entry of result.value.experience_selections) {
      const source = own(input.experiences, entry.experience_id);
      const selected = new Set(entry.bullet_groups.flatMap((group) => group.evidence_ids));
      const expression = await expressResumeExperience(execute,
        { ...source, evidence: source.evidence.filter((fact) => selected.has(fact.id)) },
        input.requirements, options.goal ?? "restate", input.mode);
      if (!expression.ok) return { ...expression, error: "resume_expression_unavailable" };
      expressions.push(expression.value);
    }
    return { ...result, input, expressions };
  };
}

function bulletFromFacts(facts) {
  return { id: randomUUID(), text: facts.map((item) => item.text).join("；"),
    evidenceIds: facts.map((item) => item.id), edited: false };
}

export function variantFromSelection(profile, job, selection, input, expressions = null) {
  const errors = validateResumeSelection(selection, input);
  if (errors.length) throw new Error("invalid_resume_selection");
  const ordered = input.requested_experience_ids ? input.requested_experience_ids.map((id) =>
    selection.experience_selections.find((item) => item.experience_id === id)) :
    selection.experience_selections;
  const experiences = ordered.map((entry) => {
    const source = input.experiences.find((item) => item.id === entry.experience_id);
    return { experienceId: source.id, title: source.title, kind: source.kind,
      resumeDetails: structuredClone(profile.experiences.find((item) => item.id === source.id)?.resumeDetails ?? {}),
      bullets: expressions ? own(expressions.map((item) => ({ ...item, id: item.experience_id })), source.id).bullets
        .map((bullet) => ({ id: randomUUID(), text: bullet.text, evidenceIds: bullet.evidence_ids, edited: false })) :
        entry.bullet_groups.map((group) => bulletFromFacts(group.evidence_ids.map((id) => own(source.evidence, id)))) };
  });
  return { schemaVersion: 1, revision: 1, id: randomUUID(), status: "draft",
    jobJdText: job.jdText, analysisId: job.committedAnalysis.analysisId,
    profileSnapshotId: resumeVariantSnapshotId(profile),
    language: /[\p{Script=Han}]/u.test(profile.resumeText || input.experiences.flatMap((item) =>
      item.evidence.map((fact) => fact.text)).join(" ")) ? "zh" : "en", targetRole: profile.personalInformation?.targetRole ?? "",
    basics: { ...resumePersonalInformation(profile.personalInformation), name: profile.personalInformation?.name ?? "",
      contact: [profile.personalInformation?.phone, profile.personalInformation?.email].filter(Boolean).join(" · ") }, certificates: [], experiences,
    skills: selection.skill_ids.map((id) => ({ id, name: own(profile.skills, id).name })) };
}

export function variantIsStale(variant, profile, job = null) {
  return !!variant && (variant.needsCheck || variant.profileSnapshotId !== resumeVariantSnapshotId(profile) ||
    !!job && variant.jobJdText !== job.jdText);
}

export function editResumeVariant(variant, profile, operation, data = {}) {
  if (!variant || variant.schemaVersion !== 1) throw new Error("variant_required");
  if (variantIsStale(variant, profile)) throw new Error("variant_uses_old_profile");
  const next = structuredClone(variant);
  const experience = next.experiences.find((item) => item.experienceId === data.experienceId);
  const move = (array, index, direction) => {
    const other = index + (direction === "up" ? -1 : direction === "down" ? 1 : 0);
    if (index < 0 || other < 0 || other >= array.length || other === index) throw new Error("invalid_variant_edit");
    [array[index], array[other]] = [array[other], array[index]];
  };
  if (operation === "add_experience") {
    const source = availableResumeFacts(profile).find((item) => item.id === data.experienceId);
    if (!source || experience) throw new Error("invalid_variant_edit");
    next.experiences.push({ experienceId: source.id, title: source.title, kind: source.kind,
      resumeDetails: structuredClone(profile.experiences.find((item) => item.id === source.id)?.resumeDetails ?? {}),
      bullets: source.evidence.map((item) => bulletFromFacts([item])) });
  } else if (operation === "remove_experience") {
    if (!experience || next.experiences.length === 1) throw new Error("invalid_variant_edit");
    next.experiences = next.experiences.filter((item) => item !== experience);
  } else if (operation === "move_experience") {
    move(next.experiences, next.experiences.indexOf(experience), data.direction);
  } else if (operation === "add_bullet") {
    const source = availableResumeFacts(profile).find((item) => item.id === data.experienceId);
    const fact = source?.evidence.find((item) => item.id === data.evidenceId);
    if (!experience || !fact || experience.bullets.some((item) =>
      item.evidenceIds.includes(fact.id))) throw new Error("invalid_variant_edit");
    experience.bullets.push(bulletFromFacts([fact]));
  } else if (operation === "undo_remove_bullet") {
    const removed = next.removedBullets?.at(-1);
    const target = next.experiences.find((item) => item.experienceId === removed?.experienceId);
    const source = availableResumeFacts(profile).find((item) => item.id === removed?.experienceId);
    if (!removed || !target || removed.bullet.evidenceIds.some((id) =>
      !source?.evidence.some((fact) => fact.id === id) || target.bullets.some((bullet) => bullet.evidenceIds.includes(id)))) {
      throw new Error("invalid_variant_edit");
    }
    target.bullets.splice(Math.min(removed.index, target.bullets.length), 0, removed.bullet);
    next.removedBullets.pop();
  } else if (["edit_bullet", "remove_bullet", "move_bullet"].includes(operation)) {
    const bullet = experience?.bullets.find((item) => item.id === data.bulletId);
    if (!bullet) throw new Error("invalid_variant_edit");
    if (operation === "edit_bullet") {
      if (!clean(data.text)) throw new Error("invalid_variant_edit");
      bullet.text = clean(data.text); bullet.edited = true;
    } else if (operation === "remove_bullet") {
      next.removedBullets ??= [];
      next.removedBullets.push({ experienceId: experience.experienceId,
        index: experience.bullets.indexOf(bullet), bullet: structuredClone(bullet) });
      experience.bullets = experience.bullets.filter((item) => item !== bullet);
    } else move(experience.bullets, experience.bullets.indexOf(bullet), data.direction);
  } else if (operation === "set_basics") {
    if (typeof data.name !== "string" || typeof data.contact !== "string" ||
        typeof data.targetRole !== "string" || data.name.length > 120 ||
        data.contact.length > 200 || data.targetRole.length > TARGET_ROLE_LIMIT) throw new Error("invalid_variant_edit");
    next.basics = { ...next.basics, name: data.name.trim(), contact: data.contact.trim() };
    next.targetRole = data.targetRole.trim();
  } else if (operation === "set_certificates") {
    if (!Array.isArray(data.ids) || !distinct(data.ids) || data.ids.some((id) => !(profile.certificates ?? []).some((item) => item.id === id))) throw new Error("invalid_variant_edit");
    next.certificates = data.ids.map((id) => structuredClone(profile.certificates.find((item) => item.id === id)));
  } else throw new Error("invalid_variant_edit");
  next.revision++;
  next.status = "draft";
  return next;
}

export function rewriteResumeBullet(variant, profile, experienceId, bulletId, selection, input, expressions = null) {
  if (variantIsStale(variant, profile) || validateResumeSelection(selection, input).length ||
      selection.experience_selections.length !== 1 ||
      selection.experience_selections[0].experience_id !== experienceId ||
      selection.experience_selections[0].bullet_groups.length !== 1 || selection.skill_ids.length) {
    throw new Error("invalid_resume_selection");
  }
  const next = structuredClone(variant);
  const entry = next.experiences.find((item) => item.experienceId === experienceId);
  const bullet = entry?.bullets.find((item) => item.id === bulletId);
  const ids = selection.experience_selections[0].bullet_groups[0].evidence_ids;
  if (!bullet || ids.some((id) => !bullet.evidenceIds.includes(id))) throw new Error("invalid_resume_selection");
  const facts = input.experiences[0].evidence;
  bullet.evidenceIds = ids;
  if (expressions && (expressions.length !== 1 || expressions[0].bullets.length !== 1)) throw new Error("invalid_resume_selection");
  bullet.text = expressions ? expressions[0].bullets[0].text : ids.map((id) => own(facts, id).text).join("；");
  bullet.edited = false;
  next.status = "draft";
  next.revision++;
  return next;
}

const numbers = (text) => [...text.matchAll(/\d+(?:\.\d+)?\s*[%％]?/g)]
  .map((match) => match[0].replace(/\s+/g, ""));
const strengthened = ["独立负责", "主导", "精通", "熟练", "优化", "提升"];
export function reviewVariantEdits(variant, profile) {
  const facts = new Map(availableResumeFacts(profile).flatMap((item) => item.evidence.map((fact) => [fact.id, fact.text])));
  const errors = [];
  for (const experience of variant.experiences) for (const bullet of experience.bullets) {
    const source = bullet.evidenceIds.map((id) => facts.get(id));
    if (source.some((item) => !item)) { errors.push("stale_evidence"); continue; }
    if (!bullet.edited) continue;
    const original = source.join("；");
    if (numbers(bullet.text).some((item) => !numbers(original).includes(item)) ||
        strengthened.some((term) => bullet.text.includes(term) && !original.includes(term))) {
      errors.push("new_fact_requires_profile_evidence");
    }
  }
  return errors;
}

export { printResumeHtml } from "./resume-print.mjs";
