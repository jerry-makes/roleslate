// @ts-check
/** @import {UpdateBridge} from '../../ui/update-contract.ts' */
/** @typedef {Parameters<typeof mountUpdates>[2]} UpdateHost */
import {releaseList,mountUpdates,mountReleaseReader} from './appearance-page.mjs';
import {settingsButton,settingsSwitchRow} from './settings-layout.mjs';
import {revealPanelContent} from './panel-motion.mjs';
import {publishedReleaseNotes} from './release-notes.mjs';

/**
 * @template {keyof HTMLElementTagNameMap} K
 * @param {HTMLElement} parent @param {K} tag
 * @param {string | null} [text] @param {string} [className]
 */
function add(parent,tag,text,className){
  const element=document.createElement(tag);
  if(text)element.textContent=text;
  if(className)element.className=className;
  parent.append(element);
  return element;
}

// Only summarize published versions. Keep the full log and provider-supplied update notes intact.
const recentHighlights={
  '0.4.5':[
    {type:'新增',text:'招聘邮箱能识别面试、笔试和测评邀请，首次同步也会提醒仍可跟进的事项。'},
    {type:'改进',text:'求职助理可查找重复经历，资料修改在「我的经历」中完成。AI 配置可先保存连接，再选模型、测能力。'},
    {type:'修复',text:'切换页面更顺畅，修改投递安排和恢复旧备份更可靠。'},
  ],
};
/**
 * @param {HTMLElement} panel
 * @param {{state?:import('../../ui/update-contract.ts').UpdateReply,currentVersion?:string}} snapshot
 * @param {import('../../ui/src/ReleaseReader.tsx').HistoryRecovery} [recovery]
 */
export function renderReleaseHistory(panel,{state,currentVersion},recovery){
  return mountReleaseReader(panel,{items:releaseList(publishedReleaseNotes,state,currentVersion),reveal:revealPanelContent},recovery);
}

/** @param {HTMLElement} parent @param {UpdateBridge | undefined} api @param {UpdateHost['openLog']} openLog */
export function renderSoftwareUpdates(parent,api,openLog){
  const section=add(parent,'section',null,'settings-software-updates');
  section.id='software-updates';
  section.setAttribute('aria-labelledby','software-updates-heading');
  return mountUpdates(section,api,{
    published:publishedReleaseNotes, highlights:recentHighlights, bindSwitch:settingsSwitchRow, openLog,
  });
}
