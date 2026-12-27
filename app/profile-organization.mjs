// @ts-check
/** @import {HistoryJob,Origin,Draft,ImportStep,Changes,Stored,State,Request,DraftProfile,RecordEntry,Groups,Group,Attachments,AddedSkill,AddedCertificate,LinkedSources} from './organization-commit-contract' */
/** @import {Profile,Fact} from './profile-contract' */
/** @import {DraftMode} from './profile-checkpoint-contract' */
import {currentAnalysisOrganizationOrigin,alreadyArchivedAnswer} from './public/analysis-organization-origin.mjs';
import {organizationDraftGroups} from './public/organization-drafts.mjs';
import {organizationView} from './profile-checkpoints.mjs';
export {importCheckpointAction, organizationView} from './profile-checkpoints.mjs';
import {randomUUID} from 'node:crypto';
import {emptyProfile,validateProfile,applyProfileEdit} from './profile.mjs';
import {factCategories} from './public/profile-content.mjs';
import {experienceStructure,detailSourcesAfterEdit,importProjectFacts,importProjectMatch,normalizedMonth} from './public/experience-structure.mjs';

/** @param {string} text */
const normalize=text=>text.normalize('NFKC').replace(/\s+/g,' ').trim();
/** @param {Stored[]} rows */
export function validateOrganization(rows){
 if(!Array.isArray(rows)||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('organization_invalid');
 for(const r of rows){if(typeof r.id!=='string'||typeof r.sourceText!=='string'||r.sourceText.length>100000&&r.draftMode!=='import'||!['pending','applied','undone'].includes(r.status)||!Number.isSafeInteger(r.baseRevision)||!Number.isFinite(Date.parse(r.createdAt)))throw Error('organization_invalid');validateProfile(r.candidate);if(r.candidate.resumeText!==r.sourceText)throw Error('organization_invalid');
  const o=r.analysisOrigin;if(o!=null&&(!o||typeof o!=='object'||Array.isArray(o)||o.kind!=='job-analysis'||o.historyId!==undefined&&(typeof o.historyId!=='string'||!o.historyId||o.historyId.length>100)||o.workspaceId!==null&&(typeof o.workspaceId!=='string'||!o.workspaceId||o.workspaceId.length>100)||typeof o.evidenceId!=='string'||!o.evidenceId||typeof o.analysisId!=='string'||!o.analysisId||!Array.isArray(o.requirementIds)||o.requirementIds.some(id=>typeof id!=='string')||typeof o.originalAnswer!=='string'||!o.originalAnswer.trim()||!r.sourceText.includes(o.originalAnswer)))throw Error('organization_origin_invalid');
 }
 return rows;
}
/** @param {Profile} profile @param {string} sourceText @param {DraftProfile} candidate @param {string} [now] @param {Origin} [analysisOrigin] @param {DraftMode} [draftMode] @returns {Stored} */
export function organizationProposal(profile,sourceText,candidate,now=new Date().toISOString(),analysisOrigin,draftMode){
 validateProfile(candidate);if(candidate.resumeText!==sourceText||!sourceText.trim()||sourceText.length>100000&&draftMode!=='import')throw Error('organization_invalid');
 return {id:randomUUID(),sourceText,candidate:structuredClone(candidate),baseRevision:profile.revision,status:'pending',createdAt:now,...(analysisOrigin?{analysisOrigin:structuredClone(analysisOrigin)}:{})};
}
/** @param {Stored} proposal @param {Stored[]} rows @param {Draft} [draft] @param {string[]} [retired] */
export function attachOrganizationDraft(proposal,rows,draft,retired=[]){
 if(draft==null)return;
 if(proposal.analysisOrigin||typeof draft.id!=='string'||!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(draft.id))throw Error('organization_invalid');
 const group=/** @type {Groups} */ (organizationDraftGroups(rows)).groups.get(draft.id);
 const continuedSnapshot=group&&draft.observedLatest===group.latest.id&&group.proposals.some(p=>p.id===draft.previous&&p.status==='pending');
 if(retired.includes(draft.id)||group?.closed||group?.latest.analysisOrigin||!continuedSnapshot&&(group?.latest.id??null)!==(draft.previous??null))throw Error('profile_revision_conflict');
 if(draft.mode==='import'){
  const prior=group?.proposals.find(p=>p.id===draft.previous);
  const remainder=prior?.importRemainder??draft.remainder;
  if(remainder!=null){
   if(typeof remainder!=='string'||!remainder.trim()||prior?.importRemainder&&draft.remainder!=null&&prior.importRemainder!==draft.remainder)throw Error('organization_invalid');
   proposal.importRemainder=remainder;
  }
 }
 proposal.draftId=draft.id;if(['import','description'].includes(draft.mode))proposal.draftMode=draft.mode;
}
/** @param {State} state @param {Request} input @param {string} [now] @param {HistoryJob} [historicalJob] */
export function applyOrganization(state,input,now=new Date().toISOString(),historicalJob){
 const next=structuredClone(state),proposal=next.organization?.find(r=>r.id===input.id);if(!proposal)throw Error('organization_missing');
 if(input.action==='confirm'&&proposal.status==='applied'||input.action==='undo'&&proposal.status==='undone')return {state:next,result:organizationView(next)};
 if(input.action==='confirm'&&proposal.status==='pending'&&proposal.analysisOrigin&&alreadyArchivedAnswer(state.organization,proposal.analysisOrigin))throw Error('organization_origin_changed');
 if(input.confirmed!==true)throw Error('organization_confirmation_required');
 if(input.expectedRevision!==state.profile.revision)throw Error('profile_revision_conflict');
 let profile=next.profile;
 const draftAction=input.action==='discardDraft';
 if(!proposal.analysisOrigin&&(draftAction||input.action==='confirm')){
  const {groups,byProposal}=/** @type {Groups} */ (organizationDraftGroups(next.organization));
  const group=/** @type {Group} */ (groups.get(/** @type {string} */ (byProposal.get(proposal.id))));
  if(group.closed||group.latest.id!==proposal.id&&input.observedLatest!==group.latest.id)throw Error('profile_revision_conflict');
  const retired=group.proposals.filter(row=>draftAction||row!==proposal).map(row=>row.id);
  if(draftAction)retired.push(group.id);
  if(retired.length)next.retiredOrganizationDrafts=[...new Set([...(next.retiredOrganizationDrafts??[]),...retired])];
  if(next.importCheckpoints)next.importCheckpoints=next.importCheckpoints.filter(r=>r.saved.draftId!==group.id);
  if(draftAction){
   next.organization=next.organization.filter(row=>!group.proposals.includes(row));
   return {state:next,result:organizationView(next)};
  }
  // All rows in this open group are pending. Keep the confirmed source and
  // retire only its own preliminary rounds in the same successful write.
  next.organization=next.organization.filter(row=>row===proposal||!group.proposals.includes(row));
 }
 if(input.action==='confirm'){
  if(proposal.analysisOrigin)currentAnalysisOrganizationOrigin(state,proposal.analysisOrigin,proposal.sourceText,historicalJob);
  if(proposal.status!=='pending'||!Array.isArray(input.items)||!input.items.length||new Set(input.items.map(i=>i.experienceId)).size!==input.items.length)throw Error('organization_invalid');
  /** @type {Changes} */
  const created={experiences:[],facts:[],skills:[],certificates:[],metadataUpdates:[]};
  /** @type {Map<string,string>} */
  const batchProjects=new Map();
  for(const item of input.items){
   if(item.unconfirmedFactIds!=null&&(!Array.isArray(item.unconfirmedFactIds)||item.unconfirmedFactIds.some(id=>!item.factIds?.includes(id))))throw Error('organization_invalid');
   const source=proposal.candidate.experiences.find(e=>e.id===item.experienceId);if(!source||!Array.isArray(item.factIds)||new Set(item.factIds).size!==item.factIds.length)throw Error('organization_invalid');
   const requestedKind=item.kind??source.kind;if(!['project','internship','work','education','organization','campus','competition','other'].includes(requestedKind))throw Error('organization_invalid');
   const kind=item.category??proposal.candidate.organizationItems?.find(i=>i.experienceId===source.id)?.category??(source.kind==='education'?'education':'experience');
   if(!['experience','education','skill','certificate'].includes(kind))throw Error('organization_invalid');
   if(kind==='skill'||kind==='certificate'){
    if(!item.factIds.length)continue;
    if(item.unconfirmedFactIds?.length)throw Error('organization_unresolved_declaration');
    if(item.factIds.some(id=>!proposal.candidate.evidence.some(f=>f.id===id&&f.experienceId===source.id)))throw Error('organization_invalid');
    const name=(item.title??source.title).trim();if(!name||name.length>200)throw Error('organization_invalid');
    if(kind==='skill'){
     const declaration=item.factIds.map(id=>{
      const f=proposal.candidate.evidence.find(f=>f.id===id&&f.experienceId===source.id);
      const value=item.edits?.[id]??f?.text;
      if(typeof value!=='string'||!value.trim())throw Error('organization_invalid');
      return value.trim();

     }).join('\n');
     if(profile.skills.some(s=>normalize(s.name)===normalize(name)))continue;
     profile=applyProfileEdit(profile,'add_skill',{name});
     const row=/** @type {AddedSkill} */ (profile.skills.at(-1));
     row.declaration=declaration;
     row.organizationSourceId=proposal.id;
     created.skills.push(structuredClone(row));
    }
    else{
     const info=item.certificate??proposal.candidate.organizationItems?.find(i=>i.experienceId===source.id)?.certificate??{},value={name,issuer:info.issuer??'',date:info.date??'',description:info.description??''};
     if(profile.certificates?.some(c=>normalize(c.name)===normalize(name)&&c.date===value.date&&c.issuer===value.issuer))continue;
     profile=applyProfileEdit(profile,'add_certificate',value);
     const row=/** @type {AddedCertificate} */ (/** @type {AddedCertificate[]} */ (profile.certificates).at(-1));
     row.organizationSourceId=proposal.id;
     created.certificates.push(structuredClone(row));
    }
    continue;
   }
   /** @type {RecordEntry|null|undefined} */
   let target=item.targetExperienceId?profile.experiences.find(e=>e.id===item.targetExperienceId):null;if(item.targetExperienceId&&!target)throw Error('organization_target_missing');
   const facts=item.factIds.map(id=>{const fact=proposal.candidate.evidence.find(f=>f.id===id&&f.experienceId===source.id&&f.state!=='inactive');if(!fact)throw Error('organization_invalid');const text=item.edits?.[id]??fact.text;if(typeof text!=='string'||!text.trim()||text.length>10000)throw Error('organization_invalid');return {...fact,text:text.trim()};});
   if(!facts.length&&!(source.organizationFieldsOnly&&Object.values(item.details??source.resumeDetails??{}).some(v=>typeof v==='string'&&v.trim())))continue;
   const sourceFields=experienceStructure(proposal.candidate,source).details,details=Object.fromEntries(Object.entries(item.details??sourceFields).filter(([,value])=>typeof value==='string'&&value.trim()));
   const title=typeof item.title==='string'?item.title.trim():source.title;
   const importingProject=proposal.draftMode==='import'&&kind==='experience'&&requestedKind==='project';
   if(item.mergeWithCandidateId!=null){
    if(!importingProject||target||item.createSeparate===true||typeof item.mergeWithCandidateId!=='string')throw Error('organization_invalid');
    const id=batchProjects.get(item.mergeWithCandidateId);target=profile.experiences.find(e=>e.id===id);
    if(!target)throw Error('organization_target_missing');
   }
   if(importingProject&&target&&target.kind!=='project')throw Error('organization_target_missing');
   let uncertainProject=false;
   if(importingProject&&!target&&item.createSeparate!==true){
    const selectedFacts=facts.filter(f=>!f.organizationNeedsConfirmation&&!(item.unconfirmedFactIds??[]).includes(f.id)).map(f=>f.text);
    const match=importProjectMatch(profile.experiences,{title,kind:requestedKind,resumeDetails:details,facts:selectedFacts},e=>importProjectFacts(profile,e.id));
    if(match.status==='unique')target=profile.experiences.find(e=>e.id===match.id);
    else if(match.status==='uncertain')uncertainProject=true;
    else if(match.status!=='none')throw Error('organization_project_match_review');
   }
   /** @param {string} key @param {string} value */
   const fieldValue=(key,value)=>['start','end','expectedGraduation'].includes(key)?normalizedMonth(value):normalize(value);
   if(!target&&proposal.draftMode==='import'&&kind==='education'&&requestedKind==='education'&&details.institution&&details.start&&details.end){
    const candidates=profile.experiences.filter(e=>e.kind==='education'&&['institution','start','end'].every(k=>
      e.resumeDetails?.[k]&&fieldValue(k,e.resumeDetails[k])===fieldValue(k,details[k]))&&Object.entries(details).every(([k,v])=>
      !e.resumeDetails?.[k]||fieldValue(k,e.resumeDetails[k])===fieldValue(k,v)));
    if(candidates.length===1)target=candidates[0];
   }
   const matched=target;
   if(matched&&Object.entries(details).some(([k,v])=>
    matched.resumeDetails?.[k]&&fieldValue(k,v)!==fieldValue(k,matched.resumeDetails[k])
   ))throw Error('organization_metadata_conflict');
   if(matched&&proposal.draftMode==='import'&&requestedKind==='project'){
    const start=normalizedMonth(matched.resumeDetails?.start||details.start||''),
     end=normalizedMonth(matched.resumeDetails?.end||details.end||'');
    if(/^\d{4}-\d{2}$/.test(start)&&/^\d{4}-\d{2}$/.test(end)&&start>end)throw Error('organization_metadata_conflict');
   }
   if(matched){
    const additions=Object.fromEntries(Object.entries(details).filter(([key,value])=>
     value&&!matched.resumeDetails?.[key]&&!matched.resumeDetailSources?.[key]?.cleared));
    if(Object.keys(additions).length){
     const before=structuredClone(matched);
     profile=applyProfileEdit(profile,'edit_experience',{
      experienceId:matched.id,title:matched.title,kind:matched.kind,details:additions
     });
     const updated=/** @type {RecordEntry & {resumeDetails: Record<string,string>}} */ (
      profile.experiences.find(e=>e.id===matched.id)
     );
     target=updated;
     const previous=created.metadataUpdates.find(u=>u.experienceId===updated.id);
     if(previous){
      previous.after=structuredClone(updated.resumeDetails);
      previous.afterSources=structuredClone(updated.resumeDetailSources??{});
     }else if(!created.experiences.some(e=>e.id===updated.id))created.metadataUpdates.push({
      experienceId:updated.id,before:before.resumeDetails??{},beforeSources:before.resumeDetailSources??{},
      after:structuredClone(updated.resumeDetails),afterSources:structuredClone(updated.resumeDetailSources??{})
     });
    }
   }

   if(!target){
    if(!title||title.length>200)throw Error('organization_invalid');
    // Exact repeats are rejected. Similar experience names remain an explicit review choice.
    const meta=proposal.candidate.organizationItems?.find(m=>m.experienceId===source.id);
    const sameName=profile.experiences.filter(e=>normalize(e.title)===normalize(title)&&e.kind===requestedKind);
    /** @param {RecordEntry} e */
    const sameSource=e=>{
     const link=e.organizationOrigin,earlier=link&&next.organization.find(p=>p.id===link.proposalId);
     return earlier&&earlier.sourceText.slice(0,earlier.candidate.organizationBaseEnd??earlier.sourceText.length)===proposal.sourceText.slice(0,proposal.candidate.organizationBaseEnd??proposal.sourceText.length)&&link.start===/** @type {NonNullable<typeof meta>} */ (meta).sourceStart&&link.end===/** @type {NonNullable<typeof meta>} */ (meta).sourceEnd;
    };
    if(!(importingProject&&(item.createSeparate===true||uncertainProject))&&sameName.length&&(!meta?.sourceId||sameName.some(sameSource)))throw Error('organization_duplicate_experience');
    profile=applyProfileEdit(profile,'add_experience',{title,kind:kind==='education'?'education':requestedKind,details});
    target=/** @type {RecordEntry} */ (profile.experiences.at(-1));
    if(meta?.sourceId)target.organizationOrigin={proposalId:proposal.id,candidateId:source.id,start:meta.sourceStart,end:meta.sourceEnd};
    created.experiences.push(structuredClone(target));
   }
   if(importingProject)batchProjects.set(source.id,target.id);
   for(const fact of facts){if(profile.evidence.some(f=>f.experienceId===target.id&&f.state==='active'&&normalize(f.text)===normalize(fact.text)))continue;
     const category=item.factCategories?.[fact.id]??fact.category??'unclassified';
     if(!Object.hasOwn(factCategories,category))throw Error('organization_invalid');
     profile=applyProfileEdit(profile,'add_fact',{experienceId:target.id,text:fact.text,resumeReviewState:(item.unconfirmedFactIds??[]).includes(fact.id)?'needs_review':'eligible'});
     Object.assign(/** @type {Fact} */ (profile.evidence.at(-1)),{category,organizationSourceId:proposal.id,
      organizationQuote:fact.organizationQuote??fact.sourceQuote,...(fact.organizationSpan?{organizationSpan:fact.organizationSpan,organizationCandidateId:source.id}:{}),
      organizationOriginalText:fact.organizationOriginalText??/** @type {Fact} */ (proposal.candidate.evidence.find(f=>f.id===fact.id)).text});
     if(proposal.analysisOrigin){
      const o=proposal.analysisOrigin;
      /** @type {Fact} */ (profile.evidence.at(-1)).jobContext={analysisId:o.analysisId,workspaceId:o.workspaceId,evidenceId:o.evidenceId,requirementIds:[...o.requirementIds],originalAnswer:o.originalAnswer};
     }
     created.facts.push(structuredClone(/** @type {Fact} */ (profile.evidence.at(-1))));
    }
    /** @type {LinkedSources} */
    const confirmedSources=detailSourcesAfterEdit(profile,{...target,resumeDetails:{},resumeDetailSources:{}},details);
    for(const [key,row]of Object.entries(confirmedSources)){
     const candidate=source.resumeDetailSources?.[key];
     if(candidate&&normalize(/** @type {string} */ (candidate.value))===normalize(details[key]))confirmedSources[key]={
      ...candidate,evidenceId:null,sourceType:'ai_quote',status:'confirmed',needsReview:false,organizationSourceId:proposal.id
     };
    }
    const update=created.metadataUpdates.find(r=>r.experienceId===target.id);
    const allowed=update?Object.keys(update.after).filter(key=>update.after[key]&&!update.before[key]&&!update.beforeSources?.[key]?.cleared):created.experiences.some(e=>e.id===target.id)?Object.keys(details):[];
    for(const key of allowed)if(confirmedSources[key]){
     target.resumeDetailSources??={};
     target.resumeDetailSources[key]=confirmedSources[key];
    }
    if(update)update.afterSources=structuredClone(target.resumeDetailSources??{});
    const createdIndex=created.experiences.findIndex(e=>e.id===target.id);
    if(createdIndex>=0)created.experiences[createdIndex]=structuredClone(target);
   }
   if(!created.experiences.length&&!created.facts.length&&!created.skills.length&&!created.certificates.length&&!created.metadataUpdates.length)throw Error('organization_no_new_facts');
  proposal.status='applied';proposal.appliedAt=now;proposal.created=created;
  if(proposal.importRemainder){
   // Commit the unsent remainder in the same transaction as the reviewed batch.
   const raw=proposal.importRemainder;
   const carry=organizationProposal(profile,raw,{...emptyProfile(),resumeText:raw},now,undefined,'import');
   carry.draftMode='import';carry.draftId=randomUUID();carry.importParent=proposal.id;
   next.organization.push(carry);delete proposal.importRemainder;
  }
 }else if(input.action==='undo'){
  if(proposal.status!=='applied'||!proposal.created)throw Error('organization_invalid');
  for(const saved of proposal.created.facts){const current=profile.evidence.find(f=>f.id===saved.id);if(!current||current.text!==saved.text||current.experienceId!==saved.experienceId||current.state!=='active')throw Error('organization_undo_conflict');}
  for(const [field,rows]of /** @type {Attachments} */ ([['skills',proposal.created.skills??[]],['certificates',proposal.created.certificates??[]]]))for(const saved of rows){const current=profile[field]?.find(r=>r.id===saved.id);if(JSON.stringify(current)!==JSON.stringify(saved))throw Error('organization_undo_conflict');}
     for(const change of proposal.created.metadataUpdates??[]){const current=profile.experiences.find(e=>e.id===change.experienceId);if(!current||JSON.stringify(current.resumeDetails??{})!==JSON.stringify(change.after)||JSON.stringify(current.resumeDetailSources??{})!==JSON.stringify(change.afterSources))throw Error('organization_undo_conflict');}
   for(const change of proposal.created.metadataUpdates??[]){const current=/** @type {RecordEntry} */ (profile.experiences.find(e=>e.id===change.experienceId));current.resumeDetails=structuredClone(change.before);current.resumeDetailSources=structuredClone(change.beforeSources);profile={...profile,revision:profile.revision+1};}
// Deactivate only this operation's facts. Stable IDs, sources, histories and later additions stay intact.
  for(const saved of proposal.created.facts)profile=applyProfileEdit(profile,'delete_fact',{evidenceId:saved.id});
  for(const [field,rows]of /** @type {Attachments} */ ([['skills',proposal.created.skills??[]],['certificates',proposal.created.certificates??[]]]))if(rows.length)profile={...profile,revision:profile.revision+1,[field]:(profile[field]??[]).filter(r=>!rows.some(s=>s.id===r.id))};
  for(const saved of proposal.created.experiences){const current=profile.experiences.find(e=>e.id===saved.id),ownIds=new Set(proposal.created.facts.map(f=>f.id));if(current&&JSON.stringify(current)===JSON.stringify(saved)&&profile.evidence.filter(f=>f.experienceId===saved.id).every(f=>ownIds.has(f.id)))profile=applyProfileEdit(profile,'delete_experience',{experienceId:saved.id});}
  proposal.status='undone';proposal.undoneAt=now;
 }else throw Error('organization_invalid');
 next.profile=validateProfile(profile);return {state:next,result:organizationView(next)};
}
