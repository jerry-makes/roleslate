import {mountView} from './mount-rows';
import type {SavedModel} from './ConnectionDirectory';

const sparkle = 'm12 3 2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z';
const suggestions = ['梳理本周求职安排','核对岗位与经历的差距','检查简历表达','讨论面试准备'];

export function ComposerGlyph({path,direction}: {path:string;direction?:boolean}) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={path}/>{direction && <path className="agent-history-direction" d="m16 8-4 4 4 4"/>}</svg>;
}

function Welcome({insert}: {insert:(text:string)=>void}) {
  return <>
    <div className="agent-welcome-mark"><ComposerGlyph path={sparkle}/></div>
    <h2>解决你的求职难题</h2>
    <div className="agent-suggestions">
      {suggestions.map(text=><button key={text} className="secondary" type="button"
        onMouseDown={event=>{if (event.button === 0) event.preventDefault();}}
        onClick={()=>insert(text)}>
        <ComposerGlyph path="m9 5 7 7-7 7"/><span>{text}</span>
      </button>)}
    </div>
  </>;
}

// Keep native selection, IME and undo in the original textarea. The send controller
// owns form submission and swaps the submit icon while a reply is running.
export function bindComposer(input: HTMLTextAreaElement, form: HTMLFormElement, feed: HTMLElement) {
  let composing = false;
  function resize() {
    input.style.height = 'auto';
    input.style.height = Math.min(140,Math.max(47,input.scrollHeight)) + 'px';
  }
  input.addEventListener('input',resize);
  input.addEventListener('compositionstart',()=>{composing = true;});
  input.addEventListener('compositionend',()=>{composing = false;});
  input.addEventListener('blur',()=>{composing = false;});
  input.addEventListener('keydown',event=>{
    if (event.key === 'Enter' && !event.shiftKey && !composing && !event.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  function insert(text: string) {
    if (composing) return;
    input.focus({preventScroll:true});
    if (!document.execCommand('insertText',false,text)) {
      input.setRangeText(text,input.selectionStart,input.selectionEnd,'end');
      input.dispatchEvent(new Event('input',{bubbles:true}));
    }
  }

  function welcome() {
    const section = document.createElement('section');
    section.className = 'agent-welcome';
    feed.append(section);
    mountView(section,<Welcome insert={insert}/>);
  }
  return {welcome,resize};
}

export function bindSendHints(actions: HTMLElement, send: HTMLButtonElement) {
  const shortcuts = document.createElement('span');
  shortcuts.className = shortcuts.id = 'agent-send-shortcuts';
  shortcuts.role = 'tooltip';
  shortcuts.hidden = true;
  actions.append(shortcuts);
  mountView(shortcuts,<><kbd>Enter</kbd><span>发送</span><kbd>Shift + Enter</kbd><span>换行</span></>);

  function show() {
    if (send.disabled || send.dataset.action === 'stop') return;
    shortcuts.hidden = false;
    send.setAttribute('aria-describedby',shortcuts.id);
    document.addEventListener('keydown',dismiss,true);
  }
  function hide() {
    shortcuts.hidden = true;
    send.removeAttribute('aria-describedby');
    document.removeEventListener('keydown',dismiss,true);
  }
  function dismiss(event: KeyboardEvent) {
    if (!send.isConnected || send.disabled || send.dataset.action === 'stop') {
      hide();
      return;
    }
    if (event.key === 'Escape' && !event.isComposing) {
      hide();
      event.stopPropagation();
    }
  }
  send.addEventListener('pointerenter',show);
  send.addEventListener('pointerleave',()=>{if (!send.matches(':focus-visible')) hide();});
  send.addEventListener('focus',()=>{if (send.matches(':focus-visible')) show();});
  send.addEventListener('blur',hide);
  send.addEventListener('click',hide);
}

type ServiceInfo = {configured:boolean; provider?:string; model?:string; modelExecution?:boolean};
type Selection = {models:SavedModel[]; defaultId?:string};

export function renderConfigButton(target: HTMLButtonElement) {
  mountView(target,<><ComposerGlyph path={sparkle}/><span>AI 配置</span></>);
  target.setAttribute('aria-label','AI 配置');
  target.setAttribute('aria-haspopup','dialog');
}

export function agentConfiguration(config: HTMLElement, onChange:()=>void, isVisible=()=>true) {
  const label = config.querySelector<HTMLElement>(':scope > span') ?? (() => {
    const span = document.createElement('span');
    span.textContent = config.textContent;
    config.replaceChildren(span);
    return span;
  })();
  label.classList.add('agent-config-label');
  config.classList.add('agent-config-entry');
  config.setAttribute('aria-label','AI 配置');
  let version = 0;
  const state = {
    available: null as boolean | null,
    service:'当前 AI 服务',
    async refresh() {
      const request = ++version;
      if (!isVisible()) return;
      try {
        const response = await fetch('/api/app-configuration');
        if (!response.ok) return;
        const settings: ServiceInfo = await response.json();
        let available = settings.configured;
        let service = [settings.provider,settings.model].filter(Boolean).join(' / ');
        if (settings.modelExecution) {
          const catalogResponse = await fetch('/api/profile/ai-models',{
            headers:{'x-profile-key':localStorage.getItem('career-profile-local-key') ?? ''},
          });
          if (!catalogResponse.ok) return;
          const catalog: Selection = await catalogResponse.json();
          const model = catalog.models.find(m=>m.id === catalog.defaultId);
          available = !!model;
          if (model) {
            const name = model.name || model.modelId;
            const details = [model.provider,model.modelId !== name ? model.modelId : null].filter(Boolean).join(' / ');
            service = name && details ? name + '（' + details + '）' : name || details;
          }
        }
        if (request !== version) return;
        state.available = available;
        state.service = service || '当前 AI 服务';
        const missing = available === false;
        label.textContent = missing ? 'AI 未配置' : available === true ? 'AI 已配置' : 'AI 配置';
        config.setAttribute('aria-label',label.textContent);
        config.toggleAttribute('data-needs-ai-config',missing);
        config.title = missing ? '打开 AI 配置' : state.service;
        onChange();
      } catch {
        // Preserve the last known configuration if this read failed.
      }
    },
  };
  document.addEventListener('ai-configuration-changed',()=>void state.refresh());
  return state;
}
