import {createRef, useState, type RefObject} from 'react';
import {mountView} from './mount-rows';

export interface RenameActions {
  section: string;
  renamed: (name: string) => void;
  closeIcon: typeof import('../../app/public/ui-surfaces.mjs').closeIcon;
  removeSurface: typeof import('../../app/public/surface-motion.mjs').removeSurface;
}

const suggestions: Record<string, readonly string[]> = {
  basics:['基本信息','个人资料'],
  education:['教育经历','教育背景','在校经历','学习经历'],
  work:['实习与工作','工作经历','实习经历'],
  project:['项目经历','项目成果','项目与作品'],
  campus:['校园经历','组织经历','校园活动'],
  skills:['技能与工具','专业技能'],
  certificates:['证书与荣誉','获奖情况'],
  other:['其他经历','实践经历'],
  summary:['个人优势','自我评价']
};

interface FormProps {
  title: string;
  choices: readonly string[];
  field: RefObject<HTMLInputElement | null>;
  accept: (name: string) => void;
  cancel: () => void;
}

function NameForm({title, choices, field, accept, cancel}: FormProps) {
  const [name, setName] = useState(title);
  const limit = Math.max(15, title.length);
  const sync = (input: HTMLInputElement) => {
    input.setCustomValidity('');
    setName(input.value);
  };
  return <form onSubmit={event => {
    event.preventDefault();
    const input = field.current!;
    const value = input.value.trim();
    if (!value) {
      input.setCustomValidity('请输入模块名称');
      input.reportValidity();
      return;
    }
    accept(value);
  }}>
    <div className="resume-rename-body">
      <div className="resume-rename-field">
        <div className="resume-rename-field-meta">
          <label htmlFor="resume-module-name">模块名称</label>
          <small id="resume-module-name-count" className="resume-rename-count">{name.length + '/' + limit}</small>
        </div>
        <input id="resume-module-name" ref={field} aria-describedby="resume-module-name-count"
          maxLength={limit} required onInput={event => sync(event.currentTarget)}/>
      </div>
      <div className="resume-rename-options">
        {choices.length > 0 && <span className="resume-rename-options-label">常用名称</span>}
        {choices.map(text => <button type="button" key={text} aria-pressed={name === text} onClick={() => {
          const input = field.current!;
          input.value = text;
          sync(input);
          input.focus();
        }}>{text}</button>)}
      </div>
    </div>
    <footer>
      <button type="button" className="secondary" onClick={cancel}>取消</button>
      <button type="submit" className="primary">保存</button>
    </footer>
  </form>;
}

export function renameModule(options: RenameActions, title: string, opener: HTMLButtonElement, apply: (name: string) => void) {
  const dialog = document.createElement('dialog');
  dialog.className = 'resume-rename-dialog';
  dialog.setAttribute('aria-label', '修改模块名称');
  document.body.append(dialog);
  const field = createRef<HTMLInputElement>();
  const close = createRef<HTMLButtonElement>();
  const cancel = () => dialog.close();
  const accept = (value: string) => {
    if (value !== title) apply(value);
    dialog.close();
  };
  const release = mountView(dialog, <>
    <header>
      <h2>修改模块名称</h2>
      <button type="button" ref={close} onClick={cancel}/>
    </header>
    <NameForm field={field} title={title} choices={suggestions[options.section] ?? []} accept={accept} cancel={cancel}/>
  </>);
  options.closeIcon(close.current!, '关闭修改模块名称');
  const input = field.current!;
  input.value = title;
  dialog.addEventListener('close', () => {
    void options.removeSurface(dialog).then(removed => {if (removed) release();});
    if (opener.isConnected) opener.focus({preventScroll:true});
  }, {once:true});
  dialog.showModal();
  input.focus();
  input.select();
}
