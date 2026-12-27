import {holdPanel,panelPlaceholder,revealPanelContent} from '../../app/public/panel-motion.mjs';
import {createRef, type KeyboardEvent} from 'react';
import {createPortal, flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';

const sections = [
  ['connections','服务连接'],
  ['usage','用量记录'],
  ['balance','账户余额'],
] as const;
type Section = typeof sections[number][0];
type PanelRefs = Record<Section,ReturnType<typeof createRef<HTMLElement>>>;
type Select = (id:Section) => void;

function navigate(event:KeyboardEvent<HTMLElement>) {
  const {key,currentTarget} = event;
  if (!['ArrowLeft','ArrowRight','Home','End'].includes(key)) return;
  event.preventDefault();
  const list = [...currentTarget.querySelectorAll<HTMLButtonElement>(':scope > button')];
  const index = list.findIndex(element=>element===document.activeElement);
  const next = key==='Home' ? 0 : key==='End' ? list.length-1 :
    (index+(key==='ArrowRight' ? 1 : -1)+list.length)%list.length;
  list[next].click();
  list[next].focus();
}

function Workspace({content,panels,select,active,ready,initial}:{
  content:HTMLElement; panels:PanelRefs; select:Select; active:Section; ready:boolean; initial:boolean;
}) {
  return <>
    <nav className="ai-config-tabs" role="tablist" aria-label="AI 配置" inert={!ready} onKeyDown={navigate}>
      {sections.map(([id,label])=>
        <button key={id} type="button" className="secondary" data-tab={id} role="tab"
          id={'ai-config-tab-'+id} aria-selected={id===active} tabIndex={id===active ? 0 : -1}
          aria-controls={'ai-config-panel-'+id} onClick={()=>select(id)}>{label}</button>)}
    </nav>
    {createPortal(sections.map(([id])=>
      <section key={id} ref={panels[id]} id={'ai-config-panel-'+id} role="tabpanel"
        aria-labelledby={'ai-config-tab-'+id} hidden={!initial && active!==id}/>),content)}
  </>;
}

interface Effects {
  usage(active:boolean,entering?:boolean):Promise<void>|void;
  reveal(target:HTMLElement,reverse:boolean):void;
}

// The page and the model chooser use the same tabs. Keep each panel host alive
// across tab changes so ongoing reads, focus and native select controls survive.
export function mountConfigurationWorkspace(host:HTMLElement, previous:unknown, effects:Effects) {
  const feedback = document.createElement('div');
  const heading = document.createElement('div');
  const environment = document.createElement('div');
  const content = document.createElement('div');
  const readState = document.createElement('section');
  feedback.className = 'ai-config-feedback';
  feedback.role = 'alert';
  heading.className = 'ai-config-toolbar';
  environment.className = 'ai-config-environment';
  environment.role = 'note';
  content.className = 'ai-config-content';
  readState.className = 'ai-config-read-state';
  feedback.hidden = environment.hidden = readState.hidden = true;
  host.replaceChildren(feedback,heading,environment,content,readState);
  host.classList.add('v3-ai-workspace','ai-config');

  const root = createRoot(heading);
  const panels = {connections:createRef<HTMLElement>(),usage:createRef<HTMLElement>(),balance:createRef<HTMLElement>()};
  const position = (id:Section) => sections.findIndex(([key])=>key===id);
  let active:Section = sections.find(([key])=>key===previous)?.[0] ?? 'connections';
  let ready = false;
  let initial = true;
  function render() {
    flushSync(()=>root.render(<Workspace content={content} panels={panels} select={select}
      active={active} ready={ready} initial={initial}/>));
  }
  let waitingUsage:(()=>boolean)|undefined;
  function select(id:Section) {
    waitingUsage?.();
    waitingUsage = undefined;
    const before = host.querySelector<HTMLElement>('.ai-config-tabs [aria-selected=true]')?.dataset.tab as Section | undefined;
    active = id;
    const display = () => { initial = false; render(); };
    const target = panels[id].current!;
    if (id === 'usage' && before !== id) {
      const finish = holdPanel(before ? panels[before].current : null, heading.querySelector('[data-tab=usage]'), () => {
        display();
        panelPlaceholder(target,'正在读取用量');
      });
      waitingUsage = finish;
      void Promise.resolve(effects.usage(true,true)).finally(() => {
        if (waitingUsage !== finish) return;
        finish();
        waitingUsage = undefined;
        display();
        revealPanelContent(target);
      });
      return;
    }
    display();
    if (before !== id) effects.reveal(target,before !== undefined && position(before)>position(id));
    void effects.usage(id==='usage');
  }
  render();
  return {
    get active(){return active;},
    panel:(id:Section)=>panels[id].current!,
    feedback, select,
    loaded(){
      ready = true;
      readState.hidden = true;
      heading.hidden = content.hidden = false;
      render();
    },
    failed(){
      heading.hidden = content.hidden = true;
      readState.hidden = false;
      readState.replaceChildren();
      return readState;
    },
    drawEnvironment(available:boolean){
      environment.hidden = !!available;
      environment.textContent = available ? '' : '当前环境无法安全保存密钥。可查看配置，请在桌面应用中更新凭据。';
    },
  };
}
