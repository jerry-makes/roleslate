// Structured selectors are ceilings, not hints the caller may widen.
// Only unambiguous identifiers and fully specified local dates are bound.
const datePattern=/(?<!\d)(20\d{2})[-年/.](\d{1,2})[-月/.](\d{1,2})日?(?!\d)/gu;
function iso(match){
 const day=[match[1],match[2].padStart(2,'0'),match[3].padStart(2,'0')].join('-');
 const date=new Date(day+'T00:00Z');
 return Number.isFinite(+date)&&date.toISOString().startsWith(day)?day:null;
}
export function lookupLimits(text,priorText){
 const normalized=text.normalize('NFKC').replace(/\s+/gu,'');
 const refs=[...new Set([...normalized.matchAll(/(?<![a-z\d])([a-z]{2,12}[-_]\d{1,12})(?![a-z\d])/giu)].map(m=>m[1].toLowerCase()))];
 const mail={};
 if(/邮件|邮箱|来信/u.test(normalized)){
   const dates=[...normalized.matchAll(datePattern)];
   const query=normalized.match(/(?:查|看|搜|检索|核对)[^。!?，,]*?[「“《"]([^」”》"]{1,50})[」”》"][^。!?，,]*?(?:邮件|来信)/u);
   if(query)mail.query=query[1];
   if(dates.length&&/收到|收件|来信|仅看|只看|查收/.test(normalized)){
     const [first,last]=dates;
     const range=last&&/^(?:到|至|~|—|-)$/u.test(normalized.slice(first.index+first[0].length,last.index));
     if(range||dates.length===1){
       mail.from=iso(first);mail.to=range?iso(last):mail.from;
       if(!mail.from||!mail.to||mail.to<mail.from)mail.invalid=true;
     }
   }
 }
 if(priorText){
   const prior=lookupLimits(priorText);
   if(prior.mail.query&&mail.query&&prior.mail.query!==mail.query)mail.invalid=true;
   mail.query??=prior.mail.query;
   if(prior.mail.from&&(!mail.from||prior.mail.from>mail.from))mail.from=prior.mail.from;
   if(prior.mail.to&&(!mail.to||prior.mail.to<mail.to))mail.to=prior.mail.to;
   if(prior.mail.invalid||mail.from&&mail.to<mail.from)mail.invalid=true;
   if(!refs.length)refs.push(...prior.refs);
 }
 return {refs,mail};
}

export function bindLookup(tool,args,limits){
 if(tool==='search_jobs'&&limits.refs.length){
   const ref=args.reference?.toLowerCase()??args.query?.match(/[a-z]{2,12}[-_]\d+/iu)?.[0].toLowerCase();
   if(!ref&&limits.refs.length>1||ref&&!limits.refs.includes(ref))throw Error('agent_invalid_arguments');
   args.reference=ref??limits.refs[0];
 }
 if(limits.refs.length&&limits.versions?.size){
   const requested=tool==='compare_jobs'?args.ids:tool==='read_job'&&args.jobId?[args.jobId]:[];
   if(requested.some(id=>!limits.versions.has(id)))throw Error('agent_context_changed');
 }
 if(tool==='query_mail'){
   const m=limits.mail;
   if(m.invalid)throw Error('agent_invalid_arguments');
   if(!args.id){
     if(m.query)args.query=m.query;
     if(m.from){
       args.from=args.from&&args.from>m.from?args.from:m.from;
       args.to=args.to&&args.to<m.to?args.to:m.to;
       if(args.from>args.to)throw Error('agent_invalid_arguments');
     }
   }
 }
}
export function mailInScope(row,limit,timeZone){
 if(!row)return false;
 if(limit.query&&!(row.subject+' '+row.sender).includes(limit.query))return false;
 if(!limit.from)return true;
 if(!row.receivedAt)return false;
 const day=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(row.receivedAt));
 return day>=limit.from&&day<=limit.to;
}
export function verifyLookup(tool,data,limits){
 const rows=tool==='search_jobs'?data.items:tool==='compare_jobs'?data.map(d=>d.job):tool==='read_job'?[data.job]:[];
 for(const job of rows){
   if(limits.refs.length&&!limits.refs.includes(job.externalId?.toLowerCase()))throw Error('agent_context_changed');
   const prev=limits.versions.get(job.id);
   if(prev&&prev!==job.contentHash)throw Error('agent_context_changed');
   if(job.id&&job.contentHash)limits.versions.set(job.id,job.contentHash);
 }
}

// Report the source deadline separately from live recruiting status.
export function localJobEvidence(job,day){
 const text=job.normalizedContent??'';
 const clock=[...text.matchAll(datePattern)].filter(m=>/(?:报名|申请|投递)?截止(?:时间|日期)?(?:[:：]|到|至|为)?\s*$/u.test(text.slice(Math.max(0,m.index-14),m.index)));
 const deadline=clock.length===1?iso(clock[0]):null;
 return {source:'本地公告',deadline,asOf:day,deadlinePassed:deadline?deadline<day:null,
   recruitmentStatus:job.recruitmentStatus??'unknown',liveVerified:false};
}

export function independentRead(name,text,declined){
 if(declined.has(name))return false;
 switch(name){
   case 'query_progress':return /进度|投递|申请|录用|拒绝|被拒/.test(text);
   case 'query_calendar':return /日程|待办/.test(text);
   case 'query_mail':return /邮件|来信|邮箱/.test(text);
   case 'read_job':case 'compare_jobs':case 'search_jobs':return /职位|岗位|JD|公告/.test(text);
   case 'read_profile':return /经历|技能|档案/.test(text);
   default:return false;
 }
}
