import type {ReactNode} from 'react';

// Keep the set of navigable targets and management labels in agent-navigation.
type Navigation = typeof import('../../app/public/agent-navigation.mjs');
export type LinkPolicy = Pick<Navigation, 'assistantDestination' | 'agentNavigationIntent' |
  'routeForNavigationIntent' | 'workbenchAgentRoute' | 'reservedManagementLabel'> & {
  safeAgentLink(value:unknown):string|null;
};

const internalJobRoute=/^\/(?:opportunities#opportunity=|my-jobs\?job=)/i;

function Link({href, policy, children}: {href:string; policy:LinkPolicy; children:ReactNode}) {
  const internal = new URL(href,location.origin).origin === location.origin;
  return <a className="workbench-text-link" data-link-kind={internal?'internal':'external'}
    href={policy.assistantDestination(href)} target={internal?undefined:'_blank'}
    rel={internal?undefined:'noopener noreferrer'}>{children}</a>;
}

function plain(text:string, links:boolean, policy:LinkPolicy) {
  if (!links) return text;
  const pattern=/(?<![\w/:])(?:https?:\/\/[^\s<>"\x60\u3000-\u303f\uff00-\uffef]+|\/(?:opportunities#opportunity=|my-jobs\?job=)[^\s<>"\x60\u3000-\u303f\uff00-\uffef]+)/gi;
  const parts:ReactNode[] = [];
  let end=0;
  for (const match of text.matchAll(pattern)) {
    const url=match[0].replace(/[.,;:!?()[\]{}]+$/u,''), href=policy.safeAgentLink(url);
    if (!href) continue;
    parts.push(text.slice(end,match.index), <Link key={match.index} href={href} policy={policy}>{url}</Link>);
    end=match.index+url.length;
  }
  parts.push(text.slice(end));
  return parts;
}

// A completed destination may include balanced parentheses (for instance an external job URL).
// Trailing spaces and the spaced [label] (url) form used in older replies are supported.
function readDestination(text:string,start:number){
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

// Parse only the supported inline grammar. React escapes every literal fragment.
// Streaming replies can end in a partial link and must leave its tail readable.
export function inline(text:string, policy:LinkPolicy, allowLinks:boolean, depth=0):ReactNode {
  if (depth>5) return text;
  const pattern=new RegExp(markdownTokens+(allowLinks?'|'+policy.agentNavigationIntent:''),'gu');
  const parts:ReactNode[]=[];
  let end=0, match;
  while ((match=pattern.exec(text))) {
    const fragment=match[0], label=match.groups?.label, key=match.index;
    parts.push(plain(text.slice(end,key),allowLinks,policy));
    if (label) {
      const destination=readDestination(text,pattern.lastIndex);
      if (!destination) {
        parts.push(text.slice(key));
        return parts;
      }
      const href=allowLinks&&!policy.reservedManagementLabel(label)?policy.safeAgentLink(destination.url):null;
      const body=inline(label,policy,false,depth+1);
      parts.push(href?<Link key={key} href={href} policy={policy}>{body}</Link>:body);
      end=pattern.lastIndex=destination.end;
      continue;
    }
    const intended=match.groups?.direct??match.groups?.action;
    if (intended) {
      const route=policy.routeForNavigationIntent(intended);
      const label=fragment.replaceAll('**','');
      parts.push(route?<Link key={key} href={route} policy={policy}>{label}</Link>:label);
    } else if (fragment.startsWith('`')) {
      const value=fragment.slice(1,-1);
      const href=allowLinks&&internalJobRoute.test(value)?policy.workbenchAgentRoute(value):null;
      parts.push(href?<Link key={key} href={href} policy={policy}>{value}</Link>:<code key={key}>{value}</code>);
    } else {
      parts.push(<strong key={key}>{inline(fragment.slice(2,-2),policy,allowLinks,depth+1)}</strong>);
    }
    end=pattern.lastIndex;
  }
  parts.push(plain(text.slice(end),allowLinks,policy));
  return parts;
}
