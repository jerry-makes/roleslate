// @ts-check
/** @import {Experience, Profile, Fact} from './profile-contract.ts' */
/**
 * @typedef {{number:number;a:string;b:string}} Pair
 * @typedef {{revision:number;pairs:Pair[]}} Review
 * @typedef {{role:string;text:string;duplicateReview?:Review}} Message
 * @typedef {{profile:Pick<Profile,'revision'>;agent?:{sessions:{id:string;memory?:{from:number};messages:Message[]}[]}}} ReviewState
 * @typedef {ReturnType<typeof numberedRequest>} Selection
 */
import {removeExperience} from './profile.mjs';
import {numberedRequest} from './public/assistant-request-intent.mjs';
export {duplicateCleanupIntent} from './public/assistant-request-intent.mjs';

/** @param {unknown} v */
const comparable=v=>String(v??'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
/** @param {unknown} v @param {number} n */
const trim=(v,n)=>Array.from(String(v??'')).slice(0,n).join('');
const keyFields=['institution','start','end','major','degree'];
const contentFields=['institution','start','end','role','major','degree','courses','expectedGraduation','location'];
/** @type {Record<string,string>} */
const label={institution:'机构',start:'开始',end:'结束',role:'角色',major:'专业',degree:'学历',courses:'课程',expectedGraduation:'预计毕业',location:'地点'};
/** @param {Profile} profile */
const evidence=profile=>{
 /** @type {Map<string,Fact[]>} */
 const byId=new Map();
 for(const f of profile.evidence){if(f.state==='inactive')continue;if(!byId.has(f.experienceId))byId.set(f.experienceId,[]);/** @type {Fact[]} */ (byId.get(f.experienceId)).push(f);}
 return byId;
};
/** @param {string} a @param {string} b */
function overlap(a,b){
 if(a===b)return a.length>0;
 const s=a.length<=b.length?a:b,l=s===a?b:a;
 return s.length>=12&&s.length/l.length>=.66&&l.includes(s);
}
/** @param {string} a @param {string} b */
function titleSimilar(a,b){
 if(a===b)return a.length>0;
 if(!a||!b)return false;
 return Math.min(a.length,b.length)>=6&&(a.includes(b)||b.includes(a))&&Math.min(a.length,b.length)/Math.max(a.length,b.length)>=.67;
}
/** @param {Experience|undefined} a @param {Experience|undefined} b @param {Fact[]} fa @param {Fact[]} fb */
function duplicate(a,b,fa,fb){
 if(!a||!b||a.id===b.id||a.kind!==b.kind)return false;
 if(keyFields.some(k=>a.resumeDetails?.[k]&&b.resumeDetails?.[k]&&comparable(a.resumeDetails[k])!==comparable(b.resumeDetails[k])))return false;
 const ta=comparable(a.title),tb=comparable(b.title);
 return ta===tb&&!!ta||titleSimilar(ta,tb)&&fa.some(x=>fb.some(y=>overlap(comparable(x.text),comparable(y.text))));
}
/** @param {Experience} r @param {Fact[]} f */
const show=(r,f)=>({id:r.id,title:trim(r.title,160),kind:r.kind,details:Object.fromEntries(contentFields.filter(k=>r.resumeDetails?.[k]).map(k=>[label[k],trim(/** @type {Record<string,string>} */ (r.resumeDetails)[k],100)])),facts:f.slice(0,5).map(x=>trim(x.text,180)),factCount:f.length});
/** @param {Experience} remove @param {Experience} keep @param {Fact[]} fa @param {Fact[]} fb */
function difference(remove,keep,fa,fb){
 const factIdentity=/** @param {Fact} f */ f=>JSON.stringify([comparable(f.text),f.state,f.resumeReviewState??null,f.category??null]);const bt=new Set(fb.map(factIdentity));
 return {fields:contentFields.filter(k=>remove.resumeDetails?.[k]&&comparable(remove.resumeDetails[k])!==comparable(keep.resumeDetails?.[k])).map(k=>label[k]),
  facts:fa.filter(x=>!bt.has(factIdentity(x))).map(x=>x.text), extra:!!(remove.documentSources?.length||remove.resumeDetailReview?.length)};
}
/** @param {ReturnType<typeof difference>} d */
const unchanged=d=>!d.fields.length&&!d.facts.length&&!d.extra;
/** @param {Profile} profile @param {{offset?:number;query?:string}} [options] */
export function listDuplicateExperiences(profile,{offset=0,query}={}){
 const index=evidence(profile),facts=/** @param {Experience} r */ r=>index.get(r.id)??[],rows=profile.experiences,q=comparable(query),items=[];
 let total=0;
 for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){
  const a=rows[i],b=rows[j];
  if(q&&!comparable(a.title).includes(q)&&!comparable(b.title).includes(q))continue;
  const strict=duplicate(a,b,facts(a),facts(b));
  // Same-title rows with contradictory dates need review, not a deletion recommendation.
  if(!strict&&!(a.kind===b.kind&&comparable(a.title)&&comparable(a.title)===comparable(b.title)))continue;
  if(total++<offset||items.length>=8)continue;
  const aDiff=difference(a,b,facts(a),facts(b)),bDiff=difference(b,a,facts(b),facts(a));
  // Prefer retaining the earlier row when all business details are identical.
  const indexes=!strict?null:unchanged(bDiff)?[a.id,b.id]:unchanged(aDiff)?[b.id,a.id]:null;
  items.push({a:show(a,facts(a)),b:show(b,facts(b)),recommendation:indexes?{keepId:indexes[0],removeId:indexes[1]}:null});
 }
 return {profileRevision:profile.revision,total,nextOffset:offset+items.length<total?offset+items.length:null,items};
}
/** @param {Profile} profile @param {{removeId:string;keepId:string;profileRevision:number}} input */
export function prepareDuplicateRemoval(profile,{removeId,keepId,profileRevision}){
 if(profile.revision!==profileRevision)throw Error('agent_context_changed');
 const remove=profile.experiences.find(r=>r.id===removeId),keep=profile.experiences.find(r=>r.id===keepId);
 const index=evidence(profile),fa=index.get(removeId)??[],fb=index.get(keepId)??[];
 if(!duplicate(remove,keep,fa,fb))throw Error('agent_experience_duplicate_not_found');
 // duplicate() above rejects either record being absent.
 const diff=difference(/** @type {Experience} */ (remove),/** @type {Experience} */ (keep),fa,fb);
 // Preview exact affected record, including unique contents, never merge or silently discard them.
 /** @param {Experience} r @param {Fact[]} f */
 const describe=(r,f)=>{const item=show(r,f);return {经历:item.title,类别:item.kind,资料:item.details,事实:item.facts,事实条数:item.factCount};};
 removeExperience(profile,removeId); // Validate the normal delete operation and its linked evidence.
 return {input:{removeId,keepId,profileRevision},preview:{操作:'删除重复经历',保留:{...describe(/** @type {Experience} */ (keep),fb),记录编号:keepId},删除:{...describe(/** @type {Experience} */ (remove),fa),记录编号:removeId},...(unchanged(diff)?{}:{删除项独有资料:diff.fields,删除项独有事实:diff.facts.slice(0,8).map(x=>trim(x,210)),独有事实条数:diff.facts.length,...(diff.extra?{其余关联资料:'这条经历还有原始材料或待核对字段，不会自动合并。'}:{})})}};
}
// Only a numbered result generated by this session can authorize A/B. The model
// cannot supply the mapping, the profile revision or a previous turn's intent.
/** @param {ReviewState} state @param {string} sessionId @param {string} text @param {Selection} [spec] */
export function selectedAction(state,sessionId,text,spec=numberedRequest(text)){
  if(!spec)return null;
  const session=state.agent?.sessions.find(s=>s.id===sessionId),messages=session?.messages.slice(session.memory?.from??0)??[];
  const last=messages.findLast(m=>m.role==='user');
  if(!last||last.text!==text)return null;
  const review=messages.findLast(m=>m.role==='assistant')?.duplicateReview;
  const [n,letter,name]=spec,pair=review?.pairs.find(p=>p.number===n);
  if(!pair)return null;
  if(/** @type {Review} */ (review).revision!==state.profile.revision)throw Error('agent_context_changed');
  const [keepId,other]=letter==='A'?[pair.a,pair.b]:[pair.b,pair.a];
  return {name,args:{keepId,[name==='merge_experiences'?'sourceId':'removeId']:other,profileRevision:/** @type {Review} */ (review).revision}};
}
/** @param {ReviewState} state @param {string} sessionId @param {string} text @param {string} name @param {Record<string,unknown>} args @param {Selection} [spec] */
export function requireSelection(state,sessionId,text,name,args,spec){
  const selected=selectedAction(state,sessionId,text,spec);
  if(selected?.name!==name||Object.entries(selected.args).some(([k,v])=>v!==args[k]))throw Error('agent_experience_selection_required');
}
/** @param {Profile} profile @param {string} text @param {{includeNotice?:boolean}} [options] */
export function duplicateReport(profile,text,{includeNotice=true}={}){
  const requested=Number(text.normalize('NFKC').match(/(?:查看|核对)第?\s*(\d+)\s*组/)?.[1]??1);
  const offset=Number.isSafeInteger(requested)&&requested>0?requested-1:0;
  const review=listDuplicateExperiences(profile,{offset});
  if(!review.total)return {text:'已核对已保存的经历，没有找到疑似重复项。未改动资料。'};
  if(!review.items.length)return {text:'只有 '+review.total+' 组疑似重复经历。请重新查重。'};
  const pairs=/** @type {Pair[]} */ ([]),describe=/** @param {ReturnType<typeof show>} r */ r=>[r.title,...Object.values(r.details),...r.facts.slice(0,2),'共 '+r.factCount+' 条事实'].map(v=>v.replace(/\s+/g,' ')).join(' · ');
  const rows=review.items.slice(0,4).map(({a,b},i)=>{
    const number=offset+i+1;pairs.push({number,a:a.id,b:b.id});
    return '第 '+number+' 组\n- A　'+describe(a)+'\n- B　'+describe(b);
  });
  const hint=offset+rows.length<review.total?' 发送“查看第'+(offset+rows.length+1)+'组”继续核对。':'';
  return {text:'找到 '+review.total+' 组疑似重复经历，尚未改动资料。'+hint+'\n\n'+rows.join('\n\n')+
    (includeNotice?'\n\n我可以核对这些差异，但没有权限合并或删除。请到「我的经历」手动整理。':''),
    duplicateReview:{revision:review.profileRevision,pairs}};
}
