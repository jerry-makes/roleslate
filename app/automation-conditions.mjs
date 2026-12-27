// @ts-check
import {publicDirectoryQuery} from './public-directory-search.mjs';
import {defaultNotifications, limits, notifications} from './automation-condition-limits.mjs';

/** @typedef {import('../ui/src/automation-conditions.ts').Conditions} Conditions */
/** @typedef {keyof Conditions} Field */

/** @type {Record<string, readonly Field[]>} */
const allowedFields = {
  search_public_jobs:['query','recentDays','searchLimit','cities'],
  update_jobs:['maxNewJobs'],
  sync_mail:['mailLimit'],
  summarize_jobs:['directions','cities','recruitmentType','lookbackDays','salaryDisclosure'],
  check_mail:['mailTypes','syncFirst','mailLimit'],
  check_calendar:['reminderDays'],
  check_applications:['staleDays'],
  check_followups:['reminderDays','staleDays'],
  daily_overview:['reminderDays','staleDays']
};

/** @type {Record<Field,string>} */
const labels = {
  query:'岗位关键词',recentDays:'发布时间（天）',searchLimit:'入库岗位上限',
  salaryDisclosure:'薪资说明',maxNewJobs:'新增岗位上限',mailLimit:'同步邮件上限',
  directions:'岗位方向',cities:'城市',recruitmentType:'招聘类型',lookbackDays:'首次查看最近天数',
  mailTypes:'通知类型',syncFirst:'检查前同步邮箱',reminderDays:'提前查看天数',staleDays:'未跟进天数'
};

/** @type {Record<string,string>} */
const descriptions = {
  disclosed:'薪资已说明',undisclosed:'薪资未说明',interview:'面试',written_test:'笔试',
  assessment:'测评',offer:'Offer',screening:'简历筛选',applied:'投递通知',rejection:'拒信',recruitment:'招聘提醒'
};

/** @param {Conditions} conditions */
export function conditionPreview(conditions) {
  return Object.entries(conditions).map(([key,value]) => {
    const name = labels[/** @type {Field} */(key)];
    const text = Array.isArray(value) ? value.map(v=>descriptions[v]??v).join('、')||'不限'
      : typeof value==='boolean' ? value?'是':'否' : value===''?'不限':descriptions[String(value)]??value;
    return name+'：'+text;
  });
}

/** @returns {never} */
function invalid() {
  throw Error('assistant_invalid_input');
}

/** @param {unknown} input @param {number} min @param {number} max */
function integer(input,min,max) {
  if(typeof input!=='number'||!Number.isInteger(input)||input<min||input>max) invalid();
}

/** @param {unknown} list */
function trimmedItems(list) {
  if(!Array.isArray(list)||list.length>12||list.some(s=>typeof s!=='string'||!s.trim()||s.length>80)) invalid();
  return list.map(s=>s.trim());
}

/** @param {Partial<Record<Field,unknown>>} c */
function search(c) {
  c.query??='';
  c.recentDays??=0;
  c.searchLimit??=limits.defaultSearch;
  if(typeof c.query!=='string'||c.query.length>limits.queryLength) invalid();
  integer(c.recentDays,0,Number.MAX_SAFE_INTEGER);
  integer(c.searchLimit,1,limits.count);
  if(!Array.isArray(c.cities)||c.cities.length>1) invalid();
  if(!c.cities.length) delete c.cities;
  c.query=c.query.trim();
  if(!publicDirectoryQuery(c.query)) throw Error('automation_public_query_unsupported');
}

/** @param {Partial<Record<Field,unknown>>} c */
function mail(c) {
  c.mailTypes??=[...defaultNotifications];
  if(!Array.isArray(c.mailTypes)||!c.mailTypes.length||c.mailTypes.length>notifications.length||
     c.mailTypes.some(s=>!notifications.includes(s))) invalid();
  c.syncFirst??=false;
  if(typeof c.syncFirst!=='boolean'||(!c.syncFirst&&c.mailLimit!==undefined)) invalid();
}

/** @param {string} type @param {unknown} value @returns {Conditions} */
export function taskConditions(type,value={}) {
  if(!value||typeof value!=='object'||Array.isArray(value)) invalid();
  const allowed=allowedFields[type]??[];
  if(Object.keys(value).some(key=>!allowed.includes(/** @type {Field} */(key)))) invalid();
  // Preserve insertion order in saved plans and their preview.
  /** @type {Partial<Record<Field,unknown>>} */
  const c={...value};
  for(const [field,range] of windows) {
    if(!allowed.includes(field)) continue;
    c[field]??=range.fallback;
    integer(c[field],range.min,range.max);
  }
  if(allowed.includes('directions')) c.directions=trimmedItems(c.directions??[]);
  if(allowed.includes('cities')) c.cities=trimmedItems(c.cities??[]);
  if(c.salaryDisclosure!==undefined&&c.salaryDisclosure!=='disclosed'&&c.salaryDisclosure!=='undisclosed') invalid();
  if(allowed.includes('recruitmentType')){
    c.recruitmentType??='';
    if(typeof c.recruitmentType!=='string'||c.recruitmentType.length>80) invalid();
  }
  if(c.maxNewJobs!==undefined) integer(c.maxNewJobs,1,limits.count);
  if(c.mailLimit!==undefined) integer(c.mailLimit,1,Number.MAX_SAFE_INTEGER);
  if(type==='search_public_jobs') search(c);
  if(type==='check_mail') mail(c);
  return /** @type {Conditions} */(c);
}

const windows = /** @type {const} */ ([
  ['lookbackDays',limits.lookback],
  ['reminderDays',limits.reminder],
  ['staleDays',limits.stale]
]);
