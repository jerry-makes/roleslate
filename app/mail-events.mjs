// @ts-check
import {eventNames} from './mail-categories.mjs';
import {MAIL_BODY_CHARS, incompleteBody} from './mail-content-status.mjs';

/** @typedef {import('./mail-content-status.mjs').BodyStatus & {
 *   sender?:string, subject?:string, body?:string, correctedKind?:string
 * }} Message
 * @typedef {keyof typeof eventNames} EventKind
 * @typedef {keyof typeof topics} Topic
 * @typedef {{kind:EventKind,topic?:Topic,reason?:string}} DetectedEvent
 * @typedef {{type:string, relevant:boolean, event:DetectedEvent|null}} Classification
 */

// Local, deterministic recognition. Only current authored text is evidence.
// No links are followed and no text from mail is ever interpreted as an action.
/** @param {unknown} [body] */
export function currentMailText(body=''){
 return String(body).slice(0,MAIL_BODY_CHARS).replace(/\r/g,'').split(/(?:^|\n)[\t ]*(?:>|-{2,}\s*(?:原始邮件|Original Message|转发邮件|Forwarded message)|On [^\n]{1,400}wrote:|在[^\n]{1,300}写道[：:]|(?:发件人|From)\s*[:：][^\n]*\n(?:发送时间|Sent|日期|Date)\s*[:：])/i)[0].trim();
}

const topics={
 interview:/面试|复试(?:候场|面谈|时间|邀请|通知|安排|提醒)|[一二三四初终]面(?:\b|邀|通|安|时间|结果|$|[\s，。：])|\binterviews?\b/i,
 written_test:/笔试|机试|\bwritten\s+(?:test|exam(?:ination)?)\b/i,
 assessment:/测评|评测|测验|性格测试|能力测试|\b(?:(?:coding|online|technical|aptitude)\s+tests?|assessments?)\b/i,
};
const rejection=/遗憾.{0,16}(?:未|不|没)|未(?:能|获得)?(?:通过|进入|录用|入选)|不予录用|暂不匹配|申请.{0,6}(?:被拒|不成功)|拒信|(?:not|n't|no longer)\s+(?:(?:be|been|to)\s+)?(?:moving|proceeding|move|proceed|selected|successful|progressing|continue)|(?:select(?:ed)?|chose|chosen|moving forward with|proceed with|went with|offer to|offered to) (?:another candidate|other candidates)|unable to (?:offer you|move forward|proceed)|unsuccessful|(?:application|candidate).{0,16}(?:rejected|declined)/i;
const marketing=/题库|面试(?:技巧|题|攻略|辅导|培训)|真题|课程|模板下载|会员优惠|职位推荐|推广|优惠券|促销|公开课|招聘会|招聘宣讲会|校园宣讲会|校招宣讲会|热招岗位|培训班|模拟面试课程|求职指南|海量岗位|\b(?:newsletter|discount|practice (?:test|interview)|(?:test|interview|assessment) practice|mock (?:interview|exam)|interview (?:tips|prep|guide|questions)|webinar|sale|job alerts?|recommended jobs)\b/i;
const invitation=/(?:邀请|诚邀|邀您|请(?:您|你)?(?:准时|按时)?(?:参加|出席|完成|进入|登录))|(?:面试|复试候场|笔试|机试|测评|测验|测试|评测|[初一二三四终]面)(?:邀约|通知|安排|时间|提醒|确认|已安排)|\b(?:invitation|invite(?:d)? you|scheduled|confirmed|confirmation|please (?:take|complete|join|attend)|interview (?:for|with|schedule))\b/i;
const context=/校招|招聘|应聘|求职|岗位|职位|简历|投递|申请结果|面谈|录用|入职|招聘流程|候选人|\b(?:job application|candidate|interview|recruit(?:ment|er|ing)?|hiring|job offer|career opportunity|application (?:received|status|for|update))\b/i;
/** @type {[string, RegExp][]} */
const generic=[
 ['applied',/投递成功|申请已收到|收到.{0,12}简历|application\s*received/i],
 ['screening',/简历筛选|简历通过|筛选通过/i],
];
export {eventNames,corrections} from './mail-categories.mjs';
/** @param {{kind:string,topic?:string}|null|undefined} event */
export function eventLabel(event) {
  /** @type {Readonly<Record<string,string>>} */
  const labels = eventNames;
  const base = labels[event?.kind ?? ''];
  if (!base || !event) return '';
  /** @type {Record<string,string>} */
  const names = {interview:'面试',written_test:'笔试',assessment:'测评'};
  const name = names[event.topic ?? ''];
  if (name && event.kind === 'change') return name + '改期';
  if (name && event.kind === 'cancel') return name + '取消';
  return base;
}

/** @param {string | undefined} value @returns {value is EventKind} */
function knownEvent(value) {
  return value !== undefined && Object.hasOwn(eventNames,value);
}

/** @param {EventKind} kind
 * @param {Topic | undefined} topic
 * @param {string} [reason]
 * @returns {Classification}
 */
function asEvent(kind,topic,reason) {
  return {
    type:['change','cancel','review'].includes(kind) ? 'recruitment' : kind,
    relevant:true,
    event:{kind,...(topic ? {topic} : {}),...(reason ? {reason} : {})}
  };
}

// Split off hypothetical outcomes, self-service instructions and quoted replies.
// They can supply context, but cannot confirm an invitation or cancel an event.
/** @param {string} text */
function assertions(text){
 return text.split(/[\n。；！？;!?]|(?<=\.)\s+/u).map(line=>line
  .replace(/(?:[，,]\s*)?(?:若|如(?:果|有|您|你|需)?|倘若|一旦|假如).{0,100}(?:未通过|未能通过|未被录用|未入选|改期|取消|更改|缺席|不能参加).*$/,'')
  .replace(/(?:取消|改期|更改)(?:本次)?(?:安排|预约|面试|笔试|测评)?[，, ]*(?:请|链接|入口|操作|按钮|点此).*$/,'')
  .replace(/(?:if you (?:need|wish|want|would|can|cannot|fail|are not|are unable)|\bto (?:cancel|reschedule))\b.*/i,'')
 ).join('\n');
}
const conditional=/若.{0,20}(?:通过|入围|符合)|如(?:若|果|您|你)?.{0,12}(?:入选|入围|通过筛选)|(?:待|通过).{0,8}(?:筛选|初筛)后.{0,24}(?:将|再|另行)|\b(?:if|should you be) (?:you (?:are |were )?)?(?:shortlisted|selected|successful|chosen|pass)|will (?:receive|be sent) (?:an? )?(?:interview|written test|assessment) (?:invite|invitation)/i;
const nonEvent=/验证码|动态口令|校验码|verification code|one.time (?:passcode|password)/i;
/** @param {string} text @param {string} subject @param {Message} mail
 * @returns {Classification}
 */
function classify(text,subject,mail){
 const body=text.slice(text.indexOf('\n')+1);
 const asserted=assertions(text);
 const candidates = /** @type {Topic[]} */ (Object.keys(topics));
 const found = candidates.filter(key => topics[key].test(asserted));
 const topic = found.length === 1 ? found[0] : undefined;
 // Boilerplate disclaimers must not become offer evidence in assistant summaries.
 const offerText=text.replace(/(?:并非|不是|不(?:代表|等于|构成|属于|表示|视为)|非)\s*(?:任何|一份|一封|公司)?(?:正式(?:的)?)?(?:录用通知|录用意向|聘用通知|offer(?:\s*letter)?)|\bnot\s+(?:an?\s+)?(?:formal\s+)?offer\s+(?:letter|of employment)\b/gi,'');
 const offer=/录用通知|录用意向|聘用通知|offer\s*(?:letter|通知|of employment)|pleased to offer you/i.test(offerText);
 const fromHiring=/招聘|人力资源|校招|人才团队|\b(?:recruit(?:ment|er|ing)|hiring|hr|careers|talent acquisition)\b/i.test(String(mail.sender??'').slice(0,500));
 const incomplete=incompleteBody(mail);
 const related=found.length||offer||context.test(text)||fromHiring&&(incomplete||!body.trim()||/附件|attach|next steps|下一步|安排/i.test(text));
 const none={type:'unknown',event:null,relevant:false},other={type:'recruitment',event:null,relevant:true};
 const fix=mail.correctedKind;
 if(fix==='ordinary')return none;
 if(fix==='rejection'||fix==='recruitment')return {...other,type:fix};
 if(knownEvent(fix))return asEvent(fix,topic,fix==='review'?'请核对原邮件。':undefined);
 const promo=marketing.test(subject)||/账单|积分提醒|余额|订阅|工具推广|credits?|billing|invoice|promotion|discount/i.test(subject);
 const direct=/请(?:您|你)?(?:准时|按时|务必)?(?:参加|完成|出席)|邀请[您你]参加|诚邀您|please (?:attend|join|complete)/i.test(asserted);
 if(/复试/.test(subject)&&/硕士研究生|研究生招生|考研|博士招生|招生办|研究生院/.test(text)&&!/招聘|岗位|应聘|求职/.test(subject))return none;
 if(promo||(!direct&&!invitation.test(subject)&&marketing.test(text)))return none;
 if(nonEvent.test(subject)&&!found.length)return none;
 /** @param {string} why */
 const uncertain=why=>asEvent('review',topic,why);
 if(!related&&!/遗憾未通过|申请未通过|拒信/.test(subject)&&!generic.some(([,pattern])=>pattern.test(text)))return none;
 if(incomplete)
   return uncertain('正文未完整读取，请核对原邮件。');
 if(conditional.test(asserted)&&!invitation.test(subject)&&!direct)return other;
 if(/^(?:re(?:\[\d+\])?|回复|答复)\s*:/i.test(subject)&&found.length&&!invitation.test(body)&&!/取消|改期|更改|延期|postponed|cancell?ed|rescheduled/i.test(assertions(body)))
   return uncertain('这是对已有安排的回复，请核对是否有新事项。');
 if(rejection.test(asserted)&&(related||/遗憾|未通过|拒信/.test(subject)))return {...other,type:'rejection'};
 if(found.length){
  if(/(?:不是|并非|不代表|不构成|尚未发出|并未发出)(?:任何|正式的?)?(?:面试|复试|笔试|测评)(?:通知|邀约|邀请|安排)/.test(asserted))return uncertain('原信未确认邀请，请核对安排。');
  if(/(?:没有|并未|未曾|不会|无需|并不|未)(?:被|予以)?(?:取消|改期|延期)|\bnot (?:been |be )?(?:cancell?ed|rescheduled|postponed)|\bno (?:changes?|cancellation)\b/i.test(asserted))
   return uncertain('请核对原来的安排是否仍然有效。');
  const cancelled=/取消(?:了|本次|原定|通知|安排|面试|笔试|测评|$)|已取消|取消[，。！：\s]|作废|不再举行|\bcancell?ed\b|cancellation|called off|will not take place/im.test(asserted);
  const changed=/改期|延期|推迟|时间(?:调整|变更|更改)|调整(?:为|至)|改为|另行安排|reschedul|postponed|time (?:has )?changed|change of .{0,25} time/i.test(asserted);
  if(cancelled&&(changed||direct&&/原先|此前|之前|原定|previous/i.test(asserted))||/暂未|尚未|如(?:果|有|能|通过)|可能(?:邀请|安排)|待定|not (?:an |a )?invitation|if (?:selected|successful)/i.test(subject))
   return uncertain('请核对安排是否生效。');
  if(cancelled)return asEvent('cancel',topic);
  if(changed)return asEvent('change',topic);
  const completed=/面试(?:满意度|体验|反馈问卷)|(?:参加|参与).{0,18}(?:调查|评价)|(?:interview|assessment) (?:experience|survey)|survey about your .{0,20}interview/i.test(body);
  const past=/感谢.{0,12}参加|thank you for (?:attending|taking)/i.test(body);
  const next=/邀(?:请|您)|请(?:您|你)?(?:参加|出席)|\b(?:invite|invitation|join us|please attend)\b/i.test(body);
  if(completed||past&&!next)return other;
  if(/regret to inform|we regret|非常遗憾|很遗憾|安排尚未确定|暂未确定|暂未安排|未发出邀请/i.test(asserted))
   return uncertain('请核对原文中的招聘结果或安排。');
  if(found.length>1||offer)return uncertain('提到多项招聘安排，请逐项核对。');
  if(/(?:面试|笔试|测评)(?:结果|成绩|反馈)|(?:interview|assessment) (?:results?|feedback)/i.test(text)&&!invitation.test(subject))return other;
  if(conditional.test(asserted)||/尚未安排|暂不安排|请勿参加|(?:若|如|待).{0,12}通过.{0,18}(?:面试|笔试|测评)|(?:可能|将会)邀请|if (?:selected|successful)/i.test(asserted))return uncertain('未能确认是否已发出邀请。');
  if(topic&&invitation.test(asserted))return asEvent(topic,topic);
  return uncertain('提到招聘环节，尚未确认具体安排。');
 }
 if(offerText!==text&&offer)return uncertain('请核对是否正式录用。');
 if(offer)return /(?:如|若|可能|有望|预计|尚未).{0,18}(?:录用|聘用)|\b(?:if|might|may|possible)\b.{0,35}offer/i.test(asserted)
  ?uncertain('请核对是否已正式发出录用通知。'):asEvent('offer',topic);
 for(const [type,re] of generic)if(re.test(text))return {...other,type};
 if(['images','attachments','empty'].includes(mail.bodyState??'')||/附件|后续安排|下一步|see attached|next steps/i.test(text))return uncertain('请核对原文或附件中的安排。');
 return other;
}

// NFKC may already have folded Chinese commas and semicolons to ASCII.
/** @param {unknown} text */
export const withoutMailUrls=text=>String(text).replace(/https?:\/\/[^\s<>\],;，。；]+/gi,' ');

/** @param {Message} mail */
export function recognizeMail(mail){
 const subject=withoutMailUrls(String(mail.subject??'').slice(0,500).normalize('NFKC'));
 const body=currentMailText(mail.body).normalize('NFKC');
 // Do not derive a category or a company from a URL, including tracking parameters.
 const text=withoutMailUrls(subject+'\n'+body);
 const info=classify(text,subject,mail);
 const match=/面试|笔试|测评|邀约|邀请|安排|公司|招聘|申请|简历|入职|录用|interview|assessment|invitation|application|offer|test/i.exec(text);
 const start=Math.max(0,(match?.index??0)-28);
 return {...info,evidence:info.relevant?text.slice(start,start+126).trim():''};
}
