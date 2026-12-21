import {checkedProfileKey} from './request-json.mjs';
import {afterPrimaryRead} from './read-state.mjs';
import {watchActionFeedback} from './action-feedback.mjs';
import {enterFloatingSurface,removeFloatingSurface,removeSurface} from './surface-motion.mjs';
import {chooseAction,confirmAction,closeIcon,anchoredPopover,showResultToast} from './ui-surfaces.mjs';
import {createDrawer,drawerFormAction} from './workbench-drawer.mjs';
// Static, approved two-tone SVGs; persisted icon keys and note payloads are unchanged.
const icons={"triangle":["红色三角形","<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"#f9dce0\" stroke=\"#bd4350\" stroke-width=\"1.55\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M10.65 4.6a1.55 1.55 0 0 1 2.7 0l7.2 12.5a1.55 1.55 0 0 1-1.35 2.33H4.8a1.55 1.55 0 0 1-1.35-2.33Z\"/><path d=\"m9.5 10.4 2.5-4.3\" fill=\"none\" opacity=\".52\"/></svg>"],"leaf":["绿色叶子","<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"#d9eee2\" stroke=\"#287a5a\" stroke-width=\"1.55\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M19.5 4.5c-7.7-.7-14.3 2.4-14.3 8.6a5.5 5.5 0 0 0 5.6 5.7c6.2 0 9.4-6.5 8.7-14.3Z\" stroke-width=\"1.7\"/><path d=\"m4.5 20 10.7-10.7\" fill=\"none\" stroke-width=\"1.4\"/></svg>"],"star":["星星","<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"#faebbc\" stroke=\"#a97616\" stroke-width=\"1.55\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"m12 3.3 2.65 5.43 6 .88-4.34 4.24 1.02 6-5.33-2.83-5.33 2.83 1.02-6L3.35 9.61l6-.88Z\"/><path d=\"m10.1 9.95 1.9-3.9\" fill=\"none\" opacity=\".5\"/></svg>"],"heart":["爱心","<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"#f6dce7\" stroke=\"#b64975\" stroke-width=\"1.55\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M12 20s-7.7-4.65-8.55-9.27C2.5 5.64 8.24 3.34 12 7.44c3.76-4.1 9.5-1.8 8.55 3.29C19.7 15.35 12 20 12 20Z\"/><path d=\"M6.3 9.2c.1-1.1 1.06-1.8 2.1-1.5\" fill=\"none\" opacity=\".5\"/></svg>"],"bookmark":["书签","<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" fill=\"#e0e7f9\" stroke=\"#526daf\" stroke-width=\"1.55\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M7 3.8h10a1 1 0 0 1 1 1v15.4l-6-3.6-6 3.6V4.8a1 1 0 0 1 1-1Z\"/><path d=\"M9 7.2h6\" fill=\"none\" opacity=\".6\"/></svg>"]};
const defaults={icon:'leaf',x:.88,y:.62,expanded:false,pinned:false,positionFixed:false,scope:'global'};
const node=(p,tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;p?.append(e);return e;};
const button=(p,text,run)=>{const b=node(p,'button',text);b.type='button';b.onclick=run;return b;};
const select=(p,label,options,value)=>{const l=node(p,'label',label),s=node(l,'select');s.setAttribute('aria-label',label);for(const [key,name]of options)s.append(new Option(name,key));s.value=value;return s;};
const svg=(root,icon)=>{const [name,markup]=icons[icon]??icons.leaf;root.innerHTML=markup;root.classList.add('note-symbol');root.title=name;};
function iconPicker(parent,value){
  const group=node(parent,'div');group.className='note-icon-picker';group.role='group';group.setAttribute('aria-label','图案');
  for(const [key,[name]]of Object.entries(icons)){const b=button(group,'',()=>{group.value=key;group.dispatchEvent(new Event('input',{bubbles:true}));});b.dataset.icon=key;b.className='secondary';b.setAttribute('aria-label',name);svg(b,key);}
  let selected;Object.defineProperty(group,'value',{get:()=>selected,set:value=>{selected=value;for(const b of group.children)b.setAttribute('aria-pressed',String(b.dataset.icon===value));}});group.value=value;return group;
}
function noteIconPalette(parent,trigger,initial,choose){
  const picker=iconPicker(parent,initial),popup=anchoredPopover(trigger,picker,{width:236,above:false});
  picker.addEventListener('input',async()=>{
    popup.hide();
    trigger.focus({preventScroll:true});
    await choose(picker.value);
    if(document.activeElement===document.body&&trigger.checkVisibility()&&!trigger.disabled)trigger.focus({preventScroll:true});
  });
  picker.addEventListener('keydown',event=>{
    if(event.key!=='Escape')return;
    event.preventDefault();event.stopPropagation();
    popup.hide();trigger.focus({preventScroll:true});
  });
  return {picker,hide:popup.hide,toggle(value){
    picker.value=value;
    popup.toggle();
    if(picker.matches(':popover-open'))picker.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
  }};
}
const notePages=new Set(['/','/roles','/opportunities','/crawler','/profile','/personal-profile','/resume','/resumes','/preparation','/my-jobs','/workspace','/organizer','/mailbox','/analysis']);
const noteDetails=new Set(['opportunity','experience-detail','resume-version-preview','drawer:方向详情','personal-details','drawer:个人资料','drawer:管理岗位','drawer:岗位分析','drawer:岗位信息','drawer:简历','drawer:投递记录','drawer:招聘邮箱','drawer:日程安排','drawer:添加日程','drawer:安排日程或待办','drawer:编辑当前岗位资料']);
export function installFloatingNotes(){
  if(!notePages.has(location.pathname)||document.getElementById('floating-note-toolbar'))return;
  const profileKey=localStorage.getItem('career-profile-local-key');
  const api=async (path='',body,signal)=>fetch('/api/profile/career'+(body===undefined&&!path?'/notes?compact=1':path),{signal,method:body===undefined?'GET':'POST',headers:{'x-profile-key':checkedProfileKey(profileKey),...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})}).then(async response=>{const result=await response.json();if(!response.ok)throw Error(result.error);return result;});
  // Native manual popover provides a viewport containing block even below transformed ancestors.
  const root=node(document.body,'div');root.className='floating-notes';root.popover='manual';root.setAttribute('aria-label','悬浮随心贴');
  const toolbar=node(root,'div');toolbar.id='floating-note-toolbar';toolbar.setAttribute('aria-label','随心贴工具');
  let data,selectedJob=null,loading=false,refreshVersion=0;
  const views=new Map(),composers=new Map(),openingComposers=new Set();let topIndex=1,channel;function connectChannel(){try{channel=new BroadcastChannel('career-local-notes');channel.onmessage=()=>refresh();}catch{}}connectChannel();
  let activeDialog=null;const dialogStack=[];
  const noteContext=dialog=>dialog?.dataset.noteEditorContext||dialog?.dataset.noteContext;
  const owner=()=>{const experience=location.pathname==='/profile'?document.querySelector('.experience-book')?.dataset.experienceId:null;return {page:location.pathname,...(activeDialog?{dialog:noteContext(activeDialog),objectId:activeDialog.dataset.noteObject||activeDialog.id}:experience?{dialog:'experience-detail',objectId:experience}:{})};};
  // Legacy notes without ownership retain their organizer-page scope; never discard them.
  const noteOwner=note=>{
    const saved=note.appearance?.owner;
    return saved&&notePages.has(saved.page)&&(!saved.dialog||noteDetails.has(saved.dialog))?saved:{page:'/organizer'};
  };
  const sameOwner=(a,b)=>a.page===b.page&&a.dialog===b.dialog&&a.objectId===b.objectId;
  const ownerKey=value=>JSON.stringify([value.page,value.dialog??null,value.objectId??null]);
  const hiddenKey=id=>'career-note-hidden:'+id;
  const isHidden=id=>localStorage.getItem(hiddenKey(id))==='true';
  function setHidden(id,concealed){
    if(concealed)localStorage.setItem(hiddenKey(id),'true');else localStorage.removeItem(hiddenKey(id));
    visibility();
  }
  // Expand the old owner preference over the notes that actually existed at upgrade.
  function migrateVisibility(notes){
    const ownerPreference='career-notes-hidden-by-owner',globalPreference='career-notes-hidden';
    const raw=localStorage.getItem(ownerPreference)??sessionStorage.getItem(ownerPreference);
    const oldDefault=sessionStorage.getItem(globalPreference);
    if(raw===null&&oldDefault===null)return;
    let owners={};try{owners=JSON.parse(raw??'{}')??{};}catch{}
    if(localStorage.getItem('career-note-visibility-version')!=='2'){
      for(const note of notes){
        const key=ownerKey(noteOwner(note));
        if((Object.hasOwn(owners,key)?owners[key]:oldDefault==='true')===true)localStorage.setItem(hiddenKey(note.id),'true');
      }
      localStorage.setItem('career-note-visibility-version','2');
    }
    localStorage.removeItem(ownerPreference);sessionStorage.removeItem(ownerPreference);sessionStorage.removeItem(globalPreference);
  }
  function hideIcon(control){
    control.setAttribute('aria-label','隐藏便签');control.title='隐藏便签';
    control.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18M10 5.2a13 13 0 0 1 2-.2c6.5 0 10 7 10 7a20 20 0 0 1-3.2 4.2M6.2 6.8A22 22 0 0 0 2 12s3.5 7 10 7a12 12 0 0 0 5.2-1.3M9.3 10.5a3 3 0 0 0 4.2 4.2"/></svg>';
  }

  const notify=()=>{document.dispatchEvent(new Event('career-data-changed'));try{channel?.postMessage('updated');}catch{}};
  const entry=button(toolbar,'随心贴',()=>compose());entry.id='quick-note-open';
  const dialogEntry=button(toolbar,'随心贴',()=>compose());
  for(const control of [entry,dialogEntry]){
    control.classList.add('workspace-entry','note-quick-entry','secondary');
    control.setAttribute('aria-label','随心贴');control.title='新建随心贴';
    control.innerHTML='<svg class="unified-note-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="M5 3h14v15l-5 4H5ZM14 22v-5h5M8 9h8M12 5v8"/></svg><span>随心贴</span>';
  }
  dialogEntry.classList.add('dialog-note-entry');
  const feedback=node(toolbar,'span');feedback.role='status';watchActionFeedback(feedback);
  const dock=document.getElementById('context-notes'),dockSelections=new Map();
  const dockText=dock?node(dock,'p'):null;if(dockText)dockText.className='context-note-text';
  const dockStatus=dock?node(dock,'p'):null;if(dockStatus)dockStatus.className='context-empty';
  const dockControls=dock?node(dock,'div'):null;if(dockControls)dockControls.className='context-note-buttons';
  const editDock=dock?button(dockControls,'展开编辑',async()=>{
    const view=dockView();if(!view)return;document.dispatchEvent(new Event('context-rail-close'));dialogsChanged();
    if(isHidden(view.note.id))setHidden(view.note.id,false);
    if(view.appearance.expanded||view.appearance.pinned||await save(view,{expanded:true})){visibility();view.text.focus({preventScroll:true});}
  }):null;
  const dockPager=dock?node(dock,'div'):null;if(dockPager)dockPager.className='context-note-switch';
  const prev=dock?button(dockPager,'上一条',()=>switchDock(-1)):null;
  const dockCount=dock?node(dockPager,'span'):null;
  const next=dock?button(dockPager,'下一条',()=>switchDock(1)):null;
  for(const control of [editDock,prev,next])if(control)control.className='secondary';
  const dockRows=()=>data?.career.notes.filter(note=>sameOwner(noteOwner(note),owner()))??[];
  const dockView=()=>views.get(dockSelections.get(JSON.stringify(owner())))??views.get(dockRows().at(-1)?.id);
  function switchDock(delta){const rows=dockRows(),index=rows.findIndex(n=>n.id===dockView()?.note.id);if(!rows.length)return;dockSelections.set(JSON.stringify(owner()),rows[(index+delta+rows.length)%rows.length].id);renderDock();}
  function renderDock(){if(!dock)return;const rows=dockRows(),view=dockView(),note=view?.note,hidden=note&&isHidden(note.id),expanded=view&&(view.dirty||view.appearance.expanded||view.appearance.pinned);
    dock.hidden=!rows.length;
    dockText.hidden=!note||hidden||!!expanded;dockText.textContent=note?.text??'';
    dockStatus.textContent=!note?'本页还没有随心贴':hidden?'':expanded?'便签已展开':'';
    editDock.hidden=!note;editDock.textContent=hidden?'显示便签':expanded?'继续编辑':'展开编辑';dockPager.hidden=rows.length<2;prev.disabled=next.disabled=rows.length<2;dockCount.textContent=note?(rows.findIndex(n=>n.id===note.id)+1)+' / '+rows.length:'';
  }
  const current=()=>{
    if(activeDialog&&selectedJob)return selectedJob;const q=new URLSearchParams(location.search),op=activeDialog?(q.get('opportunity')??(location.hash.startsWith('#opportunity=')?decodeURIComponent(location.hash.slice(13)):null)):null,w=['/workspace','/preparation'].includes(location.pathname)?q.get('job'):null;
    return {jobOpportunityId:op??data?.jobs.find(row=>row.workspace?.id===w)?.opportunity?.id??null,workspaceId:w};
  };
  const bounds=()=>{
    if(activeDialog){const r=(activeDialog.querySelector('.pool-detail-surface')??activeDialog).getBoundingClientRect(),head=Math.max(56,(activeDialog.querySelector('.drawer-heading,.opportunity-dialog-heading')?.offsetHeight??48)+8),foot=Math.max(56,activeDialog.querySelector('.drawer-footer,.pool-detail-footer')?.offsetHeight??56);return {left:r.left+12,top:r.top+head,width:Math.max(40,r.width-24),height:Math.max(50,r.height-head-foot-12)};}
    const sidebar=document.getElementById('app-sidebar'),rect=sidebar?.getBoundingClientRect(),compact=matchMedia('(max-width:900px)').matches;
    const left=!compact&&sidebar?.checkVisibility()&&rect.left>=0&&rect.right<innerWidth?Math.max(16,rect.right+12):16;
    const rail=!compact&&document.body.classList.contains('pool-agent-open')?document.getElementById('job-agent')?.getBoundingClientRect():null,top=Math.max(16,(document.querySelector('.topbar')?.getBoundingClientRect().bottom??8)+8);return {left,top,width:Math.max(50,(rail?.left??innerWidth)-left-16),height:Math.max(60,innerHeight-top-16)};
  };

  const shortcuts=noteShortcuts(bounds);

  // Edge handles belong to the paper, outside its editable content and title controls.
  function resizePaper(view, commit, restore, minimumHeight=160) {
    const paper=view.element;
    let drag=null;
    for(const edge of ['n','ne','e','se','s','sw','w','nw']){
      const grip=node(paper,'span');grip.className='note-resize-edge';grip.dataset.edge=edge;grip.setAttribute('aria-hidden','true');
    }
    const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
    function move(event){
      if(!drag||event.pointerId!==drag.id)return;
      const {edge,rect,area}=drag,dx=event.clientX-drag.x,dy=event.clientY-drag.y;
      let {left,top,right,bottom}=rect;
      const minW=Math.min(216,rect.width,area.width),minH=Math.min(minimumHeight,rect.height,area.height);
      if(edge.includes('w'))left=clamp(rect.left+dx,area.left,right-minW);
      if(edge.includes('e'))right=clamp(rect.right+dx,left+minW,area.left+area.width);
      if(edge.includes('n'))top=clamp(rect.top+dy,area.top,bottom-minH);
      if(edge.includes('s'))bottom=clamp(rect.bottom+dy,top+minH,area.top+area.height);
      if(!dx&&!dy&&!drag.changed)return;
      const width=Math.round(right-left),height=Math.round(bottom-top),origin=root.getBoundingClientRect();
      drag.changed=width!==Math.round(rect.width)||height!==Math.round(rect.height)||Math.abs(left-rect.left)>.5||Math.abs(top-rect.top)>.5;
      drag.patch={width,height,x:clamp((left-area.left)/area.width,0,1),y:clamp((top-area.top)/area.height,0,1)};
      paper.classList.add('note-sized');
      Object.assign(paper.style,{left:left-origin.left+'px',top:top-origin.top+'px',width:width+'px',height:height+'px'});
      shortcuts.place(view);
      event.preventDefault();
    }
    function end(event){
      if(!drag||event.pointerId!==undefined&&event.pointerId!==drag.id)return;
      if(event.type==='pointerup')move(event);
      const done=drag;drag=null;
      window.removeEventListener('blur',end);
      if(done.grip.hasPointerCapture(done.id))done.grip.releasePointerCapture(done.id);
      view.resizing=false;paper.classList.remove('note-resizing');
      if(event.type==='pointerup'&&done.changed){view.suppressResizeClick=true;setTimeout(()=>{view.suppressResizeClick=false},0);commit(done.patch);}
      else restore();
    }
    paper.addEventListener('pointerdown',event=>{
      const grip=event.target.closest('.note-resize-edge');
      if(!grip||!event.isPrimary||event.button!==0||(view.pending&&!view.savingFrame)||drag)return;
      event.preventDefault();event.stopPropagation();
      drag={id:event.pointerId,x:event.clientX,y:event.clientY,grip,edge:grip.dataset.edge,rect:paper.getBoundingClientRect(),area:bounds()};
      view.resizing=true;paper.classList.add('note-resizing');grip.setPointerCapture(event.pointerId);
      window.addEventListener('blur',end);
    });
    paper.addEventListener('pointermove',move);
    for(const event of ['pointerup','pointercancel','lostpointercapture'])paper.addEventListener(event,end);
  }
  function position(view){
    if(view.resizing)return;
    const frame=view.displayFrame??view.appearance;
    const area=bounds(),inlineRename=view.renaming&&!view.sideRename,expanded=view.appearance.expanded||view.appearance.pinned,w=Math.min(inlineRename?228:expanded?frame.width??250:190,area.width);
    if(view.renderedExpanded!==undefined&&view.renderedExpanded!==expanded&&!view.element.hidden)enterFloatingSurface(view.element);
    view.renderedExpanded=expanded;
    view.element.classList.toggle('note-sized',!!(expanded&&frame.height));
    view.element.style.height=expanded&&frame.height?Math.min(frame.height,area.height)+'px':'';
    view.element.style.width=expanded||inlineRename?w+'px':'max-content';view.element.style.maxWidth=(expanded&&!inlineRename?area.width:w)+'px';view.body.hidden=!expanded||!!inlineRename;view.element.classList.toggle('expanded',expanded);
    const height=Math.min(view.element.offsetHeight,area.height),x=Math.min(area.width-view.element.offsetWidth,Math.max(0,frame.x*area.width)),y=Math.min(area.height-height,Math.max(0,frame.y*area.height));
    // Both page and dialog notes belong to their owner's viewport, never its scroll content.
    const origin=root.getBoundingClientRect();view.element.style.left=area.left+x-origin.left+'px';view.element.style.top=area.top+y-origin.top+'px';
    shortcuts.place(view);
  }
  function visibility(){
    const top=dialogStack.findLast(dialog=>dialog.isConnected&&dialog.open),allowed=(!top||noteDetails.has(noteContext(top)))&&!document.querySelector('#job-agent[data-open=true][aria-modal=true],#app-sidebar.mobile-open');
    activeDialog=allowed?top??null:null;const host=activeDialog??document.body;
    if(root.parentElement!==host)host.append(root);
    root.hidden=!allowed;toolbar.hidden=!allowed;
    const pageSlot=document.getElementById('v3-note-entry')??document.getElementById('context-quick-actions');
    if(dock||pageSlot){
      if(pageSlot&&entry.parentElement!==pageSlot)pageSlot.append(entry);
      toolbar.hidden=!allowed||!activeDialog;
    }
    dialogEntry.hidden=!activeDialog;
    if(allowed&&!root.matches(':popover-open'))root.showPopover();else if(!allowed&&root.matches(':popover-open'))root.hidePopover();
    toolbar.classList.toggle('in-business-dialog',!!activeDialog);
    const footer=activeDialog?.querySelector('.drawer-footer,.pool-detail-footer');const header=activeDialog?.querySelector('.drawer-heading,.opportunity-dialog-heading');
    const poolDetail=activeDialog?.id==='opportunity-dialog';toolbar.classList.toggle('in-pool-detail',poolDetail);if(dialogEntry.parentElement!==toolbar)toolbar.prepend(dialogEntry);
    // Keep context tools in the dialog's own header flow; never overlay save actions.
    const toolHost=header??footer??root;if(toolbar.parentElement!==toolHost){if(header)header.insertBefore(toolbar,header.querySelector('.drawer-close,#opportunity-back'));else toolHost.append(toolbar);}
    toolbar.style.right=activeDialog?Math.max(12,innerWidth-activeDialog.getBoundingClientRect().right+12)+'px':'';
    toolbar.style.bottom=activeDialog?Math.max(12,innerHeight-activeDialog.getBoundingClientRect().bottom+12)+'px':'';
    entry.title='新建随心贴';
    for(const view of views.values()){
      view.element.hidden=isHidden(view.note.id)||!allowed||!sameOwner(noteOwner(view.note),owner());
      if(view.element.hidden){if(shortcuts.is(view))shortcuts.clear();view.menu.hide();view.palette?.hide();}else if(!view.resizing)position(view);
    }
    for(const comp of composers.values()){
      comp.restore.hidden=!hiddenNotes(comp.owner).length;
      if(comp.restore.hidden)comp.recovery.hide();
    }
    renderDock();placeComposers(allowed);
  }
  function dialogsChanged(){
    const open=[...document.querySelectorAll('dialog[open]')];for(let i=dialogStack.length-1;i>=0;i--)if(!open.includes(dialogStack[i]))dialogStack.splice(i,1);
    for(const dialog of open)if(!dialogStack.includes(dialog))dialogStack.push(dialog);visibility();
  }
  new MutationObserver(records=>{if(records.some(r=>r.type==='attributes'&&r.target.tagName==='DIALOG'||[...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===1&&(n.tagName==='DIALOG'||n.querySelector?.('dialog')))))dialogsChanged();}).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open','data-note-context','data-note-editor-context','data-note-object']});
  function paint(view,note){
    if(view.resizing){view.afterResize=note;return;}
    view.note=note;view.appearance={...defaults,...view.defaultPosition,...note.appearance};if(!view.dirty&&view.text.value!==note.text)view.text.value=note.text;view.fold.hidden=!(view.appearance.pinned||view.appearance.expanded);view.pin.setAttribute('aria-pressed',String(view.appearance.pinned));view.pin.textContent=view.appearance.pinned?'取消常驻':'常驻展开';
    const name=view.appearance.name||'随心贴';view.title.textContent=name;view.element.setAttribute('aria-label',name);view.more.setAttribute('aria-label',name+'，更多操作');
    const fixed=view.appearance.positionFixed;view.positionPin.textContent=fixed?'取消固定位置':'固定位置';view.positionPin.setAttribute('aria-pressed',String(fixed));view.element.style.cursor=view.appearance.positionFixed?'default':'move';view.bar.style.cursor=view.element.style.cursor;view.bar.setAttribute('aria-label',view.appearance.positionFixed?'便签位置已固定':'移动便签');
    svg(view.symbol,view.appearance.icon);view.toggle.setAttribute('aria-label','展开随心贴：'+(view.appearance.name||note.text.slice(0,24)));shortcuts.update(view);view.toggle.setAttribute('aria-expanded',String(!!(view.appearance.expanded||view.appearance.pinned)));position(view);
  }
  async function refresh(force=false){if(loading&&!force)return;const version=++refreshVersion;loading=true;try{const latest=await api();if(version!==refreshVersion)return;data=latest;data.save=body=>api('/edit',body);
    migrateVisibility(data.career.notes);
    for(const note of data.career.notes){let view=views.get(note.id);if(!view){view=create(note);views.set(note.id,view);}if(!view.dirty&&!view.pending&&!view.renaming)paint(view,note);}
    for(const [id,view]of views)if(!data.career.notes.some(n=>n.id===id)){if(view.dirty){view.message.textContent='这张便签已在其他窗口删除；当前未保存文字仍保留。';}else{if(shortcuts.is(view))shortcuts.clear();view.resizeObserver.disconnect();view.element.remove();views.delete(id);}}
    visibility();feedback.textContent='';
  }catch{if(version===refreshVersion)feedback.textContent='便签暂时无法读取';}finally{if(version===refreshVersion)loading=false;}}
  async function save(view,patch={},appearanceOnly=false){
    if(view.pending)return false;view.pending=true;view.toggle.disabled=true;view.element.setAttribute('aria-busy','true');view.message.textContent='';shortcuts.update(view);
    const appearance={...view.appearance,...patch};
    const input=view.dirty&&!appearanceOnly?{kind:'notes',operation:'save',id:view.note.id,expectedRevision:view.note.revision,text:view.text.value,appearance}:
      {kind:'notes',operation:'appearance',id:view.note.id,expectedRevision:view.note.revision,appearance:appearanceOnly?patch:appearance};
    const controls=[...view.element.querySelectorAll(appearanceOnly?'button':'input,textarea,select,button')].filter(control=>!control.classList.contains('note-quick-action')).map(control=>[control,control.disabled]);for(const [control]of controls)control.disabled=true;
    try{
      const result=await api('/edit',input);if(!appearanceOnly)view.dirty=false;view.appearance=appearance;if(!view.savingFrame)view.pending=false;
      // A successful durable write is authoritative even if the following GET fails.
      if(result.note){data.career.notes=data.career.notes.map(note=>note.id===result.note.id?result.note:note);paint(view,result.note);}
      await refresh(true);view.actions.hidden=!view.dirty||!shortcuts.is(view);view.message.textContent='';notify();return true;
    }catch(error){view.message.textContent=error.profileChanged?error.message:error.message==='career_revision_conflict'?'另一窗口已更新。请先保留当前文字，再重新载入。':!view.text.value.trim()?'未保存：请填写便签内容。':'未保存，输入仍保留，请重试。';return false;}
    finally{view.pending=false;for(const [control,disabled]of controls)control.disabled=disabled;view.toggle.disabled=false;view.element.removeAttribute('aria-busy');shortcuts.update(view);}
  }
  function activatePaper(element){
    const raise=()=>{if(element.style.zIndex!==String(topIndex))element.style.zIndex=String(++topIndex);};
    element.addEventListener('pointerdown',raise);
    element.addEventListener('focusin',raise);
  }
  function create(note){
    const element=node(root,'aside');element.className='floating-note';element.dataset.noteId=note.id;
    activatePaper(element);
    const bar=node(element,'div');bar.className='floating-note-handle';
    const toggle=button(bar,'',()=>{}),body=node(element,'div');toggle.className='secondary note-pattern-trigger';body.className='floating-note-body';
    const defaultPosition={x:1-(Math.floor(views.size/8)%3)*.06,y:.15+(views.size%8)*.08};
    const symbol=node(toggle,'span');
    const view={element,bar,toggle,symbol,body,note,defaultPosition,appearance:{...defaults,...defaultPosition,...note.appearance},dirty:false,pending:false};
    // Clamp when content grows, not at the next background refresh mid-click.
    view.resizeObserver=new ResizeObserver(()=>{if(!element.hidden&&!view.resizing)position(view);});view.resizeObserver.observe(element);
    view.title=node(toggle,'span','随心贴');view.title.className='note-paper-title';
    const more=button(bar,'',()=>{if(view.panel.matches(':popover-open'))closeMenu();else openMenu();});view.more=more;more.setAttribute('aria-haspopup','menu');more.className='secondary note-more';more.setAttribute('aria-label','更多操作');more.title='更多操作';more.innerHTML='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>';
    const panel=node(element,'div');panel.className='note-paper-menu';view.panel=panel;panel.classList.add('ui-menu');view.menu=anchoredPopover(element,panel,{width:150,above:false});
    element.tabIndex=0;panel.setAttribute('role','menu');more.setAttribute('aria-controls',panel.id);
    panel.addEventListener('toggle',()=>{more.setAttribute('aria-expanded',String(panel.matches(':popover-open')));shortcuts.update(view);});
    const expanded=()=>view.appearance.expanded||view.appearance.pinned;
    const returnFocus=()=>{if(element.hidden||!element.isConnected)return;(expanded()?view.text:more).focus({preventScroll:true});};
    const stillHere=()=>shortcuts.is(view)||element.contains(document.activeElement);
    const closeMenu=()=>{view.menu.hide();returnFocus();};
    const openMenu=(compact=false)=>{if(view.pending||view.renaming||!element.isConnected||element.hidden)return;panel.classList.toggle('from-shortcuts',compact);view.menu.show();const first=[...panel.querySelectorAll('button')].find(b=>!b.disabled&&b.checkVisibility());first?.focus({preventScroll:true});};
    view.openMenu=openMenu;
    const editor=node(element,'form');editor.className='note-rename';editor.hidden=true;view.editor=editor;
    const nameInput=node(editor,'input');nameInput.setAttribute('aria-label','便签名称');nameInput.maxLength=160;nameInput.required=true;
    const done=()=>{const restore=stillHere();view.renaming=false;view.sideRename=false;editor.hidden=true;element.append(editor);element.classList.remove('renaming');shortcuts.update(view);position(view);if(restore)returnFocus();};
    view.startRename=(side=false)=>{if(view.pending)return;closeMenu();view.renaming=true;view.sideRename=side;editor.hidden=false;element.classList.toggle('renaming',!side);nameInput.value=view.appearance.name||'随心贴';nameInput.setCustomValidity('');accept.disabled=false;shortcuts.update(view);position(view);nameInput.focus({preventScroll:true});nameInput.select();};
    const rename=button(panel,'重命名',()=>view.startRename());rename.dataset.quick='rename';
    const accept=node(editor,'button','✓');accept.type='submit';accept.setAttribute('aria-label','保存名称');
    const cancelName=button(editor,'×',done);cancelName.setAttribute('aria-label','取消改名');
    let composing=false;
    nameInput.addEventListener('compositionstart',()=>{composing=true});
    nameInput.addEventListener('compositionend',()=>{composing=false});
    nameInput.oninput=()=>{nameInput.setCustomValidity('');accept.disabled=!nameInput.value.trim()};
    nameInput.onkeydown=e=>{if(e.isComposing||e.keyCode===229||composing)return;if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(!nameInput.readOnly)done();}};
    editor.onsubmit=async event=>{
      event.preventDefault();
      const name=nameInput.value.trim();
      if(composing||nameInput.readOnly||view.pending||!name)return;
      if(name===(view.appearance.name||'随心贴')){done();return;}
      nameInput.readOnly=true;
      try {
        if(await save(view,{name},true))done();
        else if(view.element.isConnected&&view.renaming&&(!view.sideRename||shortcuts.is(view))){
          showResultToast(view.message.textContent,{error:true,persistent:false,trigger:nameInput});
          nameInput.focus({preventScroll:true});
        }
      } finally {nameInput.readOnly=false;}
    };
    const pin=button(panel,'常驻展开',async()=>{closeMenu();if(await save(view,{pinned:!view.appearance.pinned,expanded:true},true)&&stillHere())returnFocus();});view.pin=pin;pin.className='note-pin';pin.dataset.quick='pin';
    const fold=button(panel,'收起便签',async()=>{closeMenu();if(await save(view,{expanded:false,pinned:false})){visibility();if(stillHere())view.toggle.focus({preventScroll:true});}});view.fold=fold;fold.className='note-fold';fold.dataset.quick='fold';
    button(panel,'更换便签图案',()=>{closeMenu();changeIcon();});
    button(panel,'隐藏便签',()=>{closeMenu();setHidden(view.note.id,true);(activeDialog?dialogEntry:entry).focus({preventScroll:true});});
    view.positionPin=button(panel,'固定位置',()=>{closeMenu();void save(view,{positionFixed:!view.appearance.positionFixed},true);});
    panel.addEventListener('keydown',event=>{if(event.key==='Escape'){event.stopPropagation();event.preventDefault();const side=panel.classList.contains('from-shortcuts')&&shortcuts.is(view);closeMenu();if(side)shortcuts.focusMore();}});
    const label=node(body,'label'),text=node(label,'textarea');text.setAttribute('aria-label','便签内容');text.rows=1;text.maxLength=10000;view.text=text;
    const message=node(body,'p');message.role='status';message.className='note-feedback';view.message=message;
    const actions=node(body,'div');actions.className='actions note-edit-actions';view.actions=actions;actions.hidden=true;
    button(actions,'取消',async()=>{if(view.dirty&&!await confirmAction('放弃尚未保存的便签修改？',{copyId:"P027"}))return;view.text.value=view.note.text;view.dirty=false;if(await save(view,{expanded:false,pinned:false}))visibility();});
    button(actions,'保存',()=>save(view));
    button(panel,'转为待办',()=>{closeMenu();void convert(view);});const remove=button(panel,'删除便签',async()=>{closeMenu();if(view.pending||!await confirmAction('删除便签？已有待办会保留。',{copyId:"P028"}))return;try{await api('/edit',{kind:'notes',operation:'delete',id:view.note.id,expectedRevision:view.note.revision});view.dirty=false;if(shortcuts.is(view))shortcuts.clear();view.resizeObserver.disconnect();element.remove();views.delete(view.note.id);localStorage.removeItem(hiddenKey(view.note.id));await refresh(true);notify();}catch{message.textContent='删除未完成，请重试。';}});
    remove.className='danger';
    const restorePaper=()=>{if(view.afterResize){const latest=view.afterResize;view.afterResize=null;paint(view,latest);}position(view);};
    resizePaper(view,async patch=>{
      // Apply the latest released frame immediately. Serialize writes so each uses the
      // revision returned by the previous one, even when the next drag finishes first.
      view.displayFrame=patch;
      view.queuedFrame=patch;
      if(view.afterResize){paint(view,view.afterResize);view.afterResize=null;}
      if(view.savingFrame)return;
      view.savingFrame=true;
      try{
        while(view.queuedFrame){
          const frame=view.queuedFrame;view.queuedFrame=null;
          await save(view,frame,true);
        }
      }finally{
        view.savingFrame=false;view.displayFrame=null;position(view);
      }
    },restorePaper,50);
    text.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.key==='Enter'&&view.dirty&&!view.pending){event.preventDefault();void save(view).then(ok=>{if(ok)text.focus({preventScroll:true});});}});
    text.addEventListener('input',()=>{view.dirty=text.value!==view.note.text;actions.hidden=!view.dirty;message.textContent='';shortcuts.select(view);position(view);});
    const changeIcon=()=>{
      view.palette??=noteIconPalette(element,element,view.appearance.icon,icon=>save(view,{icon},true));
      view.palette.toggle(view.appearance.icon);
    };
    let drag=null,moved=false;
    toggle.onclick=async event=>{if(moved&&event.detail){moved=false;return;}if(view.appearance.expanded||view.appearance.pinned){changeIcon();return;}if(await save(view,{expanded:true})&&stillHere())view.text.focus({preventScroll:true});};
    element.addEventListener('keydown',event=>{if(view.appearance.positionFixed||event.target!==element||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;event.preventDefault();const step=event.shiftKey ? .1 : .025;save(view,{x:Math.max(0,Math.min(1,view.appearance.x+(event.key==='ArrowLeft'?-step:event.key==='ArrowRight'?step:0))),y:Math.max(0,Math.min(1,view.appearance.y+(event.key==='ArrowUp'?-step:event.key==='ArrowDown'?step:0)))});});
    element.addEventListener('pointerdown',event=>{
      if(event.button!==0||drag)return;
      moved=false;
      const control=event.target.closest('button'),collapsed=!view.appearance.expanded&&!view.appearance.pinned;
      if(view.pending||view.renaming||view.appearance.positionFixed||event.target.closest('textarea,input,.ui-popover,.note-shortcuts,.note-resize-edge,label')||control&&!(control===toggle&&collapsed))return;
      const r=element.getBoundingClientRect();drag={x:event.clientX,y:event.clientY,left:r.left,top:r.top,appearance:{...view.appearance}};
      // Keep the first move even when the pointer starts on a narrow paper margin.
      event.target.setPointerCapture(event.pointerId);
    });
    element.addEventListener('pointermove',event=>{if(!drag)return;const dx=event.clientX-drag.x,dy=event.clientY-drag.y;if(!moved&&Math.hypot(dx,dy)<6)return;if(!moved)element.setPointerCapture(event.pointerId);moved=true;const area=bounds();view.appearance={...view.appearance,x:Math.max(0,Math.min(1,(drag.left-area.left+dx)/area.width)),y:Math.max(0,Math.min(1,(drag.top-area.top+dy)/area.height))};position(view);});
    element.addEventListener('pointerup',()=>{if(!drag)return;const old=drag;drag=null;if(moved)save(view,{x:view.appearance.x,y:view.appearance.y},true).then(ok=>{if(!ok){view.appearance=old.appearance;position(view);}});});
    element.addEventListener('pointerleave',()=>{if(!moved)drag=null;});
    element.addEventListener('pointercancel',()=>{if(drag){view.appearance=drag.appearance;drag=null;moved=false;position(view);}});
    for(const b of panel.querySelectorAll('button'))b.setAttribute('role','menuitem');
    panel.addEventListener('keydown',e=>{
      const steps=['ArrowDown','ArrowUp','Home','End'];if(!steps.includes(e.key))return;
      const items=[...panel.querySelectorAll('button')].filter(b=>!b.hidden&&!b.disabled&&b.checkVisibility());
      if(!items.length)return;e.preventDefault();const i=items.indexOf(document.activeElement);
      items[e.key==='Home'?0:e.key==='End'?items.length-1:(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus();
    });
    element.addEventListener('contextmenu',e=>{if(view.renaming||panel.contains(e.target))return;e.preventDefault();openMenu();});
    element.addEventListener('keydown',e=>{
      if(e.isComposing||e.keyCode===229||view.renaming||e.target.closest('[popover]')!==root)return;
      if(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10'||e.target===more&&e.key==='ArrowDown'){e.preventDefault();openMenu();}
      else if(((e.key==='Enter'||e.key===' ')&&e.target===element)||(e.key==='Tab'&&!e.shiftKey&&e.target===text)){e.preventDefault();shortcuts.select(view);shortcuts.focusFirst();}
      else if(e.key==='Escape'&&shortcuts.is(view)){e.preventDefault();e.stopPropagation();shortcuts.exit();}
      else if(e.key==='Escape'&&expanded()&&!view.dirty){e.preventDefault();e.stopPropagation();fold.click();}
    });
    let touch=null,hold,ignoreClickUntil=0;
    const cancelHold=()=>{clearTimeout(hold);touch=null;};
    element.addEventListener('pointerdown',e=>{
      if(e.pointerType!=='touch'||view.renaming||e.target.closest('button:not(.note-pattern-trigger),[data-edge],.ui-popover'))return;
      cancelHold();touch=[e.clientX,e.clientY];hold=setTimeout(()=>{
        drag=null;ignoreClickUntil=performance.now()+850;openMenu();
        // Keep this same finger's release inside the newly opened native popover.
        if(panel.matches(':popover-open'))panel.setPointerCapture(e.pointerId);
      },550);
    });
    element.addEventListener('pointermove',e=>{if(touch&&Math.hypot(e.clientX-touch[0],e.clientY-touch[1])>8)cancelHold();});
    for(const type of ['pointerup','pointercancel'])element.addEventListener(type,cancelHold);
    element.addEventListener('click',e=>{if(!panel.contains(e.target)&&performance.now()<ignoreClickUntil){e.preventDefault();e.stopImmediatePropagation();}},true);
    element.addEventListener('click',e=>{if(!moved&&!view.suppressResizeClick&&!view.renaming&&(e.target===toggle||toggle.contains(e.target)||!e.target.closest('button,form,[data-edge],.ui-popover,.note-shortcuts')))shortcuts.select(view);else if(view.sideRename&&!shortcuts.is(view)&&!view.pending)shortcuts.select(view);});
    return view;
  }
  function placeComposers(allowed=true){
    for(const comp of composers.values()){
      const visible=allowed&&!comp.concealed&&sameOwner(comp.owner,owner());comp.element.hidden=!visible;
      if(!visible){comp.recovery.hide();comp.palette.hide();}
      if(comp.element.parentElement!==root)root.append(comp.element);
      comp.element.classList.remove('note-composer-docked');
      if(!visible||comp.resizing)continue;
      const area=bounds(),origin=root.getBoundingClientRect(),width=Math.min(comp.frame?.width??272,area.width);
      comp.element.classList.toggle('note-sized',!!comp.frame);
      comp.element.style.height=comp.frame?Math.min(comp.frame.height,area.height)+'px':'';
      comp.element.style.width=width+'px';comp.element.style.maxHeight='min('+area.height+'px, calc(100dvh - 76px))';
      const anchor=comp.anchor.getBoundingClientRect(),height=Math.min(comp.element.offsetHeight,area.height);
      const preferredLeft=comp.frame?area.left+comp.frame.x*area.width:anchor.right-width;
      const left=Math.max(area.left,Math.min(area.left+area.width-width,preferredLeft));
      const below=anchor.bottom+8,preferred=below+height<=area.top+area.height?below:anchor.top-height-8;
      const preferredTop=comp.frame?area.top+comp.frame.y*area.height:preferred;
      const top=Math.max(area.top,Math.min(area.top+area.height-height,preferredTop));
      // CSS clamps immediately when the viewport changes, before the next
      // resize event can remeasure the owner and anchor.
      comp.element.style.left='clamp(12px, '+(left-origin.left)+'px, calc(100vw - '+width+'px - 12px))';
      comp.element.style.top='clamp(12px, '+(top-origin.top)+'px, calc(100dvh - min('+height+'px, calc(100dvh - 76px)) - 12px))';
    }
    document.body.classList.remove('note-composing-in-rail');
  }
  const hiddenNotes=scope=>(data?.career.notes??[]).filter(note=>sameOwner(noteOwner(note),scope)&&isHidden(note.id));
  function addRecovery(comp,controls){
    const panel=node(comp.element,'div');panel.className='note-paper-menu note-recovery-list';
    const trigger=button(controls,'显示便签',()=>{
      if(panel.matches(':popover-open')){comp.recovery.hide();return;}
      panel.replaceChildren();
      for(const note of hiddenNotes(comp.owner)){
        const choice=button(panel,note.appearance?.name||note.text,()=>{
          comp.recovery.hide();const view=views.get(note.id);if(!view||!sameOwner(noteOwner(view.note),comp.owner))return;
          setHidden(note.id,false);
          if(!comp.dirty)comp.close();
          (view.appearance.expanded||view.appearance.pinned?view.text:view.toggle).focus({preventScroll:true});
        });choice.title=note.text;
      }
      if(panel.childElementCount){comp.recovery.show();panel.firstElementChild.focus({preventScroll:true});}
    });
    trigger.className='secondary note-recover';comp.restore=trigger;comp.recovery=anchoredPopover(trigger,panel,{width:210,menu:true});
  }
  async function compose(){
    dialogsChanged();
    const createdOwner=owner(),key=JSON.stringify(createdOwner),existing=composers.get(key);if(existing){existing.concealed=false;visibility();existing.text.focus({preventScroll:true});return;}if(openingComposers.has(key))return;openingComposers.add(key);
    entry.disabled=true;
    try{
      const active=current(),contextKey=active.jobOpportunityId?'o:'+active.jobOpportunityId:active.workspaceId?'w:'+active.workspaceId:'';data=await api('/notes?compact=1&jobKey='+encodeURIComponent(contextKey));
      const element=node(null,'section');element.className='career-quick-note note-composer';element.setAttribute('aria-label','新建随心贴');element.setAttribute('role','region');
      activatePaper(element);
      const heading=node(element,'header');node(heading,'h2','新建随心贴');
      const form=node(element,'form'),scope=node(form,'p',createdOwner.dialog?'归属：当前弹窗':'归属：当前页面');scope.className='note-composer-owner';
      const label=node(form,'label');label.className='note-composer-content';const caption=node(label,'span','内容');caption.className='note-composer-caption';const text=node(label,'textarea');text.placeholder='写下线索、想法或下一步…';text.required=true;text.maxLength=10000;text.rows=2;text.setAttribute('aria-label','内容');
      const pattern=button(heading,'',()=>palette.toggle(icon.value));heading.prepend(pattern);pattern.className='secondary note-pattern-trigger';pattern.setAttribute('aria-label','更换便签图案');svg(pattern,'leaf');
      const palette=noteIconPalette(element,pattern,'leaf',value=>{svg(pattern,value);form.dispatchEvent(new Event('input'));}),icon=palette.picker;
      const context=active,selected=data.noteJobs.find(j=>j.key==='o:'+context.jobOpportunityId||j.key==='w:'+context.workspaceId);
      const job={value:selected?.key??''};
      const checks=node(form,'div');checks.className='note-composer-checks';
      const check=label=>{const l=node(checks,'label',label),input=document.createElement('input');input.type='checkbox';input.setAttribute('role','switch');l.prepend(input);return input;};
      const fixed=check('固定位置'),pinned=check('常驻展开');checks.hidden=true;
      for(const [input,label,path]of [[fixed,'固定位置','M8 3h8l-2 7 4 4v2h-5v6h-2v-6H6v-2l4-4-2-7Z'],[pinned,'常驻展开','M7 4h10v16l-5-3-5 3Z']]){const toggle=button(heading,'',()=>{input.checked=!input.checked;input.dispatchEvent(new Event('input',{bubbles:true}));toggle.setAttribute('aria-pressed',String(input.checked));});toggle.className='secondary';toggle.setAttribute('aria-label',label);toggle.title=label;toggle.setAttribute('aria-pressed','false');toggle.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><path d="'+path+'"/></svg>';}
      const status=node(form,'p');status.role='status';watchActionFeedback(status);const actions=node(form,'div');actions.className='actions';const saveButton=node(actions,'button','保存随心贴');saveButton.type='submit';
      const comp={element,text,palette,owner:createdOwner,dirty:false,pending:false,anchor:activeDialog?dialogEntry:entry};composers.set(key,comp);resizePaper(comp,frame=>{comp.frame=frame;placeComposers();},()=>placeComposers());form.addEventListener('input',()=>{comp.dirty=!!text.value||icon.value!=='leaf'||fixed.checked||pinned.checked;});
      const discard=()=>{composers.delete(key);removeFloatingSurface(element);placeComposers();comp.anchor.focus({preventScroll:true});};
      let unconfirmed,created;
      comp.save=async()=>{
        if(comp.pending||!form.reportValidity())return false;
        comp.pending=true;status.textContent='保存中…';
        const controls=[...element.querySelectorAll('button,input,textarea,select')];for(const c of controls)c.disabled=true;
        try{
          const index=data.career.notes.filter(n=>sameOwner(noteOwner(n),createdOwner)).length;
          const draft={text:text.value,jobKey:job.value||null,appearance:{...defaults,owner:createdOwner,icon:icon.value,positionFixed:fixed.checked,pinned:pinned.checked,expanded:pinned.checked,x:1-(Math.floor(index/8)%3)*.06,y:Math.min(.85,.15+(index%8)*.08),...comp.frame}};
          // A lost reply may already have created a note. Resolve that exact
          // mutation before updating it with a newer edit.
          const write=async input=>{
            unconfirmed=input;
            const result=await api('/edit',input,AbortSignal.timeout(5000));
            created=result.note;unconfirmed=null;
          };
          if(unconfirmed)await write(unconfirmed);
          if(!created||created.text!==draft.text.trim()||['icon','pinned','positionFixed'].some(k=>created.appearance[k]!==draft.appearance[k])){
            await write({kind:'notes',operation:'save',...draft,...(created?{id:created.id,expectedRevision:created.revision}:{}),mutationId:crypto.randomUUID()});
          }
          discard();void refresh(true);notify();return true;
        }catch(error){
          if(error.message==='invalid_career_input')unconfirmed=null;
          status.textContent=error.profileChanged?error.message:unconfirmed?'暂未确认保存，输入仍在。请重试或关闭。':'未保存，请检查输入后重试。';
          return false;
        }finally{comp.pending=false;for(const c of controls)c.disabled=false;}
      };
      comp.close=async()=>{
        if(comp.pending||comp.closing)return;
        if(!comp.dirty){discard();return;}
        comp.closing=true;
        try{
          const choice=await chooseAction({title:'保留这张随心贴？',message:unconfirmed?'先前的请求可能已送达。放弃只会清除本地输入。':'放弃后，本次输入将无法恢复。',actions:[
            {label:'继续编辑',value:'edit'},{label:'保存随心贴',value:'save',primary:true},{label:'放弃并关闭',value:'discard',danger:true}
          ]});
          if(choice==='discard')discard();
          else if(choice!=='save'||!await comp.save())text.focus({preventScroll:true});
        }finally{comp.closing=false;}
      };
      const visibilityButton=button(heading,'',()=>{comp.concealed=true;visibility();comp.anchor.focus({preventScroll:true});});visibilityButton.className='secondary note-visibility-toggle';hideIcon(visibilityButton);
      addRecovery(comp,actions);
      const close=button(heading,'×',comp.close);close.className='secondary note-composer-close';closeIcon(close,'关闭便签编辑');const cancel=button(actions,'取消',comp.close);cancel.className='secondary';actions.insertBefore(cancel,saveButton);
      form.onsubmit=event=>{event.preventDefault();void comp.save();};visibility();enterFloatingSurface(element);text.focus({preventScroll:true});
      if(element.checkVisibility({checkVisibilityCSS:true}))document.dispatchEvent(new Event('workbench-floating-open'));
    }catch{feedback.textContent='暂时无法新建便签，请重试。';}finally{openingComposers.delete(key);entry.disabled=false;}
  }
  document.addEventListener('keydown',event=>{if(event.key!=='Escape'||root.querySelector('[popover]:popover-open'))return;const comp=composers.get(JSON.stringify(owner()));const top=dialogStack.at(-1);if(comp&&!comp.closing&&!event.isComposing&&!comp.element.hidden&&(!top||noteContext(top))){event.preventDefault();event.stopPropagation();void comp.close();}},true);
  async function convert(view){
    // No calendar editor is needed just to paint the note entry on every page.
    let scheduleForm;
    try{({scheduleForm}=await import('/calendar-client.mjs'));}
    catch{view.message.textContent='暂时无法打开待办，请重试。';return;}
    if(!view.element.isConnected)return;
    if(view.dirty&&!await save(view))return;const existing=data.career.todos.find(t=>t.sourceNoteId===view.note.id);if(existing){view.message.textContent='已关联待办，可到日历查看。';return;}
    const panel=document.createElement('section');let pending=false;
    const drawer=createDrawer('便签转为待办',()=>{},null,{unsavedCopyId:"P109",centered:true,saveOnClose:false,canClose:()=>!pending});drawer.dialog.classList.add('suite-schedule-editor');
    const state={...data,profileKey,save:async body=>{await api('/edit',{kind:'notes',operation:'to_todo',id:view.note.id,expectedRevision:view.note.revision,title:body.title,dueAt:body.dueAt,type:body.type,jobKey:body.jobKey,note:body.note});drawer.close();await refresh(true);notify();}};
    const result=node(panel,'p');result.role='alert';
    const form=scheduleForm(panel,state,async work=>{if(pending)return;pending=true;const submit=form.querySelector('button[type=submit]');submit.disabled=true;result.textContent='';try{await work();}catch{result.textContent='待办未保存，填写内容仍保留，请重试。';}finally{pending=false;submit.disabled=false;}},{jobKey:view.note.jobOpportunityId?'o:'+view.note.jobOpportunityId:view.note.workspaceId?'w:'+view.note.workspaceId:''});const raw=view.note.text.trim();const firstLine=raw.split(/\r?\n/,1)[0];const title=firstLine.slice(0,100);form.querySelector('input[type=text]').value=title;form.querySelector('textarea').value=raw.slice(title.length).replace(/^(?:\r\n|\n)/,'');form.querySelector('textarea').maxLength=10000;
    drawer.open(panel);drawerFormAction(drawer,form,form.querySelector('button[type=submit]'));drawer.dialog.addEventListener('close',()=>removeSurface(drawer.dialog),{once:true});
  }
  document.addEventListener('career-job-selected',event=>{selectedJob=event.detail;visibility();});document.addEventListener('career-data-changed',()=>refresh());
  document.addEventListener('workbench-note-context',visibility);
  document.addEventListener('context-rail-layout',visibility);
  document.addEventListener('pool-agent-layout',visibility);
  document.addEventListener('workbench-navigation-toggle',visibility);
  addEventListener('storage',event=>{if(event.key===null||event.key.startsWith('career-note-hidden:'))visibility();});
  addEventListener('focus',()=>refresh());addEventListener('hashchange',()=>{selectedJob=null;visibility();});addEventListener('resize',()=>visibility());
  document.addEventListener('scroll',()=>placeComposers(),{capture:true,passive:true});
  for(const event of ['animationend','transitionend'])document.addEventListener(event,e=>{if(e.target===activeDialog||e.target.classList?.contains('pool-detail-surface'))visibility();},true);
  let timer;function startPolling(){clearInterval(timer);timer=setInterval(()=>{if(!document.hidden)refresh();},5000);}startPolling();addEventListener('pagehide',()=>{clearInterval(timer);channel?.close();});
  addEventListener('pageshow',event=>{if(event.persisted){connectChannel();startPolling();dialogsChanged();refresh(true);}});
  addEventListener('beforeunload',event=>{if([...views.values()].some(view=>view.dirty)||[...composers.values()].some(comp=>comp.dirty)){event.preventDefault();event.returnValue='';}});
  dialogsChanged();afterPrimaryRead(()=>{if(!refreshVersion)void refresh();});
}


const glyphs = {
  rename: '<path d="m4 16-1 5 5-1L20 8l-4-4z M13 7l4 4"/>',
  pin: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  fold: '<path d="M5 9l7 7 7-7M5 4h14"/>',
  expand: '<path d="m5 16 7-7 7 7M5 20h14"/>',
  more: '<g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></g>'
};
function icon(key) {
  return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.65">'+glyphs[key]+'</svg>';
}
const clamp = (v,min,max) => Math.max(min,Math.min(max,v));

// A selection has one toolbar. It lives in the owning note for keyboard/modal scope,
// but the native top layer keeps it out of the paper's layout and clipping.
function noteShortcuts(bounds) {
  let active=null;
  const rail=document.createElement('div'),grid=document.createElement('div'),tip=document.createElement('span');
  rail.className='note-shortcuts';rail.popover='manual';rail.setAttribute('role','toolbar');
  rail.setAttribute('aria-label','便签快捷操作');
  grid.className='note-shortcut-grid';tip.className='note-shortcut-tip';tip.hidden=true;
  rail.append(grid,tip);
  const controls={};
  let menuOpenAtPress=null;
  for(const [key,label] of Object.entries({rename:'重命名',pin:'常驻展开',fold:'收起便签',more:'更多'})){
    const b=document.createElement('button');b.type='button';b.className='note-quick-action';b.dataset.action=key;
    b.innerHTML=icon(key);b.setAttribute('aria-label',label);grid.append(b);controls[key]=b;
    if(key==='more')b.addEventListener('pointerdown',()=>{
      // Light-dismiss can close the auto popover before this button receives click.
      menuOpenAtPress=active?.panel.matches(':popover-open')?active:null;
    });
    b.onclick=event=>{const v=active;if(!v||v.pending||v.renaming)return;tip.hidden=true;
      if(key==='rename')v.startRename(true);
      if(key==='pin')v.pin.click();
      if(key==='fold')(v.appearance.expanded||v.appearance.pinned?v.fold:v.toggle).click();
      if(key==='more'){
        const closing=(event.detail>0&&menuOpenAtPress===v)||v.panel.matches(':popover-open');
        menuOpenAtPress=null;
        if(closing)v.menu.hide();else v.openMenu(true);
      }
    };
    const hint=()=>{if(active?.renaming||active?.panel.matches(':popover-open'))return;tip.textContent=b.getAttribute('aria-label');tip.hidden=false;
      const r=b.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;
      tip.style.left=clamp(r.left+(r.width-w)/2,4,innerWidth-w-4)+'px';
      tip.style.top=(r.top>=h+8?r.top-h-5:r.bottom+5)+'px';};
    b.addEventListener('pointerenter',hint);b.addEventListener('pointerleave',()=>tip.hidden=true);
    b.addEventListener('focus',()=>{if(b.matches(':focus-visible'))hint()});b.addEventListener('blur',()=>tip.hidden=true);
  }
  controls.more.setAttribute('aria-haspopup','menu');

  function place(v) {
    if(active!==v||!rail.matches(':popover-open'))return;
    const r=v.element.getBoundingClientRect(),area=bounds(),gap=8;
    const viewport={left:4,top:4,right:innerWidth-4,bottom:innerHeight-4};
    const candidates=[{left:area.left,top:area.top,right:area.left+area.width,bottom:area.top+area.height},viewport];
    let best=null;
    for(const box of candidates){
      for(const row of [false,true]){
        rail.classList.toggle('horizontal',row);
        const w=rail.offsetWidth,h=rail.offsetHeight;
        const x=clamp(r.left+(r.width-w)/2,box.left,box.right-w),y=clamp(r.top+(r.height-h)/2,box.top,box.bottom-h);
        const options=row?[[x,r.top-h-gap],[x,r.bottom+gap]]:[[r.right+gap,y],[r.left-w-gap,y]];
        for(const [left,top] of options){
          if(left>=box.left&&top>=box.top&&left+w<=box.right&&top+h<=box.bottom){best={left,top,row};break;}
        }
        if(best)break;
      }
      if(best)break;
    }
    // Extremely short viewports can leave only the strip above the paper.
    if(!best)best={left:clamp(r.left,4,innerWidth-rail.offsetWidth-4),top:Math.max(0,r.top-rail.offsetHeight-2),row:true};
    rail.classList.toggle('horizontal',best.row);
    rail.style.left=best.left+'px';rail.style.top=best.top+'px';
  }
  function update(v){
    if(active!==v)return;
    for(const b of Object.values(controls))b.disabled=!!v.pending;
    const expanded=!!(v.appearance.expanded||v.appearance.pinned);
    const foldName=expanded?'收起便签':'展开便签';
    if(controls.fold.getAttribute('aria-label')!==foldName){controls.fold.innerHTML=icon(expanded?'fold':'expand');controls.fold.setAttribute('aria-label',foldName);}
    controls.pin.setAttribute('aria-pressed',String(!!v.appearance.pinned));
    controls.pin.setAttribute('aria-label',v.appearance.pinned?'取消常驻':'常驻展开');
    controls.more.setAttribute('aria-controls',v.panel.id);
    controls.more.setAttribute('aria-expanded',String(v.panel.matches(':popover-open')));
    grid.hidden=!!v.sideRename;
    if(v.sideRename&&v.editor.parentElement!==rail)rail.append(v.editor);
    v.actions.hidden=!v.dirty||!!v.sideRename;
    place(v);
  }
  function clear(){
    if(!active)return;
    const v=active;active=null;menuOpenAtPress=null;tip.hidden=true;v.menu.hide();
    // Put controls back before moving the toolbar to another note.
    if(v.editor.parentElement===rail){v.editor.hidden=true;v.element.append(v.editor);}
    v.actions.hidden=true;
    v.body.append(v.actions);
    if(rail.matches(':popover-open'))rail.hidePopover();
    rail.remove();v.element.classList.remove('note-selected');
  }
  function select(v){
    if(v.element.hidden||!v.element.isConnected)return;
    if(active!==v){
      clear();active=v;v.element.classList.add('note-selected');v.element.append(rail);
      rail.insertBefore(v.actions,tip);if(v.sideRename)v.editor.hidden=false;
      rail.showPopover();update(v);enterFloatingSurface(rail);
    }else update(v);
  }
  function exit(){
    if(!active)return;
    const v=active,returnToNote=rail.contains(document.activeElement);
    clear();if(returnToNote)(v.appearance.expanded||v.appearance.pinned?v.text:v.toggle).focus({preventScroll:true});
  }
  rail.addEventListener('keydown',e=>{
    if(active?.renaming||e.isComposing)return;
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();exit();return;}
    const items=[...rail.querySelectorAll('button')].filter(b=>!b.disabled&&b.checkVisibility()),i=items.indexOf(e.target);
    if(i<0)return;
    if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key)){
      e.preventDefault();const delta=['ArrowLeft','ArrowUp'].includes(e.key)?-1:1;
      items[e.key==='Home'?0:e.key==='End'?items.length-1:(i+items.length+delta)%items.length].focus();
    }
  });
  const dismissOutside=e=>{if(active&&!active.element.contains(e.target))clear();};
  document.addEventListener('pointerdown',dismissOutside,true);
  document.addEventListener('focusin',dismissOutside);
  return {select,clear,place,update,exit,is:v=>active===v,focusMore:()=>controls.more.focus({preventScroll:true}),
    focusFirst:()=>controls.rename.focus({preventScroll:true})};
}
