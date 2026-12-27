// @ts-check
/** @import {Profile, Extracted, Experience, ExperienceEdit, Fact, FactEdit, SourceEdit, Point} from './profile-contract' */
/** @import {Details} from './experience-document.mjs' */
import { createHash, randomUUID } from "node:crypto";
import {supportEdits} from './profile-support.mjs';
import {saveDocument} from './experience-document.mjs';
import {currentFactCorrections} from './profile-fact-corrections.mjs';
import { PROFILE_URL_LIMIT, profileUrlFields, EXPECTED_CITY_LIMIT, TARGET_ROLE_LIMIT, personalInformationError, personalInformationKeys, studyModeText } from "./public/profile-fields.mjs";
import {factCategories} from './public/profile-content.mjs';
import {experienceStructure,detailSourcesAfterEdit,experienceDetailLabels} from './public/experience-structure.mjs';

/** @typedef {{id:string;source:string;raw_text:string}} EvidenceSource */
const id = () => randomUUID();
/** @param {unknown} value */
const nonempty = (value) => typeof value === "string" && !!value.trim();
/** @type {ReadonlySet<string|undefined>} */
const experienceKinds = new Set(["project", "internship", "work", "education", "organization", "campus", "competition", "other"]);
/** @param {string} text */
const resumeLines = (text) => text.split(/\r?\n/).map((raw_text, index) => ({ index, raw_text }))
  .filter((line) => line.raw_text.trim());

const support = supportEdits({id,nonempty,validateProfile});
// HTTP and recovery callers provide untyped input. The selected operation owns
// its field validation; the existing own-property check precedes dispatch.
const profileEdits = {
  add_experience: addExperience,
  edit_experience: editExperience,
  set_personal_information: savePersonalInformation,
  set_education_mode: saveEducationMode,
  add_certificate: addCertificate,
  save_certificate: saveCertificate,
  /** @param {Profile} profile @param {{certificateId:string}} data */
  delete_certificate: (profile, data) => deleteCertificate(profile, data.certificateId),
  /** @param {Profile} profile @param {{experienceId:string}} data */
  delete_experience: (profile, data) => removeExperience(profile, data.experienceId),
  add_fact: addOwnedUserFact,
  move_fact: moveFact,
  review_resume_fact: reviewResumeFact,
  correct_fact: addUserFact,
  /** @param {Profile} profile @param {{evidenceId:string}} data */
  delete_fact: (profile, data) => removeFact(profile, data.evidenceId),
  /** @param {Profile} profile @param {{evidenceId:string;text:string}} data */
  confirm_fact: (profile, data) => resolvePendingFact(profile, data.evidenceId, data.text),
  /** @param {Profile} profile @param {{evidenceId:string;disposition?:string}} data */
  defer_fact: (profile, data) => deferPendingFact(profile, data.evidenceId, data.disposition),
  add_skill: addSkill,
  set_skills: setSkills,
  save_experience: saveExperience,
  save_experience_document: saveExperienceDocument,
  archive_experience: archiveExperience,
  restore_archived_experience: restoreArchivedExperience,
  purge_archived_experience: purgeArchivedExperience,
  save_fact_points: saveFactPoints,
  archive_source: archiveSource,
  /** @param {Profile} profile @param {SourceEdit} data */
  delete_source: (profile, data) => setSourceDeleted(profile, data, true),
  /** @param {Profile} profile @param {SourceEdit} data */
  recover_source: (profile, data) => setSourceDeleted(profile, data, false),
  /** @param {Profile} profile @param {{sourceId:string}} data */
  restore_source: (profile, data) => setSourceArchived(profile, data.sourceId, false),
  /** @param {Profile} profile */
  clear_experience_archive: profile=>({...emptyProfile(),revision:profile.revision+1}),
};

/** @param {Profile} profile @param {string} operation @param {unknown} [data] */
export function applyProfileEdit(profile, operation, data = {}) {
  if (!Object.hasOwn(profileEdits, operation)) throw new Error("invalid_profile_operation");
  return /** @type {(profile:Profile,data:unknown)=>Profile} */ (profileEdits[/** @type {keyof typeof profileEdits} */ (operation)])(profile, data);
}

/** @returns {Profile} */
export function emptyProfile() {
  return { schemaVersion: 1, revision: 0, resumeText: "", experiences: [], evidence: [], skills: [] };
}

/** @param {unknown} value */
export function validateProfile(value) {
  const profile = /** @type {Profile} */ (value);
  if (!profile || profile.schemaVersion !== 1 || !Number.isSafeInteger(profile.revision) ||
      profile.revision < 0 || typeof profile.resumeText !== "string" ||
      profile.legacySourceDeleted != null && typeof profile.legacySourceDeleted !== "boolean" ||
      !Array.isArray(profile.experiences) || !Array.isArray(profile.evidence) ||
      !Array.isArray(profile.skills)) throw new Error("invalid_profile");
  const ids = new Set(), experienceIds = new Set(profile.experiences.map((item) => item?.id));
  if(profile.experienceArchive!=null){
    if(!Array.isArray(profile.experienceArchive)||new Set(profile.experienceArchive.map(r=>r?.experience?.id)).size!==profile.experienceArchive.length)throw Error('invalid_experience_archive');
    for(const r of profile.experienceArchive){if(!r||!Array.isArray(r.evidence)||!Number.isFinite(Date.parse(r.archivedAt))||experienceIds.has(r.experience?.id))throw Error('invalid_experience_archive');validateProfile({...profile,experienceArchive:undefined,experiences:[r.experience],evidence:r.evidence,skills:[]});}
  }
  if (profile.personalInformation != null) {
    const allowed = /** @type {readonly string[]} */ (personalInformationKeys);
    if (Object.entries(profile.personalInformation).some(([key, value]) => !allowed.includes(key) ||
        typeof value !== "string" || value.length > (key === "photo" ? 300000 : key === "targetRole" ? TARGET_ROLE_LIMIT : key === "expectedCity" ? EXPECTED_CITY_LIMIT : Object.hasOwn(profileUrlFields,key) ? PROFILE_URL_LIMIT : 200)) ||
        profile.personalInformation.photo && !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(profile.personalInformation.photo))
      throw new Error("invalid_personal_information");
  }
  if (profile.certificates != null && (!Array.isArray(profile.certificates) ||
      new Set(profile.certificates.map((item) => item.id)).size !== profile.certificates.length ||
      profile.certificates.some((item) => !nonempty(item.id) || !nonempty(item.name) ||
        [item.name, item.date ?? "", item.issuer ?? "", item.description ?? ""].some((value) =>
          typeof value !== "string" || value.length > 500)))) throw new Error("invalid_certificate");
  for (const item of [...profile.experiences, ...profile.evidence, ...profile.skills]) {
    if (!nonempty(item?.id) || ids.has(item.id)) throw new Error("invalid_profile_id");
    ids.add(item.id);
  }
  for (const item of profile.experiences) {
    if(item.documentSources!=null&&(!Array.isArray(item.documentSources)||item.documentSources.some(s=>typeof s?.text!=='string'||s.text.length>100000||!Number.isFinite(Date.parse(s.at)))))throw Error('invalid_experience_sources');
    if(item.documentHistory!=null&&(!Array.isArray(item.documentHistory)||item.documentHistory.some(h=>!h||!Number.isFinite(Date.parse(h.at))||typeof h.title!=='string'||!Array.isArray(h.evidenceIds)||h.evidenceIds.some(id=>typeof id!=='string'))))throw Error('invalid_experience_sources');
    if (!nonempty(item.title) || !experienceKinds.has(item.kind) ||
        item.origin != null && !["resume", "user_provided"].includes(item.origin)) {
      throw new Error("invalid_experience");
    }
    if (item.resumeDetails != null && (typeof item.resumeDetails !== "object" || Array.isArray(item.resumeDetails) ||
        Object.entries(item.resumeDetails).some(([key, value]) => !["start", "end", "institution", "role", "major", "degree", "courses", "expectedGraduation", "location"].includes(key) ||
          typeof value !== "string" || value.length > 500))) throw new Error("invalid_experience_details");
  }
  for(const e of profile.experiences){
    if(e.resumeDetailReview!=null&&(!Array.isArray(e.resumeDetailReview)||e.resumeDetailReview.some(row=>!row||!Object.hasOwn(experienceDetailLabels,row.key)||typeof row.reason!=='string'||row.reason.length>2000||row.value!=null&&typeof row.value!=='string'||row.quote!=null&&typeof row.quote!=='string')))throw Error('invalid_experience_sources');
    if(e.resumeDetailSources!=null&&(typeof e.resumeDetailSources!=='object'||Array.isArray(e.resumeDetailSources)||Object.entries(e.resumeDetailSources).some(([key,row])=>!Object.hasOwn(experienceDetailLabels,key)||!row||typeof row.value!=='string'||typeof row.quote!=='string'||row.quote.length>100000||!/** @type {readonly (string|undefined)[]} */ (['manual','fact','title','ai_quote']).includes(row.sourceType)||row.evidenceId!=null&&typeof row.evidenceId!=='string')))throw Error('invalid_experience_sources');
  }
  const lines = resumeLines(profile.resumeText);
  if(profile.sourceDocuments!=null&&(!Array.isArray(profile.sourceDocuments)||new Set(profile.sourceDocuments.map(s=>s.id)).size!==profile.sourceDocuments.length||profile.sourceDocuments.some(s=>!nonempty(s.id)||!nonempty(s.text)||s.text.length>100000&&s.fromImport!==true||typeof s.name!=='string'||s.name.length>200||typeof s.archived!=='boolean'||s.deleted!=null&&(typeof s.deleted!=='boolean'||s.deleted&&!s.archived))))throw Error('invalid_profile_source');
  for (const item of profile.evidence) {
    if(item.category!=null&&!Object.hasOwn(factCategories,item.category))throw Error('invalid_fact_category');
    if(item.organizationQuote!=null&&(typeof item.organizationQuote!=='string'||item.organizationQuote.length>100000))throw Error('invalid_profile_evidence');
    if (item.resumeReviewState != null && !["eligible", "excluded", "needs_review"].includes(item.resumeReviewState)) {
      throw new Error("invalid_resume_review_state");
    }
    if (!experienceIds.has(item.experienceId) || !nonempty(item.text) ||
        !["resume", "user_provided", "needs_confirmation"].includes(item.origin) ||
        !["active", "inactive", "pending"].includes(item.state) ||
        item.origin === "needs_confirmation" && !["pending", "inactive"].includes(item.state) ||
        item.origin !== "needs_confirmation" && item.state === "pending" ||
        item.disposition != null && !["later", "unknown"].includes(item.disposition)) {
      throw new Error("invalid_profile_evidence");
    }
    if (["resume", "needs_confirmation"].includes(item.origin) && (!nonempty(item.sourceQuote) ||
        !profile.resumeText.includes(item.sourceQuote) ||
        !lines.some((line) => item.sourceLine === line.index && line.raw_text.includes(item.sourceQuote)) ||
        item.origin === "resume" && item.text !== item.sourceQuote)) {
      throw new Error("invalid_resume_source");
    }
    if (item.origin === "user_provided" && item.sourceQuote !== item.text) {
      throw new Error("invalid_user_source");
    }
    if (item.educationStudyMode != null && (item.origin !== "user_provided" ||
        !["full_time", "not_full_time"].includes(item.educationStudyMode))) throw new Error("invalid_user_source");
  }
  for (const item of profile.skills) {
    if(item.declaration!=null&&(typeof item.declaration!=='string'))throw Error('invalid_skill');
    if (!nonempty(item.name) || item.origin !== "user_declared" ||
        item.evidenceId != null && !profile.evidence.some((fact) => fact.id === item.evidenceId)) {
      throw new Error("invalid_skill");
    }
  }
  return profile;
}

/** @param {string} resumeText @param {unknown} input */
export function profileFromExtraction(resumeText, input) {
  const extracted = /** @type {Extracted} */ (input);
  if (!nonempty(resumeText) || !Array.isArray(extracted?.experiences)) throw new Error("invalid_extraction");
  const profile = emptyProfile();
  profile.resumeText = resumeText;
  const lines = resumeLines(resumeText);
  for (const candidate of extracted.experiences) {
    if (!nonempty(candidate.title) || !Array.isArray(candidate.evidence)) throw new Error("invalid_extraction");
    if(candidate.details!=null&&(typeof candidate.details!=='object'||Array.isArray(candidate.details)||Object.entries(candidate.details).some(([key,value])=>!Object.hasOwn(experienceDetailLabels,key)||typeof value!=='string'||value.length>500)))throw Error('invalid_experience_details');
    const experience = { id: id(), title: candidate.title, kind: candidate.kind ?? "other", origin: "resume" };
    profile.experiences.push(experience);
    for (const fact of candidate.evidence) {
      if (!nonempty(fact.text) || !nonempty(fact.source_quote) ||
          !resumeText.includes(fact.source_quote)) throw new Error("untraceable_extraction");
      const line = lines.find((item) => item.raw_text.includes(fact.source_quote));
      const direct = fact.needs_confirmation === false && fact.text === fact.source_quote && line;
      profile.evidence.push({ id: id(), experienceId: experience.id, text: fact.text,
        origin: direct ? "resume" : "needs_confirmation", state: direct ? "active" : "pending",
        sourceQuote: fact.source_quote, sourceLine: line?.index ?? null,
        question: direct ? "" : fact.question ?? "请确认这项经历的实际情况。",
        replacesId: null });
    }
  }
  for(const [index,experience]of profile.experiences.entries()){
    const mapped=experienceStructure(profile,experience,{proposedDetails:extracted.experiences[index].details??{}}),safe=Object.entries(mapped.additions).filter(([,row])=>row.sourceType==='fact'&&!row.needsReview);
    if(safe.length){experience.resumeDetails=Object.fromEntries(safe.map(([key,row])=>[key,row.value]));experience.resumeDetailSources=Object.fromEntries(safe.map(([key,row])=>[key,{...row,status:'source'}]));}
    if(mapped.reviewFields.length||mapped.conflicts.length||mapped.unresolved.length)experience.resumeDetailReview=[...mapped.reviewFields,...mapped.conflicts.map(r=>({key:r.key,reason:'同一经历的原文有不同字段值',candidates:r.candidates})),...mapped.unresolved];
  }
  return validateProfile(profile);
}

/** @param {Details} details */
function validateExperienceDates(details) {
  /** @param {unknown} value */
  const month = value => typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
  if(month(details.start) && month(details.end) && details.start > details.end) throw new Error('invalid_experience_dates');
}
/** @param {Profile} profile @param {ExperienceEdit} input */
export function addExperience(profile, { title, kind = "other", details = {} }) {
  validateProfile(profile);
  if (!nonempty(title) || !experienceKinds.has(kind)) throw new Error("experience_title_required");
  validateExperienceDates(details);
  return validateProfile({ ...profile, revision: profile.revision + 1,
    experiences: [...profile.experiences, { id: id(), title: title.trim(), kind, origin: "user_provided", resumeDetails: { ...details } }] });
}

/** @param {Profile} profile @param {ExperienceEdit} input */
export function editExperience(profile, { experienceId, title, kind, details = {}, clearedFields = [] }) {
  validateProfile(profile);
  if (!profile.experiences.some((item) => item.id === experienceId) || !nonempty(title) ||
      !experienceKinds.has(kind) || Object.entries(details).some(([key, value]) =>
        !["start", "end", "institution", "role", "major", "degree", "courses", "expectedGraduation", "location"].includes(key) ||
        typeof value !== "string" || value.length > 500)) throw new Error("invalid_experience");
  if(!Array.isArray(clearedFields)||clearedFields.some(k=>!Object.hasOwn(experienceDetailLabels,k)||details[k]!==''))throw Error('invalid_experience');
  const previous=/** @type {Experience} */ (profile.experiences.find(item=>item.id===experienceId)),detailSources=detailSourcesAfterEdit(profile,previous,details,clearedFields);
  validateExperienceDates({...previous.resumeDetails,...details});
  return validateProfile({ ...profile, revision: profile.revision + 1,
    experiences: profile.experiences.map((item) => item.id === experienceId ?
      { ...item, title: title.trim(), kind: /** @type {string} */ (kind), resumeDetails: { ...item.resumeDetails, ...details },resumeDetailSources:detailSources } : item) });
}

// Ownership is chosen by the user, never inferred from the current page or title.
/** @param {Profile} profile @param {FactEdit} data */
export function addOwnedUserFact(profile, data) {
  if (!data.newExperience) return addUserFact(profile, data);
  if (data.experienceId || data.replacesId) throw new Error("invalid_user_fact");
  const next = addExperience(profile, data.newExperience);
  const result = addUserFact(next, { ...data, experienceId: /** @type {Experience} */ (next.experiences.at(-1)).id });
  return validateProfile({ ...result, revision: profile.revision + 1 });
}

/** @param {Profile} profile @param {{evidenceId:string;experienceId?:string;newExperience?:ExperienceEdit}} input */
export function moveFact(profile, { evidenceId, experienceId, newExperience }) {
  validateProfile(profile);
  const fact = profile.evidence.find((item) => item.id === evidenceId && item.state !== "inactive");
  if (!fact || (!!experienceId === !!newExperience)) throw new Error("invalid_user_fact");
  const next = newExperience ? addExperience(profile, newExperience) : profile;
  const target = experienceId ?? /** @type {Experience} */ (next.experiences.at(-1)).id;
  if (!next.experiences.some((item) => item.id === target)) throw new Error("unknown_experience");
  return validateProfile({ ...next, revision: profile.revision + 1,
    evidence: next.evidence.map((item) => item.id === evidenceId ? { ...item, experienceId: target } : item) });
}

/** @param {Profile} profile @param {Record<string,string>} data */
export function savePersonalInformation(profile, data) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || Object.values(data).some(v => typeof v !== 'string')) throw Error('invalid_personal_information');
  // Older callers only know the original fields. Omission must not erase newer
  // optional archive fields; an explicit empty string still clears that field.
  const next = { ...profile.personalInformation, ...data };
  const error = personalInformationError(next);
  if (error) throw new Error(error);
  return validateProfile({ ...profile, revision: profile.revision + 1, personalInformation: next });
}

/** @param {Profile} profile @param {{experienceId:string; choice:string}} input */
export function saveEducationMode(profile, { experienceId, choice }) {
  validateProfile(profile);
  const text = studyModeText(profile, experienceId, choice);
  const previous = profile.evidence.findLast((item) => item.experienceId === experienceId &&
    item.state === "active" && item.educationStudyMode);
  const mode=choice === "yes" ? "full_time" : "not_full_time";
  if(previous?.educationStudyMode===mode&&previous.text===text)return profile;
  const next = addUserFact(profile, { experienceId, text, replacesId: previous?.id ?? null });
  /** @type {Fact} */ (next.evidence.at(-1)).educationStudyMode = mode;
  return validateProfile(next);
}
/** @param {Profile} profile @param {import('./profile-support.mjs').CertificateInput} data */
export function addCertificate(profile, data) {
  return support.addCertificate(profile,data);
}

/** @param {Profile} profile @param {import('./profile-support.mjs').CertificateInput} data */
export function saveCertificate(profile,data) {
  return support.saveCertificate(profile,data);
}

/** @param {Profile} profile @param {string} certificateId */
export function deleteCertificate(profile, certificateId) {
  return support.deleteCertificate(profile,certificateId);
}

/** @param {Profile} profile @param {string} experienceId */
export function removeExperience(profile, experienceId) {
  validateProfile(profile);
  if (!profile.experiences.some((item) => item.id === experienceId)) throw new Error("unknown_experience");
  const removedFacts = /** @type {ReadonlySet<string|null|undefined>} */ (new Set(profile.evidence.filter((item) => item.experienceId === experienceId)
    .map((item) => item.id)));
  return validateProfile({ ...profile, revision: profile.revision + 1,
    experiences: profile.experiences.filter((item) => item.id !== experienceId),
    evidence: profile.evidence.filter((item) => item.experienceId !== experienceId),
    skills: profile.skills.filter((item) => !removedFacts.has(item.evidenceId)) });
}

/** @param {Profile} profile */
export function removeResumeSource(profile) {
  validateProfile(profile);
  if (!profile.resumeText) throw new Error("resume_source_missing");
  const evidence = profile.evidence.filter((item) => item.origin === "user_provided");
  const resumeExperienceIds = new Set(profile.evidence.filter((item) => item.origin !== "user_provided")
    .map((item) => item.experienceId));
  const kept = /** @type {ReadonlySet<string|null|undefined>} */ (new Set(evidence.map((item) => item.id)));
  const cleaned = evidence.map((item) => ({ ...item,
    replacesId: kept.has(item.replacesId) ? item.replacesId : null }));
  const owners = new Set(cleaned.map((item) => item.experienceId));
  const experiences = profile.experiences.filter((item) => owners.has(item.id) ||
    item.origin === "user_provided").map((item) => resumeExperienceIds.has(item.id) ?
      { ...item, title: "用户补充的经历", kind: "other", origin: "user_provided" } : item);
  const skills = profile.skills.map((item) => kept.has(item.evidenceId) || !item.evidenceId ? item :
    { ...item, evidenceId: null, supportLost: true });
  return validateProfile({ ...profile, revision: profile.revision + 1, resumeText: "", legacySourceDeleted:false,
    experiences, evidence: cleaned, skills });
}

/** @param {Profile} profile @param {string} resumeText @param {Profile|Extracted} extracted */
export function replaceResumeSource(profile, resumeText, extracted) {
  const fresh = extracted?.schemaVersion === 1 ? validateProfile(extracted) :
    profileFromExtraction(resumeText, extracted);
  if (fresh.resumeText !== resumeText) throw new Error("invalid_extraction");
  const old = profile.resumeText ? removeResumeSource(profile) : validateProfile(profile);
  return validateProfile({ ...old, revision: profile.revision + 1, resumeText, legacySourceDeleted:false,
    experiences: [...old.experiences, ...fresh.experiences],
    evidence: [...old.evidence, ...fresh.evidence] });
}

/** @param {Profile} profile @param {FactEdit} input */
export function addUserFact(profile, { experienceId, text, replacesId = null, jobContext = null,
  resumeReviewState = "needs_review" }) {
  validateProfile(profile);
  if (!profile.experiences.some((item) => item.id === experienceId) || !nonempty(text)) {
    throw new Error("invalid_user_fact");
  }
  const old = replacesId ? profile.evidence.find((item) => item.id === replacesId &&
    item.experienceId === experienceId && item.state !== "inactive") : null;
  if (replacesId && !old) throw new Error("unknown_fact_to_replace");
  const evidence = profile.evidence.map((item) => item.id === replacesId ? { ...item, state: "inactive" } : item);
  evidence.push({ id: id(), experienceId: /** @type {string} */ (experienceId), text: text.trim(), origin: "user_provided", state: "active",
    sourceQuote: text.trim(), sourceLine: null, question: "", replacesId, jobContext, resumeReviewState });
  return validateProfile({ ...profile, revision: profile.revision + 1, evidence });
}

/** @param {Profile} profile @param {{evidenceId:string;resumeReviewState:string}} input */
export function reviewResumeFact(profile, { evidenceId, resumeReviewState }) {
  validateProfile(profile);
  if (!["eligible", "excluded", "needs_review"].includes(resumeReviewState) ||
      !profile.evidence.some(item => item.id === evidenceId && item.state === "active")) {
    throw new Error("invalid_resume_review_state");
  }
  return { ...profile, revision: profile.revision + 1, evidence: profile.evidence.map(item =>
    item.id === evidenceId ? { ...item, resumeReviewState } : item) };
}

/** @param {Profile} profile @param {string} evidenceId */
export function removeFact(profile, evidenceId) {
  validateProfile(profile);
  if (!profile.evidence.some((item) => item.id === evidenceId && item.state !== "inactive")) {
    throw new Error("unknown_fact");
  }
  return { ...profile, revision: profile.revision + 1,
    evidence: profile.evidence.map((item) => item.id === evidenceId ? { ...item, state: "inactive" } : item) };
}

/** @param {Profile} profile @param {{name:string;evidenceId?:string|null}} data */
export function addSkill(profile, data) {
  return support.addSkill(profile,data);
}

/** @param {Profile} profile @param {Parameters<typeof support.setSkills>[1]} data */
export function setSkills(profile,data) {
  return support.setSkills(profile,data);
}

/** @param {Profile} profile @param {{text:string; name?:string; fromImport?:boolean}} input */
export function saveSource(profile,{text,name,fromImport=false}){
  validateProfile(profile);
  if(!nonempty(text)||text.length>100000&&fromImport!==true||name!==undefined&&(typeof name!=='string'||name.length>200))throw Error('invalid_profile_source');
  const sources=profile.sourceDocuments??[];
  if(sources.some(s=>!s.archived&&s.text===text&&(name===undefined||s.name===name)))return profile;
  return validateProfile({...profile,revision:profile.revision+1,sourceDocuments:[...sources,{id:id(),text,name:name??'简历原文',archived:false,...(fromImport===true?{fromImport:true}:{})}]});
}
/** @param {Profile} profile @param {string} sourceId @param {boolean} archived */
function setSourceArchived(profile, sourceId, archived) {
  validateProfile(profile);
  const sources = profile.sourceDocuments ?? [];
  const source = sources.find(item => item.id === sourceId);
  if (!source || source.deleted) throw Error('invalid_profile_source');
  if (source.archived === archived) return profile;
  return {...profile, revision:profile.revision + 1, sourceDocuments:sources.map(item => item === source ? {...item, archived} : item)};
}
/** @param {Profile} profile @param {SourceEdit} input @param {boolean} deleted */
function setSourceDeleted(profile, {sourceId, legacy}, deleted) {
  validateProfile(profile);
  if (legacy === true && sourceId === undefined) {
    if (!profile.resumeText || Boolean(profile.legacySourceDeleted) === deleted) throw Error('invalid_profile_source');
    return validateProfile({...profile, revision:profile.revision + 1, legacySourceDeleted:deleted});
  }
  const sources = profile.sourceDocuments ?? [];
  const source = sources.find(item => item.id === sourceId);
  if (!source || Boolean(source.deleted) === deleted || deleted && source.archived) throw Error('invalid_profile_source');
  return validateProfile({...profile, revision:profile.revision + 1, sourceDocuments:sources.map(item =>
    item === source ? {...item, archived:deleted, deleted} : item)});
}
/** @param {Profile} profile @param {{sourceId:string}} input */
export function archiveSource(profile, {sourceId}) {
  return setSourceArchived(profile, sourceId, true);
}
/** @param {Profile} profile @param {ExperienceEdit} input */
export function saveExperience(profile,{experienceId,title,kind,details={},points=[],clearedFields=[]}){if(!Array.isArray(points))throw Error('invalid_user_fact');let next=experienceId?editExperience(profile,{experienceId,title,kind,details,clearedFields}):addExperience(profile,{title,kind,details});if(points.length)next=saveFactPoints(next,{experienceId:experienceId??/** @type {Experience} */ (next.experiences.at(-1)).id,points});return {...next,revision:profile.revision+1};}
// Whole-document editing is a presentation model over stable evidence records.
// Unchanged records keep their IDs; replacements retain the original and its provenance.
/** @param {Profile} profile @param {ExperienceEdit} input */
export function saveExperienceDocument(profile,{experienceId,title,kind,details={},content='',clearedFields=[],confirmPending=false},now=new Date().toISOString()){
  return saveDocument(profile,{experienceId,title,kind,details,content,clearedFields,confirmPending},now,
    {validateProfile,addExperience,editExperience,addUserFact});
}

/** @param {Profile} profile @param {{experienceId:string}} input */
export function archiveExperience(profile,{experienceId},now=new Date().toISOString()){
  validateProfile(profile);const e=profile.experiences.find(e=>e.id===experienceId);if(!e)throw Error('unknown_experience');
  const evidence=profile.evidence.filter(f=>f.experienceId===experienceId),ids=/** @type {ReadonlySet<string|null|undefined>} */ (new Set(evidence.map(f=>f.id)));
  return validateProfile({...profile,revision:profile.revision+1,experiences:profile.experiences.filter(e=>e.id!==experienceId),evidence:profile.evidence.filter(f=>!ids.has(f.id)),
    skills:profile.skills.map(s=>ids.has(s.evidenceId)?{...s,archivedEvidenceId:s.evidenceId,archivedSupportLost:s.supportLost??false,archivedDeclaration:s.declaration??'',supportLost:true,evidenceId:null}:s),
    experienceArchive:[...(profile.experienceArchive??[]),{experience:structuredClone(e),evidence:structuredClone(evidence),archivedAt:now}]});
}
/** @param {Profile} profile @param {{experienceId:string}} input */
export function purgeArchivedExperience(profile, {experienceId}) {
  validateProfile(profile);
  const archive = profile.experienceArchive ?? [];
  const entry = archive.find(row => row.experience.id === experienceId);
  if (!entry || profile.experiences.some(row => row.id === experienceId)) throw Error('unknown_experience');
  return validateProfile({...profile, revision:profile.revision + 1, experienceArchive:archive.filter(row => row !== entry)});
}
/** @param {Profile} profile @param {{experienceId:string}} input */
export function restoreArchivedExperience(profile,{experienceId}){
  validateProfile(profile);const saved=profile.experienceArchive?.find(r=>r.experience.id===experienceId);if(!saved||profile.experiences.some(e=>e.id===experienceId))throw Error('unknown_experience');
  const ids=/** @type {ReadonlySet<string|null|undefined>} */ (new Set(saved.evidence.map(f=>f.id)));if(profile.evidence.some(f=>ids.has(f.id)))throw Error('profile_archive_conflict');
  return validateProfile({...profile,revision:profile.revision+1,experiences:[...profile.experiences,structuredClone(saved.experience)],evidence:[...profile.evidence,...structuredClone(saved.evidence)],
    skills:profile.skills.map(s=>!s.evidenceId&&ids.has(s.archivedEvidenceId)?{...s,evidenceId:s.archivedEvidenceId,supportLost:(s.declaration??'')===s.archivedDeclaration?s.archivedSupportLost:true}:s),experienceArchive:/** @type {NonNullable<Profile["experienceArchive"]>} */ (profile.experienceArchive).filter(r=>r!==saved)});
}
/** @param {Profile} profile @param {{experienceId:string;evidenceId?:string|null;points:Point[]}} input */
export function saveFactPoints(profile,{experienceId,evidenceId=null,points}){
 validateProfile(profile);const old=evidenceId?profile.evidence.find(f=>f.id===evidenceId&&f.experienceId===experienceId&&f.state!=='inactive'):null;if(evidenceId&&!old||!Array.isArray(points)||!points.length||points.length>200||points.some(p=>!nonempty(p.text)||p.text.length>10000||!Object.hasOwn(factCategories,p.category)||!['eligible','excluded','needs_review'].includes(p.resumeReviewState)))throw Error('invalid_user_fact');
 if(old&&old.state==='active'&&points.length===1&&points[0].text.trim()===old.text){const p=points[0];if(old.category===p.category&&old.resumeReviewState===p.resumeReviewState)return profile;return validateProfile({...profile,revision:profile.revision+1,evidence:profile.evidence.map(f=>f.id===old.id?{...f,category:p.category,resumeReviewState:p.resumeReviewState}:f)});}
 let next=profile;for(const [i,p]of points.entries()){next=addUserFact(next,{experienceId,text:p.text,replacesId:i===0?old?.id??null:null,resumeReviewState:p.resumeReviewState});const fact=/** @type {Fact} */ (next.evidence.at(-1));fact.category=p.category;if(old){fact.derivedFromId=old.id;if(old.organizationQuote)fact.organizationQuote=old.organizationQuote;if(old.organizationSourceId)fact.organizationSourceId=old.organizationSourceId;}}return validateProfile({...next,revision:profile.revision+1});
}

/** @param {Profile} profile @param {string} evidenceId @param {string} text */
export function resolvePendingFact(profile, evidenceId, text) {
  validateProfile(profile);
  const pending = profile.evidence.find((item) => item.id === evidenceId && item.state === "pending");
  if (!pending) throw new Error("unknown_pending_fact");
  return addUserFact(profile, { experienceId: pending.experienceId, text, replacesId: pending.id });
}

/** @param {Profile} profile @param {string} evidenceId @param {string} [disposition] */
export function deferPendingFact(profile, evidenceId, disposition = "later") {
  validateProfile(profile);
  if (!["later", "unknown"].includes(disposition)) throw new Error("invalid_pending_disposition");
  if (!profile.evidence.some((item) => item.id === evidenceId && (item.state === "pending"||item.state==='active'&&item.resumeReviewState==='needs_review'))) {
    throw new Error("unknown_pending_fact");
  }
  return { ...profile, revision: profile.revision + 1,
    evidence: profile.evidence.map((item) => item.id === evidenceId ?
      { ...item, deferred: true, disposition } : item) };
}

/** @returns {import('./analysis-contract.ts').ActiveSource[]} */
/** @param {unknown} value @param {{original?:boolean}} [options] */
export function activeEvidenceSources(value,{original=false}={}) {
  const profile = validateProfile(value);
  const lines = resumeLines(profile.resumeText);
  const inactiveResume = profile.evidence.filter((item) => item.origin === "resume" && item.state !== "active");
  /** @param {Fact} item */
  const overlapsRetiredSource = (item) => {
    const line = lines.find((entry) => entry.index === item.sourceLine)?.raw_text ?? "";
    const start = line.indexOf(item.sourceQuote);
    if (start < 0 || line.lastIndexOf(item.sourceQuote) !== start) return true;
    return inactiveResume.some((old) => {
      if (old.sourceLine !== item.sourceLine) return false;
      const oldStart = line.indexOf(old.sourceQuote);
      if (oldStart < 0 || line.lastIndexOf(old.sourceQuote) !== oldStart) return true;
      return start < oldStart + old.sourceQuote.length && oldStart < start + item.sourceQuote.length;
    });
  };
  const active = profile.evidence.filter((item) => item.state === "active").flatMap((item) => {
    if (item.origin === "resume" && !overlapsRetiredSource(item)) {
      return [{ id: item.id, source: "resume", raw_text: item.sourceQuote }];
    }
    if (item.origin === "user_provided") {
      return [{ id: item.id, source: "user_provided", raw_text: item.text }];
    }
    return [];
  });
  if(original)return active;
  const corrections=currentFactCorrections(profile,new Set(active.map(f=>f.id)));
  return active.filter(f=>!corrections.hidden.has(f.id)).map(f=>corrections.projected.has(f.id)?{...f,raw_text:/** @type {string} */ (corrections.projected.get(f.id))}:f);
}

/** @param {unknown} profile */
export function inspectFactCorrections(profile){
  const originals=activeEvidenceSources(profile,{original:true});
  return currentFactCorrections(/** @type {Profile} */ (profile),new Set(originals.map(f=>f.id)));
}

/** @param {import('./profile-fact-corrections.mjs').FactProfile} profile @param {Iterable<string>} ids @returns {import('./profile-fact-corrections.mjs').FactRow[]} */
export function currentEvidenceForRefs(profile,ids){
  const wanted=new Set(ids),current=activeEvidenceSources(profile).filter(f=>wanted.has(f.id));
  const evidence=new Map(profile.evidence.map(f=>[f.id,f]));
  const names=new Map(profile.experiences.map(e=>[e.id,e.title]));
  return current.map(f=>{
    const experienceId=/** @type {import("./profile-fact-corrections.mjs").Fact} */ (evidence.get(f.id)).experienceId;
    return {id:f.id,experienceId,title:names.get(experienceId)??'',text:f.raw_text};
  });
}

/** @param {unknown} profile */
export function evidenceSnapshotId(profile) {
  return createHash("sha256").update(JSON.stringify(activeEvidenceSources(profile))).digest("hex");
}
