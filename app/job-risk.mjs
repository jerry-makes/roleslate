// @ts-check
// Read-only local evidence, never company verification or a safety guarantee.
import {explicitJobRiskEvidence,evidenceSentences} from './job-risk-evidence.mjs';
import {JOB_RISK_VERSION} from './job-risk-policy.mjs';
import {effectiveRecruitmentStatus} from './job-opportunities.mjs';
export {JOB_RISK_VERSION} from './job-risk-policy.mjs';
export const RISK_LABELS=Object.freeze({signals:'疑似风险岗位',verify:'有待核实的信息',clear:'未发现明确异常线索',insufficient:'信息不足'});
const denial=/(?:不收取|不收|不向.{0,12}收|不需要|不要求|不应|不会|不必|无需|无须|免收|免缴|严禁|切勿|请勿|不要|谨防|警惕|拒绝|杜绝|禁止|不得)/;
/**
 * @import {EvidenceInput, TextField, Signal} from './job-risk-evidence.mjs'
 * @typedef {Signal|'application_process'|'role_mismatch'|'employment_entity'|'missing_duties'|
 *   'old_posting'|'future_publication'|'past_deadline'|'recorded_status'} Category
 * @typedef {TextField|'publishedAt'|'sourceDetails.validThrough'|'recruitmentStatus'} Field
 * @typedef {{category:Category,level:'signal'|'verify'|'information',title:string,verify:string,
 *   evidence:{field:Field, quote:string, kind:'text'|'missing'}}} Finding
 * @typedef {{id?:string, title?:string, company?:string|null, description?:string, requirements?:string, rawContent?:string,
 *   sourceUrl?:string|null, publishedAt?:string|null, sourceDetails?:{publishedAt?:string|null,validThrough?:string|null},
 *   recruitmentStatus?:string, contentVersion?:number, contentHash?:string}} RiskInput
 */

// Whole sentences are shared. Verification prompts keep a different conjunction boundary.
/** @param {string} text */
const clauses=text=>evidenceSentences(text).flatMap(sentence=>sentence.split(/[，,]|但是|但|不过|然而/)).map(text=>text.trim()).filter(Boolean);
const duties=/(?:负责|参与|设计|开发|维护|分析|接待|协助|开展|执行|制作|运营|跟进|管理|销售|推广|拓展|指导|整理|录入|巡检|装配|加工|研发|研究|测试|教学|授课|教授|咨询|生产|维修|检测|审核|撰写|编写|交付)/;

/** @param {RiskInput} job @param {{now?:Date}} [options] */
export function inspectJobRisk(job,{now=new Date()}={}){
  /** @type {EvidenceInput[]} */
  const fields=[['description',job.description??''],['requirements',job.requirements??'']];
  fields.push(['rawContent',job.rawContent??'']);
  /** @type {Finding[]} */
  const findings=[];
  /** @type {Set<Category>} */
  const seen=new Set();
  /** @param {Category} category @param {Finding['level']} level @param {string} title
   * @param {Field} source @param {string} quote @param {string} verify */
  const add=(category,level,title,source,quote,verify)=>{
    if(seen.has(category))return;seen.add(category);
    findings.push({category,level,title,evidence:{field:source,quote,kind:quote?'text':'missing'},verify});
  };
  for(const row of explicitJobRiskEvidence(fields))add(row.category,'signal',row.title,row.field,row.quote,row.verify);
  for(const [field,text]of fields)for(const line of clauses(text))if(!denial.test(line)&&/(?:面试前|报名时|应聘时).{0,30}(?:身份证|银行卡).{0,30}(?:私人|个人微信|私聊)/.test(line))
    add('application_process','verify','投递材料接收方式需要核实',field,line,'核实收件方身份、必要性与官方渠道，先避免发送完整证件照片。');
  const title=job.title??'',description=job.description??'';
  if(/产品|数据分析|软件|研发|开发|设计|行政|财务|会计/.test(title)&&!/销售|商务|推广|地推|市场|营销|渠道/.test(title)){
    const responsibilities=clauses(description);
    const sales=responsibilities.filter(line=>/陌生客户(?:拓展|开发|拜访)|陌拜|扫楼|扫街|线下推广|地推|电话销售|电销|拉新开单/.test(line)&&!denial.test(line)&&!/不做|不涉及|不负责/.test(line));
    const related=responsibilities.filter(line=>/用户(?:研究|调研)|需求(?:分析|调研)|产品规划|交互设计|原型设计|报表分析|代码|模型训练|(?:开发|研发|测试)(?:系统|平台|软件)/.test(line));
    const hits=sales.reduce((n,line)=>n+(line.match(/陌生客户(?:拓展|开发|拜访)|陌拜|扫楼|扫街|线下推广|地推|电话销售|电销|拉新开单/g)?.length??0),0);
    if(hits>=2&&sales.length>related.length)
      add('role_mismatch','verify','岗位名称与主要职责可能不一致','description',sales[0],'核实实际日常工作、销售/推广占比及考核方式；销售和推广本身是正常职业。');
  }
  for(const [field,text]of fields)for(const line of clauses(text)){
    const entity=line.match(/(?:招聘主体|用人单位|签约公司|签约主体|合同签约单位)[：:]\s*(.+)/)?.[1]?.trim();
    if(entity&&entity.length<=100&&job.company&&entity.replace(/\s/g,'')!==job.company.replace(/\s/g,''))
      add('employment_entity','verify','展示公司与声明的签约主体不同',field,line,'核实是否为外包、派遣或关联公司，以及实际签约单位；不同主体不等于虚假招聘。');
  }
  const missing=[];
  if(!job.company||/^(?:未知|未提供|未命名公司|某公司|保密)$/.test(job.company))missing.push('招聘主体信息不足');
  const usable=description.trim().length>=12&&duties.test(description)&&!/^来源未提供职位描述/.test(description)&&
    !/^(?:岗位职责[：:]?)?(?:完成|负责)?(?:领导|上级)安排的(?:其他|相关)?(?:工作|任务)[。\s]*$/.test(description.trim());
  if(!usable){missing.push('关键职责尚不明确');add('missing_duties','information','关键职责尚不明确','description',description||'','请在原始来源核对具体职责、工作方式和任职要求。');}
  const publishedAt=job.publishedAt??job.sourceDetails?.publishedAt??null;
  if(publishedAt&&Number.isFinite(Date.parse(publishedAt))&&+now-Date.parse(publishedAt)>90*86400000)
    add('old_posting','verify','发布时间已超过90天','publishedAt',publishedAt,'核实是否仍在招聘及所属招聘批次；旧公告不等于岗位已关闭。');
  if(publishedAt&&Date.parse(publishedAt)>+now)
    add('future_publication','verify','记录的发布时间晚于当前时间','publishedAt',publishedAt,'核对原文日期、时区或采集字段，不据此判断招聘真假。');
  if(job.sourceDetails?.validThrough&&Date.parse(job.sourceDetails.validThrough)<+now)
    add('past_deadline','verify','原记录的招聘截止日期已过','sourceDetails.validThrough',job.sourceDetails.validThrough,'到原始来源核对是否延期或有新批次，不自动判定关闭。');
  const recruitmentStatus=effectiveRecruitmentStatus(job);
  if(['expired','closed'].includes(recruitmentStatus))
    add('recorded_status','verify','岗位记录为过期或关闭','recruitmentStatus',recruitmentStatus,'到原始来源核对招聘状态。');
  if(recruitmentStatus==='paused')
    add('recorded_status','verify','岗位暂停招聘','recruitmentStatus',recruitmentStatus,'到原始来源核对招聘状态。');
  if(!publishedAt)missing.push('发布时间未知，无法判断时效');
  if(!job.sourceUrl)missing.push('缺少可核验的原始链接');
  /** @type {keyof typeof RISK_LABELS} */
  const status=findings.some(row=>row.level==='signal')?'signals':missing.includes('关键职责尚不明确')||missing.includes('招聘主体信息不足')?'insufficient':findings.some(row=>row.level==='verify')?'verify':'clear';
  return {status,label:RISK_LABELS[status],rulesVersion:JOB_RISK_VERSION,jobId:job.id??null,contentVersion:job.contentVersion??null,
    contentHash:job.contentHash??null,checkedAt:new Date(now).toISOString(),findings,information:{sufficientForTextCheck:usable&&!missing.includes('招聘主体信息不足'),missing,
      scope:'仅筛查现有文本中的明确异常线索；没有提示不等于安全，未核验公司资质或原始链接当前是否有效。'}};
}

/** @param {number} all @param {number} high */
export function filteredRiskCounts(all, high) {
  return {all,non_high:all-high,high,scope:'matching_filters_before_risk_group'};
}
