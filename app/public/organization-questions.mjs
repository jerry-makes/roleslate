// @ts-check
/**
 * @typedef {{id:string;title:string}} Owner
 * @typedef {{key:string;draftKey:string;previousDraftKey?:string|null;question:string;
 *   displayQuestion:string;experienceId:string;source_quote?:string;field?:string}} Prompt
 * @typedef {Prompt & {members:Prompt[];intentKey:string}} Group
 * @typedef {{owner?:string;field?:string;answer?:string;question?:string;original?:string}} Answer
 */
// A display projection only. The proposal, evidence, and original continuation
// keys remain intact, including when a draft predates this projection.
/** @param {unknown} s */
const compact=s=>String(s??'').normalize('NFKC').toLowerCase()
 .replace(/[\s「」“”《》"'‘’]/gu,'').replace(/[?。!，,：:]+$/u,'');
/** @param {string} s */
const cleanTitle=s=>compact(s).replace(/^(?:基于|面向)/u,'').replace(/(?:项目|工程|设计与实现|设计|系统|的)+$/u,'');

/** @param {string} text @param {string} title */
function withoutOwner(text,title){
 const name=cleanTitle(title);
 const full=compact(title);
 if(full.length>=2&&text.includes(full)){
  const [before,...after]=text.split(full);
  const tail=after.join(full);
  // Only remove a title used as the introductory context, not e.g. the
  // name of a component inside an otherwise different question.
  if(/^(?:请问|请说明|请补充)?(?:你|您|本人)?(?:在|关于|针对)?$/u.test(before)&&
     /^(?:项目|工作|活动|经历|实习)?(?:当中|中|里|上|期间|的|[:,])/u.test(tail)){
   text=before.replace(/(?:在|关于|针对)$/u,'')+
    tail.replace(/^(?:项目|工作|活动|经历|实习)?(?:当中|中|里|上|期间|的|[:,])/u,'');
  }
 }
 return text.replace(/(?:在|关于|针对)?([^,:，。?]{0,70}?)(?:项目|工作|实习|经历|活动|任务|系统)(?:当中|中|里|上|期间|方面|的|[:,])?/gu,
  (whole,prefix)=>{
   const actor=prefix.match(/^(?:请问|请说明|请补充|请描述)?(?:你们|您|你|我|本人)?(?:在|关于|针对)?/u)[0];
   const subject=prefix.slice(actor.length);
   if(!subject&&!/(?:这|该|在|中|里|期间)/u.test(whole))return whole;
   const key=cleanTitle(subject);
   if(!/^(?:本|此|该|这|这个|这段|此次|这次|本次|这项|上述|以上)?$/u.test(subject)&&
      !(key.length>=2&&name.includes(key)))return whole;
   return actor.replace(/(?:在|关于|针对)$/u,'');
  });
}

// Preserve qualifiers (named modules, quantities, dates and negative wording).
// Unknown questions only match equivalent text, never a shared word or quote.
/** @param {string} question @param {Owner} owner */
export function questionIntent(question,owner){
 const text=withoutOwner(compact(question),owner.title)
  .replace(/^(?:请问|请说明|请描述|请补充|请介绍|请问一下|能否说明|能否补充|请)?(?:一下)?/u,'')
  .replace(/[,:]/gu,'').replace(/(?:呢|吗)$/u,'')
  .replace(/^(?:您|你|我|本人)(?:本人|个人|自己)?(?:的)?/u,'')
  .replace(/^(?:具体|主要|实际|分别|亲自)/u,'');
 if(/^(?:在)?(?:担任|担负|任职|任|是)?(?:了|的)?(?:什么|哪个|何种)?(?:岗位|职位|职务|角色|岗位名称|职位名称)(?:是|为|叫|名称是)?(?:什么|哪个|哪种)?$/u.test(text))return 'field:role';
 if(/^(?:从)?(?:哪年哪月|什么时候|何时|哪个月)(?:开始|入职|加入)$|^(?:入职|起始|开始)(?:日期|时间|年月|月份)?(?:是|为)?(?:何时|几月|哪年哪月|什么时候|多少)$/u.test(text)&&!/(?:结束|离职|截止|至今|到)/u.test(text))return 'field:start';
 if(/^(?:何时|哪年哪月|什么时候)(?:结束|离职)(?:还是目前仍在进行)?$|^(?:结束|离职)(?:日期|时间|年月|月份)?(?:是|为)?(?:何时|几月|哪年哪月|什么时候)$/u.test(text))return 'field:end';
 if(/^(?:个人|主要|具体)?(?:分工|职责|职责范围|贡献|负责的工作|负责的部分|工作内容)(?:具体|主要)?(?:是|有|包括)?(?:什么|哪些|哪些内容|哪几项)?$/u.test(text))return 'contribution:';
 const active=text.match(/^(?:负责|承担|做|分工|职责|负责的内容|个人贡献|个人职责)(?:了|的)?(?:具体|主要)?(?:是|有|为|包括)?(?:什么|哪些|哪部分|哪几项|哪几个)?(.*)$/u);
 const passive=text.match(/^(?:具体)?(?:哪些|什么|哪几个)(.+?)(?:是)?(?:由)?(?:你|您|本人)(?:具体|主要)?(?:负责|承担)(?:的)?$/u);
 if(active||passive){
  const scope=(/** @type {RegExpMatchArray} */(active||passive))[1].split(/(?:以及|或者|或|和|及|与|、|\/)/u)
   .map(part=>part.replace(/^(?:哪些|什么|哪几个|哪几项)?(?:具体|主要)?/u,'')
    .replace(/(?:工作内容|工作|内容|事项|任务|部分)$/u,'')).filter(Boolean);
  if(scope.every(v=>/^(?:模块|功能|环节|调试|测试|设计|开发|实现|联调|职责|分工|贡献|职责范围)$/u.test(v))){
   return 'contribution:'+[...new Set(scope)].sort().join('|');
  }
 }
 return 'text:'+text;
}

/** @template {Prompt} T @param {readonly T[]} entries @param {readonly Owner[]} experiences */
export function groupQuestions(entries,experiences){
 const owners=new Map(experiences.map(e=>[e.id,e]));
 /** @type {Map<string,T[]>} */
 const groups=new Map();
 for(const q of entries){
  const owner=owners.get(q.experienceId);
  if(!owner)continue;
  const intent=questionIntent(q.displayQuestion,owner);
  // An ambiguous prompt such as “具体是什么？” is never enough to
  // collapse two distinct structured fields.
  const key=JSON.stringify([owner.id,intent,intent.startsWith('text:')?(q.field??'content'):null]);
  if(!groups.has(key))groups.set(key,[]);
  (/** @type {T[]} */(groups.get(key))).push(q);
 }
 return Array.from(groups,([key,rows])=>{
  // A field-backed question carries a more precise answer target than a
  // free-text evidence prompt. Never invent a question key for the group.
  const primary=rows.find(q=>q.field&&questionIntent(q.displayQuestion,/** @type {Owner} */(owners.get(q.experienceId)))==='field:'+q.field)??rows[0];
  const quotes=/** @type {string[]} */([...new Set(rows.map(q=>q.source_quote?.trim()).filter(Boolean))]);
  const sources=quotes.filter(s=>!quotes.some(other=>s!==other&&other.includes(s)));
  return {...primary,members:rows,intentKey:key,source_quote:sources.join('\n\n')};
 });
}

/** @param {Group} q @param {ReadonlyMap<string|null|undefined,string>} drafts */
export function draftAnswer(q,drafts){
 /** @type {Set<string>} */
 const values=new Set();
 for(const row of q.members){
  const s=drafts.get(row.draftKey)??drafts.get(row.previousDraftKey);
  if(s)values.add(s);
 }
 return [...values].join('\n');
}
/** @param {Group} q @param {Map<string,string>} drafts @param {string|undefined} value */
export function setDraftAnswer(q,drafts,value){
 for(const row of q.members){
  drafts.delete(row.draftKey);
  if(row.previousDraftKey!=null)drafts.delete(row.previousDraftKey);
 }
 if(value!==undefined)drafts.set(q.draftKey,value);
}

/** @param {Group} q @param {Owner} owner @param {readonly Answer[]} answers */
export function previouslyAnswered(q,owner,answers){
 return answers.some(a=>{
  if(!a.answer?.trim())return false;
  if(!a.owner)return q.members.some(row=>row.previousDraftKey!=null&&a.question===row.previousDraftKey);
  if(a.owner!==owner.id)return false;
  const text=a.original??a.question;
  if(!text)return false;
  const intent=questionIntent(text,owner);
  const field=intent.startsWith('text:')?(a.field??'content'):null;
  return JSON.stringify([owner.id,intent,field])===q.intentKey;
 });
}
