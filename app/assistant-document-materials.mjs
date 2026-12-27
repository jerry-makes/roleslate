// @ts-check
import {materialLabels} from './assistant-material-kinds.mjs';
// A category is a property of a saved record. The contents of a free-form
// message, a summary or an existing section cannot be attributed that way.
const labels=materialLabels(['project', 'internship', 'work', 'education', 'organization', 'campus', 'competition', 'other']);
/** @typedef {{text:string;role:string;documentId?:string}} Turn */
const allKinds=Object.keys(labels);
const typeName=Object.values(labels).join('|');
const namedType=new RegExp('('+typeName+')(?:的?(?:经历|经验)|(?=、|和|与|以及|及))','gu');
const shortType=new RegExp('(?:参考|结合|用|依据|根据|选取|带上|读取|限于|排除|不要|只要|仅限|看|以|限|仅|只|取|涉及|包括)(?:我的|本人|已保存的)?('+typeName+')(?!生|岗位|内容|职责|计划|总结|要求)','gu');
const allow=/根据|结合|依据|基于|参考|按照|围绕|使用|取用|用|选取|采用|带上|读取|限于|只要|仅限/u;
const deny=/不希望|不想|不愿|不准|不允许|不需要|不可|不能|不再|不引用|不要|不用|无需|不必|不许|(?<![分区识])别|禁止|忽略|避开|排除|不参考|不使用|不考虑|不含|不带|请勿|不得|去掉/u;
const restrictive=/(?:只|仅)(?:能|可|需|允许|限|根据|以|参考|用|使用|看|从|取|依据|基于|要|围绕|考虑|包含|涉及|选|保留)|限于/u;
const typeMention=new RegExp(typeName,'u');
const subsetName=new RegExp('(?:经历|资料)(?:中|里)?的?('+typeName+')(?:部分|类别|类|记录|条目|经历|$)','gu');
const personal=/(?:我的?|本人的?|已保存的?|档案[里中]的?|全部|所有)(?:全部|所有|过往|已有的?|已保存的?|个人|相关|求职|的)*经历/u;
const generic=/通用(?:的)?(?:面试|问题|题)|不涉及个人/u;

// null keeps the normal transcript-only path. An empty list is a positive
// boundary: the current instruction must stand alone.
/** @param {string} text @returns {string[]|null} */
function requested(text){
  const include=/** @type {Set<string>} */ (new Set()),exclude=/** @type {Set<string>} */ (new Set());
  let all=false,only=/** @type {string[]|null} */ (null),mentioned=false;
  for(const part of text.normalize('NFKC').replace(/[ \t]/gu,'').split(/[,。;!?\n]|但是|但|而且/u)){
    if(!part)continue;
    // Resolve exclusions against the entire clause before looking for a
    // positive selection. An unrelated trailing limitation cannot erase it.
    const hasMaterial=/经历|资料/u.test(part);
    if(deny.test(part)&&(hasMaterial||typeMention.test(part))){
      const denied=allKinds.filter(k=>part.includes(labels[k]));
      if(!denied.length||personal.test(part)&&!denied.some(k=>part.includes(labels[k]+'经历')))return [];
      for(const key of denied)exclude.add(key);
      continue;
    }
    const restriction=part.search(restrictive);
    const subject=restriction<0?part:part.slice(restriction);
    const names=new Set([...subject.matchAll(namedType),...subject.matchAll(shortType),...subject.matchAll(subsetName)].map(m=>m[1]));
    const kinds=allKinds.filter(k=>names.has(labels[k]));
    const material=/经历|(?:个人|我的|已保存的?)资料/u.test(subject);
    if(!material&&!typeMention.test(subject)){if(hasMaterial)return [];continue;}
    mentioned=true;
    if(!allow.test(subject)&&restriction<0)continue;
    // The instruction might select one employer, period or record within
    // a category. Without a verified mapping do not expand it to the category.
    if(/第.{1,4}[次条段份个]|其中|最近|这[一份段条]|那[一份段条]|某[一份段条]/u.test(subject))return [];
    if(kinds.length){
      if(restriction>=0)only=only?only.filter(k=>kinds.includes(k)):kinds;
      else for(const k of kinds)include.add(k);
    }else if(restriction<0&&personal.test(subject)&&!typeMention.test(subject))all=true;
    else if(restriction>=0)return [];
  }
  // A named positive subset is narrower than an earlier general request.
  const selected=only??(include.size?[...include]:all?allKinds:[]);
  if(selected.length||exclude.size)return selected.filter(k=>!exclude.has(k));
  return mentioned||generic.test(text)?[]:null;
}

/** @param {string} instruction @param {string} kind @param {Turn[]} conversation @param {string} [documentId] */
export function documentScope(instruction,kind,conversation,documentId){
  const current=requested(instruction);
  if(current!==null)return kind==='qa'?current:[];
  if(kind!=='qa'&&!documentId&&!/接着|继续|再生成|这份|这套|改写|重写|重新|补充|续写|重试/u.test(instruction))return null;
  // Only previous user document instructions can narrow a continuation.
  // Never select experiences by interpreting assistant text or a summary.
  const prior=conversation.filter(m=>m.role==='user');
  let ceiling=allKinds;
  for(let i=prior.length-1;i>=0;i--){
    const scope=requested(prior[i].text);
    if(scope!==null){
      if(!prior[i].documentId){
        // Ordinary chat may revoke or narrow, never grant access to records.
        if(deny.test(prior[i].text)||restrictive.test(prior[i].text)){
          ceiling=ceiling.filter(k=>scope.includes(k));
          if(!ceiling.length)return [];
        }
        continue;
      }
      // A later document can narrow an edit, never implicitly widen it.
      if(documentId&&prior[i].documentId!==documentId)return [];
      if(kind==='qa'&&(documentId||/接着|继续|再|上次|刚才|这份|这套|前面|改写|重写|重新|补充|续写|重试/u.test(instruction)))return scope.filter(k=>ceiling.includes(k));
      // Do not silently fall back to an unfiltered transcript.
      return [];
    }
  }
  return ceiling===allKinds?null:[];
}

// A new discussion after a scoped document remains useful. Pass only this
// suffix to the packer, without reusing a summary that spans the boundary.
/** @param {Turn[]} messages */
export function discussionStart(messages){
  const index=messages.findLastIndex(m=>m.role==='user'&&m.documentId&&requested(m.text)!==null);
  if(index<0)return 0;
  const start=messages.findIndex((m,i)=>i>index&&m.role==='user'&&!m.documentId);
  return start<0?messages.length:start;
}

/** @param {{scope:string[]|null,experiences:{facts:unknown[]}|null,lookup:unknown,editing:boolean,hasHistory:boolean,discussionOffset:number}} input */
export function describeDocumentMaterials({scope,experiences,lookup,editing,hasHistory,discussionOffset}){
  const parts=['本次指令'];
  if(lookup)parts.push('岗位检索条件及匹配的岗位资料');
  if(scope===null){
    if(hasHistory)parts.push(discussionOffset?'限定资料后的新讨论':'可用的对话历史或摘要');
    if(editing)parts.push('待修改的章节');
    parts.push('不另取已保存的经历');
  }else{
    if(!scope.length)parts.push('不使用已保存的经历');
    else{
      const label=scope.length===Object.keys(labels).length?'全部可用经历':'仅'+scope.map(k=>labels[k]).join('、')+'经历';
      parts.push(label+'（'+/** @type {{facts:unknown[]}} */ (experiences).facts.length+' 条，不含已排除的事实）');
    }
    parts.push(editing?'不发送旧对话和原章节，将重新生成该节':'不发送旧对话或摘要');
  }
  return parts.join('；');
}
