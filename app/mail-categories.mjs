// @ts-check
// Storage keeps its original order; the selector has a separate display order.
export const eventNames = Object.freeze({
  interview:'面试邀请', written_test:'笔试邀请', assessment:'测评邀请', offer:'录用通知',
  change:'招聘安排变更', cancel:'招聘安排取消', review:'招聘邮件待确认'
});
export const corrections = Object.freeze([...Object.keys(eventNames),'rejection','recruitment','ordinary','auto']);

/** @satisfies {Record<keyof typeof eventNames | 'auto' | 'rejection' | 'recruitment' | 'ordinary',string>} */
export const categoryLabels = Object.freeze({
  auto:'自动识别',
  interview:eventNames.interview,
  written_test:eventNames.written_test,
  assessment:eventNames.assessment,
  change:'改期 / 变更',
  cancel:'取消安排',
  offer:eventNames.offer,
  rejection:'拒信',
  review:'待确认',
  recruitment:'其他招聘邮件',
  ordinary:'普通邮件'
});
