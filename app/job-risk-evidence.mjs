// @ts-check
// Conservative local evidence relations. A word by itself never establishes fraud.
const applicant=/(?:应聘者|求职者|候选人|应聘人员|应试人员|本人|个人|自行|自费|自付)/;
const application=/(?:应聘|入职|录用|上岗|求职|面试|报名|招聘)/;
const obligation=/(?:需要|需|须|必须|要求|务必|先|自费|自付|垫付|方可|才能)/;
const payment=/(?:缴纳|交纳|交付|缴费|交费|支付|付费|转账|垫付|自付|自费|先交|交押金|交保证金)/;
const fee=/(?:报名费|培训费|保证金|入职押金|押金|中介费|服装费|材料费|制证费|办证费|工本费|手续费用?|制作费用?)/;
const denial=/(?:不收取|不收|不向.{0,14}收|不需要|不要求|不应|不会|不必|无需|无须|免收|免缴|严禁|切勿|请勿|不要|谨防|警惕|拒绝|杜绝|禁止|不得|不做|不涉及|不负责)/;
const businessActor=/(?:供应商|客户|商户|消费者|学员|学生|租户|投标|招标|履约|账务|财务|结算|核算|对账)/;
const workAction=/(?:负责|主导|处理|核算|管理|审核|核对|登记|统计|代办|收取|研发|开发|测试|设计)/;
const directApplicantPayment=/(?:应聘者|求职者|候选人|本人|个人|入职前|入职时|应聘时|面试前|报名时)(?:需|须|必须|需要|要求|先|应|要)?(?:自行|个人)?(?:缴纳|交纳|支付|付费|转账|垫付|自付|自费|交押金|交保证金)|(?:需要|需|须|必须)?(?:自付|自费|个人垫付)/;
const employerPays=/(?:公司|企业|雇主|单位).{0,6}(?:承担|支付|报销)|(?:由|均由)(?:公司|企业|雇主|单位)承担/;
const credentialApplication=/(?:应聘|面试|报名|入职|录用)(?:前|时)|(?:应聘者|求职者|候选人).{0,8}(?:需要|需|须|必须|提供|发送|提交|告知)|(?:招聘人员|招聘联系人|HR).{0,10}(?:索要|要求|收集)/;
const anotherRole=/(?:另一个|其他|其它|其余|别的)(?:岗位|职位)|以下(?:多个|各|其他)?(?:岗位|职位)|防骗提醒|招聘防骗|诈骗案例/;
const defence=/(?:防范|识别|检测|打击|治理|审核|研究|反作弊|风控).{0,16}(?:刷单|虚假订单|虚假交易|虚假评价)|(?:刷单|虚假订单|虚假交易).{0,12}(?:检测|识别|风控|治理|反作弊|分析|研究|监测)/;
/**
 * @typedef {'description'|'requirements'|'rawContent'} TextField
 * @typedef {[TextField,string]} EvidenceInput
 * @typedef {'applicant_payment'|'training_loan'|'sensitive_application'|'identity_retention'|'fabricated_transaction'|'pay_before_placement'} Signal
 * @typedef {{category:Signal,title:string,field:TextField,quote:string,verify:string}} Evidence
 */

/** @param {unknown} text */
export const evidenceSentences=text=>String(text??'').match(/[^\n。！？；;]+/g)??[];
/** @param {string} text */
const split=text=>text.split(/[，,]|但是|但|不过|然而|并且|且/).map(s=>s.trim()).filter(Boolean);

/** @param {EvidenceInput[]} fields */
export function explicitJobRiskEvidence(fields){
 /** @type {Evidence[]} */
 const result=[];
 /** @type {Set<Signal>} */
 const seen=new Set();
 /** @param {Signal} category @param {string} title @param {TextField} field @param {string} quote @param {string} verify */
 const add=(category,title,field,quote,verify)=>{if(seen.has(category))return;seen.add(category);result.push({category,title,field,quote,verify});};
 for(const [field,text]of fields)for(const sentence of evidenceSentences(text)){
  if(anotherRole.test(sentence))continue; // Do not borrow another role's or a warning example's instruction.
  const fragments=split(sentence);
  const contextual=application.test(sentence)&&!businessActor.test(sentence);
  for(const clause of fragments){
   if(denial.test(clause))continue;
   const explicitPayer=directApplicantPayment.test(clause);
   const ordinaryBusiness=businessActor.test(clause)&&workAction.test(clause)&&!explicitPayer;
   const bound=applicant.test(clause)||application.test(clause)||contextual;
   const candidatePays=bound&&obligation.test(clause)&&payment.test(clause)&&!ordinaryBusiness&&(!employerPays.test(clause)||/自付|自费|垫付/.test(clause));
   if(candidatePays&&fee.test(sentence))add('applicant_payment','应聘流程要求个人付费',field,sentence,'核实付款主体、收费用途及是否为录用前提；不要仅凭招聘承诺转账。');
   const loan=/培训贷|培训贷款|贷款.{0,12}(?:培训|学费)|(?:培训|学费).{0,12}贷款/.test(clause);
   if(loan&&bound&&obligation.test(clause)&&/办理|申请|签署|签订|接受|分期|借款/.test(clause)&&!ordinaryBusiness)
    add('training_loan','应聘流程要求办理培训贷款',field,sentence,'核实是否要求个人借款、还款责任及与录用的关系。');
   const credentialContext=credentialApplication.test(clause)||credentialApplication.test(sentence)&&!/(?:功能|系统|接口|研发|开发|测试|设计)/.test(sentence);
   if(credentialContext&&!ordinaryBusiness&&/(?:提供|发送|提交|告知|索要).{0,18}(?:短信验证码|支付密码|银行卡密码)|(?:短信验证码|支付密码|银行卡密码).{0,18}(?:提供|发送|提交|告知)/.test(clause))
    add('sensitive_application','应聘流程索取敏感认证信息',field,sentence,'通过官方渠道核实；不要向招聘联系人提供支付密码或短信验证码。');
   if(bound&&/(?:身份证|毕业证|学位证)原件/.test(clause)&&/扣留|扣押|收押|保管至离职|保管到离职|不得取回|作为押|押在/.test(clause))
    add('identity_retention','应聘流程存在扣留证件原件线索',field,sentence,'核实证件用途、保管方式与取回条件，不将正常核验或提交复印件混为扣留。');
   const fake=/刷单|刷好评|刷信誉|刷销量|虚假订单|虚假交易|虚假评价|伪造订单|伪造评价/.test(clause);
   const deceptive=/虚假|伪造|制造.{0,8}(?:好评|销量|评价)|无需真实|不需实际|模拟购买/.test(clause);
   const bait=/(?:垫资|垫付|充值|转账|代付|先付款).{0,40}(?:返佣|返还|返利|收益|提现)/.test(sentence);
   // The performed action must end at the work itself, not a noun like "刷单调查".
   const explicitFakeWork=/(?:负责(?:电商|平台|店铺)?|工作(?:内容|职责)(?:是|为|[:：])?.{0,8}|要求.{0,6}|完成.{0,8})(?:刷单|刷好评)(?:工作|操作|任务)?$/.test(clause);
   if(fake&&!defence.test(clause)&&/负责|要求|需|须|安排|完成|操作|通过|工作内容/.test(clause)&&(deceptive||bait||explicitFakeWork))
    add('fabricated_transaction','职责涉及制造虚假交易或评价',field,sentence,'核实真实交易、垫资与返佣安排；与正常销售推广及反作弊工作区分。');
  }
  // An explicit pay-then-placement relation can span a comma, but never a denial.
  if(!denial.test(sentence)&&!businessActor.test(sentence)&&/先.{0,12}(?:付费|缴费|交费|支付|缴纳|交纳).{0,30}(?:再|后).{0,16}(?:安排|提供|保证|分配).{0,10}(?:工作|岗位|就业|入职)/.test(sentence))
   add('pay_before_placement','存在先付费后安排工作的要求',field,sentence,'核实收费与录用条件；付费承诺不等于真实录用。');
 }
 return result;
}
