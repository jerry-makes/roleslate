// @ts-check
/** @import {RoleProfile, RoleInput, Evidence, Suggestion, RoleOutput, Exploration, SavedDirection, RoleState, RoleEdit, FactChanges} from './role-contract' */
/** @import {Projection} from './profile-fact-corrections.mjs' */
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { activeEvidenceSources, currentEvidenceForRefs, inspectFactCorrections, validateProfile } from "./profile.mjs";
import {factChangesFor,retiredFactReferences} from "./profile-fact-corrections.mjs";
import { createSemanticExecutor } from "./semantic.mjs";

export const rolePrompt = readFileSync(new URL("./contracts/role-exploration-v1.md", import.meta.url), "utf8");
export const roleSchema = JSON.parse(readFileSync(new URL("./contracts/role-exploration-v1.schema.json", import.meta.url), "utf8"));
/** @param {string} name */
const nameKey = (name) => name.trim().toLowerCase();
/** @param {unknown} value */
const digest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
/** @param {string[]} items */
const distinct = (items) => new Set(items).size === items.length;

/** @param {RoleProfile} profile @returns {RoleInput} */
export function explorationInput(profile, { context = "", requested_direction = "" } = {}) {
  validateProfile(profile);
  if (typeof context !== "string" || typeof requested_direction !== "string")
    throw new Error("invalid_exploration_input");
  /** @type {Pick<Evidence,"id"|"raw_text"|"source">[]} */
  const active = activeEvidenceSources(profile);
  const evidence = active.map((source) => {
    const fact = /** @type {import("./profile-fact-corrections.mjs").Fact} */ (profile.evidence.find((item) => item.id === source.id));
    const experience = /** @type {import("./experience-document.mjs").Experience} */ (profile.experiences.find((item) => item.id === fact.experienceId));
    return { ...source, experience_id: experience.id, experience_title: experience.title };
  });
  const skills = profile.skills.filter((item) => !item.supportLost &&
    (!item.evidenceId || active.some((source) => source.id === item.evidenceId)))
    .map((item) => ({ id: item.id, name: item.name, evidence_id: item.evidenceId ?? "", source: "user_declared" }));
  if(!evidence.length&&!skills.length)throw Error(inspectFactCorrections(profile).issues.size?"profile_evidence_needs_review":"no_active_evidence");
  return { evidence, skills, context: context.trim(), requested_direction: requested_direction.trim() };
}

/** @param {RoleProfile} profile */
export function explorationSnapshot(profile) {
  // Empty Profiles are valid for invalidation/deletion checks, not generation.
  try { const { evidence, skills } = explorationInput(profile); return digest({ evidence, skills }); }
  catch (error) { if(!["no_active_evidence","profile_evidence_needs_review"].includes(/** @type {Error} */ (error).message))throw error; return digest({ evidence: [], skills: [] }); }
}

/** @param {RoleOutput} value @param {RoleInput} input */
export function validateRoleOutput(value, input) {
  const errors = [], directions = value?.directions;
  if (!Array.isArray(directions)) return ["Directions required"];
  if (directions.length === 0)
    errors.push("Direction count outside allowed range");
  if (!distinct(directions.map((item) => nameKey(item.name)))) errors.push("Duplicate identical direction");
  const refs = new Map(input.evidence.map((item) => [item.id, item]));
  const skills = new Set(input.skills.map((item) => item.id));
  for (const item of directions) {
    const ids = [...item.supporting_evidence_ids, ...item.why_explore.flatMap((why) => why.evidence_ids)];
    if (ids.some((id) => !refs.has(id))) errors.push("Invalid or deleted Evidence ID");
    if ([...item.skill_ids, ...item.why_explore.flatMap((why) => why.skill_ids)].some((id) => !skills.has(id)))
      errors.push("Invalid Skill declaration ID");
    if (!distinct(item.supporting_evidence_ids) || !distinct(item.skill_ids)) errors.push("Repeated references");
    if (!item.why_explore.length || item.next_steps.length < 1)
      errors.push("Reason and a next step required");
    for (const why of item.why_explore) {
      if (why.basis === "interest" && !input.context && !input.requested_direction) errors.push("Interest without user context");
      if (why.basis === "evidence" && !why.evidence_ids.length && !why.skill_ids.length) errors.push("Unsupported reason");
    }
    for (const gap of item.explicit_gaps) {
      const source = refs.get(gap.evidence_id);
      if (!source || source.source !== "user_provided" || gap.relation !== "explicit_negative" ||
          !gap.source_quote.trim() || !source.raw_text.includes(gap.source_quote))
        errors.push("Explicit gap requires traceable user-provided negative evidence");
    }
    if (/Top\s*\d|匹配度|推荐指数|成功率|五星|最佳选择|最适合|第[一二三123]名/i.test(JSON.stringify(item)))
      errors.push("Career scoring or ranking is forbidden");
  }
  return errors;
}

/** @param {Suggestion} item @param {Evidence[]} evidence @param {Projection} corrections */
function roleRetiredFacts(item,evidence,corrections){
  const supporting=new Set(item.supporting_evidence_ids??[]),byId=new Map(evidence.map(f=>[f.id,f]));
  /** @param {Iterable<string>} ids */
  const used=(ids)=>/** @type {Evidence[]} */ ([...ids].map(id=>byId.get(id)).filter(Boolean));
  const changes=[...retiredFactReferences(corrections,used(supporting),item.overview)];
  for(const reason of item.why_explore??[])if(reason.basis==='evidence')
    changes.push(...retiredFactReferences(corrections,used(reason.evidence_ids??[]),reason.text));
  return [...new Map(changes.map(c=>[c.original.id,c])).values()];
}

export function createRoleExplorer(execute = createSemanticExecutor()) {
  return /** @param {RoleProfile} profile @param {Partial<Pick<RoleInput,"context"|"requested_direction">>} [options] */ async (profile, options = {}) => {
    const input = explorationInput(profile, options);
    const corrections=inspectFactCorrections(profile);
    const result = await execute({ stage: "E", input, prompt: rolePrompt, schema: roleSchema,
      validateResult: (value) => {
        const errors=validateRoleOutput(/** @type {RoleOutput} */ (value),input);
        if(!errors.length&&/** @type {RoleOutput} */ (value).directions.some(item=>roleRetiredFacts(item,input.evidence,corrections).length))
          errors.push('A career direction repeats an obsolete earlier count instead of its current cited evidence');
        return errors;
      } });
    return result.ok ? { ...result, input } : result;
  };
}

/** @param {RoleProfile} profile @param {RoleOutput} output @param {RoleInput} input @returns {Exploration} */
export function explorationFromOutput(profile, output, input) {
  const stamp = new Date().toISOString();
  const facts = new Map(input.evidence.map((item) => [item.id, item]));
  const skills = new Map(input.skills.map((item) => [item.id, item]));
  return { id: randomUUID(), context: input.context, requestedDirection: input.requested_direction,
    created_at: stamp, directions: output.directions.map((item) => {
      const evidenceIds = new Set([...item.supporting_evidence_ids,
        ...item.why_explore.flatMap((why) => why.evidence_ids), ...item.explicit_gaps.map((gap) => gap.evidence_id)]);
      const skillIds = new Set([...item.skill_ids, ...item.why_explore.flatMap((why) => why.skill_ids)]);
      return { ...item, id: randomUUID(), origin: input.requested_direction ? "manual" : "automatic",
        context: input.context, requestedDirection: input.requested_direction, notes: "",
        dependencies: { evidence: [...evidenceIds].map((id) => /** @type {Evidence} */ (facts.get(id))),
          skills: [...skillIds].map((id) => /** @type {RoleInput["skills"][number]} */ (skills.get(id))) },
        profileSnapshot: explorationSnapshot(profile), stale: false, created_at: stamp, updated_at: stamp };
    }) };
}

// Presentation only: keep the stored report and its original quotations
// intact. Readers may open the old report explicitly to see them.
/** @param {RoleState} state @param {RoleProfile} profile */
export function presentRoleState(state,profile){
  const view=inspectFactCorrections(profile);
  if(!view.updates.size&&!view.issues.size)return state;
  /** @param {SavedDirection} row */
  const read=row=>{
    const oldRefs=row.dependencies.evidence.filter(f=>f?.id);
    const raw=factChangesFor(view,oldRefs.map(f=>({id:f.id,archivedText:f.raw_text})));
    const contradictions=roleRetiredFacts(row,oldRefs,view);
    if(!raw&&!contradictions.length)return row;
    /** @type {FactChanges} */
    const factChanges={needsReview:raw?.needsReview??[],
      corrected:[...new Map([...(raw?.corrected??[]),...contradictions].map(c=>[c.original.id,c])).values()]};
    const changed=new Set(factChanges.corrected.map(change=>change.current.id));
    factChanges.retained=currentEvidenceForRefs(profile,row.supporting_evidence_ids??[]).filter(/** @param {import("./profile-fact-corrections.mjs").FactRow} f */ f=>!changed.has(f.id));
    return {...row,stale:true,factChanges};
  };
  return {...state,latest:state.latest?{...state.latest,directions:state.latest.directions.map(read)}:null,
    saved:state.saved.map(read),...(state.unbookmarked?{unbookmarked:state.unbookmarked.map(read)}:{})};
}

/** @param {RoleState} state @param {RoleProfile} profile */
export function reconcileRoleDirections(state, profile) {
  let input;
  try { input = explorationInput(profile); }
  catch (error) { if(!["no_active_evidence","profile_evidence_needs_review"].includes(/** @type {Error} */ (error).message))throw error; input = { evidence: [], skills: [] }; }
  const facts = new Map(input.evidence.map((item) => [item.id, item]));
  const skills = new Map(input.skills.map((item) => [item.id, item]));
  for (const direction of [...(state.latest?.directions ?? []), ...state.saved, ...(state.unbookmarked ?? [])]) {
    if (direction.dependencies.evidence.some((old) => digest(old) !== digest(facts.get(old.id) ?? null)) ||
        direction.dependencies.skills.some((old) => digest(old) !== digest(skills.get(old.id) ?? null))) direction.stale = true;
  }
  return state;
}

/** @param {RoleState} state @param {string} operation @param {RoleEdit} [edit] */
export function editRoleState(state, operation, { direction_id, notes = "", scope } = {}) {
  const copy = structuredClone(state);
  if (operation === "remove_direction" && !/** @type {(string|undefined)[]} */ (["all", "saved"]).includes(scope)) throw new Error("invalid_role_edit");
  if (operation === "remove_direction" && scope === "all") {
    const current = copy.latest?.directions ?? [];
    const saved = copy.saved, retained = copy.unbookmarked ?? [];
    const result = current.find(item => item.id === direction_id);
    /** @type {Set<string>} */
    const fallbackIds = new Set();
    // The notebook can display an older saved snapshot when the original exploration is gone.
    // Only suppress copies that backed this particular row; a future exploration has a new ID.
    const displayedCopy = saved.find(item => item.id === direction_id || item.source_direction_id === direction_id)
      ?? (result && saved.find(item => nameKey(item.name) === nameKey(result.name)));
    if (displayedCopy) fallbackIds.add(displayedCopy.id);
    for (const item of retained) {
      if (item.id === direction_id || item.displayed_result_id === direction_id) fallbackIds.add(item.id);
    }
    const excluded = new Set(copy.excludedFromAll ?? []);
    if (!result && (!/** @type {ReadonlySet<string|undefined>} */ (fallbackIds).has(direction_id) || /** @type {ReadonlySet<string|undefined>} */ (excluded).has(direction_id))) throw new Error("role_direction_unavailable");
    if (result) /** @type {Exploration} */ (copy.latest).directions = current.filter(item => item.id !== direction_id);
    if (fallbackIds.size) copy.excludedFromAll = [...new Set([...excluded, ...fallbackIds])];
  } else if (operation === "remove_direction" && scope === "saved") {
    const saved = copy.saved.find(item => item.id === direction_id);
    if (!saved) throw new Error("role_direction_unavailable");
    // A replacement keeps the bookmark ID but comes from a new exploration result.
    const linkedIds = new Set([saved.id, saved.source_direction_id].filter(Boolean));
    copy.saved = copy.saved.filter(item => item.id !== saved.id);
    if (copy.latest) copy.latest.directions = copy.latest.directions.filter(item => !linkedIds.has(item.id));
    if (copy.unbookmarked) copy.unbookmarked = copy.unbookmarked.filter(item => !linkedIds.has(item.id));
  } else if (operation === "delete") {
    const previous = copy.saved.find(item => item.id === direction_id);
    if (previous) {
      copy.saved = copy.saved.filter(item => item.id !== direction_id);
      const current = copy.latest?.directions.find(item => nameKey(item.name) === nameKey(previous.name));
      const receipt = current && current.id !== previous.id ? { ...previous, displayed_result_id: current.id } : previous;
      copy.unbookmarked = [...(copy.unbookmarked ?? []).filter(item => item.id !== direction_id), receipt];
    }
  }
  else if (["save", "replace_saved"].includes(operation)) {
    const retained = copy.unbookmarked?.find(item => item.id === direction_id || item.displayed_result_id === direction_id);
    const current = copy.latest?.directions.find(item => item.id === direction_id);
    if (!current && /** @type {readonly (string|undefined)[]|undefined} */ (copy.excludedFromAll)?.includes(direction_id)) throw new Error("role_direction_unavailable");
    const item = current ?? retained;
    if (!item || (operation === "replace_saved" && item.stale && !retained)) throw new Error("role_direction_unavailable");
    const index = copy.saved.findIndex((old) => nameKey(old.name) === nameKey(item.name));
    if (operation === "replace_saved") {
      if (index < 0) throw new Error("role_direction_unavailable");
      const old = copy.saved[index];
      copy.saved[index] = { ...item, id: old.id, source_direction_id: item.source_direction_id ?? item.id, notes: old.notes, created_at: old.created_at };
    } else if (index < 0) {
      if (retained) {
        const restored = structuredClone(retained);
        delete restored.displayed_result_id;
        copy.saved.push(restored);
        copy.unbookmarked = /** @type {SavedDirection[]} */ (copy.unbookmarked).filter(row => row.id !== retained.id);
      } else copy.saved.push(structuredClone(item));
    }
  } else if (operation === "notes") {
    const item = copy.saved.find((item) => item.id === direction_id);
    if (!item || typeof notes !== "string" || notes.length > 2000) throw new Error("invalid_role_edit");
    item.notes = notes; item.updated_at = new Date().toISOString();
  } else throw new Error("invalid_role_edit");
  return copy;
}

/** @param {RoleState} state */
export function validateRoleState(state) {
  if (!state || !Array.isArray(state.saved) || state.latest !== null &&
      (!state.latest || !Array.isArray(state.latest.directions))) throw new Error("invalid_role_state");
  if (state.excludedFromAll !== undefined && (!Array.isArray(state.excludedFromAll) || state.excludedFromAll.some(id => typeof id !== "string" || !id))) throw new Error("invalid_role_state");
  if (state.unbookmarked !== undefined && !Array.isArray(state.unbookmarked)) throw new Error("invalid_role_state");
  for (const item of [...state.saved, ...(state.latest?.directions ?? []), ...(state.unbookmarked ?? [])]) {
    if (typeof item.id !== "string" || !item.id || typeof item.name !== "string" ||
        !item.dependencies || !Array.isArray(item.dependencies.evidence) || !Array.isArray(item.dependencies.skills))
      throw new Error("invalid_role_state");
  }
  return state;
}
