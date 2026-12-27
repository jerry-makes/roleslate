// @ts-check
import {watchTourExample} from './appearance-page.mjs';
export {showResumeExample} from './appearance-page.mjs';

/** @type {Record<string,Parameters<typeof watchTourExample>[3]>} */
const examples = {
  home:['产品运营（准备投递）','查看进展','岗位已进入准备投递阶段。'],
  jobs:['产品运营实习生（杭州）','查看岗位','职责：整理用户反馈，跟进产品数据。','收藏','已收藏'],
  sources:['示例企业招聘官网','查看同步记录','最近一次读取成功，新增 2 个岗位。'],
  roles:['数据分析','查看方向','这份工作需要核对业务数据。课程项目里整理报名表的经历可以作为例子。'],
  profile:['校园活动复盘（项目经历）','查看经历','负责整理报名数据，复盘后将签到等待时间缩短了 10 分钟。'],
  resumes:['产品运营简历（第 2 版）','查看版本','第 2 版加入了活动复盘项目。第 1 版也可以打开查看。'],
  follow:['产品运营（准备投递）','查看进展','当前阶段：准备投递。','记录已投递','已投递'],
  calendar:['周三 14:00 产品运营面试','查看安排','14:00–14:30，准备项目复盘。','标记完成','已完成'],
  mail:['产品运营面试邀请','阅读邮件','请于周三 14:00 参加线上面试。关联岗位：产品运营。'],
  assistant:['面试时怎么介绍校园活动复盘？','查看回复','先说你负责哪一部分，再讲你怎么核对报名数据、发现了什么。'],
  automations:['检查临近日程及截止日期','查看运行记录','周五 18:00 运行完成，找到了 2 项即将到期的安排。'],
  analysis:['产品运营岗位判断','查看待核实事项','要求：能做活动复盘。待核实：是否有独立分析报名数据的经历。'],
  settings:['界面问题：搜索按钮没有响应','查看排查记录','位置：岗位池。预期：按条件显示岗位。实际：点击后列表没有更新。'],
  ai:['演示连接（文本模型）','查看模型','该连接配置了一个文本模型。']
};

/** @param {string} id @param {number|undefined} count @param {boolean} [eligible] */
export function updateTourInventory(id,count,eligible=true) {
  const main=document.querySelector('main');
  if(!main)return;
  const value=Number.isSafeInteger(count)&&/** @type {number} */(count)>=0&&eligible?String(count):'';
  if(main.dataset.tourInventory===id && main.dataset.tourCount===value)return;
  main.dataset.tourInventory=id;
  main.dataset.tourCount=value;
  document.dispatchEvent(new Event('tour-inventory-changed'));
}

/** @param {string} id */
function eligible(id) {
  const main=document.querySelector('main');
  return main?.dataset.pageRead==='ready' && main.dataset.tourInventory===id && main.dataset.tourCount==='0' &&
    !main.querySelector('[data-load-state="error"],[data-load-error="true"],[aria-busy="true"]') &&
    ![...main.querySelectorAll('input[type=search],input[placeholder*="搜索"]')].some(el=>el.getClientRects().length&&/** @type {HTMLInputElement} */(el).value.trim());
}

/**
 * @param {string|undefined} id
 * @param {Parameters<typeof watchTourExample>[0]} popover
 * @param {AbortSignal} signal
 * @param {()=>void} refresh
 */
export function attachTourExample(id,popover,signal,refresh) {
  if(id&&examples[id])watchTourExample(popover,signal,refresh,examples[id],()=>eligible(id));
}
