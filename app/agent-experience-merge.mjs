// @ts-check
/** @import {Experience, Profile, Fact} from './profile-contract.ts' */
/**
 * @typedef {keyof typeof labels} DetailKey
 * @typedef {'resumeDetailReview'|'documentSources'|'documentHistory'|'documentEvidenceIds'} ListKey
 * @typedef {{sessions:{context?:unknown}[];documents?:unknown}} AgentLinks
 * @typedef {{profile:Profile;agent?:AgentLinks;[area:string]:unknown}} State
 */
import {isDeepStrictEqual as equal} from 'node:util';
import {validateProfile, activeEvidenceSources} from './profile.mjs';
import {experienceDetailLabels as labels} from './public/experience-structure.mjs';

const known=new Set(['id','title','kind','origin','resumeDetails','resumeDetailSources','resumeDetailReview','documentSources','documentHistory','documentEvidenceIds']);
/** @type {ListKey[]} */
const listKeys=['resumeDetailReview','documentSources','documentHistory','documentEvidenceIds'];
/** @type {Record<string,string>} */
const sections={career:'求职记录',workspaces:'岗位工作区',resumeLibrary:'简历库',variant:'简历版本',applications:'投递记录',organization:'经历整理',roles:'探索方向',agent:'历史会话'};
/** @type {Record<string,string>} */
const kindNames={work:'工作',internship:'实习',education:'教育',project:'项目',organization:'组织',campus:'校园',competition:'竞赛',other:'其他'};
/** @param {string[]} issues */
const issue=issues=>{throw Object.assign(Error('agent_merge_conflict'),{issues:[...new Set(issues)]});};

// Historical snapshots must not be edited. Evidence IDs survive. Direct links to
// an experience that would disappear require a separate migration, so stop.
/** @param {State} state @param {string} id @param {Set<string>} facts @param {string[]} issues */
function references(state,id,facts,issues){
  /** @type {Map<string,number>} */
  const areas=new Map();
  /** @param {unknown} v @param {string} area */
  function visit(v,area){
    if(typeof v==='string'){
      if(v===id||v.includes(':'+id)||v.includes('='+id))issues.push(area+'仍引用待并入的经历');
      if(facts.has(v))areas.set(area,(areas.get(area)??0)+1);
    }else if(Array.isArray(v)){for(const item of v)visit(item,area);}
    else if(v&&typeof v==='object')for(const [k,item] of Object.entries(v)){
      if(k===id)issues.push(area+'仍引用待并入的经历');
      visit(item,area);
    }
  }
  for(const [k,v] of Object.entries(state)){
    if(k==='agent'){
      // Ignore chat transcript/operation payloads, not durable session bindings.
      for(const s of /** @type {AgentLinks} */ (v).sessions)visit(s.context,sections.agent);
      visit(/** @type {AgentLinks} */ (v).documents,'助理文档');
    }else if(k==='profile'){
      const {experiences,evidence,...other}=/** @type {Profile} */ (v);
      visit(other,'资料库');
      for(const x of experiences){
        if(x.id===id){const {id:own,...material}=x;visit(material,'并入项');}
        else visit(x,'经历');
      }
      for(const {experienceId,...fact} of evidence)visit(fact,'事实');
    }else visit(v,sections[k]??'已保存记录');
  }
  return [...areas].map(([area,n])=>area+' '+n+' 处');
}
/** @param {Experience} e @param {Fact[]} facts */
function record(e,facts){
  /** @type {Record<string,string>} */
  const sourceType={manual:'手动填写',fact:'已有事实',title:'经历标题',ai_quote:'原文引述'};
  const fields=Object.entries(e.resumeDetailSources??{}).map(([k,v])=>labels[/** @type {DetailKey} */ (k)]+' · '+sourceType[/** @type {string} */ (v.sourceType)]);
  /** @type {Record<string,string>} */
  const origin={resume:'原简历',user_provided:'本人提供'};
  return {标题:e.title,类别:kindNames[e.kind],记录编号:e.id,来源:origin[/** @type {string} */ (e.origin)]??'原记录',
    ...(fields.length?{字段依据:fields}:{}),
    资料:Object.fromEntries(Object.entries(e.resumeDetails??{}).map(([k,v])=>[labels[/** @type {DetailKey} */ (k)]??k,v])),
    事实:facts.map(f=>({内容:f.text,依据:origin[f.origin]??'待确认材料',状态:({active:'有效',inactive:'已停用',pending:'待核对'})[/** @type {'active'|'inactive'|'pending'} */ (f.state)],编号:f.id})),
    原始材料份数:e.documentSources?.length??0,编辑记录数:e.documentHistory?.length??0};
}

/** @param {State} state @param {{keepId:string;sourceId:string;profileRevision:number}} input */
export function planExperienceMerge(state,{keepId,sourceId,profileRevision}){
  const p=state.profile;
  if(p.revision!==profileRevision)throw Error('agent_context_changed');
  const [a,b]=[keepId,sourceId].map(id=>p.experiences.find(e=>e.id===id));
  if(!a||!b||a===b)throw Error('agent_context_changed');
  /** @type {string[]} */
  const issues=[];
  for(const k of /** @type {const} */ (['kind','title','origin']))if(a[k]!==b[k])issues.push(({kind:'类别',title:'标题',origin:'资料来源类型'})[k]+'不一致');
  const facts=p.evidence.filter(f=>[keepId,sourceId].includes(f.experienceId));
  const ids=new Set(facts.map(f=>f.id));
  const refsByArea=references(state,sourceId,ids,issues);
  for(const e of [a,b]){
    if(Object.keys(e).some(k=>!known.has(k)))issues.push('存在附件或暂不能迁移的字段');
    if(listKeys.some(k=>e[k]!==undefined&&!Array.isArray(e[k])))issues.push('原始材料或事实顺序异常');
    const owned=new Set(facts.filter(f=>f.experienceId===e.id).map(f=>f.id));
    const refs=[...(Array.isArray(e.documentEvidenceIds)?e.documentEvidenceIds:[]),
      ...(e.documentHistory??[]).flatMap(h=>/** @type {string[]} */ (h.evidenceIds)),
      ...Object.values(e.resumeDetailSources??{}).map(v=>v.evidenceId).filter(Boolean)];
    if(refs.some(id=>!owned.has(/** @type {string} */ (id)))||facts.some(f=>owned.has(f.id)&&f.replacesId&&!owned.has(f.replacesId)))issues.push('存在不能核对的事实引用');
    for(const [k,src] of Object.entries(e.resumeDetailSources??{})){
      if(src.value!==(e.resumeDetails?.[k]??''))issues.push(labels[/** @type {DetailKey} */ (k)]+'与原始依据不一致');
    }
  }
  if(new Set(facts.map(f=>f.state==='active'&&f.educationStudyMode).filter(Boolean)).size>1)issues.push('学习方式不一致');
  const merged=structuredClone(a),additions=[];
  for(const k of /** @type {DetailKey[]} */ (Object.keys(labels))){
    const x=a.resumeDetails?.[k],y=b.resumeDetails?.[k],sx=a.resumeDetailSources?.[k],sy=b.resumeDetailSources?.[k];
    if(x&&y&&x!==y)issues.push(labels[k]+'不同（'+x+' / '+y+'）');
    if(sx&&sy&&!equal(sx,sy)||sx&&!x&&y||sy&&!y&&x)issues.push(labels[k]+'的来源或清除记录冲突');
    if(y&&!x){(merged.resumeDetails??={})[k]=y;additions.push(labels[k]+'：'+y);}
    if(sy&&!sx)(merged.resumeDetailSources??={})[k]=structuredClone(sy);
  }
  const {start,end}=merged.resumeDetails??{};
  if(start&&end&&/^\d{4}-\d{2}$/.test(start)&&/^\d{4}-\d{2}$/.test(end)&&start>end)issues.push('合并后的起止时间冲突');
  for(const row of [...(a.resumeDetailReview??[]),...(b.resumeDetailReview??[])]){
    const value=merged.resumeDetails?.[row.key];
    if(row.value&&value&&value!==row.value)issues.push(labels[/** @type {DetailKey} */ (row.key)]+'有不同的待核对值（'+row.value+' / '+value+'）');
  }
  if(issues.length)issue(issues);
  for(const k of listKeys)if(a[k]||b[k])/** @type {Record<ListKey,unknown[]>} */ (merged)[k]=[...(a[k]??[]),...(b[k]??[])];
  const next=validateProfile({...p,revision:p.revision+1,
    experiences:p.experiences.filter(e=>e!==b).map(e=>e===a?merged:e),
    evidence:p.evidence.map(f=>f.experienceId===sourceId?{...f,experienceId:keepId}:f)});
  // A change of ownership must never change the effective correction chain.
  if(!equal(activeEvidenceSources(p),activeEvidenceSources(next)))issue(['合并会改变已确认的事实修正']);
  /** @param {string} id */
  const owned=id=>facts.filter(f=>f.experienceId===id);
  const preview={操作:'合并经历',保留:record(a,owned(keepId)),并入:record(b,owned(sourceId)),
    补充字段:additions.length?additions:'无',事实与引用:'保留 '+facts.length+' 条事实的原编号、状态和原文。',
    ...(refsByArea.length?{保留引用:refsByArea}:{}),
    来源:'原始材料、字段依据和编辑记录随经历保留。并入项不再单列，已有简历和分析可能需要复核。',冲突:'未发现阻止合并的字段或引用冲突'};
  return {input:{keepId,sourceId,profileRevision},preview,next};
}
