// Deliberately render a small Markdown subset with DOM nodes, never model HTML.
import {assistantDestination,agentNavigationIntent,routeForNavigationIntent,workbenchAgentRoute,reservedManagementLabel} from './agent-navigation.mjs';

const node=(tag,parent,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;parent.append(n);return n;};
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
const internalJobRoute=/^\/(?:opportunities#opportunity=|my-jobs\?job=)/i;
function anchor(parent,href){
 const a=node('a',parent),internal=new URL(href,location.origin).origin===location.origin;
 a.className='workbench-text-link';a.dataset.linkKind=internal?'internal':'external';a.href=assistantDestination(href);
 if(!internal){a.target='_blank';a.rel='noopener noreferrer';}
 return a;
}

function plain(parent,text,allowLinks){
 if(!allowLinks){parent.append(document.createTextNode(text));return;}
 const pattern=/(?<![\w/:])(?:https?:\/\/[^\s<>"\x60\u3000-\u303f\uff00-\uffef]+|\/(?:opportunities#opportunity=|my-jobs\?job=)[^\s<>"\x60\u3000-\u303f\uff00-\uffef]+)/gi;
 let end=0;
 for(const match of text.matchAll(pattern)){
  const url=match[0].replace(/[.,;:!?()[\]{}]+$/u,''),href=safeAgentLink(url);
  if(!href)continue;
  parent.append(document.createTextNode(text.slice(end,match.index)));
  anchor(parent,href).textContent=url;end=match.index+url.length;
 }
 parent.append(document.createTextNode(text.slice(end)));
}

// A completed destination may include balanced parentheses (for instance an external job URL).
// Trailing spaces and the spaced [label] (url) form used in older replies are supported.
function readDestination(text,start){
 const wrapped=text.slice(start).match(/^[ \t]*<([^<>\s]+)>[ \t]*\)/);
 if(wrapped)return {url:wrapped[1],end:start+wrapped[0].length};
 let depth=0;
 for(let i=start;i<text.length;i++){
  const character=text[i];
  if(character==='('){depth++;continue;}
  if(character===')'){
   if(!depth)return {url:text.slice(start,i).trim(),end:i+1};
   depth--;continue;
  }
  if(/[ \t]/.test(character)){
   const ending=text.slice(i).match(/^[ \t]*\)/);
   if(!depth&&ending)return {url:text.slice(start,i).trim(),end:i+ending[0].length};
   if(i===start){start++;continue;}
   return null;
  }
 }
 return null;
}
const markdownTokens=/\x60[^\x60\n]+\x60|\*\*[^*\n]+\*\*|\[(?<label>[^\]\n]+)\][ \t]*\(/.source;
function inline(parent,text,depth=0,allowLinks=true){
 if(depth>5){parent.append(document.createTextNode(text));return;}
 const pattern=new RegExp(markdownTokens+(allowLinks?'|'+agentNavigationIntent:''),'gu');
 let end=0,match;
 while((match=pattern.exec(text))){
  const fragment=match[0];
  if(match.groups.label){
   const destination=readDestination(text,pattern.lastIndex);
   if(!destination){
    plain(parent,text.slice(end,match.index),allowLinks);
    parent.append(document.createTextNode(text.slice(match.index)));
    return;
   }
   plain(parent,text.slice(end,match.index),allowLinks);
   const href=allowLinks&&!reservedManagementLabel(match.groups.label)?safeAgentLink(destination.url):null;
   inline(href?anchor(parent,href):parent,match.groups.label,depth+1,false);
   end=pattern.lastIndex=destination.end;
   continue;
  }
  plain(parent,text.slice(end,match.index),allowLinks);
  const intended=match.groups.direct??match.groups.action;
  if(intended)anchor(parent,routeForNavigationIntent(intended)).textContent=fragment.replaceAll('**','');
  else if(fragment.startsWith('\x60')){
   const value=fragment.slice(1,-1);
   const href=allowLinks&&internalJobRoute.test(value)?workbenchAgentRoute(value):null;
   if(href)anchor(parent,href).textContent=value;else node('code',parent,value);
  }else inline(node('strong',parent),fragment.slice(2,-2),depth+1,allowLinks);
  end=pattern.lastIndex;
 }
 plain(parent,text.slice(end),allowLinks);
}
const cells=line=>line.trim().replace(/^\||\|$/g,'').split('|').map(v=>v.trim());
const separator=line=>/^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
// Guided replies have one trusted destination, supplied separately by the UI.
export function renderAgentGuide(parent,text){
 for(const block of String(text).replace(/\r/g,'').split(/\n(?:[ \t]*\n)+/)){
   if(!block.trim())continue;
   const p=node('p',parent);
   for(const line of block.trim().split('\n')){
     if(p.hasChildNodes())node('br',p);
     inline(p,line,0,false);
   }
 }
}
export function renderAgentMarkdown(parent,text){
  const lines=String(text).replace(/\r/g,'').split('\n');
  for(let i=0;i<lines.length;){
    const line=lines[i];if(!line.trim()){i++;continue;}
    if(/^\s*```/.test(line)){const pre=node('pre',parent),code=node('code',pre),body=[];i++;while(i<lines.length&&!/^\s*```/.test(lines[i]))body.push(lines[i++]);code.textContent=body.join('\n');i++;continue;}
    if(i+1<lines.length&&line.includes('|')&&separator(lines[i+1])){
      const wrap=node('div',parent);wrap.className='agent-table';wrap.tabIndex=0;wrap.setAttribute('aria-label','回答表格');const table=node('table',wrap),head=node('tr',node('thead',table));
      cells(line).forEach(c=>inline(node('th',head),c));i+=2;const body=node('tbody',table);
      while(i<lines.length&&lines[i].includes('|')&&lines[i].trim()){const row=node('tr',body);cells(lines[i++]).forEach(c=>inline(node('td',row),c));}continue;
    }
    const heading=line.match(/^(#{1,6})\s+(.+)$/);if(heading){inline(node('h'+heading[1].length,parent),heading[2]);i++;continue;}
    const list=line.match(/^\s*(?:([-+*])|\d+[.)])\s+(.+)$/);
    if(list){const ordered=!list[1],ul=node(ordered?'ol':'ul',parent);while(i<lines.length){const m=lines[i].match(/^\s*(?:([-+*])|\d+[.)])\s+(.+)$/);if(!m||!m[1]!==ordered)break;inline(node('li',ul),m[2]);i++;}continue;}
    const p=node('p',parent);inline(p,line);i++;
    while(i<lines.length&&lines[i].trim()&&!/^\s*(?:#{1,6}\s|```|[-+*]\s|\d+[.)]\s)/.test(lines[i])&&!(i+1<lines.length&&separator(lines[i+1]))){p.append(document.createElement('br'));inline(p,lines[i++]);}
  }
}
