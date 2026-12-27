// @ts-check
// Dates are evidence from this turn, never from a summary or a prior tool result.
/** @param {string} text */
export function statedDays(text){
  const matches=String(text).normalize('NFKC').matchAll(/(?<!\d)(\d{4})(?:年(\d{1,2})月(\d{1,2})[日号]|-(\d{1,2})-(\d{1,2})(?!\d))/gu);
  return Array.from(matches,([,y,m,d,mm,dd])=>[y,(m??mm).padStart(2,'0'),(d??dd).padStart(2,'0')].join('-'));
}
const literal=/「([^「」\n]+)」|“([^“”\n]+)”|"([^"\n]+)"/gu;
/** @param {unknown} s */
const clean=s=>String(s??'').normalize('NFKC').replace(/\s+/gu,'');
// Derive a single envelope from the user's words. Title literals cannot grant or
// withdraw permission. Restricting the storage location is not an item limit.
/** @param {string} text */
export function reminderScope(text){
  /** @type {string[]} */
  const titles=[];
  const intent=clean(text).replace(literal,(_,a,b,c)=>{titles.push(a??b??c);return '□'});
  const days=statedDays(intent);
  const ordinal=intent.match(/(?:只|仅)(?:先|给|为|处理|操作|创建|添加|安排|建)*(前者|后者|第[一二12](?:条|项|个|(?=[。,.!;]|$)))/u)?.[1];
  const index=ordinal?Number(/后者|第[二2]/u.test(ordinal)):null;
  const plural=/(?:[两二三四五六七八九十2-9][条项个](?:普通|全天|独立|建|创建)*(?:待办|提醒|日程)|(?:各自?|分别|逐项)(?:创建|建|新建|新增|添加|设置))/u.test(intent);
  const multiple=index===null&&plural&&!/(?:只|仅)(?:先|处理|创建|建|做)*(?:一条|一项)/u.test(intent);
  const dated=intent.match(/\d{4}-\d{1,2}-\d{1,2}|\d{1,2}月\d{1,2}[日号]/gu)??[];
  const explicit=titles.length>0&&!/备注|说明|引文|例如|改口/u.test(intent);
  return {intent,titles,index,days,multiple,explicit,named:multiple&&explicit&&dated.length===titles.length};
}

// A veto is independent of BOTH the proposal and the semantic review.
// An unrelated restriction (e.g. no external sending) is not a creation veto.
/** @param {string} intent */
function vetoed(intent){
  const negative=/(?:不(?:要|用|得|想|必|再|能|许|可以)?|无需|禁止|请勿|(?<![分区识])别|do(?:not|n['’]t)|never)/iu;
  const effect=/创建|新建|新增|添加|安排|记录|设[置个]|建|提醒|待办|日程|写入|保存|执行|create|schedule|add/iu;
  const clauses=intent.split(/[,;。!?]/u).filter(Boolean);
  const last=clauses.at(-1)??'';
  if(/^(?:取消|撤销|撤回|不要了|不用了|作罢|算了)/u.test(last))return true;
  return clauses.some(part=>{
    const start=part.search(negative);
    if(start>=0&&effect.test(part.slice(start)))return true;
    return /算了|作罢|(?:取消|撤回|撤销)(?:$|.*(?:创建|请求|操作|安排|指令|计划))|(?:只|仅)(?:需|要)?(?:解释|说明|模拟|演示)|^cancel/iu.test(part);
  });
}
/** @param {string} text @param {{dueAt?:string;title?:string}} args */
export function contradictsCreation(text,args){
  const {intent,titles,index,days,multiple,explicit}=reminderScope(text);
  if(vetoed(intent))return true;
  const day=args.dueAt?.split('T')[0],title=clean(args.title??'');
  if(day&&days.length&&!days.includes(day))return true;
  if(!days.length&&/(?:上次|之前|原来|先前|刚才|历史|上面).*?(?:日期|时间|那天)|日期同上/u.test(intent))return true;
  if(index!==null){
    if(!explicit||titles.length!==2||titles[index]!==title||days.length>2)return true;
    if(days.length&&day!==(days[index]??days[0]))return true;
  }
  if(explicit&&(multiple||titles.length===1&&days.length&&intent.includes('□'))){
    const i=titles.indexOf(title);
    if(i<0||titles.lastIndexOf(title)!==i||multiple&&i!==0)return true;
    if(days.length===titles.length&&day!==days[i])return true;
  }
  return false;
}
