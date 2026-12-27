import {SearchChoice,type SearchSession} from './SearchChoice';
import {createRef} from 'react';
import {createPortal} from 'react-dom';
import {mountView} from './mount-rows';
import {mountProviderHelp} from './ConfigurationGuide';

interface ConnectionFields {
  guides:Parameters<typeof mountProviderHelp>[1];
  editing:boolean;
  name:string;
  provider:string;
  providerName?:string;
  cancel():void;
}

// No credential or persisted connection object goes through React props,
// state or form defaults. Only the native editor owns the password input.
function password(editing:boolean) {
  const field=document.createElement('input');
  field.name='apiKey';
  field.type='password';
  field.value='';
  field.autocomplete='new-password';
  field.spellcheck=false;
  field.maxLength=8192;
  field.required=!editing;
  if(editing)field.placeholder='留空保留现有密钥';
  return field;
}

// In a new connection the password field separates model and effort. For an
// existing connection the current-model row can share space with search.
// Keep the same native elements throughout directory refreshes.
function modelFields(draft:boolean) {
  const model=createRef<HTMLSelectElement>(),manual=createRef<HTMLInputElement>();
  const effort=createRef<HTMLSelectElement>();
  const writable=draft ? undefined : '';
  const choice=<>
    <label className="ai-config-field ai-setup-model">
      <span className={draft ? undefined : 'sr-only'}>{draft?'模型（可选）':'当前模型'}</span>
      <select name="modelId" ref={model} aria-label={draft ? undefined : '当前模型'} data-write={writable}/>
    </label>
    <label className="ai-config-field">
      <span>{draft?'模型 ID（可选）':'当前模型'}</span>
      <input name="customModelId" type="text" ref={manual} placeholder="填写模型 ID"
        autoComplete="off" spellCheck={false} data-write={writable}/>
    </label>
  </>;
  const strength=<label className="ai-config-field ai-setup-effort">
    <span>推理强度</span><select name="reasoningEffort" ref={effort} data-write={writable}/>
  </label>;
  return {
    choice,strength,
    controls:()=>({model:model.current!,manual:manual.current!,effort:effort.current!})
  };
}

export function mountCurrentModel(parent:HTMLElement, current:HTMLElement,
  search?:SearchSession & {group:HTMLElement}) {
  const pendingTest=createRef<HTMLButtonElement>(),save=createRef<HTMLButtonElement>();
  const fields=modelFields(false);
  const row=document.createElement('div');
  row.className='ai-setup-choices';
  parent.append(row);
  const release=mountView(row,<>{fields.choice}
    {search ? createPortal(fields.strength,current) : fields.strength}
    {search && createPortal(<SearchChoice session={search}/>,search.group)}
    {createPortal(<div className="ai-config-model-actions">
      <button type="button" ref={pendingTest} className="secondary ai-setup-test">测试能力</button>
      <button type="submit" ref={save} className="primary" data-write="">保存</button>
    </div>,current)}
  </>);
  return {...fields.controls(),modelRow:row,pendingTest:pendingTest.current!,save:save.current!,release};
}

export function mountConnectionFields(fields:HTMLElement,editor:HTMLFormElement,options:ConnectionFields) {
  const {guides,editing}=options;
  const providers=editing?[[options.provider,options.providerName]]:Object.entries(guides).map(([id,guide])=>[id,guide.name]);
  const grid=createRef<HTMLDivElement>(),provider=createRef<HTMLSelectElement>();
  const name=createRef<HTMLInputElement>(),url=createRef<HTMLInputElement>();
  const advanced=createRef<HTMLDetailsElement>(),help=createRef<HTMLDetailsElement>();
  const protocol=createRef<HTMLSelectElement>(),protocolAdvice=createRef<HTMLParagraphElement>();
  const mode=createRef<HTMLSpanElement>(),info=createRef<HTMLDivElement>();
  const error=createRef<HTMLDivElement>(),save=createRef<HTMLButtonElement>();
  const secret=password(editing);
  const draft=editing?null:modelFields(true);
  const nameField=<label className="ai-config-field">
    <span>连接名称</span><input name="name" type="text" maxLength={100} required={editing} ref={name}/>
  </label>;
  const dispose=mountView(fields,<>
    <div className="ai-config-editor-grid" ref={grid}>
      <label className="ai-config-field ai-setup-provider">
        <span>服务商</span>
        <select name="provider" ref={provider} disabled={editing}>
          {providers.map(([id,label])=><option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      {editing&&nameField}
      {draft?.choice}
      <label className="ai-config-field ai-config-field-full ai-setup-key" ref={host=>{host?.append(secret)}}>
        <span>API Key</span>
      </label>
      {draft?.strength}
    </div>
    <div className="ai-setup-info" role="status" ref={info} hidden/>
    <details className="ai-config-help ai-config-advanced ai-setup-advanced" ref={advanced}>
      <summary>高级设置<span ref={mode}/></summary>
      <div className="ai-config-editor-grid">
        {!editing&&nameField}
        <label className="ai-config-field ai-config-field-full">
          <span>接口地址</span>
          <input name="baseUrl" type="url" spellCheck={false} autoComplete="off" required ref={url}/>
        </label>
        <label className="ai-config-field">
          <span>接入协议</span>
          <select name="protocol" ref={protocol}>
            <option value="chat_completions">Chat Completions</option>
            <option value="responses">Responses</option>
          </select>
        </label>
      </div>
      <details className="ai-config-help">
        <summary>接入协议怎么选</summary>
        <p ref={protocolAdvice}/>
        <p>编辑时保留原协议。自定义接口按服务商文档选择，与 /chat/completions 或 /responses 对应。</p>
      </details>
    </details>
    <details className="ai-config-help ai-provider-help" ref={help}/>
    <div className="ai-config-form-error" ref={error} hidden/>
    {createPortal(<div className="ui-dialog-footer">
      <button type="button" className="secondary" onClick={options.cancel}>取消</button>
      <button type="submit" className="primary" ref={save}>保存连接</button>
    </div>,editor)}
  </>);
  provider.current!.value=options.provider;
  name.current!.value=options.name;
  protocol.current!.value='';
  url.current!.oninvalid=()=>{advanced.current!.open=true;};
  const instructions=mountProviderHelp(help.current!,guides,editing);
  return {
    draftFields:draft && {...draft.controls(),modelRow:grid.current!},provider:provider.current!,secret,info:info.current!,
    advanced:advanced.current!,mode:mode.current!,name:name.current!,url:url.current!,
    protocol:protocol.current!,protocolAdvice:protocolAdvice.current!,
    instructions,error:error.current!,save:save.current!,
    release(){instructions.release();dispose();}
  };
}
