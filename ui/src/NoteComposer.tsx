import {NOTE_TEXT_LIMIT,noteDefaults} from '../../app/note-contract.mjs';
import {mountView} from './mount-rows';
import {noteSymbol,noteIconPalette} from './NotePatterns';
import {createRef} from 'react';

const preferences=[
  ['固定位置','M8 3h8l-2 7 4 4v2h-5v6h-2v-6H6v-2l4-4-2-7Z'],
  ['常驻展开','M7 4h10v16l-5-3-5 3Z']
] as const;

interface Actions {
  close():void;
  hide():void;
  save():void;
  dirty(value:boolean):void;
  anchor:Parameters<typeof noteIconPalette>[4];
  closeIcon(button:HTMLButtonElement,label:string):void;
}

export function noteComposer(element:HTMLElement,inDialog:boolean,actions:Actions) {
  const formRef=createRef<HTMLFormElement>();
  const textRef=createRef<HTMLTextAreaElement>();
  const patternRef=createRef<HTMLButtonElement>();
  const statusRef=createRef<HTMLParagraphElement>();
  const buttonsRef=createRef<HTMLDivElement>();
  const closeRef=createRef<HTMLButtonElement>();
  const inputRefs=preferences.map(()=>createRef<HTMLInputElement>());

  function toggle(button:HTMLButtonElement,index:number){
    const input=inputRefs[index].current!;
    input.checked=!input.checked;
    input.dispatchEvent(new Event('input',{bubbles:true}));
    button.setAttribute('aria-pressed',String(input.checked));
  }
  const unmount=mountView(element,<>
    <header>
      <button type="button" ref={patternRef} className="secondary note-pattern-trigger"
        aria-label="更换便签图案" onClick={()=>palette.toggle(palette.value)}/>
      <h2>新建随心贴</h2>
      {preferences.map(([label,path],i)=><button type="button" key={label} title={label}
        aria-label={label} className="secondary" aria-pressed="false" onClick={e=>toggle(e.currentTarget,i)}>
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5"><path d={path}/></svg>
      </button>)}
      <button type="button" className="secondary note-visibility-toggle" aria-label="隐藏便签" title="隐藏便签" onClick={actions.hide}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 3l18 18M10 5.2a13 13 0 0 1 2-.2c6.5 0 10 7 10 7a20 20 0 0 1-3.2 4.2M6.2 6.8A22 22 0 0 0 2 12s3.5 7 10 7a12 12 0 0 0 5.2-1.3M9.3 10.5a3 3 0 0 0 4.2 4.2"/>
        </svg>
      </button>
      <button type="button" className="secondary note-composer-close" ref={closeRef} onClick={actions.close}/>
    </header>
    <form ref={formRef} onSubmit={event=>{event.preventDefault();actions.save();}}>
      <p className="note-composer-owner">{inDialog?'归属：当前弹窗':'归属：当前页面'}</p>
      <label className="note-composer-content">
        <span className="note-composer-caption">内容</span>
        <textarea ref={textRef} placeholder="写下线索、想法或下一步…" required maxLength={NOTE_TEXT_LIMIT} rows={2} aria-label="内容"/>
      </label>
      <div className="note-composer-checks" hidden>
        {preferences.map(([label],i)=><label key={label}><input ref={inputRefs[i]} type="checkbox" role="switch"/>{label}</label>)}
      </div>
      <p ref={statusRef} role="status"/>
      <div className="actions" ref={buttonsRef}>
        <button type="button" className="secondary" onClick={actions.close}>取消</button>
        <button type="submit">保存随心贴</button>
      </div>
    </form>
  </>);
  const form=formRef.current!,text=textRef.current!,pattern=patternRef.current!;
  const [fixed,pinned]=inputRefs.map(ref=>ref.current!);
  actions.closeIcon(closeRef.current!,'关闭便签编辑');
  noteSymbol(pattern,noteDefaults.icon);
  const palette=noteIconPalette(element,pattern,noteDefaults.icon,value=>{
    noteSymbol(pattern,value);
    form.dispatchEvent(new Event('input'));
  },actions.anchor);
  // Also listen for the original non-bubbling notification from the picker.
  form.addEventListener('input',()=>actions.dirty(!!text.value||palette.value!==noteDefaults.icon||fixed.checked||pinned.checked));
  return {text,form,fixed,pinned,palette,status:statusRef.current!,actions:buttonsRef.current!,
    dispose(){palette.dispose();unmount();}};
}
