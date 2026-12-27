// @ts-check
import {mountReply} from './appearance-page.mjs';
// The workbench supplies link and navigation policy, including guide restrictions.
import {assistantDestination,agentNavigationIntent,routeForNavigationIntent,workbenchAgentRoute,reservedManagementLabel} from './agent-navigation.mjs';

/** @param {unknown} value */
export function safeAgentLink(value){
 if(typeof value!=='string'||/[\u0000-\u0020\\]/.test(value))return null;
 if(value.startsWith('/')&&!value.startsWith('//'))return workbenchAgentRoute(value);
 if(!/^(?:https?:\/\/|\/\/)/i.test(value))return null;
 try{
  const url=new URL(value,location.origin);
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password)return null;
  return url.origin===location.origin?workbenchAgentRoute(url.pathname+url.search+url.hash):url.href;
 }catch{return null;}
}
const links = {safeAgentLink, assistantDestination, agentNavigationIntent, routeForNavigationIntent,
  workbenchAgentRoute, reservedManagementLabel};

// A guide has one trusted destination, supplied separately by the UI.
/** @param {HTMLElement} parent @param {string} text */
export function renderAgentGuide(parent,text){
 return mountReply(parent,text,true,links);
}
/** @param {HTMLElement} parent @param {string} text */
export function renderAgentMarkdown(parent,text){
 return mountReply(parent,text,false,links);
}
