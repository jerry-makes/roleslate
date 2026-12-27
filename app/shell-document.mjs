// @ts-check
import {brandIcon} from './brand-icon.mjs';
import {navigationIcons,taskAreas,taskArea,routeTitle,navigationOwner} from './public/shell-view.mjs';
import {pageReadSkeleton} from './page-read-skeleton.mjs';
// Keep one silhouette for each destination, including parent landing pages
// that share a URL with a child. All glyphs use the existing 24-unit stroke.
/** @typedef {typeof taskAreas[number]} TaskArea */
/** @type {Record<string,string>} */
const areaSymbols={
 overview:'M3 11 12 3l9 8M5 10v11h5v-7h4v7h5V10',
 assistant:'M21 11a9 8 0 0 1-9 8H9l-6 2 2-5a9 8 0 1 1 16-5ZM12 6l1.5 3.5L17 11l-3.5 1.5L12 16l-1.5-3.5L7 11l3.5-1.5Z',
 opportunities:'M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19ZM17 7l-3 7-7 3 3-7Z',
 materials:'M12 6C9 4 6 4 2 4v15c4 0 7 0 10 2 3-2 6-2 10-2V4c-4 0-7 0-10 2v15',
 follow:'M5 22V3M5 4c6-4 8 4 15 0v10c-7 4-9-4-15 0',
 tools:'M14 2 4 14h7l-1 8 10-13h-7Z',
 ai:navigationIcons['/api-config'],
 settings:'M3 6h4m5 0h9M3 12h10m5 0h3M3 18h3m5 0h10M7 6a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M13 12a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M6 18a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0'
};
/** @type {Record<string,string>} */
const leafSymbols={
 '/roles':'M12 2v20M4 5h13l3 3-3 3H4ZM20 14H7l-3 3 3 3h13Z',
 '/opportunities':'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 '/crawler':'M5 5a14 14 0 0 1 14 14M5 11a8 8 0 0 1 8 8M4 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
 '/profile':navigationIcons['/personal-profile'],
 '/resume':'M3 21l1-5L17 3l4 4L8 20ZM14 6l4 4M12 21h9',
 '/resumes':'M5 3h11l4 4v14H5ZM15 3v6h5M9 12h7M9 16h5',
 '/profile?view=archive':'M2 4h20v5H2zM4 9v11h16V9M9 13h6',
 '/my-jobs':navigationIcons['/my-jobs'],
 '/mailbox':'M2 5h20v14H2ZM2 6l10 8L22 6',
 '/organizer':'M4 5h16v16H4zM8 3v4M16 3v4M4 10h16M8 15l3 3 5-5',
 '/automations':'M3 4h6v6H3zM15 14h6v6h-6zM9 7h8v4m-3-3 3 3 3-3M15 17H7v-4',
 '/analysis':'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14M15 15l6 6M7 11v1M10 8v4M13 10v2'
};

/** @param {string} d */
const toolIcon=d=>'<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="'+d+'"/></svg>';
/** @param {string} path */
const icon=(path,symbol=navigationIcons[path])=>toolIcon(symbol);
/** @param {string} route */
export function navigationMarkup(route,archive=false){
 const area=taskArea(route);
 const primaryAreas=taskAreas.filter(([id])=>!['ai','settings'].includes(id));
 /** @param {TaskArea} area @returns {TaskArea[3]} */
 const modulesOf=([id,,,links])=>id==='materials'?[...links,['档案','/profile?view=archive']]:
   id==='opportunities'?[...links.filter(([,path])=>path!=='/crawler'),['来源管理','/crawler']]:links;
 const currentModule=route==='/profile'&&archive?'/profile?view=archive':route==='/crawler'?route:navigationOwner(route);
 /** @param {string} path */
 const current=path=>path===currentModule?' active':'';
 /** @param {string} path */
 const marker=path=>current(path)?' aria-current="page"':'';
 const localModules=modulesOf(area);
 const modules=(localModules.length>1?localModules:[]).map(([label,path])=>'<a class="local-item'+current(path)+'" href="'+path+'"'+marker(path)+(path==='/crawler'?' data-source-navigation title="来源管理"'+(route==='/opportunities'?' id="pool-source-manage"':''):'')+'>'+icon(path)+label+'</a>').join('');
 const nav=primaryAreas.map(row=>{
   const [id,name,path]=row,items=modulesOf(row),hasChildren=items.length>1;
   const head='<a class="area-button'+(hasChildren?' has-children':'')+(area[0]===id?' active':'')+'" href="'+path+'" aria-label="'+name+'"'+(area[0]===id?' aria-current="page"':'')+'>'+icon(path,areaSymbols[id])+'<span>'+name+'</span></a>';
   if(!hasChildren)return head;
   return head+'<div class="side-branch" role="group" aria-label="'+name+'"><div>'+items.map(([label,href])=>
    '<a class="side-leaf'+current(href)+'" data-leaf="'+href+'" href="'+href+'" aria-label="'+label+'"'+marker(href)+'>'+icon(href,leafSymbols[href])+'<span>'+label+'</span></a>').join('')+'</div></div>';
 }).join('');
 const controls='<div class="side-tools"><button id="side-mode" type="button" aria-controls="shell-navigation" aria-label="切换到分级导航">'+toolIcon('M4 4h4v4H4zM6 8v10h6M6 12h6M13 10h7v4h-7zM13 16h7v4h-7z')+toolIcon('M5 4h4v4H5zM5 10h4v4H5zM5 16h4v4H5zM13 6h6M13 12h6M13 18h6')+'<span>分级</span></button>'+
  '<button id="side-fold" type="button" aria-controls="shell-navigation" aria-label="收拢侧栏">'+toolIcon('M4 4h16v16H4zM10 4v16M16 9l-3 3 3 3')+'<span>收拢</span></button></div>';
 const mega=primaryAreas.map(([id,name,path,items])=>'<section class="nav-set"><h3>'+name+'</h3>'+items.map(([label,href])=>'<a class="nav-item'+(navigationOwner(route)===href?' active':'')+'" href="'+href+'">'+icon(href)+'<span>'+label+'</span></a>').join('')+'</section>').join('');
 const dock=['ai','settings'].map(id=>{const [,name,path]=/** @type {TaskArea} */ (taskAreas.find(item=>item[0]===id)),active=area[0]===id;return '<a class="area-button'+(active?' active':'')+'" href="'+path+'" title="'+name+'"'+(active?' aria-current="page"':'')+'>'+icon(path,areaSymbols[id])+'<span>'+name+'</span></a>';}).join('');
 const sidebar='<aside class="sidebar" id="app-sidebar" aria-label="任务导航"><a class="brand" href="/" aria-label="RoleSlate 求职工作台"><span class="brand-mark brand-prism">'+brandIcon+'</span><span class="brand-name">RoleSlate</span></a>'+controls+'<nav class="area-nav" id="shell-navigation" aria-label="任务区">'+nav+'</nav><nav class="nav-mega" aria-label="全部模块">'+mega+'</nav><div class="dock-footer">'+dock+'</div><button type="button" class="icon-btn small nav-close" id="shell-toggle" aria-label="关闭导航">'+icon('/opportunities')+'</button></aside>';
 return {modules,sidebar};
}
/** @param {string} html @param {string} route */
export function shellDocument(html,route,{archive=false}={}){
 if(route==='/personal-profile')route='/resume';
 const title=routeTitle(route),assistant=route==='/assistant';let mainId='main-content';
 const module=/** @type {Record<string,string>} */ ({'/':'home-view','/my-jobs':'career-client','/organizer':'career-client','/profile':'profile-suite','/api-config':'ai-models-client','/settings':'settings-workspace'})[route];
 const extra=/** @type {Record<string,string>} */ ({'/my-jobs':'time-route-view','/assistant':'agent-client','/opportunities':'opportunities-client'})[route];
 const preload=[module,extra].filter(Boolean).map(name=>'<link rel="modulepreload" href="/'+name+'.mjs">').join('');
 // The V3 document owns the entire visual tree. Legacy stylesheets are never loaded.
 html=html.replace(/<link[^>]+rel="stylesheet"[^>]*>/g,'');
 html=html.replace(/<main([^>]*)>/,(_,a)=>{const id=a.match(/\bid="([^"]+)"/);mainId=id?.[1]??mainId;return '<main'+(a.includes('class="')?a.replace('class="','class="content '):a+' class="content page"')+(id?'':' id="'+mainId+'"')+(/\btabindex=/i.test(a)?'':' tabindex="-1"')+'>';});
 if(route==='/my-jobs')html=html.replace('<div id="profile-app" hidden>','<div id="profile-app">').replace('<section id="profile-job"','<section id="tracked-opportunities" data-load-state="loading" aria-busy="true"><p class="status" role="status"><span class="inline-read-indicator"><span class="read-spinner" aria-hidden="true"></span><span class="visually-hidden">正在读取岗位…</span></span></p></section><section id="profile-job"');
 if(!html.includes('class="actions"')&&html.includes('<h1 id="workbench-heading"></h1>'))html=html.replace('<h1 id="workbench-heading"></h1>','<header><h1 id="workbench-heading"></h1><div class="actions"></div></header>');
 const readRoutes=['/','/profile','/resume','/resumes','/my-jobs','/organizer','/opportunities','/crawler','/roles','/assistant','/api-config','/automations','/mailbox','/settings','/analysis','/workspace','/preparation'];
 if(readRoutes.includes(route)){html=html.replace(/<main([^>]*)>/,(_,a)=>'<main'+a+' data-page-read="loading" aria-busy="true" aria-hidden="true" inert>');}

 const {modules,sidebar}=navigationMarkup(route,archive);
 const start='<a class="skip-main-link" href="#'+mainId+'" data-skip-main>跳到正文</a><div class="app">'+sidebar+'<button id="shell-backdrop" class="nav-backdrop" type="button" aria-label="关闭导航" hidden></button><div class="workspace"><header class="topbar" id="workspace-topbar"><button type="button" class="icon-btn menu-btn" id="shell-menu-open" aria-label="打开任务导航" aria-controls="app-sidebar" aria-expanded="false"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg><svg class="icon nav-open-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button><div class="workspace-title"><span class="crumb">RoleSlate 求职工作台</span><h1>'+title+'</h1></div><nav class="local-nav" aria-label="当前任务区模块">'+modules+'</nav><div class="top-actions"><button type="button" class="small ai-master-entry" '+(route==='/'?'data-ai-home':'data-ai-status')+(route==='/api-config'?' hidden':'')+' aria-label="AI 配置" title="AI 配置">'+icon('/api-config')+'<span class="ai-chip-caption"><span class="ai-chip-label">AI 配置</span></span></button><button type="button" class="secondary small page-tour-entry" id="page-tour" aria-label="本页操作教程" title="本页操作教程"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 0 1 5 .3c0 1.6-2.5 1.9-2.5 4M12 16.5h.01"/></svg></button><div id="v3-note-entry"></div>'+'<button id="notification-toggle" class="secondary small" type="button" aria-label="通知中心" aria-controls="notification-center" aria-expanded="false"><span class="notification-bell-stage" aria-hidden="true"><span class="notification-bell-slot"><svg class="icon" viewBox="0 -0.5 24 24" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg><span class="notification-caption">通知</span></span></span><span class="notification-count-seat" aria-hidden="true"><span class="notification-count" hidden></span></span></button>'+'</div></header><div class="workspace-body"><div class="main-scroll" id="main-scroll">';
 if(readRoutes.includes(route))html=html.replace('<main',pageReadSkeleton(route)+'<main');
 // Declare the existing route transition before deferred modules and stylesheets are ready.
 html=html.replace('<head>','<head>'+preload+'<style>@media (prefers-reduced-motion:no-preference){@view-transition{navigation:auto;types:workbench-route}}</style>');
 return html.replace('</head>','<script src="/presentation-bootstrap.js"></script><script type="module" blocking="render" src="/session-navigation.mjs"></script><script type="module" blocking="render" src="/navigation-indicator.mjs"></script><link rel="stylesheet" href="/workbench-design.css"><link rel="stylesheet" href="/workbench-components.css">'+(route==='/'?'<link rel="stylesheet" href="/home-overview.css">':'')+(route==='/resumes'?'<link rel="stylesheet" href="/resume-manager.css">':'')+(route==='/my-jobs'?'<link rel="stylesheet" href="/my-jobs-workspace.css">':'')+(route==='/mailbox'?'<link rel="stylesheet" href="/mail-workspace.css">':'')+(route==='/automations'?'<link rel="stylesheet" href="/automation-workspace.css">':'')+(assistant?'<link rel="stylesheet" href="/assistant-a.css">':'')+(route==='/profile'?'<link rel="stylesheet" href="/profile-a.css">':'')+(['/profile','/my-jobs','/workspace','/resume','/resumes','/preparation','/analysis'].includes(route)?'<link rel="stylesheet" href="/experience-book.css">':'')+(['/roles','/opportunities'].includes(route)?'<link rel="stylesheet" href="/opportunity-design.css">':'')+(['/opportunities','/crawler'].includes(route)?'<link rel="stylesheet" href="/workflow-a.css">'+(route==='/opportunities'?'<link rel="stylesheet" href="/pool-table-a.css"><link rel="stylesheet" href="/pool-company-view.css">':'')+'':'')+(['/roles','/opportunities','/crawler'].includes(route)?'<link rel="stylesheet" href="/pool-feedback.css">':'')+(route==='/crawler'?'<link rel="stylesheet" href="/source-management.css">':'')+(route==='/settings'?'<link rel="stylesheet" href="/settings-workspace.css">':'')+(route==='/api-config'?'<link rel="stylesheet" href="/ai-models.css">':'')+'<link rel="stylesheet" href="/unified-surfaces.css"><link rel="stylesheet" href="/workbench-theme.css"><link rel="stylesheet" href="/accent-palette.css"><link rel="stylesheet" href="/notification-center.css"><link rel="stylesheet" href="/workbench-refinements.css"><link rel="stylesheet" href="/sidebar-modes.css"><script defer src="/read-watchdog.js"></script><script type="module" src="/read-state.mjs"></script><script type="module" src="/shell-client.mjs"></script><script type="module" src="/workbench-controls.mjs"></script><script type="module" src="/workbench-layout.mjs"></script>'+(['/opportunities','/crawler'].includes(route)?'<link rel="stylesheet" href="/recruitment-link-forms.css">':'')+'</head>').replace(/<body([^>]*)>/,(_,a)=>'<body'+(a.includes('class="')?a.replace('class="','class="v3-native '):a+' class="v3-native"')+' data-route="'+route+'">'+start).replace('</body>','<footer id="app-footer" class="app-footer" hidden></footer></div></div></div></div></body>');
}
