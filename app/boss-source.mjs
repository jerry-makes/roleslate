// Original BOSS source contract. No third-party collector code or credential data.
import {platformContentText} from './job-platform-content.mjs';
export const BOSS_LIMITS=Object.freeze({pages:6,details:60,runMs:180000,intervalMs:1200});
export const BOSS_LOGIN_URL='https://www.zhipin.com/web/user/?ka=header-login';
export const BOSS_SOURCE=Object.freeze({id:'boss',platform:'boss',publicRead:false,name:'BOSS 直聘',adapterId:'boss',sourceUrl:'https://www.zhipin.com/web/geek/jobs',sourceType:'html',category:'招聘平台',defaultEnabled:false,manualOnly:true,limits:BOSS_LIMITS,coverage:'按已保存的方向和城市读取岗位。'});
const text=(value,max=50000)=>typeof value==='string'&&value.length<=max?value.replace(/\r\n?/g,'\n').trim():'';
export const hasBossPrivateGlyphs=value=>/[\uE000-\uF8FF\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}]/u.test(String(value??''));
export function bossIdentity(value){
 let url;try{url=new URL(value);}catch{throw Error('source_identity_mismatch');}
 const match=/^\/job_detail\/([A-Za-z0-9_-]{4,160})\.html$/.exec(url.pathname);
 if(url.origin!=='https://www.zhipin.com'||url.username||url.password||!match)throw Error('source_identity_mismatch');
 return {externalId:match[1],sourceUrl:url.origin+url.pathname};
}
export function bossSearchURL(direction,cityCode){
 const url=new URL(BOSS_SOURCE.sourceUrl);if(direction)url.searchParams.set('query',direction);if(cityCode)url.searchParams.set('city',cityCode);return url.href;
}
// User-entered Chinese cities are resolved through the site's own visible city chooser.
// Numeric city values, when explicitly supplied, are not guessed from a city name.
export function bossSearchScopes(criteria={}){
 const directions=criteria.directions?.length?criteria.directions:[''],cities=criteria.cities?.length?criteria.cities:[''];
 if(directions.length>10||cities.length>10)throw Error('invalid_discovery_preferences');
 return directions.flatMap(direction=>cities.map(city=>({direction,city,type:criteria.recruitmentType??''})));
}
function responseData(body){
 if(!body||typeof body!=='object'||!Number.isFinite(body.code))throw Error('source_structure_changed');
 if(body.code!==0){
  if([35,37,121].includes(body.code))throw Error('source_login_required');
  const message=text(body.message??body.msg,500);
  if(/验证|captcha|verify|security/i.test(message))throw Error('source_verification_required');
  if(/频繁|频率|too many|rate.?limit/i.test(message))throw Error('source_rate_limited');
  throw Error('source_access_required');
 }
 return body.zpData;
}
export function parseBossListResponse(body){
 const data=responseData(body);if(!data||!Array.isArray(data.jobList))throw Error('source_structure_changed');
 const items=[];
 for(const raw of data.jobList){
  const externalId=String(raw?.encryptJobId??'');if(!/^[A-Za-z0-9_-]{4,160}$/.test(externalId))continue;
  const sourceUrl='https://www.zhipin.com/job_detail/'+externalId+'.html';
  const item={externalId,sourceUrl,title:text(raw.jobName,200),company:text(raw.brandName,200),location:text(raw.cityName,200),salary:text(raw.salaryDesc,200),education:text(raw.jobDegree,200),experience:text(raw.jobExperience,200),employmentType:''};
  if(item.title&&item.company)items.push(item);
 }
 const hasMore=typeof data.hasMore==='boolean'?data.hasMore:typeof data.hasMore==='number'?data.hasMore!==0:null;
 return {items,hasMore,loaded:true};
}
export function parseBossDetailResponse(body,expected){
 const data=responseData(body),job=data?.jobInfo??data?.job;if(!job||typeof job!=='object')throw Error('source_structure_changed');
 const id=String(job.encryptJobId??data.encryptJobId??'');
 if(!id)throw Error('source_structure_changed');if(id!==expected.externalId)throw Error('source_identity_mismatch');
 return {externalId:id,sourceUrl:expected.sourceUrl,title:text(job.jobName,200),company:text(data.brandComInfo?.brandName??data.brandInfo?.brandName??job.brandName,200),description:text(job.postDescription??job.jobDesc??job.description),salary:text(job.salaryDesc,200),location:text(job.cityName,200),education:text(job.degreeName??job.jobDegree,200),experience:text(job.experienceName??job.jobExperience,200),employmentType:text(job.jobTypeName,100)};
}
export function completeBossCandidate(listed,detail){
 const identity=bossIdentity(detail.sourceUrl),same=value=>text(value,200).replace(/\s+/g,'').toLocaleLowerCase();
 // A missing list company may be supplied by this exact job's detail. Never
 // replace a conflicting list company, or infer one from the recruiter/logo.
 const needsCompany=listed.companyState==='detail_required'&&listed.company==='',mismatch=[];
 if(identity.externalId!==listed.externalId||detail.externalId!==listed.externalId)mismatch.push('identity');
 if(!same(detail.title)||same(detail.title)!==same(listed.title))mismatch.push('title');
 if(!same(detail.company)||hasBossPrivateGlyphs(detail.company)||!needsCompany&&same(detail.company)!==same(listed.company))mismatch.push('company');
 if(mismatch.length)throw Object.assign(Error('source_identity_mismatch'),{bossMismatchFields:mismatch});
 const description=platformContentText(detail.description),requirements=platformContentText(detail.requirements);if(!description||hasBossPrivateGlyphs(description+requirements))throw Error('source_incomplete_details');
 const field=name=>text(detail[name]||listed[name],200);
 const salary=[text(detail.salary,200),text(listed.salary,200)].find(value=>value&&!hasBossPrivateGlyphs(value))||null;
 return {externalId:identity.externalId,sourceUrl:identity.sourceUrl,sourceName:BOSS_SOURCE.name,title:text(detail.title,200),company:text(detail.company,200),description,requirements,rawContent:[description,requirements].filter(Boolean).join('\n\n'),location:field('location'),salary,education:field('education')||null,experience:field('experience')||null,employmentType:field('employmentType'),detailState:'detail_complete',recruitmentStatus:'unknown'};
}
export const BOSS_RECONNECTABLE_ERRORS=new Set(['source_browser_connector_outdated','source_browser_window_closed','source_browser_connection_lost','source_browser_bridge_unavailable','source_login_window_closed','source_login_required','source_verification_required','source_rate_limited']);
export const BOSS_MESSAGES=Object.freeze({
 source_browser_connector_outdated:'连接扩展仍是旧版本。请在专用 Edge 的 edge://extensions 重新加载“求职工作台 · BOSS 浏览器连接”，再刷新 BOSS 页面。',
 source_list_not_ready:'尚未读到可核对的岗位列表。请确认专用 Edge 已显示岗位，再同步。',
 source_list_load_failed:'岗位列表加载失败。请在专用 Edge 刷新，确认能看到岗位后再同步。',
 source_list_fields_missing:'岗位名或公司名暂时无法可靠读取。已保存岗位保留，请导出诊断文件供排查。',
 source_browser_bridge_unavailable:'专用 Edge 未响应，已获取岗位保留。请在来源管理重新连接后继续同步。',
 source_browser_window_closed:'BOSS 专用窗口已关闭，采集已中断。已获取岗位保留，请重新连接后继续同步。',
 source_browser_connection_lost:'与 BOSS 专用窗口的连接已中断。已获取岗位保留，请重新连接后继续同步。',
 source_browser_in_use:'专用 Edge 中有未完成的输入，已暂停读取。请先完成或取消该输入，再继续获取岗位。',
 source_login_environment_rejected:'BOSS 登录页在专用浏览器中触发环境检查并关闭，未建立连接。普通 Edge 的登录状态不会自动接入工作台。',
 source_login_blank_page:'BOSS 登录页退到了空白页，登录未完成，空白窗口已关闭。请稍后重新登录。',
 source_login_navigation_failed:'官方登录页未能正常打开，登录窗口已关闭。请稍后重新登录。',
 source_login_redirect_loop:'登录页反复跳转，已停止并关闭登录窗口。请稍后重新登录。',
 source_page_limit:'本轮分页推进已达安全上限，尚未读取完整来源；下次更新继续。',
 source_detail_limit:'本轮详情读取已达安全上限，尚未读取完整来源；下次更新继续。',
 source_page_ceiling:'已达单组条件 50 页安全上限，后续页面未读取；请缩小方向或城市范围。',
 source_run_budget:'本轮来源读取时间已达安全上限，尚未读取完整来源；已保存岗位保留。',
 source_pagination_unconfirmed:"未能确认 BOSS 后续列表，已保存的岗位保留，本轮未读取完成。",
 source_detail_unverified:"公开正文已保存，但尚未核对详情全文。",
 source_salary_unreadable:"部分薪资无法可靠读取，已保留岗位并将薪资标为未说明。",
 source_incomplete_details:"部分岗位未取得完整正文，未导入这些岗位。",
 source_identity_mismatch:"部分岗位详情身份不一致，未关联或导入这些岗位。",
 source_login_required:'请在来源管理中登录 BOSS 后再更新。',source_verification_required:'BOSS 要求安全验证，本轮已停止。请在来源管理中重新登录。',source_rate_limited:'BOSS 暂时限制读取，本轮已停止，请稍后重试。',source_access_required:'BOSS 本次读取未通过，具体原因待核对。',source_city_unconfirmed:'未能确认 BOSS 城市筛选，未读取该条件下的岗位。',source_type_unconfirmed:'未能确认 BOSS 招聘类型，未读取该条件下的岗位。',source_browser_unavailable:'未能打开独立浏览器，请检查本机 Microsoft Edge 后重试。',source_session_busy:'BOSS 正在登录或同步，请先完成或停止当前操作。',source_login_window_closed:'登录窗口已关闭，请重新打开登录。',source_login_incomplete:'尚未检测到登录状态，请在独立窗口完成登录后重试。',source_encryption_unavailable:'本机安全存储不可用，未保存登录会话。',source_session_save_failed:'登录会话未能保存，请重试；已有岗位保留。'});
