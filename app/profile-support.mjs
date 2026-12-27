// @ts-check
/** @typedef {{name:string, issuer:string, date:string, description:string}} CertificateFields */
/** @typedef {{id:string, name:string, declaration?:string}} SkillFields */
/** @typedef {SkillFields & {evidenceId?:string|null, origin:string}} Skill */
/** @typedef {Partial<CertificateFields> & {id:string}} Certificate */
/** @typedef {Partial<CertificateFields> & {certificateId?:string}} CertificateInput */
/** @typedef {Partial<SkillFields> & {evidenceId?:string|null}} SkillInput */
/** @typedef {import('./profile-contract').Profile} Profile */

/**
 * Keep the aggregate validation and identifier policy in profile.mjs.
 * @param {{validateProfile:(p:unknown)=>Profile, id:()=>string, nonempty:(value:unknown)=>boolean}} policy
 */
export function supportEdits({validateProfile,id,nonempty}) {
  /** @param {Profile} profile @param {CertificateInput} data */
  function addCertificate(profile,data) {
    const row={
      id:id(),name:data.name?.trim(),date:data.date??'',
      issuer:data.issuer??'',description:data.description??''
    };
    return validateProfile({...profile,revision:profile.revision+1,certificates:[...(profile.certificates??[]),row]});
  }

  /** @param {Profile} profile @param {CertificateInput} data */
  function saveCertificate(profile,data) {
    validateProfile(profile);
    const certificates=profile.certificates;
    const old=certificates?.find(c=>c.id===data.certificateId);
    if (data.certificateId&&!old) throw Error('invalid_certificate');
    if (!old||!certificates) return addCertificate(profile,data);
    const fields=/** @type {const} */ (['name','issuer','date','description']);
    const row={...old,...Object.fromEntries(fields.map(k=>[k,typeof data[k]==='string'?data[k].trim():'']))};
    if (JSON.stringify(row)===JSON.stringify(old)) return profile;
    return validateProfile({...profile,revision:profile.revision+1,certificates:certificates.map(c=>c.id===old.id?row:c)});
  }

  /** @param {Profile} profile @param {string} certificateId */
  function deleteCertificate(profile,certificateId) {
    const certificates=profile.certificates;
    if (!certificates?.some(item=>item.id===certificateId)) throw Error('invalid_certificate');
    return validateProfile({...profile,revision:profile.revision+1,
      certificates:certificates.filter(item=>item.id!==certificateId)});
  }

  /** @param {Profile} profile @param {string} evidenceId */
  function activeFact(profile,evidenceId) {
    return profile.evidence.some(item=>item.id===evidenceId&&item.state==='active');
  }

  /** @param {Profile} profile @param {{name:string,evidenceId?:string|null}} data */
  function addSkill(profile,{name,evidenceId=null}) {
    validateProfile(profile);
    if (!nonempty(name)||evidenceId&&!activeFact(profile,evidenceId)) throw Error('invalid_skill');
    const skill={id:id(),name:name.trim(),evidenceId,origin:'user_declared'};
    return {...profile,revision:profile.revision+1,skills:[...profile.skills,skill]};
  }

  /** @param {Profile} profile @param {SkillInput[]} items */
  function replaceSkills(profile,items) {
    const existing=new Map(profile.skills.map(skill=>[skill.id,skill]));
    const seen=new Set(),ids=new Set();
    const skills=items.map(input=>{
      const old=input.id===undefined?undefined:existing.get(input.id);
      const name=typeof input.name==='string'?input.name.trim():'';
      if (input.id&&!old||!name||typeof (input.declaration??'')!=='string') throw Error('invalid_skill');
      const key=name.normalize('NFKC').toLowerCase();
      if (seen.has(key)||input.id&&ids.has(input.id)) throw Error('invalid_skill');
      seen.add(key);
      ids.add(input.id);
      // An omitted reference retains its history. Only a new link needs an active fact.
      const evidenceId=Object.hasOwn(input,'evidenceId')?(input.evidenceId||null):(old?.evidenceId??null);
      if (evidenceId&&evidenceId!==old?.evidenceId&&!activeFact(profile,evidenceId)) throw Error('invalid_skill');
      return {...old,id:old?.id??id(),name,evidenceId,declaration:(input.declaration??'').trim(),origin:'user_declared'};
    });
    if (JSON.stringify(skills)===JSON.stringify(profile.skills)) return profile;
    return validateProfile({...profile,revision:profile.revision+1,skills});
  }

  /** @param {Profile} profile @param {{names?:string[],items?:SkillInput[]}} data */
  function setSkills(profile,{names,items}) {
    validateProfile(profile);
    if (items!==undefined) {
      if (!Array.isArray(items)) throw Error('invalid_skill');
      return replaceSkills(profile,items);
    }
    // The legacy name-only API accepts repeated names and always advances the revision.
    if (!Array.isArray(names)||names.some(name=>typeof name!=='string'||!name.trim())) throw Error('invalid_skill');
    /** @param {string} value */
    const key=value=>value.normalize('NFKC').trim().toLowerCase();
    const old=new Map(profile.skills.map(skill=>[key(skill.name),skill]));
    const seen=new Set(),skills=[];
    for (const text of names) {
      const name=text.trim(),value=key(name);
      if (seen.has(value)) continue;
      seen.add(value);
      const retained=old.get(value);
      skills.push(retained?{...retained,name}:{id:id(),name,evidenceId:null,origin:'user_declared'});
    }
    return {...profile,revision:profile.revision+1,skills};
  }
  return {addCertificate,saveCertificate,deleteCertificate,addSkill,setSkills};
}
