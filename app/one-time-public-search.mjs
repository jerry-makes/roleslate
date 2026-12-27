// @ts-check
import {GEOGRAPHY_CITIES,canonicalCity} from './geography-catalog.mjs';
import {dateKey,nextSchedule} from './public/automation-schedule.mjs';

// Parse a narrow, affirmative, single instruction. Never use quoted documents,
// conversation memory or a model-generated location, count or execution time.
const places=[...new Set(GEOGRAPHY_CITIES.flatMap(c=>c.endsWith('市')?[c,c.slice(0,-1)]:[c]))].sort((a,b)=>b.length-a.length);
const cityPattern=new RegExp(places.join('|'),'gu');
/** @param {string} text */
export const searchCityMentions=text=>text.match(cityPattern)??[];
const chinese=['零','一','二','三','四','五','六','七','八','九','十','十一','十二'];
/** @param {string} text */
function clock(text){
 const found=/^(?:在)?(?:明天(?:早上|上午|早晨)?|明早)([一二三四五六七八九十]+|\d{1,2})(?:点(?!半)|:00)/u.exec(text);
 if(!found)return;
 const h=/^\d+$/.test(found[1])?Number(found[1]):chinese.indexOf(found[1]);
 if(h<1||h>11)return;
 return {time:String(h).padStart(2,'0')+':00',rest:text.slice(found[0].length)};
}
/** @param {unknown} value @param {{timeZone?:string}} [context] */
export function oneSearchIntent(value,context){
 if(!context?.timeZone||typeof value!=='string'||value.length>180)return;
 const text=value.normalize('NFKC').replace(/[ \t]/g,'').replace(/[。!]$/,'').replace(/^(?:请|麻烦)?(?:帮我|给我)?/,'');
 const at=clock(text);
 if(!at||!/^,?(?:搜索|查找|搜|找)/.test(at.rest))return;
 let terms=at.rest.replace(/^,?(?:搜索|查找|搜|找)/,'');
 // A later viewing time is not a second trigger. Reject unrelated trailing actions.
 const end=/** @type {RegExpMatchArray} */ (terms.match(/(?:,?(?:然后|并)?筛选(?:好|后)?(?:显示给我)?)?(?:,?(?:让)?我?(?:在)?(?:早上|上午)?([一二三四五六七八九十]+|\d{1,2})(?:点|:00)(?:打开工作台时?|返回|回来|时)?(?:要|能|可以)?(?:看见|看到|查看)(?:结果)?)?$/u));
 const view=end[1];
 if(view){
  const hour=/^\d+$/.test(view)?Number(view):chinese.indexOf(view);
  if(hour<=Number(at.time.slice(0,2))||hour>23)return;
 }
 terms=terms.slice(0,end.index);
 const cities=searchCityMentions(terms);
 if(cities.length!==1)return;
 const city=canonicalCity(cities[0]);
 if(!GEOGRAPHY_CITIES.includes(city))return;
 const qty=terms.match(/([1-9]\d{0,3})(?:个|条|份)/);
 if(!qty||!/(?:24小时(?:内)?|一天内)发布/.test(terms)||!/(?:岗位|职位)/.test(terms))return;
 const role=terms.match(/人工智能|AI|软件测试工程师|销售工程师|质量工程师/i)?.[0];
 if(!role)return;
 const rest=terms.replace(cities[0],'').replace(qty[0],'').replace(role,'')
   .replace(/(?:过去|最近|近)?(?:24小时(?:内)?|一天内)发布/,'').replace(/岗位|职位/,'')
   .replace(/关于|位于|工作地点|地点|当地|并且|且|在|的|为|,/g,'');
 if(rest)return;
 const query=/^(?:人工智能|AI)$/i.test(role)?'AI':role;
 return {type:'search_public_jobs',title:city+' · '+query+' 岗位搜索',enabled:true,time:at.time,timeZone:context.timeZone,
   frequency:'once',conditions:{query,recentDays:1,searchLimit:Number(qty[1]),cities:[city]}};
}
/** @param {{timeZone:string;time:string}} args @param {number} now */
export function tomorrowSearchDate(args,now){
 const start=Date.parse(dateKey(now,args.timeZone)+'T00:00Z');
 const tomorrow=new Date(start+86400000).toISOString().slice(0,10);
 // Reuse the scheduler's wall-clock and daylight-saving conversion.
 // These daily calls have neither onceAt nor a one-shot frequency.
 const first=/** @type {string} */ (nextSchedule(now,{time:args.time,timeZone:args.timeZone}));
 const at=/** @type {string} */ (dateKey(first,args.timeZone)===tomorrow?first:nextSchedule(Date.parse(first),{time:args.time,timeZone:args.timeZone}));
 if(dateKey(at,args.timeZone)!==tomorrow)throw Error('assistant_invalid_input');
 return at;
}
