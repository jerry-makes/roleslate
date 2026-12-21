import {removeSurface,reducedSurfaceMotion} from './surface-motion.mjs';
import {closeIcon} from './ui-surfaces.mjs';
const paths={basics:'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 8 0 0 1 16 0v2',education:'m2 8 10-5 10 5-10 5L2 8Zm4 3v6l6 3 6-3v-6M22 8v8',work:'M8 6V3h8v3M3 6h18v15H3zM3 11h18M10 10v4h4v-4',project:'M3 5h7l2 3h9v13H3z',campus:'M4 21V8h7v13M11 21V3h9v18M7 11v2m0 3v2m7-11h3m-3 4h3m-3 4h3',other:'M4 4h16v16H4zM8 8h8m-8 4h8m-8 4h5',skills:'m9 3 3 3-6 6-3-3 6-6Zm6 9 6 6-3 3-6-6M15 3l6 6m-1-7L3 19',certificates:'M6 3h12v12H6zM9 15l-2 7 5-3 5 3-2-7',summary:'M4 3h16v18H4zM8 7h8m-8 5h8m-8 5h5'};
export function moduleIcon(key){const n=document.createElement('span');n.className='resume-module-icon';n.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+(paths[key]??paths.other)+'"/></svg>';return n;}
const suggestions={basics:['基本信息','个人资料'],education:['教育经历','教育背景','在校经历','学习经历'],work:['实习与工作','工作经历','实习经历'],project:['项目经历','项目成果','项目与作品'],campus:['校园经历','组织经历','校园活动'],skills:['技能与工具','专业技能'],certificates:['证书与荣誉','获奖情况'],other:['其他经历','实践经历'],summary:['个人优势','自我评价']};
export function renameModule({key,value,apply,opener}){
 const d=document.createElement('dialog');d.className='resume-rename-dialog';d.setAttribute('aria-label','修改模块名称');document.body.append(d);
 const add=(parent,tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;parent.append(n);return n;};
 const h=add(d,'header');add(h,'h2','修改模块名称');const x=add(h,'button');x.type='button';closeIcon(x,'关闭修改模块名称');x.onclick=()=>d.close();
 const form=add(d,'form');const body=add(form,'div');body.className='resume-rename-body';const field=add(body,'div');field.className='resume-rename-field';const meta=add(field,'div');meta.className='resume-rename-field-meta';const label=add(meta,'label','模块名称');label.htmlFor='resume-module-name';const count=add(meta,'small');count.id='resume-module-name-count';count.className='resume-rename-count';const input=add(field,'input');input.id=label.htmlFor;input.setAttribute('aria-describedby',count.id);input.value=value;input.maxLength=Math.max(15,value.length);input.required=true;const sync=()=>{count.textContent=input.value.length+'/'+input.maxLength;for(const b of d.querySelectorAll('.resume-rename-options button'))b.setAttribute('aria-pressed',String(b.textContent===input.value));};input.oninput=()=>{input.setCustomValidity('');sync();};sync();
 const options=add(body,'div');options.className='resume-rename-options';if(suggestions[key]?.length){const title=add(options,'span','常用名称');title.className='resume-rename-options-label';}for(const text of suggestions[key]??[]){const b=add(options,'button',text);b.type='button';b.setAttribute('aria-pressed',String(text===value));b.onclick=()=>{input.value=text;input.setCustomValidity('');sync();input.focus();};}
 const foot=add(form,'footer');const cancel=add(foot,'button','取消');cancel.type='button';cancel.onclick=()=>d.close();const save=add(foot,'button','保存');save.type='submit';save.className='primary';
 form.onsubmit=e=>{e.preventDefault();const text=input.value.trim();if(!text){input.setCustomValidity('请输入模块名称');input.reportValidity();return;}if(text!==value)apply(text);d.close();};d.addEventListener('close',()=>{removeSurface(d);opener?.isConnected&&opener.focus({preventScroll:true});},{once:true});d.showModal();input.focus();input.select();
}
export function moduleCollapse(box,summary,onState){
 const toggle=()=>{box.open=!box.open;box.dataset.expanded=String(box.open);onState(box.open);};
 summary.addEventListener('click',event=>{
  if(event.target.closest('button,input,a,select,label,textarea,[contenteditable],[draggable=true]'))return;
  event.preventDefault();toggle();
 });
 return toggle;
}

const activeReveals=new WeakMap();

// Only an explicit disclosure or edit intent may move the editor. Keep the
// preview, page, and any ancestor scrollers out of the browser's focus scroll.
export function revealResumeArea(content, {heading, focus, duration=240}={}){
  const pane=content?.closest('#resume-controls');
  if(!pane||!pane.clientHeight||!pane.isConnected)return;
  activeReveals.get(pane)?.();
  focus?.focus({preventScroll:true});
  const scope=new AbortController(),start=pane.scrollTop,started=performance.now();
  let frame;
  const stop=()=>{
    cancelAnimationFrame(frame);
    scope.abort();
    activeReveals.delete(pane);
    delete pane.dataset.revealing;
  };
  activeReveals.set(pane,stop);
  pane.dataset.revealing='true';
  for(const type of ['wheel','pointerdown','touchstart','keydown','input','click','focusin'])
    pane.addEventListener(type,stop,{capture:true,passive:true,signal:scope.signal});

  // The content has its natural height even while the disclosure clips it.
  // The scroll range grows with that disclosure. Never pad the last section.
  function place(now){
    if(!pane.contains(content)||!pane.clientHeight||pane.querySelector('.resume-module-sorting'))return stop();
    const bounds=pane.getBoundingClientRect(),rect=content.getBoundingClientRect();
    const targetTop=heading?.getBoundingClientRect().top??rect.top;
    const view=pane.clientHeight,margin=12;
    const fits=rect.bottom-targetTop<=view-margin*2;
    const offset=fits?Math.max(margin,(view-rect.height)/2-(rect.top-targetTop)):margin;
    const distance=targetTop-bounds.top-pane.clientTop+pane.scrollTop-start-offset;
    const progress=duration?Math.min(1,Math.max(0,(now-started)/duration)):1;
    pane.scrollTop=start+distance*(1-(1-progress)**3);
    if(progress<1)frame=requestAnimationFrame(place);else stop();
  }
  if(reducedSurfaceMotion()){duration=0;place(started);}
  else frame=requestAnimationFrame(place);
}
