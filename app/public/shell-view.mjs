// @ts-check
/** @type {[string,[string,string][]][]} */
export const groups = [
  ['工作台', [['首页', '/'], ['求职助理','/assistant']]],
  ['找机会', [['岗位池', '/opportunities'], ['探索方向', '/roles']]],
  ['求职管理', [['我的岗位', '/my-jobs'], ['招聘邮箱','/mailbox'], ['日程', '/organizer']]],
  ['效率工具', [['自动化任务','/automations']]],
  ['我的资料', [['我的经历', '/profile'], ['简历制作', '/resume'], ['简历管理', '/resumes']]],
  ['更多工具', [['单次分析', '/analysis']]],
  ['底部设置', [['AI服务配置', '/api-config'], ['设置与帮助', '/settings']]],
];
/** @param {string} path */
export function navigationOwner(path) {
  if(path==='/applications')return '/my-jobs';
  if(path==='/personal-profile')return '/resume';
  if (['/preparation','/preparation/print','/workspace'].includes(path)) return '/my-jobs';
  if (['/crawler','/job-search','/jobs'].includes(path)) return '/opportunities';
  return path;
}
export const legacyGroups = {'工作台':'开始','找机会':'岗位','求职管理':'岗位','效率工具':'岗位','我的资料':'求职准备','底部设置':'系统'};
// Shared by server first paint and the interactive controller.
/** @param {number} width */
export function navigationState(width, collapsed = false) {
  const band = width <= 760 ? 'narrow' : width < 1380 ? 'compact' : 'wide';
  return {band, mode:band === 'narrow' ? 'hidden' : band === 'compact' || collapsed ? 'rail' : 'expanded'};
}
/** @type {Record<string,string>} */
export const navigationIcons = {
  '/resumes':'M5 3h10l4 4v14H5ZM14 3v5h5M8 12h8M8 16h6',
  '/crawler':'M4 5h6l2 2h8v13H4ZM4 10h16M8 14h8M8 17h5',
  '/':'M3 11l9-8 9 8M5 10v11h14V10M10 21v-7h4v7',
  '/assistant':'M7 6h10a4 4 0 0 1 4 4v6a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-6a4 4 0 0 1 4-4ZM12 3v3M7 11v2M17 11v2M9 16h6',
  '/opportunities':'M3 5h7v7H3ZM14 5h7v7h-7ZM3 16h7v5H3ZM14 16h7v5h-7Z',
  '/roles':'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M16 8l-3 5-5 3 3-5z',
  '/my-jobs':'M3 7h18v14H3zM8 7V3h8v4M3 12h18',
  '/applications':'M5 3h10l4 4v14H5ZM14 3v5h5M8 12h8M8 16h6',
  '/mailbox':'M3 5h18v14H3ZM3 6l9 7 9-7',
  '/organizer':'M4 5h16v16H4ZM8 3v5M16 3v5M4 10h16M8 14h2M14 14h2M8 18h2',
  '/automations':'m13 2-9 12h7l-1 8 10-13h-7Z',
  '/profile?view=archive':'M3 4h18v5H3ZM5 9v12h14V9M9 13h6',
  '/profile':'M4 5h16v16H4zM8 3v4M16 3v4M8 11h8M8 15h6',
  '/personal-profile':'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 8 0 0 1 16 0v2',
  '/resume':'M5 3h10l4 4v14H5ZM14 3v5h5M8 12h8M8 16h6',
  '/analysis':'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14M15 15l6 6M7 10h6M10 7v6',
  '/api-config':'M7 7h10v10H7ZM3 9h4M3 15h4M17 9h4M17 15h4M9 3v4M15 3v4M9 17v4M15 17v4M10 10h4v4h-4Z',
  '/settings':'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l3 3M15 15l3 3M6 18l3-3M15 9l3-3M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8'
};
/** @param {string} path @param {string|null} [id] */
export function contextUrl(path, id) {
  return id ? `${path}?job=${encodeURIComponent(id)}` : path;
}
/** @param {{needsUpdate?:boolean,running?:boolean,advice?:unknown,resumeStatus?:string}} [job]
 * @param {{followUps?:readonly unknown[]}|null} [workspace]
 * @param {{status?:string,statusLabel?:string}|null} [application] */
export function jobProgress(job = {}, workspace = null, application = null) {
  return [
    ['岗位判断', job.needsUpdate ? '需要更新' : job.running ? '进行中' : job.advice ? '已有判断' : '尚未分析'],
    ['补充信息', workspace?.followUps?.length ? '有待回答的问题' : workspace ? '无必须回答的问题' : '尚未分析'],
    ['申请准备', job.resumeStatus ? '已准备' : '可开始'],
    ['针对性简历', !job.resumeStatus ? '尚未准备' : job.resumeStatus === 'needs_check' ? '需要检查' : '已有版本'],
    ['申请进展', application?.statusLabel ?? /** @type {Record<string,string>} */ ({preparing:'准备申请',applied:'已投递',assessment:'笔试 / 测评',interview:'面试中',offer:'Offer',closed:'已结束'})[/** @type {string} */ (application?.status)] ?? '尚未记录'],
  ];
}
/** @template {{updated_at?:string}} Job
 * @param {{experiences?:readonly unknown[]}|null} profile @param {readonly Job[]} jobs @param {boolean} configured */
export function homeState(profile, jobs, configured) {
  const ready = !!profile?.experiences?.length;
  return { returning: ready && jobs.length > 0 && configured,
    recent: [...jobs].sort((a,b) => String(b.updated_at).localeCompare(String(a.updated_at))).slice(0,3), ready };
}
/** @template {{id:string}} Job
 * @param {readonly Job[]} jobs @param {string|null} id */
export function currentJob(jobs, id) { return jobs.find(job => job.id === id) ?? null; }
/** @param {readonly unknown[]} jobs @param {readonly {status:string}[]} applications */
export function applicationOverview(jobs, applications) {
  return [['收藏',jobs.length],['已投递',applications.filter(item=>item.status==='applied').length],
    ['笔试',applications.filter(item=>item.status==='assessment').length],
    ['面试',applications.filter(item=>item.status==='interview').length],
    ['Offer',applications.filter(item=>item.status==='offer').length],
    ['已挂 / 已结束',applications.filter(item=>item.status==='closed').length]];
}

// Task areas own navigation only; URLs and object identifiers remain canonical.
/** @type {[string,string,string,[string,string][]][]} */
export const taskAreas = [
 ['overview','总览','/',[['首页','/']]],
 ['assistant','求职助理','/assistant',[['会话中心','/assistant']]],
 ['opportunities','找机会','/opportunities',[['探索方向','/roles'],['岗位池','/opportunities']]],
 ['materials','备材料','/profile',[['我的经历','/profile'],['简历制作','/resume'],['简历管理','/resumes']]],
 ['follow','跟进','/my-jobs',[['我的岗位','/my-jobs'],['招聘邮箱','/mailbox'],['日程','/organizer']]],
 ['ai','AI 配置','/api-config',[['AI 配置','/api-config']]],
 ['tools','工具','/automations',[['自动化任务','/automations'],['单次分析','/analysis']]],
 ['settings','设置','/settings',[['设置与帮助','/settings']]],
];
/** @param {string} route */
export function taskArea(route) { const owner=navigationOwner(route);return taskAreas.find(a=>a[3].some(([,path])=>path===owner))??taskAreas[0]; }
/** @param {string} route */
export function routeTitle(route) {return /** @type {Record<string,string>} */ ({'/resume':'简历制作','/resumes':'简历管理','/api-config':'AI 服务配置','/assistant':'求职助理','/crawler':'来源管理','/job-search':'全局求职','/jobs':'岗位列表','/workspace':'岗位分析','/preparation':'岗位简历','/personal-profile':'基本资料'})[route]??taskAreas.flatMap(a=>a[3]).find(([,path])=>path===route)?.[0]??'RoleSlate 求职工作台';}
