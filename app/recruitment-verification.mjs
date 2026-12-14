import {DomUtils,parseDocument} from 'htmlparser2';
import {canonicalURL, parseJobSource, plainText} from './job-source.mjs';
import {createPublicHttpFetcher} from './public-source.mjs';

export const CHECK_REASONS = Object.freeze({
  no_check: '尚未核实原站招聘状态', no_link: '没有原始岗位链接',
  status_active: '原站仍接受投递', status_closed: '原站明确标注已停止招聘', status_paused: '原站明确标注暂停招聘',
  deadline_passed: '原站标注的投递截止时间已过',
  manual_active: '人工标记为在招', manual_closed: '人工标记为已关闭', manual_expired: '人工标记为已过期', manual_paused: '人工标记为暂停',
  unavailable: '本次未能读取原站', timeout: '读取原站超时', rate_limited: '原站限制了访问频率',
  unreadable: '工作台无法读取原站页面', access_required: '原站限制访问或要求验证', removed: '原岗位页面已找不到，无法确认招聘状态',
  changed_page: '原链接跳转到其他页面，无法确认岗位', insufficient: '原站未提供可核实的招聘状态',
  busy: '核验任务较多，请稍后重试',
});
const conclusive = new Set(['active','closed','expired','paused']);
const ended = status => status === 'closed' || status === 'expired' || status === 'paused';
export const recruitmentEnded = status => status === 'closed' || status === 'expired';
const stamp = value => Date.parse(value) || 0;

export function recruitmentCheckSummary(item) {
  const manual = item.recruitmentStatus ?? 'unknown', observed = item.recruitmentVerification, publisher = item.publisherAvailability;
  const lastActiveAt = [manual === 'active' ? item.lastVerifiedAt : null, observed?.lastActiveAt, publisher?.status === 'active' ? publisher.checkedAt : null]
    .filter(Boolean).sort((a,b)=>stamp(b)-stamp(a))[0] ?? null;
  const result = (status,checkedAt,reason) => ({status,checkedAt:checkedAt??null,lastActiveAt,reason:CHECK_REASONS[reason]});
  if (manual !== 'unknown' && (!observed || stamp(item.lastVerifiedAt)>stamp(observed.checkedAt))) return result(manual,item.lastVerifiedAt,'manual_'+manual);
  if (publisher && stamp(publisher.checkedAt) >= stamp(observed?.checkedAt)) return result(publisher.status,publisher.checkedAt,publisher.status==='expired'?'deadline_passed':'status_'+publisher.status);
  if (observed) {
    // An inconclusive page never reopens a role previously confirmed closed/paused.
    const lastConclusive = publisher && stamp(publisher.checkedAt)>stamp(observed.lastConclusiveAt) ? publisher.status : observed.lastConclusiveStatus??manual;
    const status = observed.status === 'unknown' && ended(lastConclusive) ? lastConclusive : observed.status;
    return result(status,observed.checkedAt,observed.reason);
  }
  return result('unknown',null,item.sourceUrl?'no_check':'no_link');
}

export function buildRecruitmentVerification(item, observation) {
  const prior = item.recruitmentVerification;
  return {status:observation.status,checkedAt:observation.checkedAt,reason:observation.reason,
    lastActiveAt:observation.status==='active'?observation.checkedAt:recruitmentCheckSummary(item).lastActiveAt,
    lastConclusiveStatus:conclusive.has(observation.status)?observation.status:prior?.lastConclusiveStatus??null,
    lastConclusiveAt:conclusive.has(observation.status)?observation.checkedAt:prior?.lastConclusiveAt??null};
}
const storedReasons = new Set(['no_link','status_active','status_closed','status_paused','deadline_passed','unavailable','timeout','rate_limited','unreadable','access_required','removed','changed_page','insufficient']);
const checkStatusReason = {active:'status_active',closed:'status_closed',paused:'status_paused',expired:'deadline_passed'};
export function validateRecruitmentVerification(value) {
  const timestamp = v => typeof v==='string'&&Number.isFinite(Date.parse(v));
  if (!value || Object.keys(value).sort().join() !== 'checkedAt,lastActiveAt,lastConclusiveAt,lastConclusiveStatus,reason,status' ||
      !['unknown',...conclusive].includes(value.status) || !timestamp(value.checkedAt) ||
      !storedReasons.has(value.reason) || (checkStatusReason[value.status]??value.reason)!==value.reason ||
      value.status==='unknown'&&Object.values(checkStatusReason).includes(value.reason) ||
      value.lastActiveAt!==null&&(!timestamp(value.lastActiveAt)||stamp(value.lastActiveAt)>stamp(value.checkedAt)) ||
      (value.lastConclusiveStatus===null)!==(value.lastConclusiveAt===null) ||
      value.lastConclusiveStatus!==null&&(!conclusive.has(value.lastConclusiveStatus)||!timestamp(value.lastConclusiveAt)||stamp(value.lastConclusiveAt)>stamp(value.checkedAt)) ||
      value.status!=='unknown'&&(value.lastConclusiveStatus!==value.status||value.lastConclusiveAt!==value.checkedAt)) throw Error('invalid_job_opportunity');
}
const compact = text => String(text??'').normalize('NFKC').replace(/\s+/g,'').toLowerCase();
const stateLine=/^(?:(?:该|本)(?:职位|岗位)(?:的?招聘)?(?:现已|已经|已)?(?:停止招聘|结束招聘|结束|关闭|下线|停止接受申请|停止接受投递|不再接受申请|不再接受投递|不再招募|招聘结束)|(?:this\s+(?:position|job)\s+is\s+(?:no longer accepting applications|closed)|applications\s+(?:for\s+this\s+(?:position|job)\s+)?(?:have\s+closed|are\s+closed)))[。.!！]?$/iu;
const applyLabel=/^(?:立即投递|投递简历|申请职位|立即申请|apply now|apply for this (?:job|position))$/iu;
const explicitOpen=/^(?:(?:招聘状态|岗位状态|职位状态)\s*[:：]\s*(?:正在招聘|招聘中|在招|接受投递|可投递)|(?:application status|job status)\s*:\s*(?:open|accepting applications)|(?:applications for this (?:job|position) are open))[.!。！]?$/iu;
const pausedLine=/^(?:该|本)(?:职位|岗位)(?:招聘)?(?:已)?(?:暂停招聘|暂停接受申请|暂停接受投递)[。.!！]?$/u;
const result=(status,reason)=>({status,reason});
const unknown=reason=>result('unknown',reason);
const pruneJobPage=raw=>{
 const doc=parseDocument(raw);
 const drop=node=>['nav','aside','footer','script','style','template','noscript'].includes(node.name)||node.attribs?.hidden!==undefined||node.attribs?.['aria-hidden']==='true'||/\b(?:display\s*:\s*none|visibility\s*:\s*hidden)\b/i.test(node.attribs?.style??'');
 const visit=node=>{for(const child of [...(node.children??[])]){if(drop(child))DomUtils.removeElement(child);else if(child.children)visit(child);}};
 visit(doc);return DomUtils.getOuterHTML(doc);
};
const clockForDeadline = value => Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(value)?value+'T23:59:59.999+08:00':value);

export function inferRecruitmentAvailability(item,page,now=Date.now(),{identityConfirmed=false}={}) {
  if (!page?.url || canonicalURL(page.url)!==canonicalURL(item.sourceUrl)) return unknown('changed_page');
  if (!['text/html','application/xhtml+xml','text/plain'].includes(page.type)) return unknown('insufficient');
  const html=page.text;
  let parsed;
  try { parsed=parseJobSource(html,page.type,item.sourceUrl,{includeDeadline:true}); }
  catch(error) { return unknown(error.message==='source_access_required'?'access_required':'insufficient'); }
  const visible=page.type==='text/plain'?html:pruneJobPage(html);
  const body=plainText(visible), title=compact(item.title), company=compact(item.company);
  const headings=[...visible.matchAll(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]\s*>/gi)].map(m=>compact(plainText(m[1])));
  const titleMatches=title && (title===compact(parsed.title)||headings.includes(title));
  const companyMatches=!company || (parsed.company?compact(parsed.company)===company:compact(body).includes(company));
  if (!identityConfirmed&&(!titleMatches||!companyMatches)) return unknown('insufficient');
  const statements=body.split('\n').map(line=>line.trim()).filter(Boolean);
  if (statements.some(line=>stateLine.test(line))) return result('closed','status_closed');
  if (statements.some(line=>pausedLine.test(line))) return result('paused','status_paused');
  // A structured deadline belongs to the uniquely identified posting; a bare date in the JD does not.
  const deadline=parsed.extraction==='JobPosting'&&title===compact(parsed.title)&&(!company||company===compact(parsed.company))&&
    typeof parsed.valid_through==='string'?clockForDeadline(parsed.valid_through):NaN;
  if (Number.isFinite(deadline)&&deadline<now) return result('expired','deadline_passed');
  if(statements.some(line=>explicitOpen.test(line)))return result('active','status_active');
  const controls=[...visible.replace(/<(header|nav|footer|script|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'').matchAll(/<(a|button)\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi)];
  const apply=controls.some(([,tag,attrs,label])=>!/\bdisabled\b|aria-disabled\s*=\s*['"]?true|\bhidden\b/i.test(attrs) &&
    (tag.toLowerCase()==='button'||/\bhref\s*=\s*['"](?:\/[^/'"#][^'"]*|https?:\/\/[^'"]+)['"]/i.test(attrs)) &&
    applyLabel.test(plainText(label)));
  return apply?result('active','status_active'):unknown('insufficient');
}

export function createRecruitmentRecheck({fetch=createPublicHttpFetcher(),now=Date.now,maxConcurrent=3}={}) {
  let running=0;
  const pending=new Set();
  return async (item,{signal}={}) => {
    const at=()=>new Date(now()).toISOString(), src=item.sourceUrl;
    if (!src) return {...unknown('no_link'),checkedAt:at()};
    if (running>=maxConcurrent||pending.has(src)) return {...unknown('busy'),checkedAt:at()};
    running++;pending.add(src);
    try {
      const page=await fetch(src,{signal});
      signal?.throwIfAborted();
      return {...inferRecruitmentAvailability(item,page,now()),checkedAt:at()};
    } catch(error) {
      signal?.throwIfAborted();
      const reason=error.message==='source_timeout'||error.code==='ETIMEDOUT'?'timeout':
        error.message==='source_rate_limited'||error.httpStatus===429?'rate_limited':
        error.message==='source_access_required'||[401,403].includes(error.httpStatus)?'access_required':
        [404,410].includes(error.httpStatus)?'removed':
        ['source_content_type','source_too_large','source_redirect_limit'].includes(error.message)?'unreadable':'unavailable';
      return {...unknown(reason),checkedAt:at()};
    } finally {running--;pending.delete(src);}
  };
}
