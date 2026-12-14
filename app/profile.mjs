import { createHash, randomUUID } from "node:crypto";
import {numericFactPattern} from './resume-fact-reconciliation.mjs';
import {currentFactCorrections} from './profile-fact-corrections.mjs';
import { PROFILE_URL_LIMIT, profileUrlFields, EXPECTED_CITY_LIMIT, TARGET_ROLE_LIMIT, personalInformationError, personalInformationKeys, studyModeText } from "./public/profile-fields.mjs";
import {factCategories} from './public/profile-content.mjs';
import {educationFieldPoint,standaloneExperienceDate} from './public/resume-experience-source.mjs';
import {experienceStructure,detailSourcesAfterEdit,experienceDetailLabels,experiencePeriod} from './public/experience-structure.mjs';

const id = () => randomUUID();
const nonempty = (value) => typeof value === "string" && !!value.trim();
const experienceKinds = new Set(["project", "internship", "work", "education", "organization", "campus", "competition", "other"]);
const resumeLines = (text) => text.split(/\r?\n/).map((raw_text, index) => ({ index, raw_text }))
  .filter((line) => line.raw_text.trim());

const profileEdits = {
  add_experience: addExperience,
  edit_experience: editExperience,
  set_personal_information: savePersonalInformation,
  set_education_mode: saveEducationMode,
  add_certificate: addCertificate,
  save_certificate: saveCertificate,
  delete_certificate: (profile, data) => deleteCertificate(profile, data.certificateId),
  delete_experience: (profile, data) => removeExperience(profile, data.experienceId),
  add_fact: addOwnedUserFact,
  move_fact: moveFact,
  review_resume_fact: reviewResumeFact,
  correct_fact: addUserFact,
  delete_fact: (profile, data) => removeFact(profile, data.evidenceId),
  confirm_fact: (profile, data) => resolvePendingFact(profile, data.evidenceId, data.text),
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
  delete_source: (profile, data) => setSourceDeleted(profile, data, true),
  recover_source: (profile, data) => setSourceDeleted(profile, data, false),
  restore_source: (profile, data) => setSourceArchived(profile, data.sourceId, false),
  clear_experience_archive: profile=>({...emptyProfile(),revision:profile.revision+1}),
};

export function applyProfileEdit(profile, operation, data = {}) {
  if (!Object.hasOwn(profileEdits, operation)) throw new Error("invalid_profile_operation");
  return profileEdits[operation](profile, data);
}

export function emptyProfile() {
  return { schemaVersion: 1, revision: 0, resumeText: "", experiences: [], evidence: [], skills: [] };
}

export function validateProfile(profile) {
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
    const allowed = personalInformationKeys;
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
    if(e.resumeDetailSources!=null&&(typeof e.resumeDetailSources!=='object'||Array.isArray(e.resumeDetailSources)||Object.entries(e.resumeDetailSources).some(([key,row])=>!Object.hasOwn(experienceDetailLabels,key)||!row||typeof row.value!=='string'||typeof row.quote!=='string'||row.quote.length>100000||!['manual','fact','title','ai_quote'].includes(row.sourceType)||row.evidenceId!=null&&typeof row.evidenceId!=='string')))throw Error('invalid_experience_sources');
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

export function profileFromExtraction(resumeText, extracted) {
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

function validateExperienceDates(details) {
  const month = value => typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
  if(month(details.start) && month(details.end) && details.start > details.end) throw new Error('invalid_experience_dates');
}
export function addExperience(profile, { title, kind = "other", details = {} }) {
  validateProfile(profile);
  if (!nonempty(title) || !experienceKinds.has(kind)) throw new Error("experience_title_required");
  validateExperienceDates(details);
  return validateProfile({ ...profile, revision: profile.revision + 1,
    experiences: [...profile.experiences, { id: id(), title: title.trim(), kind, origin: "user_provided", resumeDetails: { ...details } }] });
}

export function editExperience(profile, { experienceId, title, kind, details = {}, clearedFields = [] }) {
  validateProfile(profile);
  if (!profile.experiences.some((item) => item.id === experienceId) || !nonempty(title) ||
      !experienceKinds.has(kind) || Object.entries(details).some(([key, value]) =>
        !["start", "end", "institution", "role", "major", "degree", "courses", "expectedGraduation", "location"].includes(key) ||
        typeof value !== "string" || value.length > 500)) throw new Error("invalid_experience");
  if(!Array.isArray(clearedFields)||clearedFields.some(k=>!Object.hasOwn(experienceDetailLabels,k)||details[k]!==''))throw Error('invalid_experience');
  const previous=profile.experiences.find(item=>item.id===experienceId),detailSources=detailSourcesAfterEdit(profile,previous,details,clearedFields);
  validateExperienceDates({...previous.resumeDetails,...details});
  return validateProfile({ ...profile, revision: profile.revision + 1,
    experiences: profile.experiences.map((item) => item.id === experienceId ?
      { ...item, title: title.trim(), kind, resumeDetails: { ...item.resumeDetails, ...details },resumeDetailSources:detailSources } : item) });
}

// Ownership is chosen by the user, never inferred from the current page or title.
export function addOwnedUserFact(profile, data) {
  if (!data.newExperience) return addUserFact(profile, data);
  if (data.experienceId || data.replacesId) throw new Error("invalid_user_fact");
  const next = addExperience(profile, data.newExperience);
  const result = addUserFact(next, { ...data, experienceId: next.experiences.at(-1).id });
  return validateProfile({ ...result, revision: profile.revision + 1 });
}

export function moveFact(profile, { evidenceId, experienceId, newExperience }) {
  validateProfile(profile);
  const fact = profile.evidence.find((item) => item.id === evidenceId && item.state !== "inactive");
  if (!fact || (!!experienceId === !!newExperience)) throw new Error("invalid_user_fact");
  const next = newExperience ? addExperience(profile, newExperience) : profile;
  const target = experienceId ?? next.experiences.at(-1).id;
  if (!next.experiences.some((item) => item.id === target)) throw new Error("unknown_experience");
  return validateProfile({ ...next, revision: profile.revision + 1,
    evidence: next.evidence.map((item) => item.id === evidenceId ? { ...item, experienceId: target } : item) });
}

export function savePersonalInformation(profile, data) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || Object.values(data).some(v => typeof v !== 'string')) throw Error('invalid_personal_information');
  // Older callers only know the original fields. Omission must not erase newer
  // optional archive fields; an explicit empty string still clears that field.
  const next = { ...profile.personalInformation, ...data };
  const error = personalInformationError(next);
  if (error) throw new Error(error);
  return validateProfile({ ...profile, revision: profile.revision + 1, personalInformation: next });
}

export function saveEducationMode(profile, { experienceId, choice }) {
  validateProfile(profile);
  const text = studyModeText(profile, experienceId, choice);
  const previous = profile.evidence.findLast((item) => item.experienceId === experienceId &&
    item.state === "active" && item.educationStudyMode);
  const mode=choice === "yes" ? "full_time" : "not_full_time";
  if(previous?.educationStudyMode===mode&&previous.text===text)return profile;
  const next = addUserFact(profile, { experienceId, text, replacesId: previous?.id ?? null });
  next.evidence.at(-1).educationStudyMode = mode;
  return validateProfile(next);
}
export function addCertificate(profile, data) {
  return validateProfile({ ...profile, revision: profile.revision + 1,
    certificates: [...(profile.certificates ?? []), { id: id(), name: data.name?.trim(),
      date: data.date ?? "", issuer: data.issuer ?? "", description: data.description ?? "" }] });
}
export function saveCertificate(profile,data){
  validateProfile(profile);const old=profile.certificates?.find(c=>c.id===data.certificateId);if(data.certificateId&&!old)throw Error('invalid_certificate');if(!old)return addCertificate(profile,data);
  const row={...old,...Object.fromEntries(['name','issuer','date','description'].map(k=>[k,typeof data[k]==='string'?data[k].trim():'']))};
  if(JSON.stringify(row)===JSON.stringify(old))return profile;
  return validateProfile({...profile,revision:profile.revision+1,certificates:profile.certificates.map(c=>c.id===old.id?row:c)});
}
export function deleteCertificate(profile, certificateId) {
  if (!(profile.certificates ?? []).some((item) => item.id === certificateId)) throw new Error("invalid_certificate");
  return validateProfile({ ...profile, revision: profile.revision + 1,
    certificates: profile.certificates.filter((item) => item.id !== certificateId) });
}

export function removeExperience(profile, experienceId) {
  validateProfile(profile);
  if (!profile.experiences.some((item) => item.id === experienceId)) throw new Error("unknown_experience");
  const removedFacts = new Set(profile.evidence.filter((item) => item.experienceId === experienceId)
    .map((item) => item.id));
  return validateProfile({ ...profile, revision: profile.revision + 1,
    experiences: profile.experiences.filter((item) => item.id !== experienceId),
    evidence: profile.evidence.filter((item) => item.experienceId !== experienceId),
    skills: profile.skills.filter((item) => !removedFacts.has(item.evidenceId)) });
}

export function removeResumeSource(profile) {
  validateProfile(profile);
  if (!profile.resumeText) throw new Error("resume_source_missing");
  const evidence = profile.evidence.filter((item) => item.origin === "user_provided");
  const resumeExperienceIds = new Set(profile.evidence.filter((item) => item.origin !== "user_provided")
    .map((item) => item.experienceId));
  const kept = new Set(evidence.map((item) => item.id));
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

export function replaceResumeSource(profile, resumeText, extracted) {
  const fresh = extracted?.schemaVersion === 1 ? validateProfile(extracted) :
    profileFromExtraction(resumeText, extracted);
  if (fresh.resumeText !== resumeText) throw new Error("invalid_extraction");
  const old = profile.resumeText ? removeResumeSource(profile) : validateProfile(profile);
  return validateProfile({ ...old, revision: profile.revision + 1, resumeText, legacySourceDeleted:false,
    experiences: [...old.experiences, ...fresh.experiences],
    evidence: [...old.evidence, ...fresh.evidence] });
}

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
  evidence.push({ id: id(), experienceId, text: text.trim(), origin: "user_provided", state: "active",
    sourceQuote: text.trim(), sourceLine: null, question: "", replacesId, jobContext, resumeReviewState });
  return validateProfile({ ...profile, revision: profile.revision + 1, evidence });
}

export function reviewResumeFact(profile, { evidenceId, resumeReviewState }) {
  validateProfile(profile);
  if (!["eligible", "excluded", "needs_review"].includes(resumeReviewState) ||
      !profile.evidence.some(item => item.id === evidenceId && item.state === "active")) {
    throw new Error("invalid_resume_review_state");
  }
  return { ...profile, revision: profile.revision + 1, evidence: profile.evidence.map(item =>
    item.id === evidenceId ? { ...item, resumeReviewState } : item) };
}

export function removeFact(profile, evidenceId) {
  validateProfile(profile);
  if (!profile.evidence.some((item) => item.id === evidenceId && item.state !== "inactive")) {
    throw new Error("unknown_fact");
  }
  return { ...profile, revision: profile.revision + 1,
    evidence: profile.evidence.map((item) => item.id === evidenceId ? { ...item, state: "inactive" } : item) };
}

export function addSkill(profile, { name, evidenceId = null }) {
  validateProfile(profile);
  if (!nonempty(name) || evidenceId && !profile.evidence.some((item) =>
    item.id === evidenceId && item.state === "active")) throw new Error("invalid_skill");
  return { ...profile, revision: profile.revision + 1,
    skills: [...profile.skills, { id: id(), name: name.trim(), evidenceId, origin: "user_declared" }] };
}
export function setSkills(profile,{names,items}){
  if(items!==undefined){validateProfile(profile);if(!Array.isArray(items))throw Error('invalid_skill');const existing=new Map(profile.skills.map(skill=>[skill.id,skill])),seen=new Set(),ids=new Set(),skills=items.map(input=>{const old=existing.get(input.id),name=typeof input.name==='string'?input.name.trim():'';if(input.id&&!old||!name||typeof (input.declaration??'')!=='string')throw Error('invalid_skill');const key=name.normalize('NFKC').toLowerCase();if(seen.has(key)||input.id&&ids.has(input.id))throw Error('invalid_skill');seen.add(key);ids.add(input.id);const evidenceId=Object.hasOwn(input,'evidenceId')?(input.evidenceId||null):(old?.evidenceId??null);if(evidenceId&&evidenceId!==old?.evidenceId&&!profile.evidence.some(f=>f.id===evidenceId&&f.state==='active'))throw Error('invalid_skill');return {...old,id:old?.id??id(),name,evidenceId,declaration:(input.declaration??'').trim(),origin:'user_declared'};});if(JSON.stringify(skills)===JSON.stringify(profile.skills))return profile;return validateProfile({...profile,revision:profile.revision+1,skills});}
  validateProfile(profile);if(!Array.isArray(names)||names.some(name=>typeof name!=='string'||!name.trim()))throw Error('invalid_skill');
  const key=value=>value.normalize('NFKC').trim().toLowerCase(),old=new Map(profile.skills.map(skill=>[key(skill.name),skill])),seen=new Set(),skills=[];
  for(const text of names){const name=text.trim(),value=key(name);if(seen.has(value))continue;seen.add(value);skills.push(old.has(value)?{...old.get(value),name}:{id:id(),name,evidenceId:null,origin:'user_declared'});}
  return {...profile,revision:profile.revision+1,skills};
}

export function saveSource(profile,{text,name,fromImport=false}){
  validateProfile(profile);
  if(!nonempty(text)||text.length>100000&&fromImport!==true||name!==undefined&&(typeof name!=='string'||name.length>200))throw Error('invalid_profile_source');
  const sources=profile.sourceDocuments??[];
  if(sources.some(s=>!s.archived&&s.text===text&&(name===undefined||s.name===name)))return profile;
  return validateProfile({...profile,revision:profile.revision+1,sourceDocuments:[...sources,{id:id(),text,name:name??'简历原文',archived:false,...(fromImport===true?{fromImport:true}:{})}]});
}
function setSourceArchived(profile, sourceId, archived) {
  validateProfile(profile);
  const sources = profile.sourceDocuments ?? [];
  const source = sources.find(item => item.id === sourceId);
  if (!source || source.deleted) throw Error('invalid_profile_source');
  if (source.archived === archived) return profile;
  return {...profile, revision:profile.revision + 1, sourceDocuments:sources.map(item => item === source ? {...item, archived} : item)};
}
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
export function archiveSource(profile, {sourceId}) {
  return setSourceArchived(profile, sourceId, true);
}
export function saveExperience(profile,{experienceId,title,kind,details={},points=[],clearedFields=[]}){if(!Array.isArray(points))throw Error('invalid_user_fact');let next=experienceId?editExperience(profile,{experienceId,title,kind,details,clearedFields}):addExperience(profile,{title,kind,details});if(points.length)next=saveFactPoints(next,{experienceId:experienceId??next.experiences.at(-1).id,points});return {...next,revision:profile.revision+1};}
// Whole-document editing is a presentation model over stable evidence records.
// Unchanged records keep their IDs; replacements retain the original and its provenance.
export function saveExperienceDocument(profile,{experienceId,title,kind,details={},content='',clearedFields=[],confirmPending=false},now=new Date().toISOString()){
  validateProfile(profile);
  if(typeof content!=='string'||content.length>100000)throw Error('invalid_user_fact');
  const before=profile.experiences.find(e=>e.id===experienceId);
  if(experienceId&&!before)throw Error('unknown_experience');
  const old=profile.evidence.filter(f=>f.experienceId===experienceId&&f.state!=='inactive').sort((a,b)=>before?.documentEvidenceIds?(before.documentEvidenceIds.indexOf(a.id)<0?Infinity:before.documentEvidenceIds.indexOf(a.id))-(before.documentEvidenceIds.indexOf(b.id)<0?Infinity:before.documentEvidenceIds.indexOf(b.id)):0);
  const lines=content.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  const replacements=new Map();
  for(const f of old){
    if(lines.includes(f.text.trim()))continue;
    const pattern=numericFactPattern(f.text);
    if(!pattern)continue;
    if(!replacements.has(pattern))replacements.set(pattern,[]);
    replacements.get(pattern).push(f);
  }
  const patternCounts=new Map();
  for(const line of lines){
    const pattern=numericFactPattern(line);
    if(pattern)patternCounts.set(pattern,(patternCounts.get(pattern)??0)+1);
  }
  if(lines.length>200||lines.some(s=>s.length>10000))throw Error('invalid_user_fact');
  let next=experienceId?editExperience(structuredClone(profile),{experienceId,title,kind,details,clearedFields}):addExperience(structuredClone(profile),{title,kind,details});
  const target=experienceId??next.experiences.at(-1).id,used=new Set(),order=[];
  for(const original of lines){let text=original;const same=old.find(f=>!used.has(f.id)&&f.text.trim()===text);if(same){used.add(same.id);
    if(confirmPending===true&&same.state==='pending'){next=addUserFact(next,{experienceId:target,text,replacesId:same.id,resumeReviewState:'eligible'});const f=next.evidence.at(-1);order.push(f.id);f.category=same.category??'unclassified';if(same.organizationQuote)f.organizationQuote=same.organizationQuote;if(same.organizationSourceId)f.organizationSourceId=same.organizationSourceId;}
    else if(confirmPending===true&&same.resumeReviewState==='needs_review')next.evidence=next.evidence.map(f=>f.id===same.id?{...f,resumeReviewState:'eligible'}:f);
    if(!(confirmPending===true&&same.state==='pending'))order.push(same.id);
    continue;}
    if(standaloneExperienceDate(original))continue;
    const period=experiencePeriod(original),meta=next.experiences.find(e=>e.id===target).resumeDetails??{};
    const academic=kind==='education'?educationFieldPoint(original,meta):null;
    if(academic==='')continue;
    if(academic!==null)text=academic;
    if(period&&period.start===meta.start&&(period.expectedEnd?(!meta.end||meta.expectedGraduation===period.end):period.end===meta.end)){
      if(!period.rest)continue;
      if(period.label)text=period.rest;
    }
    const pattern=numericFactPattern(text),prior=replacements.get(pattern)??[];
    const corrected=patternCounts.get(pattern)===1&&prior.length===1&&!used.has(prior[0].id)?prior[0]:null;
    if(corrected)used.add(corrected.id);
    next=addUserFact(next,{experienceId:target,text,replacesId:corrected?.id??null,resumeReviewState:'eligible'});
    const fact=next.evidence.at(-1);
    fact.category=corrected?.category??'unclassified';
    order.push(fact.id);
  }
  next.evidence=next.evidence.map(f=>old.some(o=>o.id===f.id)&&!used.has(f.id)?{...f,state:'inactive'}:f);
  const current=next.experiences.find(e=>e.id===target);
  const same=before&&before.title===current.title&&before.kind===current.kind&&JSON.stringify(before.resumeDetails??{})===JSON.stringify(current.resumeDetails??{})&&clearedFields.every(key=>before.resumeDetailSources?.[key]?.cleared)&&JSON.stringify(profile.evidence)===JSON.stringify(next.evidence)&&old.map(f=>f.text.trim()).join('\n')===lines.join('\n');
  if(same)return profile;
  current.documentEvidenceIds=order;
  current.documentHistory=[...(before?.documentHistory??[]),{at:now,action:before?'edited':'created',title:before?.title??title,kind:before?.kind??kind,details:structuredClone(before?.resumeDetails??details),evidenceIds:before?old.map(f=>f.id):next.evidence.filter(f=>f.experienceId===target&&f.state!=='inactive').map(f=>f.id)}];
  current.documentSources=[...(before?.documentSources??[]),{at:now,text:content}];
  return validateProfile({...next,revision:profile.revision+1});
}
export function archiveExperience(profile,{experienceId},now=new Date().toISOString()){
  validateProfile(profile);const e=profile.experiences.find(e=>e.id===experienceId);if(!e)throw Error('unknown_experience');
  const evidence=profile.evidence.filter(f=>f.experienceId===experienceId),ids=new Set(evidence.map(f=>f.id));
  return validateProfile({...profile,revision:profile.revision+1,experiences:profile.experiences.filter(e=>e.id!==experienceId),evidence:profile.evidence.filter(f=>!ids.has(f.id)),
    skills:profile.skills.map(s=>ids.has(s.evidenceId)?{...s,archivedEvidenceId:s.evidenceId,archivedSupportLost:s.supportLost??false,archivedDeclaration:s.declaration??'',supportLost:true,evidenceId:null}:s),
    experienceArchive:[...(profile.experienceArchive??[]),{experience:structuredClone(e),evidence:structuredClone(evidence),archivedAt:now}]});
}
export function purgeArchivedExperience(profile, {experienceId}) {
  validateProfile(profile);
  const archive = profile.experienceArchive ?? [];
  const entry = archive.find(row => row.experience.id === experienceId);
  if (!entry || profile.experiences.some(row => row.id === experienceId)) throw Error('unknown_experience');
  return validateProfile({...profile, revision:profile.revision + 1, experienceArchive:archive.filter(row => row !== entry)});
}
export function restoreArchivedExperience(profile,{experienceId}){
  validateProfile(profile);const saved=profile.experienceArchive?.find(r=>r.experience.id===experienceId);if(!saved||profile.experiences.some(e=>e.id===experienceId))throw Error('unknown_experience');
  const ids=new Set(saved.evidence.map(f=>f.id));if(profile.evidence.some(f=>ids.has(f.id)))throw Error('profile_archive_conflict');
  return validateProfile({...profile,revision:profile.revision+1,experiences:[...profile.experiences,structuredClone(saved.experience)],evidence:[...profile.evidence,...structuredClone(saved.evidence)],
    skills:profile.skills.map(s=>!s.evidenceId&&ids.has(s.archivedEvidenceId)?{...s,evidenceId:s.archivedEvidenceId,supportLost:(s.declaration??'')===s.archivedDeclaration?s.archivedSupportLost:true}:s),experienceArchive:profile.experienceArchive.filter(r=>r!==saved)});
}
export function saveFactPoints(profile,{experienceId,evidenceId=null,points}){
 validateProfile(profile);const old=evidenceId?profile.evidence.find(f=>f.id===evidenceId&&f.experienceId===experienceId&&f.state!=='inactive'):null;if(evidenceId&&!old||!Array.isArray(points)||!points.length||points.length>200||points.some(p=>!nonempty(p.text)||p.text.length>10000||!Object.hasOwn(factCategories,p.category)||!['eligible','excluded','needs_review'].includes(p.resumeReviewState)))throw Error('invalid_user_fact');
 if(old&&old.state==='active'&&points.length===1&&points[0].text.trim()===old.text){const p=points[0];if(old.category===p.category&&old.resumeReviewState===p.resumeReviewState)return profile;return validateProfile({...profile,revision:profile.revision+1,evidence:profile.evidence.map(f=>f.id===old.id?{...f,category:p.category,resumeReviewState:p.resumeReviewState}:f)});}
 let next=profile;for(const [i,p]of points.entries()){next=addUserFact(next,{experienceId,text:p.text,replacesId:i===0?old?.id??null:null,resumeReviewState:p.resumeReviewState});const fact=next.evidence.at(-1);fact.category=p.category;if(old){fact.derivedFromId=old.id;if(old.organizationQuote)fact.organizationQuote=old.organizationQuote;if(old.organizationSourceId)fact.organizationSourceId=old.organizationSourceId;}}return validateProfile({...next,revision:profile.revision+1});
}

export function resolvePendingFact(profile, evidenceId, text) {
  validateProfile(profile);
  const pending = profile.evidence.find((item) => item.id === evidenceId && item.state === "pending");
  if (!pending) throw new Error("unknown_pending_fact");
  return addUserFact(profile, { experienceId: pending.experienceId, text, replacesId: pending.id });
}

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

export function activeEvidenceSources(profile,{original=false}={}) {
  validateProfile(profile);
  const lines = resumeLines(profile.resumeText);
  const inactiveResume = profile.evidence.filter((item) => item.origin === "resume" && item.state !== "active");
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
  return active.filter(f=>!corrections.hidden.has(f.id)).map(f=>corrections.projected.has(f.id)?{...f,raw_text:corrections.projected.get(f.id)}:f);
}

export function inspectFactCorrections(profile){
  const originals=activeEvidenceSources(profile,{original:true});
  return currentFactCorrections(profile,new Set(originals.map(f=>f.id)));
}

export function currentEvidenceForRefs(profile,ids){
  const wanted=new Set(ids),current=activeEvidenceSources(profile).filter(f=>wanted.has(f.id));
  const evidence=new Map(profile.evidence.map(f=>[f.id,f]));
  const names=new Map(profile.experiences.map(e=>[e.id,e.title]));
  return current.map(f=>{
    const experienceId=evidence.get(f.id).experienceId;
    return {id:f.id,experienceId,title:names.get(experienceId)??'',text:f.raw_text};
  });
}

export function evidenceSnapshotId(profile) {
  return createHash("sha256").update(JSON.stringify(activeEvidenceSources(profile))).digest("hex");
}
