import {useImperativeHandle, useLayoutEffect, useState} from 'react';
import type {MouseEvent, Ref} from 'react';
import {flushSync} from 'react-dom';
import {renameModule, type RenameActions} from './ResumeModuleRename';

export interface ModuleHeading extends RenameActions {
  box: HTMLDetailsElement;
  initialTitle: string;
  referenceName: string;
  hidden: boolean;
  reference?: () => void;
  setHidden: (hidden: boolean) => void;
  move: (direction: -1 | 1) => void;
  toggle: () => void;
  chevron: () => SVGElement;
}

export type SyncFold = (open: boolean) => void;

const iconPaths: Record<string, string> = {
  basics:'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 8 0 0 1 16 0v2',
  education:'m2 8 10-5 10 5-10 5L2 8Zm4 3v6l6 3 6-3v-6M22 8v8',
  work:'M8 6V3h8v3M3 6h18v15H3zM3 11h18M10 10v4h4v-4',
  project:'M3 5h7l2 3h9v13H3z',
  campus:'M4 21V8h7v13M11 21V3h9v18M7 11v2m0 3v2m7-11h3m-3 4h3m-3 4h3',
  other:'M4 4h16v16H4zM8 8h8m-8 4h8m-8 4h5',
  skills:'m9 3 3 3-6 6-3-3 6-6Zm6 9 6 6-3 3-6-6M15 3l6 6m-1-7L3 19',
  certificates:'M6 3h12v12H6zM9 15l-2 7 5-3 5 3-2-7',
  summary:'M4 3h16v18H4zM8 7h8m-8 5h8m-8 5h5'
};
const directions = [
  {action:'up', label:'上移', step:-1, path:'M6 3h12M12 21V8m-5 5 5-5 5 5'},
  {action:'down', label:'下移', step:1, path:'M6 21h12M12 3v13m-5-5 5 5 5-5'},
] as const;

type Props = ModuleHeading & {readonly: boolean; sync: Ref<SyncFold>};

function stopToggle(event: MouseEvent) {
  event.preventDefault();
  event.stopPropagation();
}

export function ResumeModuleHeading(props: Props) {
  const {box, section, initialTitle, readonly, hidden, reference, referenceName, sync} = props;
  const [open, setOpen] = useState(box.open);
  const [title, setTitle] = useState(initialTitle);
  const personal = section === 'basics';
  const action = (open ? '折叠' : '展开') + title;

  // The native details element also opens when restoring a section.
  useImperativeHandle(sync, () => value => flushSync(() => setOpen(value)), []);
  useLayoutEffect(() => {
    const reflect = () => { if (!box.getAnimations().length) setOpen(box.open); };
    box.addEventListener('toggle', reflect);
    return () => box.removeEventListener('toggle', reflect);
  }, [box]);

  return <>
    <span className="resume-module-heading">
      <span className="resume-module-icon" data-topic={section}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={iconPaths[section] ?? iconPaths.other}/></svg>
      </span>
      <span className="resume-module-title">{title}</span>
      <button type="button" disabled={readonly} className="resume-module-rename" title="修改模块名称"
        aria-label={'修改' + title + '模块名称'} onClick={event => {
          stopToggle(event);
          renameModule(props, title, event.currentTarget, name => {
            flushSync(() => setTitle(name));
            props.renamed(name);
          });
        }}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m15 4 5 5M4 20l5-1L20 8a2 2 0 0 0-4-4L5 15l-1 5Z"/>
        </svg>
      </button>
      <small className="resume-hidden-badge" hidden={!hidden}>已隐藏</small>
      {reference && <button type="button" className="resume-module-reference" disabled={readonly}
        id={personal ? 'resume-update-personal' : undefined}
        aria-label={personal ? undefined : '引用' + referenceName}
        title={personal ? undefined : '从我的经历引用' + referenceName}
        onClick={event => {stopToggle(event); reference();}}>从我的经历引用</button>}
    </span>
    <span className="resume-module-tools">
      <label className="resume-module-visibility" onClick={event => event.stopPropagation()}>
        <input type="checkbox" disabled={readonly} aria-label={'隐藏' + title}
          ref={node => {
            if (!node) return;
            node.checked = hidden;
            node.onchange = () => props.setHidden(node.checked);
          }} onClick={event => event.stopPropagation()}/>
        <span>隐藏</span>
      </label>
      {directions.map(({action, label, step, path}) =>
        <button key={action} type="button" className="secondary" disabled={readonly}
          data-module-move={action} aria-label={label + title} title={label + initialTitle}
          onClick={event => {stopToggle(event); props.move(step);}}>
          <svg aria-hidden="true" viewBox="0 0 24 24"><path d={path}/></svg>
        </button>)}
      <button type="button" className="secondary resume-module-fold" disabled={readonly}
        title={action} aria-label={action} aria-expanded={open}
        ref={node => {if (node && !node.firstChild) node.append(props.chevron());}}
        onClick={event => {stopToggle(event); props.toggle();}}/>
    </span>
  </>;
}
