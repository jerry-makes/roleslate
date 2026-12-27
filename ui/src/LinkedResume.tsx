import {createRef} from 'react';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import type {HistoryRow} from './resume-restore';

type Archive = Pick<HistoryRow,'id'|'name'>;
interface DesktopFiles {
  prepareDownload?(input:{kind:'resume';url:string}):Promise<{ok?:boolean}|undefined>;
}
interface PreviewBridge {
  canEdit(parent:HTMLDialogElement):Promise<boolean>;
  editableArchive(id:string, parent:HTMLDialogElement):Promise<string|null>;
  overflowTitle(control:HTMLElement):void;
  read(id:string, signal:AbortSignal):Promise<Response>;
  screen(frame:HTMLIFrameElement,options:{naturalHeight:boolean}):{load(html:string):void; resize():void; destroy():void};
  files():DesktopFiles|undefined;
}

interface Panel {
  name:string;
  message:string;
  busy:boolean;
  hidden:boolean;
  ready:boolean;
  downloading:boolean;
  editing:boolean;
  retry?:()=>void;
  recover?:string;
}

const editPath=(id:string)=>'/resume?resume='+encodeURIComponent(id);

function standaloneHtml(doc:Document) {
  const copy=doc.documentElement.cloneNode(true) as HTMLElement;
  const css=Array.from(doc.styleSheets).flatMap(sheet=>{
    try {return Array.from(sheet.cssRules,rule=>rule.cssText);}
    catch {return [];}
  }).join('\n');
  for(const node of copy.querySelectorAll('script,style,link[rel=stylesheet],base,.resume-output-actions'))node.remove();
  const style=doc.createElement('style');
  style.textContent=css+'\n#resume-output{zoom:1!important}.resume-output-actions{display:none!important}';
  copy.querySelector('head')!.append(style);
  return new Blob(['<!doctype html>\n'+copy.outerHTML],{type:'text/html;charset=utf-8'});
}

// One persistent native dialog per career drawer. React owns the controls and
// feedback. The existing print renderer owns its iframe and zoom controls, so
// progress and button updates must never replace the paginated document.
export function mountLinkedResume(host:HTMLDialogElement, bridge:PreviewBridge) {
  host.classList.add('career-resume-window');
  const pane=document.createElement('dialog');
  document.body.append(pane);
  pane.className='resume-readonly-dialog';
  pane.dataset.agentDisabled='true';
  pane.dataset.noteContext='resume-version-preview';
  pane.id='resume-version-preview';
  pane.setAttribute('aria-labelledby','resume-version-preview-title');
  const root=createRoot(pane);
  const heading=createRef<HTMLHeadingElement>();
  const content=createRef<HTMLDivElement>();
  let state:Panel={
    name:'简历预览',message:'',busy:false,hidden:false,
    ready:false,downloading:false,editing:false
  };
  let opened=false,version=0;
  let resume:Archive,opener:HTMLElement|null;
  let controller:AbortController|undefined,observer:MutationObserver|undefined,timer:number|undefined;
  let frame:HTMLIFrameElement,screen:ReturnType<PreviewBridge['screen']>|null=null;

  function paint(change:Partial<Panel>) {
    state={...state,...change};
    flushSync(()=>root.render(<>
      <header className="drawer-heading">
        <h2 id="resume-version-preview-title" tabIndex={-1} ref={heading}>{state.name}</h2>
        <button className="secondary drawer-close" type="button" aria-label="关闭简历预览" onClick={()=>close()}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="1.7"/></svg>
        </button>
      </header>
      <div className="resume-readonly-content" aria-busy={state.busy||undefined} ref={content}>
        <p className={state.hidden?'status visually-hidden':'status'} role="status">
          {state.message}{state.recover&&<a className="ui-action-link secondary" href={editPath(state.recover)}>打开原简历制作</a>}
        </p>
        {state.retry&&<button type="button" className="secondary" onClick={state.retry}>重新读取</button>}
      </div>
      <footer className="drawer-footer">
        <button type="button" className="secondary" onClick={()=>close()}>关闭</button>
        <button type="button" className="secondary" disabled={!state.ready}
          onClick={()=>{if(state.ready)frame.contentWindow!.print();}}>打印 / 保存为 PDF</button>
        <button type="button" className="secondary" disabled={!state.ready||state.downloading} onClick={downloadHTML}>下载 HTML</button>
        <button type="button" className="secondary" disabled={!state.ready||state.editing} onClick={edit}>修改简历</button>
      </footer>
    </>));
  }

  function setOpen(value:boolean) {
    opened=value;
    if(value&&!pane.open)pane.showModal();
    else if(!value&&pane.open)pane.close();
  }
  function close(restore=true) {
    screen?.destroy();
    screen=null;
    version++;
    controller?.abort();
    observer?.disconnect();
    clearTimeout(timer);
    setOpen(false);
    paint({ready:false});
    if(restore&&opener?.isConnected)opener.focus({preventScroll:true});
  }

  async function downloadHTML() {
    if(!state.ready||!frame?.contentDocument)return;
    const url=URL.createObjectURL(standaloneHtml(frame.contentDocument));
    const link=document.createElement('a');
    link.href=url;
    link.download=(resume.name??'简历').replace(/[\\/:*?"<>|]/g,'_').slice(0,80)+'.html';
    const own=version;
    paint({downloading:true});
    try {
      const native=bridge.files();
      if(native?.prepareDownload&&!(await native.prepareDownload({kind:'resume',url}))?.ok)throw Error('folder');
      if(own===version&&state.ready)link.click();
    } catch {
      if(own===version)paint({hidden:false,message:'简历未导出，请检查生成文件保存位置。',recover:undefined});
    } finally {
      if(own===version&&state.ready)paint({downloading:false});
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
  }

  async function edit() {
    if(!state.ready||!resume||!await bridge.canEdit(pane))return;
    const own=version;
    paint({editing:true,message:'',recover:undefined});
    try {
      const id=await bridge.editableArchive(resume.id,pane);
      if(id&&opened&&own===version)location.assign(editPath(id));
    } catch(cause) {
      if(!opened||own!==version)return;
      const error=cause as Error & {resumeId?:string};
      paint({message:'未切换，原草稿仍保留。'+error.message,recover:error.resumeId||undefined});
    } finally {
      if(opened&&own===version)paint({editing:false});
    }
  }

  const resize=()=>screen?.resize();
  function measure(own:number) {
    if(own!==version||!opened)return;
    const doc=frame.contentDocument!;
    const style=doc.createElement('style');
    style.textContent='.resume-output-actions{display:none!important}body{overflow:auto;background:transparent}#resume-output{transform-origin:top center}@media print{#resume-output{zoom:1!important}}';
    doc.head.append(style);
    doc.addEventListener('keydown',event=>{
      if(event.key==='Escape'){event.preventDefault();close();}
    });
    const output=doc.querySelector<HTMLButtonElement>('#resume-output-print');
    const complete=()=>{
      if(own!==version||!opened||!output||output.disabled)return;
      paint({ready:true,message:'',hidden:false,busy:false});
      observer?.disconnect();
      clearTimeout(timer);
      resize();
    };
    observer=new MutationObserver(complete);
    if(output)observer.observe(output,{attributes:true,attributeFilter:['disabled']});
    complete();
  }

  async function open(value:Archive,from=document.activeElement as HTMLElement|null) {
    resume=value;
    opener=from;
    pane.dataset.noteObject=value.id;
    const own=++version;
    controller?.abort();
    observer?.disconnect();
    clearTimeout(timer);
    controller=new AbortController();
    paint({ready:false,name:value.name,editing:false,downloading:false,hidden:true,busy:true,
      message:'正在读取简历…',retry:undefined,recover:undefined});
    bridge.overflowTitle(heading.current!);
    screen?.destroy();
    frame?.remove();
    frame=document.createElement('iframe');
    content.current!.append(frame);
    frame.title='简历版本只读预览';
    screen=bridge.screen(frame,{naturalHeight:true});
    setOpen(true);
    pane.scrollTop=0;
    heading.current!.focus({preventScroll:true});
    const retry=()=>void open(value,opener);
    try {
      const response=await bridge.read(value.id,controller.signal);
      if(!response.ok)throw Error('读取失败，请重试。');
      const html=await response.text();
      if(own!==version||!opened)return;
      screen.load(html);
      frame.addEventListener('load',()=>measure(own));
      timer=window.setTimeout(()=>{
        if(own===version&&!state.ready&&opened)paint({hidden:false,busy:false,message:'简历排版暂未完成，请重试。',retry});
      },12000);
    } catch(error) {
      if(own!==version||!opened)return;
      paint({hidden:false,busy:false,message:(error as Error).message,retry});
    }
  }

  paint({});
  pane.addEventListener('cancel',event=>{event.preventDefault();event.stopImmediatePropagation();close();});
  pane.addEventListener('close',()=>{if(opened)close();});
  host.addEventListener('cancel',event=>{
    if(event.target===host&&opened){event.preventDefault();event.stopImmediatePropagation();close();}
  },true);
  host.addEventListener('close',()=>close(false));
  addEventListener('resize',()=>{if(opened)setOpen(true);resize();});
  return {open,close,get opened(){return opened;}};
}
