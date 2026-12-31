import {noteDefaults as defaults,notePosition,NOTE_TEXT_LIMIT,NOTE_NAME_LIMIT,noteShortcuts,clamp,noteComposer,noteWriter,noteDraftSession,noteIconPalette,noteSymbol} from './appearance-page.mjs';
import {checkedProfileKey} from './request-json.mjs';
import {afterPrimaryRead} from './read-state.mjs';
import {watchActionFeedback} from './action-feedback.mjs';
import {enterFloatingSurface,removeFloatingSurface,afterSurfaceExit,removeSurface} from './surface-motion.mjs';
import {chooseAction,confirmAction,closeIcon,anchoredPopover,showResultToast} from './ui-surfaces.mjs';
import {createDrawer,drawerFormAction} from './workbench-drawer.mjs';
const node=(p,tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;p?.append(e);return e;};
const button=(p,text,run)=>{const b=node(p,'button',text);b.type='button';b.onclick=run;return b;};
const select=(p,label,options,value)=>{const l=node(p,'label',label),s=node(l,'select');s.setAttribute('aria-label',label);for(const [key,name]of options)s.append(new Option(name,key));s.value=value;return s;};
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
    const name=view.appearance.name||'随心贴';if(view.title.textContent!==name)view.title.textContent=name;view.element.setAttribute('aria-label',name);view.more.setAttribute('aria-label',name+'，更多操作');
    const fixed=view.appearance.positionFixed;view.positionPin.textContent=fixed?'取消固定位置':'固定位置';view.positionPin.setAttribute('aria-pressed',String(fixed));view.element.style.cursor=view.appearance.positionFixed?'default':'move';view.bar.style.cursor=view.element.style.cursor;view.bar.setAttribute('aria-label',view.appearance.positionFixed?'便签位置已固定':'移动便签');
    noteSymbol(view.symbol,view.appearance.icon);view.toggle.setAttribute('aria-label','展开随心贴：'+(view.appearance.name||note.text.slice(0,24)));shortcuts.update(view);view.toggle.setAttribute('aria-expanded',String(!!(view.appearance.expanded||view.appearance.pinned)));position(view);
  }
  function showPaper(note){
    let view=views.get(note.id);
    if(!view){view=create(note);views.set(note.id,view);}
    if(!view.dirty&&!view.pending&&!view.renaming)paint(view,note);
  }
  async function refresh(force=false){if(loading&&!force)return;const version=++refreshVersion;loading=true;try{const latest=await api();if(version!==refreshVersion)return;data=latest;data.save=body=>api('/edit',body);
    migrateVisibility(data.career.notes);
    for(const note of data.career.notes)showPaper(note);
    for(const [id,view]of views)if(!data.career.notes.some(n=>n.id===id)){if(view.dirty){view.message.textContent='这张便签已删除。未保存的文字仍可复制。';}else{if(shortcuts.is(view))shortcuts.clear();view.resizeObserver.disconnect();view.palette?.dispose();view.element.remove();views.delete(id);}}
    visibility();feedback.textContent='';
  }catch{if(version===refreshVersion)feedback.textContent='便签暂时无法读取';}finally{if(version===refreshVersion)loading=false;}}
  const save=noteWriter({
    api,shortcuts,refresh,notify,
    async reviewConflict(view){
      const {id,revision}=view.note;
      const response=await api();
      const latest=response.career.notes.find(note=>note.id===id);
      const active=()=>views.get(id)===view&&view.element.isConnected&&view.note.revision===revision;
      if(!active())return;
      checkedProfileKey(profileKey);
      if(!latest){
        view.message.textContent='这张便签已删除。请把未保存的文字复制到新便签。';
        return;
      }
      if(latest.revision<=revision){view.message.textContent='便签未保存，文字还在。请重试。';return;}
      const before=view.appearance,updated={...defaults,...latest.appearance};
      const icons={triangle:'三角',leaf:'叶子',star:'星星',heart:'爱心',bookmark:'书签'};
      const frame=a=>[a.width,a.height].map(n=>n?Math.round(n):'自动').join(' × ');
      const position=a=>[a.x,a.y].map(n=>Math.round(n*100)+'%').join('，');
      const review=await chooseAction({
        title:'核对随心贴的更改',
        revision:{name:before.name||view.note.text.split('\n')[0].slice(0,60)||'随心贴',fields:[
          ['名称',before.name||'随心贴',updated.name||'随心贴'],
          ['正文',view.text.value,latest.text],
          ['图标',icons[before.icon],icons[updated.icon]],
          ['位置',position(before),position(updated)],
          ['尺寸',frame(before),frame(updated)],
          ...[['固定位置','positionFixed'],['常驻展开','pinned'],['展开','expanded']].map(([label,k])=>[label,before[k]?'是':'否',updated[k]?'是':'否']),
        ]},
        message:'这张便签已更新。继续编辑会保留你写的正文，沿用已保存的名称、位置和外观。',
        parent:view.element.closest('dialog[open]')??document.body,
        actions:[{label:'暂不处理',value:'cancel'},{label:'保留我的正文',value:'compare',primary:true}]
      });
      if(!active())return;
      checkedProfileKey(profileKey);
      if(review!=='compare'){view.message.textContent='这次未保存。便签里的修改仍保留。';return;}
      // Adopt the reviewed revision and appearance, never write from a conflict.
      paint(view,latest);
      view.dirty=view.text.value!==latest.text;
      view.actions.hidden=!view.dirty;
      view.message.textContent=view.dirty?'你写的正文还在，尚未保存。':'正文与已保存的内容一致。';
      requestAnimationFrame(()=>{if(activeDialog===view.element.closest('dialog[open]')&&view.text.isConnected&&!view.text.disabled)view.text.focus({preventScroll:true});});
    },
    apply(view,note){
      data.career.notes=data.career.notes.map(previous=>previous.id===note.id?note:previous);
      paint(view,note);
    }
  });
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
    const defaultPosition=notePosition(views.size);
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
    const nameInput=node(editor,'input');nameInput.setAttribute('aria-label','便签名称');nameInput.maxLength=NOTE_NAME_LIMIT;nameInput.required=true;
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
    const label=node(body,'label'),text=node(label,'textarea');text.setAttribute('aria-label','便签内容');text.rows=1;text.maxLength=NOTE_TEXT_LIMIT;view.text=text;
    const message=node(body,'p');message.role='status';message.className='note-feedback';view.message=message;
    const actions=node(body,'div');actions.className='actions note-edit-actions';view.actions=actions;actions.hidden=true;
    const editAction=(label,path,run)=>{
      const control=button(actions,'',run);
      control.setAttribute('aria-label',label);
      control.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>';
      control.onpointerenter=()=>shortcuts.hint(control);
      control.onfocus=()=>{if(control.matches(':focus-visible'))shortcuts.hint(control);};
      control.onpointerleave=control.onblur=shortcuts.hideHint;
      control.addEventListener('click',shortcuts.hideHint);
    };
    editAction('取消','M6 6l12 12M18 6 6 18',async()=>{if(view.dirty&&!await confirmAction('放弃尚未保存的便签修改？',{copyId:"P027"}))return;view.text.value=view.note.text;view.dirty=false;if(await save(view,{expanded:false,pinned:false}))visibility();});
    editAction('保存','M4 12l5 5L20 6',()=>save(view));
    button(panel,'转为待办',()=>{closeMenu();void convert(view);});const remove=button(panel,'删除便签',async()=>{closeMenu();if(view.pending||!await confirmAction('删除便签？已有待办会保留。',{copyId:"P028"}))return;try{await api('/edit',{kind:'notes',operation:'delete',id:view.note.id,expectedRevision:view.note.revision});view.dirty=false;if(shortcuts.is(view))shortcuts.clear();view.resizeObserver.disconnect();view.palette?.dispose();element.remove();views.delete(view.note.id);localStorage.removeItem(hiddenKey(view.note.id));await refresh(true);notify();}catch{message.textContent='删除未完成，请重试。';}});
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
      view.palette??=noteIconPalette(element,element,view.appearance.icon,icon=>save(view,{icon},true),anchoredPopover);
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
      const {text,form,fixed,pinned,palette,status,actions,dispose}=noteComposer(element,!!createdOwner.dialog,{
        close:()=>comp.close(),
        hide:()=>{comp.concealed=true;visibility();comp.anchor.focus({preventScroll:true});},
        save:()=>comp.save(),
        dirty:value=>{comp.dirty=value;},
        anchor:anchoredPopover,closeIcon
      });
      watchActionFeedback(status);
      const context=active,selected=data.noteJobs.find(j=>j.key==='o:'+context.jobOpportunityId||j.key==='w:'+context.workspaceId);
      const jobKey=selected?.key??'';
      const comp={element,text,palette,owner:createdOwner,dirty:false,pending:false,anchor:activeDialog?dialogEntry:entry};
      composers.set(key,comp);
      resizePaper(comp,frame=>{comp.frame=frame;placeComposers();},()=>placeComposers());
      const discard=()=>{
        composers.delete(key);
        removeFloatingSurface(element);
        afterSurfaceExit(element,dispose);
        placeComposers();
        comp.anchor.focus({preventScroll:true});
      };
      Object.assign(comp,noteDraftSession(comp,{
        form,fixed,pinned,status,api,jobKey,discard,refresh,notify,chooseAction,
        // Paint the acknowledged paper in the same frame as the composer exit.
        // Never select a newly saved paper or open it in a different owner.
        published(note){showPaper(note);visibility();},
        index:()=>data.career.notes.filter(n=>sameOwner(noteOwner(n),createdOwner)).length
      }));
      addRecovery(comp,actions);
      visibility();enterFloatingSurface(element);text.focus({preventScroll:true});
      if(element.checkVisibility({checkVisibilityCSS:true}))document.dispatchEvent(new Event('workbench-floating-open'));
    }catch{feedback.textContent='暂时无法新建便签，请重试。';}finally{openingComposers.delete(key);entry.disabled=false;}
  }
  document.addEventListener('keydown',event=>{if(event.key!=='Escape'||root.querySelector('[popover]:popover-open'))return;const comp=composers.get(JSON.stringify(owner()));const top=dialogStack.at(-1);if(comp&&!comp.closing&&!event.isComposing&&!comp.element.hidden&&(!top||noteContext(top))){event.preventDefault();event.stopPropagation();void comp.close();}},true);
  async function convert(view){
    // No calendar editor is needed just to paint the note entry on every page.
    let scheduleForm,mountSchedule;
    try{([{scheduleForm},{mountSchedule}]=await Promise.all([import('/calendar-client.mjs'),import('/appearance-page.mjs')]));}
    catch{view.message.textContent='暂时无法打开待办，请重试。';return;}
    if(!view.element.isConnected)return;
    if(view.dirty&&!await save(view))return;const existing=data.career.todos.find(t=>t.sourceNoteId===view.note.id);if(existing){view.message.textContent='已关联待办，可到日历查看。';return;}
    const panel=document.createElement('section');let pending=false;
    const drawer=createDrawer('便签转为待办',()=>{},null,{unsavedCopyId:"P109",centered:true,saveOnClose:false,canClose:()=>!pending});drawer.dialog.classList.add('suite-schedule-editor');
    const state={...data,profileKey,save:async body=>{await api('/edit',{kind:'notes',operation:'to_todo',id:view.note.id,expectedRevision:view.note.revision,title:body.title,dueAt:body.dueAt,type:body.type,jobKey:body.jobKey,note:body.note});drawer.close();await refresh(true);notify();}};
    const result=node(panel,'p');result.role='alert';
    const form=scheduleForm(panel,state,async work=>{if(pending)return;pending=true;const submit=form.querySelector('button[type=submit]');submit.disabled=true;result.textContent='';try{await work();}catch{result.textContent='待办未保存，填写内容仍保留，请重试。';}finally{pending=false;submit.disabled=false;}},{mountSchedule,jobKey:view.note.jobOpportunityId?'o:'+view.note.jobOpportunityId:view.note.workspaceId?'w:'+view.note.workspaceId:''});const raw=view.note.text.trim();const firstLine=raw.split(/\r?\n/,1)[0];const title=firstLine.slice(0,100);form.querySelector('input[type=text]').value=title;form.querySelector('textarea').value=raw.slice(title.length).replace(/^(?:\r\n|\n)/,'');form.querySelector('textarea').maxLength=10000;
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
