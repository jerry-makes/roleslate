// @ts-check
/**
 * @typedef {import('./semantic-structure').StructuralSchema} StructuralSchema
 * @typedef {import('./semantic-structure').InputFields} InputFields
 * @typedef {import('./semantic-structure').ResponseFields} ResponseFields
 */

const SCHEMA_KEYWORDS = new Set(["$schema", "type", "additionalProperties", "required", "properties", "items", "minItems", "minLength", "enum"]);

/** @param {StructuralSchema} schema */
function assertSupportedSchema(schema) {
  if (!schema || typeof schema !== "object") throw new Error("Invalid structural schema");
  for (const key of Object.keys(schema)) if (!SCHEMA_KEYWORDS.has(key)) throw new Error(`Unsupported structural schema keyword: ${key}`);
  if (schema.type === "array" && !schema.items) throw new Error("Array schema requires items");
  for (const child of Object.values(schema.properties ?? {})) assertSupportedSchema(child);
  if (schema.items) assertSupportedSchema(schema.items);
}

/** @param {unknown} value @param {StructuralSchema} schema @param {string} [path] @param {string[]} [errors] @returns {string[]} */
export function validateShape(value, schema, path = "$", errors = []) {
  if (schema.type === "object") {
    if (value === null || typeof value !== "object" || Array.isArray(value)) { errors.push(`${path}: object required`); return errors; }
    for (const key of schema.required ?? []) if (!(key in value)) errors.push(`${path}.${key}: required`);
    for (const [key, item] of Object.entries(value)) {
      if (!(key in (schema.properties ?? {}))) {
        if (schema.additionalProperties === false) errors.push(`${path}.${key}: unexpected`);
      } else validateShape(item, /** @type {Record<string,StructuralSchema>} */(schema.properties)[key], `${path}.${key}`, errors);
    }
  } else if (schema.type === "array") {
    if (!Array.isArray(value)) { errors.push(`${path}: array required`); return errors; }
    if (value.length < (schema.minItems ?? 0)) errors.push(`${path}: too few items`);
    for (const [index, item] of value.entries()) validateShape(item, /** @type {StructuralSchema} */(schema.items), `${path}[${index}]`, errors);
  } else if (schema.type === "string") {
    if (typeof value !== "string" || value.length < (schema.minLength ?? 0)) errors.push(`${path}: non-empty string required`);
  } else if (schema.type === "integer") {
    if (!Number.isInteger(value)) errors.push(`${path}: integer required`);
  } else if (schema.type === "number") {
    if (typeof value !== "number" || !Number.isFinite(value)) errors.push(`${path}: number required`);
  } else if (schema.type === "boolean") {
    if (typeof value !== "boolean") errors.push(`${path}: boolean required`);
  } else if (schema.type) {
    errors.push(`${path}: unsupported schema type`);
  }
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${path}: invalid enum`);
  return errors;
}

/** @param {string} stage @param {InputFields} input @param {ResponseFields|null} value */
export function validateBoundary(stage, input, value) {
  /** @type {string[]} */
  const errors = [];
  if (value === null || typeof value !== "object" || Array.isArray(value)) return errors;
  if (stage === "A" && Array.isArray(value.requirements)) {
    const ids = new Set();
    for (const requirement of value.requirements) {
      if (ids.has(requirement.requirement_id)) errors.push("duplicate requirement_id");
      ids.add(requirement.requirement_id);
      if (typeof requirement.jd_source_quote !== "string" || !requirement.jd_source_quote.trim() ||
          !/** @type {string} */(input.jd_text).includes(requirement.jd_source_quote)) errors.push("JD quote not traceable");
    }
  }
  if (stage === "X" && Array.isArray(value.experiences)) {
    for (const experience of value.experiences) for (const fact of experience.evidence ?? []) {
      if (typeof fact.source_quote !== "string" || !fact.source_quote.trim() ||
          !/** @type {NonNullable<InputFields['resume_text']>} */(input.resume_text).includes(fact.source_quote)) errors.push("Extraction quote not traceable");
      if (fact.needs_confirmation === false && fact.text !== fact.source_quote) {
        errors.push("Unconfirmed interpretation cannot become direct Resume fact");
      }
    }
  }
  if (["B", "B2"].includes(stage) && Array.isArray(value.assessments)) {
    const allowed = new Map(/** @type {NonNullable<InputFields['requirements']>} */(input.requirements).map((item) => [item.requirement_id, item]));
    const seen = new Set();
    for (const item of value.assessments) {
      const requirement = allowed.get(item.requirement_id);
      if (!requirement || requirement.classification === "bonus" || requirement.gate_type === "minimum_duration") errors.push("unauthorized requirement_id");
      if (seen.has(item.requirement_id)) errors.push("duplicate assessment ID");
      seen.add(item.requirement_id);
      if ("classification" in item || "importance" in item || "jd_source_quote" in item) errors.push("Stage A ownership field in Stage B");
      const evidence = item.candidate_evidence ?? [];
      for (const link of evidence) {
        const sources = stage === "B2" ? /** @type {NonNullable<InputFields['evidence_sources']>} */(input.evidence_sources).filter((source) =>
          source.id === link.source_id && source.source === link.source).map((source) => source.raw_text) :
          link.source === "resume" ? [input.resume_text] :
            link.source === "user_provided" ? /** @type {NonNullable<InputFields['user_evidence']>} */(input.user_evidence).map((entry) => entry.raw_text) : [];
        if (typeof link.source_quote !== "string" || !link.source_quote.trim() ||
            !sources.some((source) => typeof source === "string" && source.includes(link.source_quote))) errors.push("Candidate quote not traceable");
      }
      if (["not_met", "confirmed_gap"].includes(item.status) &&
          !evidence.some((link) => link.relation_to_requirement === "explicit_negative")) errors.push("negative assessment missing cited evidence");
      if (["met", "strong_support", "partial_support"].includes(item.status) &&
          !evidence.some((link) => link.relation_to_requirement === "supports")) errors.push("positive assessment missing cited evidence");
    }
    for (const item of [...(value.follow_up_candidates ?? []), ...(value.explanation_candidates ?? []),
      ...(value.resume_presentation_suggestion_candidates ?? [])]) {
      const ids = item.requirement_ids ?? [item.requirement_id];
      if (ids.some((id) => !allowed.has(id))) errors.push("candidate references unknown requirement_id");
      if (item.candidate_source_quote !== undefined &&
          (typeof item.candidate_source_quote !== "string" || !item.candidate_source_quote.trim() ||
            !(stage === "B2" ? /** @type {NonNullable<InputFields['evidence_sources']>} */(input.evidence_sources).filter((source) =>
              source.id === item.candidate_source_id) :
              [input.resume_text, .../** @type {NonNullable<InputFields['user_evidence']>} */(input.user_evidence).map((entry) => entry.raw_text)]
                .map((raw_text) => ({ raw_text })))
              .some((source) => typeof source.raw_text === "string" && source.raw_text.includes(/** @type {string} */(item.candidate_source_quote))))) errors.push("suggestion quote not traceable");
    }
  }
  return errors;
}

/** @param {string} stage @param {InputFields} input @param {string} prompt @param {StructuralSchema} schema @param {boolean} [allowNoMatches] */
export function validateInput(stage, input, prompt, schema, allowNoMatches) {
  if (!["A", "B", "B2", "X", "R", "E", "F", "JOB_SIMPLE_CLASSIFICATION", "JOB_RISK_REVIEW"].includes(stage) || typeof prompt !== "string" || !prompt.trim() ||
      schema?.type !== "object" || !input || typeof input !== "object") throw new Error("Invalid semantic action configuration");
  assertSupportedSchema(schema);
  if(stage==='JOB_RISK_REVIEW'&&(Object.keys(input).sort().join()!=='company,jd_text,job_title'||typeof input.jd_text!=='string'||!input.jd_text.trim()||typeof input.company!=='string'||typeof input.job_title!=='string'))throw Error('Invalid risk review input');
  if(stage==='F'&&input.kind==='resume_job_materials'){
    /** @param {unknown} value @param {string} allowed */
    const keys=(value,allowed)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(',')===allowed;
    /** @param {unknown} v @param {number} limit */
    const text=(v,limit)=>typeof v==='string'&&v.trim()&&v.length<=limit;
    const rows=input.resume?.editable, candidates=input.candidates;
    if(!keys(input,'candidates,job,kind,resume')||!keys(input.job,'text,title')||!text(/** @type {NonNullable<InputFields['job']>} */(input.job).text,6500)||!text(/** @type {NonNullable<InputFields['job']>} */(input.job).title,200)||!keys(input.resume,'editable')||
      !Array.isArray(rows)||!rows.length||new Set(rows.map(b=>b.bulletId)).size!==rows.length||rows.reduce((n,b)=>n+(b.text?.length??0),0)>8500||
      rows.some(b=>!keys(b,'bulletId,entryType,experienceId,replaceable,text,title')||!text(b.bulletId,120)||!text(b.experienceId,100)||!text(b.text,1500)||!text(b.title,200)||!['experience','manual'].includes(b.entryType)||typeof b.replaceable!=='boolean')||
      !Array.isArray(candidates)||candidates.length>6||new Set(candidates.map(c=>c.id)).size!==candidates.length||candidates.some(c=>!keys(c,'id,text,title')||!text(c.id,100)||!text(c.title,200)||!text(c.text,900)))throw Error('Resume job material selection requires bounded visible descriptions and distinct confirmed facts');
  }else if(stage==='F'&&input.kind==='resume_optimization'){
    if(Object.keys(input).some(k=>!['kind','job','resume'].includes(k))||typeof input.job?.text!=='string'||!input.job.text.trim()||!Array.isArray(input.job.requirements)||!Array.isArray(input.resume?.facts)||!Array.isArray(input.resume?.editable)||!input.resume.editable.length||new Set(input.resume.editable.map(b=>b.bulletId)).size!==input.resume.editable.length||input.resume.editable.some(b=>typeof b.bulletId!=='string'||typeof b.experienceId!=='string'||typeof b.text!=='string'||!b.text.trim()))throw Error('Whole resume optimization requires source-bound descriptions and separate JD');
  }else if (stage === "F" && (!input.experience || !Array.isArray(input.experience.evidence) ||
      !input.experience.evidence.length || !Array.isArray(input.requirements) ||
      !["concise", "relevance", "restate"].includes(/** @type {string} */(input.goal)) ||
      !["generate", "rewrite"].includes(input.mode ?? "generate") ||
      Object.keys(input).some((key) => !["experience", "requirements", "goal", "mode"].includes(key)))) {
    throw new Error("Resume expression requires one Experience and selected facts");
  }
  if (stage === "E" && (!Array.isArray(input.evidence) || !Array.isArray(input.skills) ||
      !input.evidence.length && !input.skills.length || typeof input.context !== "string" ||
      typeof input.requested_direction !== "string" || Object.keys(input).some((key) =>
        !["evidence", "skills", "context", "requested_direction"].includes(key))))
    throw new Error("Role exploration requires active Profile facts and separate context");
  if (stage === "A" && (Object.keys(input).join() !== "jd_text" || typeof input.jd_text !== "string" || !input.jd_text.trim())) throw new Error("Stage A accepts JD text only");
  if (stage === "X" && (Object.keys(input).join() !== "resume_text" ||
      typeof input.resume_text !== "string" || !input.resume_text.trim())) {
    throw new Error("Resume fact extraction accepts confirmed Resume text only");
  }
  if (stage === "B" && (!Array.isArray(input.requirements) || typeof input.resume_text !== "string" || !Array.isArray(input.user_evidence))) throw new Error("Stage B requires fixed requirements and candidate sources");
  if (stage === "B" && /** @type {NonNullable<InputFields['user_evidence']>} */(input.user_evidence).some((item) => item?.source !== "user_provided" || typeof item.raw_text !== "string" || !item.raw_text.trim())) throw new Error("Stage B user evidence requires source and raw text");
  if (stage === "B" && /** @type {NonNullable<InputFields['requirements']>} */(input.requirements).some((item) => item.classification === "bonus" || item.gate_type === "minimum_duration")) throw new Error("Stage B accepts assessable Gate/Core requirements only");
  if ((stage === "B" || stage === "B2") && input.previous_analysis !== undefined) {
    const prior = input.previous_analysis;
    if (input.mode !== "localized_update" || typeof prior?.jd_text !== "string" || !prior.jd_text.trim() ||
        !prior.previous_decision || !Array.isArray(prior.prior_assessments) ||
        !Array.isArray(prior.follow_ups) || !Array.isArray(prior.submitted_answers)) {
      throw new Error("A historical supplement requires its original decision and evidence");
    }
  }
  if (stage === "B2") {
    if (!Array.isArray(input.requirements) || !Array.isArray(input.evidence_sources) || (!allowNoMatches && !input.evidence_sources.length) ||
        Object.keys(input).some((key) => !["requirements", "evidence_sources", "mode", "target_requirement_id", "previous_analysis"].includes(key)) ||
        (input.mode !== undefined && (input.mode !== "localized_update" ||
          typeof input.target_requirement_id !== "string" || !input.target_requirement_id)) ||
        input.requirements.some((item) => item.classification === "bonus" || item.gate_type === "minimum_duration") ||
        input.evidence_sources.some((item) => !item || typeof item.id !== "string" || !item.id ||
          !["resume", "user_provided"].includes(item.source) || typeof item.raw_text !== "string" || !item.raw_text.trim()) ||
        new Set(input.evidence_sources.map((item) => item.id)).size !== input.evidence_sources.length ||
        "resume_text" in input || "user_evidence" in input) throw new Error("Stage B V2 requires active, distinct candidate sources");
  }
  if (stage === "R" && (!Array.isArray(input.requirements) || !Array.isArray(input.experiences) ||
      !input.experiences.length || !Array.isArray(input.skills) ||
      !["generate", "rewrite"].includes(/** @type {string} */(input.mode)))) {
    throw new Error("Resume generation requires fixed Job and active Profile facts");
  }
}
