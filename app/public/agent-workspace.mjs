// @ts-check
import {bindAgentWorkspace,agentConfiguration,conversationViewport} from './appearance-page.mjs';
import {highlightSearch} from './search-highlight.mjs';
import {overflowTitle} from './text-overflow-title.mjs';
import {afterSurfaceExit} from './surface-motion.mjs';
import {tutorialPreview} from './product-tour-topics.mjs';
import {beginRegionRead} from './read-state.mjs';
// Global presentation only; agent-client owns sessions, authorization and requests.
import {AGENT_SCENES,sessionContext,sessionDisplayNames,orderedSessionHistory,sessionHistoryView,sessionHistoryGroup} from './agent-scenes.mjs';
import {installAgentHistoryOrder,replaceAgentHistory} from './agent-history-motion.mjs';
import {anchoredPopover,closeIcon,installHistoryScroll} from './ui-surfaces.mjs';
/** @type {Record<string,string>} */
const names={'/assistant':'全局对话','/roles':'探索方向','/profile':'我的经历','/preparation':'简历','/my-jobs':'我的岗位','/opportunities':'岗位池','/mailbox':'招聘邮箱','/organizer':'日程','/automations':'自动化','/settings':'设置','/ai-models':'AI 配置'};
/** @param {import("./agent-scenes.mjs").Context & {resumeName?:string}} ctx */
const sceneLabel=ctx=>ctx?.resumeName??ctx?.title??names[ctx?.page]??AGENT_SCENES[ctx?.page]?.scope??'原会话';
export {agentConfiguration,conversationViewport};
/** @param {Parameters<typeof bindAgentWorkspace>[0]} surface */
export function agentWorkspace(surface){
 return bindAgentWorkspace(surface,{
  sessionContext,sessionDisplayNames,orderedSessionHistory,sessionHistoryView,sessionHistoryGroup,
  installHistoryScroll,closeIcon,sceneLabel,overflowTitle,installAgentHistoryOrder,replaceAgentHistory,
  beginRegionRead,tutorial:()=>tutorialPreview,afterExit:afterSurfaceExit,
  label(element,name,query){
   overflowTitle(/** @type {HTMLElement} */(element.parentElement),highlightSearch(element,name,query,{trim:false}));
  },
  anchor:(trigger,options)=>anchoredPopover(trigger,options,{width:150,above:false,menu:true,sideMenu:true})
 });
}
