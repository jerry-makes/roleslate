import {taskAreas} from './shell-view.mjs';

// These are destinations in the workbench, not action endpoints.
const modules=new Map(taskAreas.flatMap(area=>area[3]).map(([name,path])=>[path,name]));
export const agentFollowUpTargets=['/profile','/opportunities','/roles','/resumes','/resume'].map(path=>[modules.get(path),path]);
const aliases=new Map([...agentFollowUpTargets,['简历','/resumes']]);
const pages=new Set([...agentFollowUpTargets.map(([,path])=>path),'/my-jobs','/organizer','/mailbox','/automations','/analysis','/preparation']);
const objectId=/^[a-z0-9_.~:-]{1,200}$/i;
const queryFields={
 '/opportunities':{role:objectId},
 '/profile':{experience:objectId,view:/^archive$/,panel:/^personal$/},
 '/resume':{resume:objectId},
 '/resumes':{selected:objectId},
 '/my-jobs':{job:objectId,opportunity:objectId,application:objectId,panel:/^(analysis|records|progress|resume|mail|info)$/},
 '/preparation':{job:objectId,resume:objectId,scope:/^general$/},
 '/mailbox':{mail:objectId},
 '/organizer':{calendar:objectId},
 '/analysis':{opportunity:objectId},
};
const base='https://workbench.invalid';

export function workbenchAgentRoute(value){
 if(typeof value!=='string'||!value.startsWith('/')||value.startsWith('//')||/[\s\\\u0000-\u001f]/.test(value))return null;
 try{
  const url=new URL(value,base);
  if(url.origin!==base||!pages.has(url.pathname)||value.split(/[?#]/,1)[0]!==url.pathname)return null;
  const fields=queryFields[url.pathname],seen=new Set();
  for(const [name,id] of url.searchParams){
   if(seen.has(name)||!fields||!Object.hasOwn(fields,name)||!fields[name].test(id))return null;
   seen.add(name);
  }
  if(url.hash){
   const detail=url.pathname==='/opportunities'&&url.hash.match(/^#opportunity=(.+)$/);
   if(!detail||!objectId.test(decodeURIComponent(detail[1])))return null;
  }
  return url.pathname+url.search+url.hash;
 }catch{return null;}
}

const escapePattern=value=>value.replace(/[.*+?^$\{\}()|[\]\\]/g,'\\$&');
const destinations=[...aliases.keys()].filter(Boolean).sort((a,b)=>b.length-a.length).map(escapePattern).join('|');
const place=group=>'[「『“"]?(?:\\*\\*)?(?<'+group+'>'+destinations+')(?:\\*\\*)?[」』”"]?(?:页面|板块)?';
const next='(?:[里中]|内)?[ \\t]*(?:再[ \\t]*)?(?:补录|补充|完善|新建|新增|添加|录入|填写|查看|查找|核对|浏览|筛选|搜索|整理|管理|更新|编辑|继续|选择|上传|完成)';
const directWords='(?:前往|转到|转至|进入|打开|去往|跳转(?:到|至))';
const positive='(?<!未|不|别|勿|无需|不必|不用|不要|不建议)';
export const agentNavigationIntent=positive+'(?:'+directWords+'[ \\t]*'+place('direct')+'(?='+next+'|$|[ \\t，。；、：！？,.!?:;)）])|(?:去|到|在)[ \\t]*'+place('action')+'(?='+next+'))';
export const routeForNavigationIntent=label=>aliases.get(label)??null;
